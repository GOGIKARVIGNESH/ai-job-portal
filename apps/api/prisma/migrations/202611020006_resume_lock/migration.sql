BEGIN;
-- SELECT FOR SHARE needs UPDATE privilege. Expose only this read/lock operation,
-- keeping all direct resume writes forbidden to the API role.
CREATE FUNCTION public.lock_application_resume(p_resume_id uuid, p_candidate_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE locked_id uuid;
BEGIN
 SELECT r.id INTO locked_id FROM public.resumes AS r
 WHERE r.id=p_resume_id AND r.candidate_id=p_candidate_id
   AND r.status='ready' AND r.deleted_at IS NULL
 FOR SHARE;
 RETURN locked_id IS NOT NULL;
END
$$;
REVOKE ALL ON FUNCTION public.lock_application_resume(uuid,uuid) FROM PUBLIC;
COMMIT;
