// Optional embedded PostgreSQL diagnostic. Does NOT replace the native integration suite.
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.M9_PGLITE_MODULE??'@electric-sql/pglite');
const {vector}=await import(process.env.M9_VECTOR_MODULE??'@electric-sql/pglite/vector');
const db=new PGlite({extensions:{vector}});
try{
 const root='apps/api/prisma/migrations';
 for(const name of (await readdir(root)).filter(n=>/^\d/.test(n)).sort()){await db.exec(await readFile(`${root}/${name}/migration.sql`,'utf8'));console.log('Applied '+name);}
 await db.exec("CREATE ROLE jp_worker; CREATE ROLE jp_api; GRANT USAGE ON SCHEMA public TO jp_worker,jp_api; GRANT SELECT ON candidate_embeddings,job_embeddings TO jp_worker,jp_api; GRANT EXECUTE ON FUNCTION public.semantic_enqueue(),public.semantic_task_claim(),public.semantic_task_input(uuid,integer),public.semantic_task_finish(uuid,integer,text,public.vector,text) TO jp_worker;");
 const id='11111111-1111-4111-8111-111111111111',recruiter='22222222-2222-4222-8222-222222222222',company='33333333-3333-4333-8333-333333333333',job='44444444-4444-4444-8444-444444444444',skill='55555555-5555-4555-8555-555555555555';
 await db.query("INSERT INTO users(id,email,email_normalized,display_name,password_hash,role) VALUES ($1,'candidate@test','candidate@test','Private name','x','candidate'),($2,'recruiter@test','recruiter@test','Recruiter','x','recruiter')",[id,recruiter]);
 await db.query("INSERT INTO candidate_profiles(user_id,summary,target_role,confirmed_at) VALUES($1,'Build web APIs','Backend developer',now())",[id]);
 await db.query("INSERT INTO companies(id,owner_user_id,name) VALUES($1,$2,'Team')",[company,recruiter]);
 await db.query("INSERT INTO skills(id,canonical_name,normalized_name,category) VALUES($1,'React','react','technical')",[skill]);
 await db.query("INSERT INTO candidate_skills(candidate_id,skill_id,source,confirmed_at) VALUES($1,$2,'manual',now())",[id,skill]);
 await db.query("INSERT INTO jobs(id,company_id,title,description,role_category,work_mode,job_type,status,published_at) VALUES($1,$2,'Web developer','Build web APIs','Backend','remote','full_time','open',now())",[job,company]);
 await db.query("INSERT INTO job_skills(job_id,skill_id,importance) VALUES($1,$2,'required')",[job,skill]);
 await db.exec('SET ROLE jp_worker');
 await db.query('SELECT semantic_enqueue()');await db.query('SELECT semantic_enqueue()');
 const first=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];
 const second=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];
 assert(first&&second&&first.id!==second.id);assert.equal((await db.query('SELECT * FROM semantic_task_claim()')).rows.length,0);
 const input=(await db.query('SELECT semantic_task_input($1,$2) AS value',[first.id,first.attempt_count])).rows[0].value;
 assert(input.includes('Build web APIs'));assert(!JSON.stringify(input).includes('candidate@test'));assert(!JSON.stringify(input).includes('Private name'));
 const vec=JSON.stringify([1,...Array(383).fill(0)]),hash='a'.repeat(64);
 const finish=async(t,v=vec,code=null)=>(await db.query('SELECT semantic_task_finish($1,$2,$3,$4::vector,$5) AS ok',[t.id,t.attempt_count,hash,v,code])).rows[0].ok;
 await assert.rejects(finish(first,'[1,0]'));
 assert(await finish(first));assert.equal(await finish(first),false);assert(await finish(second));
 await assert.rejects(db.query('SELECT * FROM users'));
 await db.exec('RESET ROLE');
 assert.equal((await db.query('SELECT 1-(c.embedding <=> j.embedding) AS similarity FROM candidate_embeddings c CROSS JOIN job_embeddings j')).rows[0].similarity,1);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM processing_tasks')).rows[0].n,2);
 await db.query('UPDATE candidate_profiles SET version=version+1 WHERE user_id=$1',[id]);
 await db.exec('SET ROLE jp_worker');await db.query('SELECT semantic_enqueue()');
 let task=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];
 assert.equal(task.source_version,2);await finish(task,null,'INFERENCE_FAILED');
 await db.exec('RESET ROLE');await db.query("UPDATE processing_tasks SET run_after='2000-01-01' WHERE id=$1",[task.id]);
 await db.exec('SET ROLE jp_worker');task=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];assert.equal(task.attempt_count,2);
 await db.exec('RESET ROLE');await db.query("UPDATE processing_tasks SET lease_until='2000-01-01' WHERE id=$1",[task.id]);await db.exec('SET ROLE jp_worker');
 assert.equal(await finish(task),false);const recovered=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];assert.equal(recovered.attempt_count,3);assert.equal(await finish(task),false);assert(await finish(recovered));
 await db.exec('RESET ROLE');await db.query('UPDATE jobs SET version=version+1 WHERE id=$1',[job]);await db.exec('SET ROLE jp_worker');await db.query('SELECT semantic_enqueue()');task=(await db.query('SELECT * FROM semantic_task_claim()')).rows[0];
 await db.exec('RESET ROLE');await db.query('UPDATE jobs SET version=version+1 WHERE id=$1',[job]);await db.exec('SET ROLE jp_worker');assert.equal(await finish(task),false);
 await db.exec('RESET ROLE');await db.exec('SET ROLE jp_api');await assert.rejects(db.query('SELECT semantic_enqueue()'));await assert.rejects(db.query('DELETE FROM job_embeddings'));
 await db.exec('RESET ROLE');
 console.log(JSON.stringify({scope:'Embedded PostgreSQL WASM diagnostic; not native PostgreSQL or Docker',extension:(await db.query("SELECT extversion FROM pg_extension WHERE extname='vector'")).rows[0],checks:'full migration chain, deduplication, claims, confirmed input, privacy, vector dimensions/unit norm, cosine, idempotency, retry, stale lease fencing, source-version fencing, role grants',passed:true},null,2));
}finally{await db.close();}
