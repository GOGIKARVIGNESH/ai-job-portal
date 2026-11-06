BEGIN;
-- Preserve existing history; assign a deterministic order before adding uniqueness.
ALTER TABLE application_status_events ADD COLUMN sequence integer;
ALTER TABLE application_status_events DISABLE TRIGGER status_history_immutable;
WITH ordered AS (SELECT id,row_number() OVER(PARTITION BY application_id ORDER BY created_at,id) AS n FROM application_status_events)
UPDATE application_status_events e SET sequence=ordered.n FROM ordered WHERE e.id=ordered.id;
ALTER TABLE application_status_events ENABLE TRIGGER status_history_immutable;
ALTER TABLE application_status_events ALTER COLUMN sequence SET DEFAULT 1;
ALTER TABLE application_status_events ALTER COLUMN sequence SET NOT NULL;
ALTER TABLE application_status_events ADD CONSTRAINT application_history_sequence_positive CHECK(sequence>0);
CREATE UNIQUE INDEX application_status_events_application_id_sequence_key ON application_status_events(application_id,sequence);
CREATE INDEX saved_jobs_candidate_created_job_idx ON saved_jobs(candidate_id,created_at DESC,job_id DESC);
-- Existing M3 snapshot and history immutability guards remain in force.
CREATE FUNCTION application_state_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND (
  NEW.version<>OLD.version+1 OR NOT (
   (OLD.status='submitted' AND NEW.status IN ('reviewing','rejected','withdrawn')) OR
   (OLD.status='reviewing' AND NEW.status IN ('shortlisted','rejected','withdrawn')) OR
   (OLD.status='shortlisted' AND NEW.status IN ('interviewing','rejected','withdrawn')) OR
   (OLD.status='interviewing' AND NEW.status IN ('offered','rejected','withdrawn')) OR
   (OLD.status='offered' AND NEW.status IN ('hired','rejected','withdrawn'))
  )) THEN RAISE EXCEPTION 'Invalid application transition or version' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER applications_state_guard BEFORE UPDATE ON applications FOR EACH ROW EXECUTE FUNCTION application_state_guard();
COMMIT;
