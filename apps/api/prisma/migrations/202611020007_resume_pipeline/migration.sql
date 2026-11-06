BEGIN;
-- Qualify the existing role guard so it also works inside locked-search-path functions.
CREATE OR REPLACE FUNCTION public.enforce_profile_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE subject uuid; expected text; actual text;
BEGIN
 IF TG_TABLE_NAME='companies' THEN subject=NEW.owner_user_id; expected='recruiter';
 ELSIF TG_TABLE_NAME='recruiter_profiles' THEN subject=NEW.user_id; expected='recruiter';
 ELSE subject=NEW.user_id; expected='candidate'; END IF;
 SELECT role::text INTO actual FROM public.users WHERE id=subject;
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Account role does not match resource' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER TABLE resumes ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version > 0),
 ADD COLUMN safe_file boolean NOT NULL DEFAULT false,
 ADD COLUMN safe_error_code text,
 ADD COLUMN reviewed_profile jsonb,
 ADD COLUMN reviewed_at timestamptz;
CREATE FUNCTION public.resume_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.candidate_id IS DISTINCT FROM OLD.candidate_id
 OR NEW.object_key IS DISTINCT FROM OLD.object_key OR NEW.sha256 IS DISTINCT FROM OLD.sha256
 OR NEW.original_filename IS DISTINCT FROM OLD.original_filename OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
 OR NEW.media_type IS DISTINCT FROM OLD.media_type OR NEW.created_at IS DISTINCT FROM OLD.created_at
 OR (OLD.reviewed_at IS NOT NULL AND (NEW.reviewed_profile IS DISTINCT FROM OLD.reviewed_profile OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at))
 THEN RAISE EXCEPTION 'Resume evidence is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER resume_identity_immutable BEFORE UPDATE ON resumes FOR EACH ROW EXECUTE FUNCTION public.resume_identity_guard();
CREATE UNIQUE INDEX resume_extraction_parser_unique ON resume_extractions(resume_id,parser_version);
CREATE INDEX resume_owner_created ON resumes(candidate_id,created_at DESC,id);
-- Runtime roles cannot directly modify resumes, extraction drafts, or tasks.
CREATE FUNCTION public.resume_upload(p_id uuid,p_owner uuid,p_name text,p_media text,p_size integer,p_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users WHERE id=p_owner AND role='candidate' AND state='active')
 OR p_size NOT BETWEEN 1 AND 5242880 OR p_hash !~ '^[0-9a-f]{64}$'
 OR length(p_name)>160 OR p_name ~ '[/\\]' OR p_media NOT IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document') THEN RAISE EXCEPTION 'INVALID_UPLOAD'; END IF;
 INSERT INTO public.candidate_profiles(user_id) VALUES(p_owner) ON CONFLICT DO NOTHING;
 INSERT INTO public.resumes(id,candidate_id,object_key,original_filename,media_type,byte_size,sha256)
 VALUES(p_id,p_owner,p_id::text,p_name,p_media,p_size,p_hash);
 INSERT INTO public.processing_tasks(kind,target_id,source_version,processing_version,dedupe_key)
 VALUES('resume_parse',p_id,1,'m7-v1','resume_parse:'||p_id||':1:m7-v1');
 RETURN p_id;
END $$;
CREATE FUNCTION public.resume_confirm(p_id uuid,p_owner uuid,p_version integer,p_review jsonb,p_days integer DEFAULT 30)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE public.resumes SET status='ready',version=version+1,safe_error_code=NULL,reviewed_profile=p_review,reviewed_at=now()
 WHERE id=p_id AND candidate_id=p_owner AND deleted_at IS NULL AND version=p_version
 AND status IN ('needs_review','manual_review') AND safe_file;
 IF FOUND THEN
  UPDATE public.resume_extractions SET expires_at=now()+make_interval(days=>greatest(1,least(p_days,365))) WHERE resume_id=p_id;
  RETURN true;
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION public.resume_remove(p_id uuid,p_owner uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r public.resumes;
BEGIN
 SELECT * INTO r FROM public.resumes WHERE id=p_id AND candidate_id=p_owner FOR UPDATE;
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.applications WHERE resume_id=p_id) THEN RETURN 'retained'; END IF;
 UPDATE public.resumes SET deleted_at=coalesce(deleted_at,now()),version=version+1 WHERE id=p_id;
 UPDATE public.processing_tasks SET state='failed',lease_until=NULL,safe_error_code='REMOVED' WHERE target_id=p_id AND kind='resume_parse' AND state IN ('queued','processing');
 INSERT INTO public.processing_tasks(kind,target_id,source_version,processing_version,dedupe_key)
 VALUES('resume_cleanup',p_id,1,'m7-v1','resume_cleanup:'||p_id) ON CONFLICT DO NOTHING;
 RETURN 'accepted';
