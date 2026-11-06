-- M9: additive queue lifecycle. Existing resume functions and immutable applications are untouched.
-- Model + input recipe are one processing revision; changing either requires an explicit release.
CREATE FUNCTION public.semantic_revision() RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT 'minilm-1110a243-sections-v1'::text
$$;
CREATE INDEX semantic_tasks_target ON public.processing_tasks(kind,target_id,source_version,processing_version)
 WHERE kind IN ('candidate_embedding','job_embedding');
CREATE FUNCTION public.semantic_enqueue() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 INSERT INTO public.processing_tasks(kind,target_id,source_version,processing_version,dedupe_key)
 SELECT 'candidate_embedding',p.user_id,p.version,public.semantic_revision(),'candidate_embedding:'||p.user_id||':'||p.version||':'||public.semantic_revision()
 FROM public.candidate_profiles p WHERE p.confirmed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM public.processing_tasks t WHERE t.kind='candidate_embedding' AND t.target_id=p.user_id AND t.source_version=p.version AND t.processing_version=public.semantic_revision())
 ORDER BY p.user_id LIMIT 200 ON CONFLICT(dedupe_key) DO NOTHING;
 INSERT INTO public.processing_tasks(kind,target_id,source_version,processing_version,dedupe_key)
 SELECT 'job_embedding',j.id,j.version,public.semantic_revision(),'job_embedding:'||j.id||':'||j.version||':'||public.semantic_revision()
 FROM public.jobs j WHERE j.status='open' AND j.published_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM public.processing_tasks t WHERE t.kind='job_embedding' AND t.target_id=j.id AND t.source_version=j.version AND t.processing_version=public.semantic_revision())
 ORDER BY j.id LIMIT 200 ON CONFLICT(dedupe_key) DO NOTHING;
END $$;
CREATE FUNCTION public.semantic_task_claim() RETURNS SETOF public.processing_tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t public.processing_tasks;
BEGIN
 FOR t IN SELECT * FROM public.processing_tasks WHERE kind IN ('candidate_embedding','job_embedding')
 AND ((state='queued' AND run_after<=now()) OR (state='processing' AND lease_until<now()))
 ORDER BY run_after,id LIMIT 50 FOR UPDATE SKIP LOCKED LOOP
  IF t.attempt_count>=3 OR t.processing_version<>public.semantic_revision() THEN
   UPDATE public.processing_tasks SET state='failed',lease_until=NULL,safe_error_code='ATTEMPTS_OR_MODEL_EXPIRED' WHERE id=t.id; CONTINUE;
  END IF;
  IF (t.kind='candidate_embedding' AND NOT EXISTS(SELECT 1 FROM public.candidate_profiles WHERE user_id=t.target_id AND version=t.source_version AND confirmed_at IS NOT NULL))
  OR (t.kind='job_embedding' AND NOT EXISTS(SELECT 1 FROM public.jobs WHERE id=t.target_id AND version=t.source_version AND status='open')) THEN
   UPDATE public.processing_tasks SET state='failed',lease_until=NULL,safe_error_code='SOURCE_CHANGED' WHERE id=t.id; CONTINUE;
  END IF;
  UPDATE public.processing_tasks SET state='processing',attempt_count=attempt_count+1,lease_until=now()+interval '120 seconds',safe_error_code=NULL WHERE id=t.id RETURNING * INTO t;
  RETURN NEXT t; RETURN;
 END LOOP;
