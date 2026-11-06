import {semanticRevision} from '../src/matching/hybrid.js';
import {prismaMatchingStore} from '../src/matching/store.js';
import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {PrismaClient} from '@prisma/client';
import pg from 'pg';
import request from 'supertest';
import pino from 'pino';
import {jobWriteSchema,emptyProfile,toProfileWrite} from '@job-portal/contracts';
import {createApp} from '../src/app.js';
import {prismaAuthStore} from '../src/auth/prisma-store.js';
import {prismaProfileStore} from '../src/profiles/prisma-store.js';
import {prismaJobStore} from '../src/jobs/prisma-store.js';
import {newSession} from '../src/auth/security.js';

const database='jp_test_'+randomBytes(8).toString('hex');
const ownerUrl=new URL(process.env.MIGRATION_DATABASE_URL!);
const control=new pg.Client({connectionString:ownerUrl.toString(),connectionTimeoutMillis:5000});
let connected=false;
const testUrl=new URL(ownerUrl);testUrl.pathname='/'+database;
const runtimeUrl=new URL(testUrl);runtimeUrl.username='jp_api';runtimeUrl.password=process.env.API_DB_PASSWORD!;
const admin=new PrismaClient({datasources:{db:{url:testUrl.toString()}}});
const db=new PrismaClient({datasources:{db:{url:runtimeUrl.toString()}}});
const config={origin:'http://localhost:3000',secureCookie:false,rateSecret:randomBytes(32).toString('hex')};
const makeApp=()=>createApp({logger:pino({level:'silent'}),probe:async()=>{await db.user.count();},auth:{store:prismaAuthStore(db),config},matching:prismaMatchingStore(db),profiles:prismaProfileStore(db),jobs:prismaJobStore(db,config.rateSecret)});
function command(args:string[]){const result=spawnSync(process.execPath,args,{env:{...process.env,DATABASE_URL:testUrl.toString(),MIGRATION_DATABASE_URL:testUrl.toString()},encoding:'utf8'});if(result.status!==0)throw new Error('Isolated database command failed: '+result.stderr.replaceAll(testUrl.toString(),'[database]'));}
beforeAll(async()=>{await control.connect();connected=true;await control.query(`CREATE DATABASE ${database}`);command(['scripts/migrate.mjs']);command(['scripts/migrate.mjs']);},60000);
afterAll(async()=>{await worker.$disconnect();await Promise.all([admin.$disconnect(),db.$disconnect()]);if(connected){await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);await control.end();}});
beforeEach(async()=>{await admin.$executeRawUnsafe('TRUNCATE users, skills, auth_rate_limits, processing_tasks CASCADE');});
async function actor(role:'candidate'|'recruiter'){
 const email=randomUUID()+'@example.test';const user=await admin.user.create({data:{email,emailNormalized:email,displayName:role,passwordHash:'not-used-in-profile-tests',role}});
 const session=newSession(user.id,new Date());await admin.session.create({data:session.session});return {user,cookie:'jp.sid='+session.raw,csrf:session.session.csrfToken};
}
type Actor=Awaited<ReturnType<typeof actor>>;

async function setup(){
 const candidate=await actor('candidate'),other=await actor('candidate'),recruiter=await actor('recruiter');
 const skill=await admin.skill.create({data:{canonicalName:'React',normalizedName:'react',category:'technical'}});
 const gap=await admin.skill.create({data:{canonicalName:'Docker',normalizedName:'docker',category:'technical'}});
 await admin.company.create({data:{ownerUserId:recruiter.user.id,name:'Public team'}});
 await prismaProfileStore(db).saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Candidate')),skillIds:[skill.id],targetRole:'Frontend engineer',remotePreference:'remote'});
 const store=prismaJobStore(db,config.rateSecret);
 const draft=await store.create(recruiter.user.id,jobWriteSchema.parse({title:'React engineer',description:'Build interfaces',roleCategory:'Frontend',workMode:'remote',jobType:'full_time',requiredSkillIds:[skill.id],preferredSkillIds:[gap.id]}));
 const job=await store.status(recruiter.user.id,draft.id,{expectedVersion:1,status:'open'});
 return {candidate,other,recruiter,skill,gap,job,store};
}
const get=(a:Actor,query:Record<string,string>={})=>request(makeApp()).get('/api/v1/recommendations/me').query(query).set('Cookie',a.cookie);

