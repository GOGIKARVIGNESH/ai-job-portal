BEGIN;
-- Additive upgrade: retain all existing rows and account/session data.
ALTER TABLE candidate_education ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK(position >= 0);
ALTER TABLE candidate_experience ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK(position >= 0);
ALTER TABLE candidate_projects ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK(position >= 0);
ALTER TABLE candidate_certifications ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK(position >= 0);
CREATE INDEX candidate_education_candidate_id_position_id_idx ON candidate_education(candidate_id,position,id);
CREATE INDEX candidate_experience_candidate_id_position_id_idx ON candidate_experience(candidate_id,position,id);
CREATE INDEX candidate_projects_candidate_id_position_id_idx ON candidate_projects(candidate_id,position,id);
CREATE INDEX candidate_certifications_candidate_id_position_id_idx ON candidate_certifications(candidate_id,position,id);
-- NOT VALID preserves any legacy rows; every new/updated row must satisfy the checks.
ALTER TABLE candidate_profiles ADD CONSTRAINT profile_summary_length CHECK(length(summary)<=3000) NOT VALID;
ALTER TABLE candidate_profiles ADD CONSTRAINT profile_preferences_valid CHECK(
 (remote_preference IS NULL OR remote_preference IN ('remote','hybrid','onsite'))
 AND preferred_job_types <@ ARRAY['internship','full_time','part_time','contract']::text[]
 AND cardinality(preferred_job_types)<=4 AND cardinality(preferred_role_categories)<=10
) NOT VALID;
ALTER TABLE companies ADD CONSTRAINT company_name_length CHECK(length(btrim(name)) BETWEEN 1 AND 200) NOT VALID;
ALTER TABLE companies ADD CONSTRAINT company_description_length CHECK(length(description)<=5000) NOT VALID;
-- Ownership must never be transferable through an ordinary company edit.
CREATE FUNCTION preserve_company_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
  RAISE EXCEPTION 'Company owner is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER company_owner_immutable BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION preserve_company_owner();
COMMIT;
