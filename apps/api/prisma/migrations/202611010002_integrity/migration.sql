BEGIN;

-- Constraints Prisma does not express. No product endpoints are implemented here.
ALTER TABLE users ADD CONSTRAINT users_email_normalized CHECK (email_normalized = lower(btrim(email)) AND email_normalized <> '');
ALTER TABLE users ADD CONSTRAINT users_display_name_nonempty CHECK (length(btrim(display_name)) BETWEEN 1 AND 100);
ALTER TABLE sessions ADD CONSTRAINT sessions_deadlines CHECK (idle_expires_at <= absolute_expires_at AND created_at < absolute_expires_at);
ALTER TABLE sessions ADD CONSTRAINT sessions_tokens CHECK (id ~ '^[a-f0-9]{64}$' AND csrf_token ~ '^[a-f0-9]{64}$');
ALTER TABLE auth_tokens ADD CONSTRAINT auth_token_purpose CHECK (purpose IN ('email_verification','password_reset'));
ALTER TABLE auth_rate_limits ADD CONSTRAINT rate_count_positive CHECK (count > 0);
ALTER TABLE candidate_profiles ADD CONSTRAINT candidate_version_positive CHECK (version > 0);
ALTER TABLE companies ADD CONSTRAINT company_version_positive CHECK (version > 0);
ALTER TABLE candidate_education ADD CONSTRAINT education_dates CHECK ((end_date IS NULL OR start_date IS NULL OR end_date >= start_date) AND NOT (ongoing AND end_date IS NOT NULL));
ALTER TABLE candidate_experience ADD CONSTRAINT experience_dates CHECK ((end_date IS NULL OR start_date IS NULL OR end_date >= start_date) AND NOT (ongoing AND end_date IS NOT NULL));
ALTER TABLE candidate_experience ADD CONSTRAINT experience_kind CHECK (kind IN ('employment','internship'));
ALTER TABLE candidate_skills ADD CONSTRAINT candidate_skill_source CHECK (source IN ('manual','resume'));
ALTER TABLE jobs ADD CONSTRAINT job_experience_range CHECK (min_experience_months >= 0 AND (max_experience_months IS NULL OR max_experience_months >= min_experience_months));
ALTER TABLE jobs ADD CONSTRAINT job_salary CHECK (
 (salary_min IS NULL AND salary_max IS NULL AND currency IS NULL AND salary_period IS NULL)
 OR (salary_min IS NOT NULL AND salary_max IS NOT NULL AND salary_min >= 0 AND salary_max >= salary_min AND currency IS NOT NULL AND salary_period IS NOT NULL AND currency ~ '^[A-Z]{3}$' AND salary_period IN ('hour','month','year')));
ALTER TABLE jobs ADD CONSTRAINT job_work_mode CHECK (work_mode IS NULL OR work_mode IN ('remote','hybrid','onsite'));
ALTER TABLE jobs ADD CONSTRAINT job_type_valid CHECK (job_type IS NULL OR job_type IN ('internship','full_time','part_time','contract'));
ALTER TABLE jobs ADD CONSTRAINT job_version_positive CHECK (version > 0);
ALTER TABLE resumes ADD CONSTRAINT resume_size CHECK (byte_size BETWEEN 1 AND 5242880);
ALTER TABLE resumes ADD CONSTRAINT resume_sha CHECK (sha256 ~ '^[a-f0-9]{64}$');
ALTER TABLE resumes ADD CONSTRAINT resume_media CHECK (media_type IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
ALTER TABLE applications ADD CONSTRAINT application_version_positive CHECK (version > 0);
ALTER TABLE applications ADD CONSTRAINT application_snapshots_objects CHECK (jsonb_typeof(submitted_profile)='object' AND jsonb_typeof(submitted_job)='object');
ALTER TABLE processing_tasks ADD CONSTRAINT task_counters CHECK (source_version > 0 AND attempt_count >= 0);
CREATE INDEX jobs_open_published_idx ON jobs (published_at DESC, id) WHERE status='open';

CREATE FUNCTION enforce_user_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.role <> OLD.role THEN
   RAISE EXCEPTION 'Account roles are immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER users_immutable_role BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION enforce_user_role();

CREATE FUNCTION enforce_profile_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE subject uuid; expected text; actual text;
BEGIN
 IF TG_TABLE_NAME='companies' THEN subject=NEW.owner_user_id; expected='recruiter';
 ELSIF TG_TABLE_NAME='recruiter_profiles' THEN subject=NEW.user_id; expected='recruiter';
 ELSE subject=NEW.user_id; expected='candidate'; END IF;
 SELECT role::text INTO actual FROM users WHERE id=subject;
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Account role does not match resource' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER candidate_role BEFORE INSERT OR UPDATE ON candidate_profiles FOR EACH ROW EXECUTE FUNCTION enforce_profile_role();
CREATE TRIGGER recruiter_role BEFORE INSERT OR UPDATE ON recruiter_profiles FOR EACH ROW EXECUTE FUNCTION enforce_profile_role();
CREATE TRIGGER company_role BEFORE INSERT OR UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION enforce_profile_role();

CREATE FUNCTION preserve_application_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.candidate_id IS DISTINCT FROM OLD.candidate_id OR NEW.job_id IS DISTINCT FROM OLD.job_id
 OR NEW.resume_id IS DISTINCT FROM OLD.resume_id OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
 OR NEW.submitted_profile IS DISTINCT FROM OLD.submitted_profile OR NEW.submitted_job IS DISTINCT FROM OLD.submitted_job
 THEN RAISE EXCEPTION 'Submitted application evidence is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER application_snapshot_immutable BEFORE UPDATE ON applications FOR EACH ROW EXECUTE FUNCTION preserve_application_snapshot();
CREATE FUNCTION protect_status_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Status history is append only' USING ERRCODE='23514'; END $$;
CREATE TRIGGER status_history_immutable BEFORE UPDATE OR DELETE ON application_status_events FOR EACH ROW EXECUTE FUNCTION protect_status_history();

COMMIT;