END $$;
-- Only confirmed profile fields; never users, contacts, institutions, resume drafts, applications.
CREATE FUNCTION public.semantic_task_input(p_task uuid,p_attempt integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t public.processing_tasks; result jsonb;
BEGIN
 SELECT * INTO t FROM public.processing_tasks WHERE id=p_task AND attempt_count=p_attempt AND state='processing' AND lease_until>now() AND processing_version=public.semantic_revision();
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF t.kind='candidate_embedding' THEN
  SELECT jsonb_build_array(p.target_role,p.summary,
   (SELECT string_agg(s.canonical_name,', ' ORDER BY s.normalized_name) FROM public.candidate_skills c JOIN public.skills s ON s.id=c.skill_id WHERE c.candidate_id=p.user_id AND c.confirmed_at IS NOT NULL),
   (SELECT string_agg(e.title||': '||e.description,E'\n' ORDER BY e.position,e.id) FROM public.candidate_experience e WHERE e.candidate_id=p.user_id),
   (SELECT string_agg(e.title||': '||e.description,E'\n' ORDER BY e.position,e.id) FROM public.candidate_projects e WHERE e.candidate_id=p.user_id)) INTO result
  FROM public.candidate_profiles p WHERE p.user_id=t.target_id AND p.version=t.source_version AND p.confirmed_at IS NOT NULL;
 ELSIF t.kind='job_embedding' THEN
  SELECT jsonb_build_array(j.title,j.role_category,j.description,
   (SELECT string_agg(s.canonical_name,', ' ORDER BY s.normalized_name) FROM public.job_skills k JOIN public.skills s ON s.id=k.skill_id WHERE k.job_id=j.id AND k.importance='required'),
   (SELECT string_agg(s.canonical_name,', ' ORDER BY s.normalized_name) FROM public.job_skills k JOIN public.skills s ON s.id=k.skill_id WHERE k.job_id=j.id AND k.importance='preferred')) INTO result
  FROM public.jobs j WHERE j.id=t.target_id AND j.version=t.source_version AND j.status='open';
 END IF;
 RETURN result;
END $$;
CREATE FUNCTION public.semantic_task_finish(p_task uuid,p_attempt integer,p_hash text,p_vector public.vector,p_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t public.processing_tasks; source_ok boolean;
BEGIN
 SELECT * INTO t FROM public.processing_tasks WHERE id=p_task AND attempt_count=p_attempt AND kind IN ('candidate_embedding','job_embedding') AND state='processing' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF t.kind='candidate_embedding' THEN
  PERFORM 1 FROM public.candidate_profiles WHERE user_id=t.target_id AND version=t.source_version AND confirmed_at IS NOT NULL FOR SHARE;
 ELSE
  PERFORM 1 FROM public.jobs WHERE id=t.target_id AND version=t.source_version AND status='open' FOR SHARE;
 END IF;
 source_ok:=FOUND AND t.processing_version=public.semantic_revision();
 IF NOT source_ok THEN
  UPDATE public.processing_tasks SET state='failed',lease_until=NULL,safe_error_code='SOURCE_CHANGED' WHERE id=t.id; RETURN false;
 END IF;
 IF p_code IS NULL THEN
  IF p_hash !~ '^[a-f0-9]{64}$' OR p_vector IS NULL OR public.vector_dims(p_vector)<>384 OR abs(public.vector_norm(p_vector)-1)>0.001 THEN RAISE EXCEPTION 'INVALID_EMBEDDING'; END IF;
  IF t.kind='candidate_embedding' THEN
   INSERT INTO public.candidate_embeddings(candidate_id,source_version,model_revision,input_hash,embedding)
    VALUES(t.target_id,t.source_version,t.processing_version,p_hash,p_vector)
    ON CONFLICT(candidate_id) DO UPDATE SET source_version=EXCLUDED.source_version,model_revision=EXCLUDED.model_revision,input_hash=EXCLUDED.input_hash,embedding=EXCLUDED.embedding,created_at=now();
  ELSE
   INSERT INTO public.job_embeddings(job_id,source_version,model_revision,input_hash,embedding)
    VALUES(t.target_id,t.source_version,t.processing_version,p_hash,p_vector)
    ON CONFLICT(job_id) DO UPDATE SET source_version=EXCLUDED.source_version,model_revision=EXCLUDED.model_revision,input_hash=EXCLUDED.input_hash,embedding=EXCLUDED.embedding,created_at=now();
  END IF;
 ELSE
  IF p_code NOT IN ('EMPTY_INPUT','MODEL_UNAVAILABLE','INFERENCE_FAILED','INFERENCE_TIMEOUT') THEN RAISE EXCEPTION 'INVALID_ERROR_CODE'; END IF;
 END IF;
 UPDATE public.processing_tasks SET state=CASE WHEN p_code IS NULL THEN 'succeeded'::public."TaskState" WHEN p_code='EMPTY_INPUT' OR attempt_count>=3 THEN 'failed'::public."TaskState" ELSE 'queued'::public."TaskState" END,
 lease_until=NULL,safe_error_code=p_code,run_after=now()+interval '30 seconds'*t.attempt_count WHERE id=t.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.semantic_enqueue(),public.semantic_task_claim(),public.semantic_task_input(uuid,integer),public.semantic_task_finish(uuid,integer,text,public.vector,text) FROM PUBLIC;