const workerUrl=new URL(testUrl);workerUrl.username='jp_worker';workerUrl.password=process.env.WORKER_DB_PASSWORD!;
const worker=new PrismaClient({datasources:{db:{url:workerUrl.toString()}}});
type Task={id:string;kind:string;target_id:string;source_version:number;attempt_count:number};
const vector=JSON.stringify([1,...Array<number>(383).fill(0)]);
async function enqueue(){await worker.$queryRaw`SELECT public.semantic_enqueue()::text`;}
async function claim(){return (await worker.$queryRaw<Task[]>`SELECT * FROM public.semantic_task_claim()`)[0];}
async function finish(t:Task,code:string|null=null){return worker.$queryRaw<{ok:boolean}[]>`SELECT public.semantic_task_finish(${t.id}::uuid,${t.attempt_count}::integer,${'a'.repeat(64)},${code?null:vector}::vector,${code}) AS ok`;}
async function complete(){await enqueue();let t;while((t=await claim()))await finish(t);}
describe('M9 native PostgreSQL semantic lifecycle',()=>{
 it('enqueues durable tasks once per version',async()=>{await setup();await enqueue();await enqueue();expect(await admin.processingTask.count({where:{processingVersion:semanticRevision}})).toBe(2);});
 it('claims distinct tasks concurrently',async()=>{await setup();await enqueue();const tasks=(await Promise.all([claim(),claim(),claim()])).filter(Boolean);expect(tasks).toHaveLength(2);expect(new Set(tasks.map(t=>t!.id)).size).toBe(2);});
 it('persists unit vectors and computes cosine in PostgreSQL',async()=>{const {candidate}=await setup();await complete();const result=await get(candidate);expect(result.status).toBe(200);expect(result.body.meta.mode).toBe('hybrid');expect(result.body.data[0].match.semantic.score).toBeCloseTo(1);expect(JSON.stringify(result.body)).not.toMatch(/embedding|inputHash/);});
 it('does not expose vector writes to API',async()=>{await setup();await expect(db.$queryRaw`SELECT public.semantic_enqueue()`).rejects.toThrow();await expect(db.$executeRawUnsafe('DELETE FROM job_embeddings')).rejects.toThrow();});
 it('restricts worker access to confirmed sections',async()=>{const {candidate}=await setup();await enqueue();const tasks=[await claim(),await claim()];const task=tasks.find(t=>t?.kind==='candidate_embedding')!;const input=await worker.$queryRaw<{value:string[]}[]>`SELECT public.semantic_task_input(${task.id}::uuid,${task.attempt_count}::integer) AS value`;expect(JSON.stringify(input)).toContain('Frontend engineer');expect(JSON.stringify(input)).not.toContain(candidate.user.email);await expect(worker.user.findMany()).rejects.toThrow();});
 it('rejects expired attempt completion',async()=>{await setup();await enqueue();const t=(await claim())!;await admin.processingTask.update({where:{id:t.id},data:{leaseUntil:new Date(0)}});expect((await finish(t))[0]!.ok).toBe(false);});
 it('recovers expired lease with new attempt token',async()=>{await setup();await enqueue();const t=(await claim())!;await admin.processingTask.update({where:{id:t.id},data:{leaseUntil:new Date(0),runAfter:new Date(0)}});const newer=(await claim())!;expect(newer.id).toBe(t.id);expect(newer.attempt_count).toBe(2);expect((await finish(t))[0]!.ok).toBe(false);expect((await finish(newer))[0]!.ok).toBe(true);});
 it('rejects stale profile completion',async()=>{const {candidate}=await setup();await enqueue();const tasks=[await claim(),await claim()];const t=tasks.find(t=>t?.kind==='candidate_embedding')!;await prismaProfileStore(db).saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Changed')),expectedVersion:1});expect((await finish(t))[0]!.ok).toBe(false);});
 it('falls back after a job revision',async()=>{const {candidate,recruiter,job,store}=await setup();await complete();await store.edit(recruiter.user.id,job.id,{expectedVersion:2,title:'New title'});const result=await get(candidate);expect(result.body.data[0].match.semantic.status).toBe('stale');expect(result.body.meta.mode).toBe('structured_only');});
 it('falls back after model revision mismatch',async()=>{const {candidate}=await setup();await complete();await admin.$executeRawUnsafe("UPDATE job_embeddings SET model_revision='old-model'");expect((await get(candidate)).body.data[0].match.semantic.status).toBe('stale');});
 it('bounds retry attempts and persists failure',async()=>{await setup();await enqueue();let t=(await claim())!;for(let attempt=1;attempt<=3;attempt++){expect(t.attempt_count).toBe(attempt);await finish(t,'INFERENCE_FAILED');if(attempt<3){await admin.processingTask.update({where:{id:t.id},data:{runAfter:new Date(0)}});t=(await claim())!;}}expect((await admin.processingTask.findUniqueOrThrow({where:{id:t.id}})).state).toBe('failed');});
 it('allows retry then successful commit without duplicate vectors',async()=>{await setup();await enqueue();let t=(await claim())!;await finish(t,'INFERENCE_FAILED');await admin.processingTask.update({where:{id:t.id},data:{runAfter:new Date(0)}});t=(await claim())!;expect((await finish(t))[0]!.ok).toBe(true);expect((await finish(t))[0]!.ok).toBe(false);});
 it('terminal empty input is not retried',async()=>{await setup();await enqueue();const t=(await claim())!;await finish(t,'EMPTY_INPUT');expect((await admin.processingTask.findUniqueOrThrow({where:{id:t.id}})).state).toBe('failed');});
 it('rejects wrong dimensions and zero vectors',async()=>{await setup();await enqueue();const t=(await claim())!;for(const v of ['[1,0]',JSON.stringify(Array(384).fill(0))])await expect(worker.$queryRaw`SELECT public.semantic_task_finish(${t.id}::uuid,${t.attempt_count}::integer,${'a'.repeat(64)},${v}::vector,NULL)`).rejects.toThrow();});
 it('does not mix ready and missing vector scores',async()=>{const {candidate}=await setup();await enqueue();const t=(await claim())!;await finish(t);expect((await get(candidate)).body.meta.mode).toBe('structured_only');});
 it('excludes closed jobs despite existing embeddings',async()=>{const {candidate,recruiter,job,store}=await setup();await complete();await store.status(recruiter.user.id,job.id,{expectedVersion:2,status:'closed'});expect((await get(candidate)).body.data).toEqual([]);});
 it('processes actual pinned-model embeddings with the Python worker',async()=>{const {candidate}=await setup();for(let n=0;n<2;n++){const result=spawnSync(process.platform==='win32'?'py':'uv',[...(process.platform==='win32'?['-m','uv']:[]),'run','python','-m','job_portal_worker','--embedding-once'],{cwd:'services/ai-worker',env:{...process.env,DATABASE_URL:workerUrl.toString()},encoding:'utf8',timeout:110000});expect(result.status,result.stderr.replaceAll(workerUrl.toString(),'[database]')).toBe(0);}const result=await get(candidate);expect(result.body.meta.mode).toBe('hybrid');expect(result.body.data[0].match.semantic.score).toBeGreaterThan(0);},240000);
 it('retains recruiter denial when embeddings are present',async()=>{const {recruiter}=await setup();await complete();expect((await get(recruiter)).status).toBe(403);});
 it('isolates recommendations by session identity',async()=>{const {other}=await setup();await complete();expect((await get(other)).body.meta.mode).toBe('insufficient_profile');});
 it('recalculates removal immediately and fences old embeddings until the new confirmed version is ready',async()=>{
  const {candidate,skill,gap}=await setup();await complete();
  const before=await get(candidate);expect(before.body.meta.mode).toBe('hybrid');
  expect(before.body.data[0].match.supportedRequiredSkills.map((s:{id:string})=>s.id)).toEqual([skill.id]);
  const profiles=prismaProfileStore(db);
  await profiles.saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Candidate')),expectedVersion:1,skillIds:[gap.id],summary:'React remains in free text; this is not confirmed catalog evidence',targetRole:'Frontend engineer',remotePreference:'remote'});
  const changed=await get(candidate);expect(changed.body.meta.mode).toBe('structured_only');
  expect(changed.body.data[0].match.supportedRequiredSkills).toEqual([]);
  expect(changed.body.data[0].match.notEvidencedRequiredSkills.map((s:{id:string})=>s.id)).toEqual([skill.id]);
  expect(changed.body.data[0].match.baselineScore).toBeLessThan(before.body.data[0].match.baselineScore);
  await complete();const refreshed=await get(candidate);expect(refreshed.body.meta.mode).toBe('hybrid');
  expect(refreshed.body.data[0].match.notEvidencedRequiredSkills.map((s:{id:string})=>s.id)).toEqual([skill.id]);
  await profiles.saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Candidate')),expectedVersion:2,skillIds:[skill.id,gap.id],targetRole:'Frontend engineer',remotePreference:'remote'});
  const restored=await get(candidate);expect(restored.body.meta.mode).toBe('structured_only');expect(restored.body.data[0].match.supportedRequiredSkills.map((s:{id:string})=>s.id)).toEqual([skill.id]);
  await complete();expect((await get(candidate)).body.meta.mode).toBe('hybrid');
 });
 it('recalculates preference evidence without mutating required-skill evidence',async()=>{
  const {candidate,skill}=await setup();await complete();const before=(await get(candidate)).body.data[0].match;
  await prismaProfileStore(db).saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Candidate')),expectedVersion:1,skillIds:[skill.id],targetRole:'Frontend engineer',remotePreference:'onsite'});
  const after=(await get(candidate)).body.data[0].match;
  expect(after.supportedRequiredSkills).toEqual(before.supportedRequiredSkills);expect(after.baselineScore).toBeLessThan(before.baselineScore);
  expect(after.mode).toBe('structured_only');await complete();expect((await get(candidate)).body.meta.mode).toBe('hybrid');
 });

});
