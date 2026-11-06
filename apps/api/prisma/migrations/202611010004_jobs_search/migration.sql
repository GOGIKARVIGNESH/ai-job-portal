BEGIN;
ALTER TABLE jobs ADD COLUMN search_document tsvector NOT NULL DEFAULT ''::tsvector;
CREATE FUNCTION job_search_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.search_document := setweight(to_tsvector('simple',coalesce(NEW.title,'')), 'A') || setweight(to_tsvector('simple',coalesce((SELECT name FROM companies WHERE id=NEW.company_id),'')), 'B') || setweight(to_tsvector('simple',coalesce(NEW.description,'')), 'C');
 IF TG_OP='UPDATE' AND NEW.company_id<>OLD.company_id THEN RAISE EXCEPTION 'Job company is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER jobs_search_refresh BEFORE INSERT OR UPDATE OF title,description,company_id ON jobs FOR EACH ROW EXECUTE FUNCTION job_search_document();
CREATE FUNCTION company_job_search_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE jobs SET title=title WHERE company_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER company_jobs_search_refresh AFTER UPDATE OF name ON companies FOR EACH ROW WHEN(OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION company_job_search_refresh();
UPDATE jobs SET title=title;
CREATE INDEX jobs_search_document_idx ON jobs USING GIN(search_document) WHERE status='open';
CREATE INDEX jobs_open_location_idx ON jobs(lower(country),lower(city),published_at DESC,id) WHERE status='open';
ALTER TABLE jobs ADD CONSTRAINT jobs_write_bounds CHECK(length(description)<=12000 AND (role_category IS NULL OR length(role_category)<=80) AND min_experience_months<=1200 AND (max_experience_months IS NULL OR max_experience_months<=1200)) NOT VALID;
COMMIT;
