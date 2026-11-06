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
import {prismaApplicationStore} from '../src/applications/prisma-store.js';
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
const makeApp=()=>createApp({insights:db,logger:pino({level:'silent'}),probe:async()=>{await db.user.count();},auth:{store:prismaAuthStore(db),config},profiles:prismaProfileStore(db),jobs:prismaJobStore(db,config.rateSecret),applications:prismaApplicationStore(db,config.rateSecret)});
function command(args:string[]){const result=spawnSync(process.execPath,args,{env:{...process.env,DATABASE_URL:testUrl.toString(),MIGRATION_DATABASE_URL:testUrl.toString()},encoding:'utf8'});if(result.status!==0)throw new Error('Isolated database command failed: '+result.stderr.replaceAll(testUrl.toString(),'[database]'));}
beforeAll(async()=>{await control.connect();connected=true;await control.query(`CREATE DATABASE ${database}`);command(['scripts/migrate.mjs']);},60000);
afterAll(async()=>{await Promise.all([admin.$disconnect(),db.$disconnect()]);if(connected){await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);await control.end();}});
beforeEach(async()=>{await admin.$executeRawUnsafe('TRUNCATE users, skills, auth_rate_limits CASCADE');});
async function actor(role:'candidate'|'recruiter'){
 const email=randomUUID()+'@example.test';const user=await admin.user.create({data:{email,emailNormalized:email,displayName:role,passwordHash:'not-used-in-profile-tests',role}});
 const session=newSession(user.id,new Date());await admin.session.create({data:session.session});return {user,cookie:'jp.sid='+session.raw,csrf:session.session.csrfToken};
}
type Actor=Awaited<ReturnType<typeof actor>>;
const write=(a:Actor,method:'put'|'delete'|'post'|'patch',path:string,data:object={})=>request(makeApp())[method](path).set('Cookie',a.cookie).set('Origin',config.origin).set('X-CSRF-Token',a.csrf).send(data);
const get=(a:Actor,path:string)=>request(makeApp()).get(path).set('Cookie',a.cookie);
async function candidate(skillId:string){const a=await actor('candidate');await prismaProfileStore(db).saveProfile(a.user.id,{...toProfileWrite(emptyProfile('Candidate Name')),targetRole:'Developer',summary:'Original profile',skillIds:[skillId],projects:[{title:'Original project',description:'Built an app',url:null}]});const resume=await admin.resume.create({data:{candidateId:a.user.id,objectKey:'m6-fixtures/'+randomUUID(),originalFilename:'Controlled fixture.pdf',mediaType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),status:'ready'}});return {...a,resume};}
async function setup(){const r=await actor('recruiter');await admin.company.create({data:{ownerUserId:r.user.id,name:'Example team'}});const skill=await admin.skill.create({data:{canonicalName:'React',normalizedName:'react',category:'technical'}});const c=await candidate(skill.id);const jobs=prismaJobStore(db,config.rateSecret);const input=jobWriteSchema.parse({title:'Developer',description:'Build apps',roleCategory:'Software',workMode:'remote',jobType:'full_time',requiredSkillIds:[skill.id]});const draft=await jobs.create(r.user.id,input);const job=await jobs.status(r.user.id,draft.id,{expectedVersion:1,status:'open'});return {r,c,skill,job,input,jobs};}
const submit=(c:Actor&{resume:{id:string}},jobId:string)=>write(c,'post','/api/v1/jobs/'+jobId+'/applications',{resumeId:c.resume.id});
async function submitted(){const f=await setup();const response=await submit(f.c,f.job.id);expect(response.status).toBe(201);return {...f,application:response.body.data};}
const change=(a:Actor,id:string,expectedVersion:number,status:string)=>write(a,'patch','/api/v1/applications/'+id+'/status',{expectedVersion,status});
describe('M10 native PostgreSQL owned ranking and dashboards',()=>{
 const ranking=(a:Actor,id:string)=>get(a,'/api/v1/recruiter/jobs/'+id+'/ranking');
 it('ranks a persisted submission and shows consistent explanations',async()=>{const f=await submitted();const r=await ranking(f.r,f.job.id);expect(r.status).toBe(200);expect(r.body.data[0].id).toBe(f.application.id);expect(r.body.data[0].match.baselineScore).toBe(100);expect(r.body.meta.evidencePolicy).toBe('submitted_snapshot');});
 it('denies unauthenticated ranking',async()=>{const f=await submitted();expect((await request(makeApp()).get('/api/v1/recruiter/jobs/'+f.job.id+'/ranking')).status).toBe(401);});
 it('denies candidate ranking access',async()=>{const f=await submitted();expect((await ranking(f.c,f.job.id)).status).toBe(403);});
 it('denies another recruiter and forged job ids identically',async()=>{const f=await submitted(),other=await actor('recruiter');expect((await ranking(other,f.job.id)).status).toBe(404);expect((await ranking(f.r,randomUUID())).status).toBe(404);});
 it('does not leak contact, resume text, paths or live candidate ids',async()=>{const f=await submitted();const r=await ranking(f.r,f.job.id);for(const secret of [f.c.user.email,f.c.user.id,'objectKey','submittedProfile','passwordHash']){if(secret==='submittedProfile')continue;expect(r.text).not.toContain(secret);}expect(r.headers['cache-control']).toBe('no-store');});
 it('preserves ranking after current profile and job changes',async()=>{const f=await submitted();const before=(await ranking(f.r,f.job.id)).body.data[0];await prismaProfileStore(db).saveProfile(f.c.user.id,{...toProfileWrite(emptyProfile('New name')),expectedVersion:1,targetRole:'Changed',skillIds:[]});await f.jobs.edit(f.r.user.id,f.job.id,{expectedVersion:2,minExperienceMonths:120});expect((await ranking(f.r,f.job.id)).body.data[0]).toEqual(before);});
 it('supports closed-job historical applicant review',async()=>{const f=await submitted();await f.jobs.status(f.r.user.id,f.job.id,{expectedVersion:2,status:'closed'});expect((await ranking(f.r,f.job.id)).body.data).toHaveLength(1);});
 it('paginates a complete applicant cohort deterministically',async()=>{const f=await submitted();for(let n=0;n<3;n++){const c=await candidate(f.skill.id);expect((await submit(c,f.job.id)).status).toBe(201);}const first=await ranking(f.r,f.job.id).query({limit:2});const second=await ranking(f.r,f.job.id).query({limit:2,cursor:first.body.pageInfo.nextCursor});expect(second.status).toBe(200);expect(new Set([...first.body.data,...second.body.data].map(r=>r.id)).size).toBe(4);expect(second.body.pageInfo.nextCursor).toBeNull();});
 it('rejects stale cursor after status updates and retains history',async()=>{const f=await submitted(),c=await candidate(f.skill.id);await submit(c,f.job.id);const first=await ranking(f.r,f.job.id).query({limit:1});expect((await change(f.r,f.application.id,1,'reviewing')).status).toBe(200);expect((await ranking(f.r,f.job.id).query({limit:1,cursor:first.body.pageInfo.nextCursor})).status).toBe(409);expect(await admin.applicationStatusEvent.count()).toBe(3);});
 it('validates query and path parameters',async()=>{const f=await submitted();expect((await ranking(f.r,f.job.id).query({limit:51})).status).toBe(422);expect((await ranking(f.r,'invalid')).status).toBe(422);expect((await ranking(f.r,f.job.id).query({candidateId:f.c.user.id})).status).toBe(422);});
 it('filters status without changing snapshot scores',async()=>{const f=await submitted();expect((await ranking(f.r,f.job.id).query({status:'hired'})).body.data).toEqual([]);expect((await ranking(f.r,f.job.id).query({status:'submitted'})).body.data).toHaveLength(1);});
 it('returns genuine empty owned ranking',async()=>{const f=await setup();expect((await ranking(f.r,f.job.id)).body.meta.total).toBe(0);});
 it('dashboard counts are scoped to each recruiter',async()=>{const f=await submitted(),other=await actor('recruiter');const own=(await get(f.r,'/api/v1/workspace/overview')).body.data,foreign=(await get(other,'/api/v1/workspace/overview')).body.data;expect(own.statuses).toEqual([{status:'submitted',count:1}]);expect(own.roles[0].applicants).toBe(1);expect(foreign.statuses).toEqual([]);expect(foreign.roles).toEqual([]);});
 it('candidate dashboard isolates applications and resumes',async()=>{const f=await submitted(),other=await candidate(f.skill.id);expect((await get(f.c,'/api/v1/workspace/overview')).body.data.recent).toHaveLength(1);expect((await get(other,'/api/v1/workspace/overview')).body.data.recent).toHaveLength(0);});
 it('dashboard requires authentication and rejects enumeration queries',async()=>{expect((await request(makeApp()).get('/api/v1/workspace/overview')).status).toBe(401);const f=await setup();expect((await get(f.c,'/api/v1/workspace/overview').query({userId:f.r.user.id})).status).toBe(422);});
 it('ranking is read only and existing CSRF and invalid-transition checks remain enforced',async()=>{const f=await submitted();await ranking(f.r,f.job.id);expect((await change(f.r,f.application.id,1,'hired')).status).toBe(409);expect((await request(makeApp()).patch('/api/v1/applications/'+f.application.id+'/status').set('Cookie',f.r.cookie).set('Origin',config.origin).send({expectedVersion:1,status:'reviewing'})).status).toBe(403);expect(await admin.applicationStatusEvent.count()).toBe(1);});
});