END $$;
CREATE FUNCTION public.resume_retry(p_id uuid,p_owner uuid,p_version integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 -- Only bounded automatic retry is permitted. This accelerates a queued retry, never resets attempts.
 PERFORM 1 FROM public.resumes WHERE id=p_id AND candidate_id=p_owner AND deleted_at IS NULL AND version=p_version FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.processing_tasks SET run_after=now() WHERE target_id=p_id AND kind='resume_parse' AND state='queued' AND attempt_count BETWEEN 1 AND 2;
 RETURN FOUND;
END $$;
CREATE FUNCTION public.resume_task_claim()
RETURNS SETOF public.processing_tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t public.processing_tasks;
BEGIN
 -- Expired attempts are fenced by attempt_count. A task is locked before its resume;
 -- SKIP LOCKED resume acquisition prevents delete/confirmation lock inversion.
 FOR t IN SELECT * FROM public.processing_tasks WHERE kind IN ('resume_parse','resume_cleanup')
 AND ((state='queued' AND run_after<=now()) OR (state='processing' AND lease_until<now()))
 ORDER BY run_after,id FOR UPDATE SKIP LOCKED LIMIT 20 LOOP
  PERFORM 1 FROM public.resumes WHERE id=t.target_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN CONTINUE; END IF;
  IF t.attempt_count>=3 THEN
   UPDATE public.processing_tasks SET state='failed',lease_until=NULL,safe_error_code='ATTEMPTS_EXHAUSTED' WHERE id=t.id;
   IF t.kind='resume_parse' THEN UPDATE public.resumes SET status='failed',safe_error_code='ATTEMPTS_EXHAUSTED',version=version+1 WHERE id=t.target_id AND deleted_at IS NULL; END IF;
   CONTINUE;
  END IF;
  IF t.kind='resume_parse' AND EXISTS(SELECT 1 FROM public.resumes WHERE id=t.target_id AND deleted_at IS NOT NULL) THEN
   UPDATE public.processing_tasks SET state='failed',safe_error_code='REMOVED' WHERE id=t.id; CONTINUE;
  END IF;
  UPDATE public.processing_tasks SET state='processing',attempt_count=attempt_count+1,lease_until=now()+interval '60 seconds' WHERE id=t.id RETURNING * INTO t;
  IF t.kind='resume_parse' THEN UPDATE public.resumes SET status='processing',version=version+1 WHERE id=t.target_id; END IF;
  RETURN NEXT t; RETURN;
 END LOOP;
END $$;
CREATE FUNCTION public.resume_task_heartbeat(p_task uuid,p_attempt integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE public.processing_tasks SET lease_until=now()+interval '60 seconds' WHERE id=p_task AND attempt_count=p_attempt AND state='processing' AND lease_until>now();
 RETURN FOUND;
END $$;
CREATE FUNCTION public.resume_task_finish(p_task uuid,p_attempt integer,p_outcome text,p_safe boolean,p_proposal jsonb,p_evidence jsonb,p_code text,p_days integer DEFAULT 30)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t public.processing_tasks;
BEGIN
 SELECT * INTO t FROM public.processing_tasks WHERE id=p_task AND attempt_count=p_attempt AND state='processing' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Never wait on a resume held by deletion while holding the task lock.
 PERFORM 1 FROM public.resumes WHERE id=t.target_id FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN false; END IF;
 IF t.kind='resume_cleanup' THEN
  IF p_outcome='success' THEN
   DELETE FROM public.resume_extractions WHERE resume_id=t.target_id;
   DELETE FROM public.resumes WHERE id=t.target_id AND deleted_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.applications WHERE resume_id=t.target_id);
  END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM public.resumes WHERE id=t.target_id AND deleted_at IS NOT NULL) THEN RETURN false; END IF;
  IF p_outcome IN ('success','manual') AND p_safe THEN
   INSERT INTO public.resume_extractions(resume_id,parser_version,proposed_profile,evidence,warnings,expires_at)
   VALUES(t.target_id,t.processing_version,p_proposal,p_evidence,jsonb_build_array(coalesce(p_code,'REVIEW_REQUIRED')),now()+make_interval(days=>greatest(1,least(p_days,365))))
   ON CONFLICT(resume_id,parser_version) DO NOTHING;
  END IF;
  UPDATE public.resumes SET status=CASE WHEN p_outcome='success' AND p_safe THEN 'needs_review'::public."ResumeStatus"
   WHEN p_outcome='manual' AND p_safe THEN 'manual_review'::public."ResumeStatus"
   WHEN p_outcome='retry' AND t.attempt_count<3 THEN 'uploaded'::public."ResumeStatus" ELSE 'failed'::public."ResumeStatus" END,
   safe_file=p_safe,safe_error_code=p_code,version=version+1 WHERE id=t.target_id;
 END IF;
 UPDATE public.processing_tasks SET state=CASE WHEN p_outcome IN ('success','manual') THEN 'succeeded'::public."TaskState"
 WHEN p_outcome='retry' AND t.attempt_count<3 THEN 'queued'::public."TaskState" ELSE 'failed'::public."TaskState" END,
 lease_until=NULL,safe_error_code=p_code,run_after=now()+CASE WHEN t.attempt_count=1 THEN interval '30 seconds' ELSE interval '120 seconds' END WHERE id=t.id;
 RETURN true;
END $$;
-- Expired drafts are not trusted profile data. Confirmed provenance remains in resumes.
CREATE FUNCTION public.resume_expire_drafts(p_failed_hours integer DEFAULT 24) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r public.resumes;
BEGIN
 DELETE FROM public.resume_extractions WHERE expires_at<now();
 FOR r IN SELECT * FROM public.resumes WHERE status='failed' AND deleted_at IS NULL
 AND created_at < now()-make_interval(hours=>greatest(1,least(p_failed_hours,168)))
 AND NOT EXISTS(SELECT 1 FROM public.applications WHERE resume_id=resumes.id)
 FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.resume_remove(r.id,r.candidate_id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.resume_upload(uuid,uuid,text,text,integer,text), public.resume_confirm(uuid,uuid,integer,jsonb,integer),public.resume_remove(uuid,uuid),public.resume_retry(uuid,uuid,integer),public.resume_task_claim(),public.resume_task_heartbeat(uuid,integer),public.resume_task_finish(uuid,integer,text,boolean,jsonb,jsonb,text,integer),public.resume_expire_drafts(integer) FROM PUBLIC;
COMMIT;
