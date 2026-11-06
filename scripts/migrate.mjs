// Owner credentials are used only by this one-shot release task.
import { spawnSync } from 'node:child_process';
import pg from 'pg';
const url=process.env.MIGRATION_DATABASE_URL;
if(!url)throw new Error('MIGRATION_DATABASE_URL is required');
const result=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy','--schema','apps/api/prisma/schema.prisma'],{stdio:'inherit',env:{...process.env,DATABASE_URL:url}});
if(result.status!==0)process.exit(result.status??1);
const client=new pg.Client({connectionString:url});
await client.connect();
try {
 await client.query('BEGIN');
 for(const [role,key] of [['jp_api','API_DB_PASSWORD'],['jp_worker','WORKER_DB_PASSWORD']]){
  const password=process.env[key];
  if(!password || !/^[a-f0-9]{48,128}$/.test(password))throw new Error(`${key} must contain 48–128 hex characters`);
  // Role names are constants; passwords are strictly hex-validated before DDL.
  if(!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)await client.query(`CREATE ROLE ${role} LOGIN`);
  await client.query(`ALTER ROLE ${role} PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`);
 }
 await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
 await client.query('GRANT USAGE ON SCHEMA public TO jp_api, jp_worker');
 await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, auth_rate_limits TO jp_api');
 await client.query('GRANT SELECT ON companies, jobs, applications, resumes TO jp_api');
 await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON candidate_profiles, candidate_education, candidate_experience, candidate_projects, candidate_certifications, candidate_skills TO jp_api');
 await client.query('GRANT SELECT, INSERT, UPDATE ON companies, recruiter_profiles TO jp_api');
 await client.query('GRANT SELECT, INSERT, UPDATE ON jobs TO jp_api');
 await client.query('GRANT SELECT, INSERT, DELETE ON job_skills TO jp_api');
 await client.query('GRANT SELECT, INSERT, DELETE ON saved_jobs TO jp_api');
 await client.query('GRANT INSERT, UPDATE ON applications TO jp_api');
 await client.query('GRANT SELECT, INSERT ON application_status_events TO jp_api');
 await client.query('GRANT SELECT ON skills, skill_aliases TO jp_api');
 await client.query('GRANT EXECUTE ON FUNCTION public.lock_application_resume(uuid,uuid) TO jp_api');
 await client.query('GRANT SELECT ON resume_extractions, processing_tasks TO jp_api');
 await client.query('GRANT SELECT ON resumes, skills, skill_aliases TO jp_worker');
 await client.query('GRANT EXECUTE ON FUNCTION public.resume_upload(uuid,uuid,text,text,integer,text), public.resume_confirm(uuid,uuid,integer,jsonb,integer), public.resume_remove(uuid,uuid), public.resume_retry(uuid,uuid,integer) TO jp_api');
 await client.query('GRANT EXECUTE ON FUNCTION public.resume_task_claim(), public.resume_task_heartbeat(uuid,integer), public.resume_task_finish(uuid,integer,text,boolean,jsonb,jsonb,text,integer), public.resume_expire_drafts(integer) TO jp_worker');
 await client.query('GRANT SELECT ON candidate_embeddings, job_embeddings TO jp_api, jp_worker');
 await client.query('GRANT EXECUTE ON FUNCTION public.semantic_enqueue(),public.semantic_task_claim(),public.semantic_task_input(uuid,integer),public.semantic_task_finish(uuid,integer,text,public.vector,text) TO jp_worker');
 await client.query('GRANT EXECUTE ON FUNCTION public.account_token_issue(uuid,text,text),public.account_token_consume(text,text,text) TO jp_api');
 await client.query('COMMIT');
 console.log('Migrations and restricted runtime roles configured.');
} catch{await client.query('ROLLBACK');console.error('Database provisioning failed; check owner access and environment fields.');process.exitCode=1;}
finally {await client.end();}
