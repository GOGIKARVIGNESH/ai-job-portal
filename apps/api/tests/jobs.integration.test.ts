import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,copyFileSync,cpSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PrismaClient} from '@prisma/client';
import pg from 'pg';
import request from 'supertest';
import pino from 'pino';
import {jobWriteSchema} from '@job-portal/contracts';
import {createApp} from '../src/app.js';
import {prismaAuthStore} from '../src/auth/prisma-store.js';
import {prismaProfileStore} from '../src/profiles/prisma-store.js';
import {prismaJobStore} from '../src/jobs/prisma-store.js';
import {newSession} from '../src/auth/security.js';

const database='jp_test_'+randomBytes(8).toString('hex');
const ownerUrl=new URL(process.env.MIGRATION_DATABASE_URL!);
const control=new pg.Client({connectionString:ownerUrl.toString(),connectionTimeoutMillis:5000});
let connected=false;let baselineDirectory:string|undefined;
const testUrl=new URL(ownerUrl);testUrl.pathname='/'+database;
const runtimeUrl=new URL(testUrl);runtimeUrl.username='jp_api';runtimeUrl.password=process.env.API_DB_PASSWORD!;
const admin=new PrismaClient({datasources:{db:{url:testUrl.toString()}}});
const db=new PrismaClient({datasources:{db:{url:runtimeUrl.toString()}}});
const config={origin:'http://localhost:3000',secureCookie:false,rateSecret:randomBytes(32).toString('hex')};
const makeApp=()=>createApp({logger:pino({level:'silent'}),probe:async()=>{await db.user.count();},auth:{store:prismaAuthStore(db),config},profiles:prismaProfileStore(db),jobs:prismaJobStore(db,config.rateSecret)});
function command(args:string[]){const result=spawnSync(process.execPath,args,{env:{...process.env,DATABASE_URL:testUrl.toString(),MIGRATION_DATABASE_URL:testUrl.toString()},encoding:'utf8'});if(result.status!==0)throw new Error('Isolated database command failed: '+result.stderr.replaceAll(testUrl.toString(),'[database]'));}
let upgradeEvidence:{authenticated:boolean;education:string;company:string;passwordUnchanged:boolean;sessionCount:number;jobCount:number}|undefined;
beforeAll(async()=>{
 await control.connect();connected=true;await control.query(`CREATE DATABASE ${database}`);
 // Apply the unchanged M4 history first, insert representative data, then upgrade.
 baselineDirectory=mkdtempSync(join(tmpdir(),'jp-m4-baseline-'));
 copyFileSync('apps/api/prisma/schema.prisma',join(baselineDirectory,'schema.prisma'));
 mkdirSync(join(baselineDirectory,'migrations'));
 copyFileSync('apps/api/prisma/migrations/migration_lock.toml',join(baselineDirectory,'migrations','migration_lock.toml'));
 for(const migration of ['202611010001_initial','202611010002_integrity','202611010003_profiles_companies'])cpSync('apps/api/prisma/migrations/'+migration,join(baselineDirectory,'migrations',migration),{recursive:true});
 command(['node_modules/prisma/build/index.js','migrate','deploy','--schema',join(baselineDirectory,'schema.prisma')]);
 const oldUser=await admin.user.create({data:{email:'existing@example.test',emailNormalized:'existing@example.test',displayName:'Existing Candidate',passwordHash:'preserve-this-hash',role:'candidate'}});
 await admin.candidateProfile.create({data:{userId:oldUser.id,summary:'Existing summary'}});
 await admin.$executeRaw`INSERT INTO candidate_education(candidate_id,qualification_level,field,institution) VALUES(${oldUser.id}::uuid,'Bachelor','CS','Existing University')`;
 const recruiter=await admin.user.create({data:{email:'existing-recruiter@example.test',emailNormalized:'existing-recruiter@example.test',displayName:'Existing Recruiter',passwordHash:'preserve-this-too',role:'recruiter'}});
 const oldCompany=await admin.company.create({data:{ownerUserId:recruiter.id,name:'Existing Company'}});
 await admin.$executeRaw`INSERT INTO jobs(company_id,title) VALUES(${oldCompany.id}::uuid,'Existing draft')`;
 const session=newSession(oldUser.id,new Date());await admin.session.create({data:session.session});
 command(['scripts/migrate.mjs']);command(['scripts/migrate.mjs']);
 const profile=await prismaProfileStore(db).getProfile(oldUser.id);
 upgradeEvidence={authenticated:(await request(makeApp()).get('/api/v1/auth/me').set('Cookie','jp.sid='+session.raw)).status===200,education:profile!.education[0]!.institution,company:(await admin.company.findUniqueOrThrow({where:{ownerUserId:recruiter.id}})).name,passwordUnchanged:(await admin.user.findUniqueOrThrow({where:{id:oldUser.id}})).passwordHash==='preserve-this-hash',sessionCount:await admin.session.count(),jobCount:await admin.job.count()};
},60000);
afterAll(async()=>{await Promise.all([admin.$disconnect(),db.$disconnect()]);if(connected){await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);await control.end();}if(baselineDirectory)rmSync(baselineDirectory,{recursive:true,force:true});});
beforeEach(async()=>{await admin.$executeRawUnsafe('TRUNCATE users, skills, auth_rate_limits CASCADE');});
async function actor(role:'candidate'|'recruiter'){
 const email=randomUUID()+'@example.test';const user=await admin.user.create({data:{email,emailNormalized:email,displayName:role,passwordHash:'not-used-in-profile-tests',role}});
 const session=newSession(user.id,new Date());await admin.session.create({data:session.session});return {user,cookie:'jp.sid='+session.raw,csrf:session.session.csrfToken};
}
type Actor=Awaited<ReturnType<typeof actor>>;
const write=(a:Actor,method:'post'|'patch',path:string,data:unknown)=>request(makeApp())[method](path).set('Cookie',a.cookie).set('Origin',config.origin).set('X-CSRF-Token',a.csrf).send(data as object);
async function setup(){const a=await actor('recruiter');await admin.company.create({data:{ownerUserId:a.user.id,name:'Orchid Systems',city:'Bengaluru',country:'India'}});const skill=await admin.skill.create({data:{canonicalName:'Node.js',normalizedName:'node.js',category:'technical'}});await admin.skillAlias.create({data:{normalizedAlias:'nodejs',skillId:skill.id}});return {a,skill,input:jobWriteSchema.parse({title:'Backend engineer',description:'Build reliable services',roleCategory:'Engineering',workMode:'hybrid',jobType:'full_time',city:'Bengaluru',country:'India',requiredSkillIds:[skill.id],minExperienceMonths:12,maxExperienceMonths:60,salaryMin:100000,salaryMax:200000,currency:'INR',salaryPeriod:'month'})};}
async function create(a:Actor,input:object){const r=await write(a,'post','/api/v1/jobs',input);expect(r.status).toBe(201);return r.body.data;}
async function status(a:Actor,id:string,version:number,value:string){return write(a,'patch',`/api/v1/jobs/${id}/status`,{expectedVersion:version,status:value});}
const search=(query:Record<string,string>={})=>request(makeApp()).get('/api/v1/jobs').query(query);
describe('Milestone 5 real PostgreSQL upgrade, ownership and SQL search',()=>{
 it('preserves M4 profile, credentials, sessions, company and an existing draft',()=>expect(upgradeEvidence).toEqual({authenticated:true,education:'Existing University',company:'Existing Company',passwordUnchanged:true,sessionCount:1,jobCount:1}));
 it('requires a company before creating jobs',async()=>{const a=await actor('recruiter');expect((await write(a,'post','/api/v1/jobs',{})).status).toBe(409);});
 it('persists draft requirements and edits across API instances',async()=>{const {a,input}=await setup();const job=await create(a,input);const r=await write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:1,title:'Senior engineer'});expect(r.status).toBe(200);expect(r.body.data).toMatchObject({title:'Senior engineer',version:2,requiredSkillIds:input.requiredSkillIds});const get=await request(makeApp()).get('/api/v1/jobs/'+job.id).set('Cookie',a.cookie);expect(get.body.data).toEqual(r.body.data);});
 it('hides drafts and archives from public and other recruiters',async()=>{const {a,input}=await setup();const b=await actor('recruiter');const job=await create(a,input);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id)).status).toBe(404);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id).set('Cookie',b.cookie)).status).toBe(404);expect((await status(a,job.id,1,'archived')).status).toBe(200);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id)).status).toBe(404);});
 it('denies cross-account edits and transitions without changing data',async()=>{const {a,input}=await setup();const b=await actor('recruiter');const job=await create(a,input);expect((await write(b,'patch','/api/v1/jobs/'+job.id,{expectedVersion:1,title:'Stolen'})).status).toBe(404);expect((await status(b,job.id,1,'open')).status).toBe(404);expect((await admin.job.findUniqueOrThrow({where:{id:job.id}})).version).toBe(1);});
 it('validates publication, closing, reopening and terminal archival',async()=>{const {a,input}=await setup();const blank=await create(a,{});expect((await status(a,blank.id,1,'open')).status).toBe(422);const job=await create(a,input);expect((await status(a,job.id,1,'open')).status).toBe(200);expect((await status(a,job.id,2,'archived')).status).toBe(409);expect((await status(a,job.id,2,'closed')).status).toBe(200);expect((await status(a,job.id,3,'open')).status).toBe(200);expect((await status(a,job.id,4,'closed')).status).toBe(200);expect((await status(a,job.id,5,'archived')).status).toBe(200);expect((await status(a,job.id,6,'open')).status).toBe(409);expect((await write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:6,title:'Cannot edit'})).status).toBe(409);});
 it('excludes closed jobs from discovery but labels their public detail closed',async()=>{const {a,input}=await setup();const job=await create(a,input);await status(a,job.id,1,'open');expect((await search()).body.data).toHaveLength(1);await status(a,job.id,2,'closed');expect((await search()).body.data).toHaveLength(0);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id)).body.data.status).toBe('closed');});
 it('rolls back invalid catalog edits and rejects removing publication requirements',async()=>{const {a,input}=await setup();const job=await create(a,input);expect((await write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:1,title:'Rollback',requiredSkillIds:[randomUUID()]})).status).toBe(422);await status(a,job.id,1,'open');expect((await write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:2,requiredSkillIds:[]})).status).toBe(422);expect((await admin.job.findUniqueOrThrow({where:{id:job.id}})).title).toBe(input.title);});
 it('allows only one concurrent writer with the same version',async()=>{const {a,input}=await setup();const job=await create(a,input);const r=await Promise.all(['First','Second'].map(title=>write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:1,title})));expect(r.map(x=>x.status).sort()).toEqual([200,409]);});
 it('searches title, description, company, punctuation-bearing canonical skills and aliases',async()=>{const {a,input}=await setup();const job=await create(a,input);await status(a,job.id,1,'open');for(const q of ['Backend','reliable','Orchid','Node.js','nodejs']){const r=await search({q});expect(r.status).toBe(200);expect(r.body.data.map((j:{id:string})=>j.id)).toEqual([job.id]);}expect((await search({q:"'; DROP TABLE jobs;--"})).body.data).toEqual([]);expect(await admin.job.count()).toBe(1);});
 it('refreshes indexed search after company renaming and job editing',async()=>{const {a,input}=await setup();const job=await create(a,input);await status(a,job.id,1,'open');const company=await db.company.findUniqueOrThrow({where:{ownerUserId:a.user.id}});await db.company.update({where:{id:company.id},data:{name:'Juniper'}});expect((await search({q:'Orchid'})).body.data).toHaveLength(0);expect((await search({q:'Juniper'})).body.data).toHaveLength(1);await write(a,'patch','/api/v1/jobs/'+job.id,{expectedVersion:2,title:'Platform specialist'});expect((await search({q:'Platform'})).body.data).toHaveLength(1);});
 it('combines SQL location, mode, type, experience and skill filters',async()=>{const {a,input,skill}=await setup();const job=await create(a,input);await status(a,job.id,1,'open');const q={city:'bengaluru',country:'INDIA',workMode:'hybrid',jobType:'full_time',experienceMonths:'24',skillIds:skill.id};expect((await search(q)).body.data).toHaveLength(1);for(const filter of [{city:'Hyderabad'},{workMode:'remote'},{jobType:'internship'},{experienceMonths:'6'},{experienceMonths:'61'},{skillIds:randomUUID()}])expect((await search({...q,...filter})).body.data).toHaveLength(0);});
 it('filters salary only with matching currency and period; excludes unknown salaries only when requested',async()=>{const {a,input}=await setup();const one=await create(a,input),two=await create(a,{...input,salaryMin:null,salaryMax:null,currency:null,salaryPeriod:null});await status(a,one.id,1,'open');await status(a,two.id,1,'open');expect((await search()).body.data).toHaveLength(2);expect((await search({salaryMin:'150000',currency:'INR',salaryPeriod:'month'})).body.data).toHaveLength(1);expect((await search({salaryMin:'150000',currency:'USD',salaryPeriod:'month'})).body.data).toHaveLength(0);expect((await search({salaryMin:'200001',currency:'INR',salaryPeriod:'month'})).body.data).toHaveLength(0);});
 it('paginates tied timestamps without duplicates and rejects filter, limit, sort and token tampering',async()=>{const {a,input}=await setup();for(let i=0;i<5;i++){const job=await create(a,{...input,title:'Job '+i});await status(a,job.id,1,'open');}await admin.$executeRaw`UPDATE jobs SET published_at='2026-01-01 00:00:00.123456+00'`;let cursor:string|null=null;const ids:string[]=[];do{const r=await search({limit:'2',...(cursor?{cursor}:{})});expect(r.status).toBe(200);ids.push(...r.body.data.map((j:{id:string})=>j.id));cursor=r.body.pageInfo.nextCursor;}while(cursor);expect(new Set(ids).size).toBe(5);expect(ids).toHaveLength(5);const first=await search({limit:'2'});const token=first.body.pageInfo.nextCursor;for(const q of [{q:'changed'},{sort:'oldest'},{limit:'3'},{cursor:token+'x'}])expect((await search({limit:'2',cursor:token,...q})).status).toBe(422);const oldest=await search({limit:'5',sort:'oldest'});expect(oldest.body.data.map((j:{id:string})=>j.id)).toEqual([...ids].reverse());});
 it('scopes recruiter pages and status filters to the owner',async()=>{const {a,input}=await setup();const b=await actor('recruiter');await admin.company.create({data:{ownerUserId:b.user.id,name:'Other'}});await create(a,input);await create(a,input);await create(b,input);const page=await request(makeApp()).get('/api/v1/recruiter/jobs?limit=1&status=draft').set('Cookie',a.cookie);expect(page.body.data).toHaveLength(1);const token=page.body.pageInfo.nextCursor;expect(token).toBeTruthy();expect((await request(makeApp()).get('/api/v1/recruiter/jobs').query({limit:1,status:'draft',cursor:token}).set('Cookie',b.cookie)).status).toBe(422);});
 it('creates GIN/location indexes and keeps job company immutable',async()=>{const {a,input}=await setup();const job=await create(a,input);const indexes=await admin.$queryRaw<{indexname:string}[]>`SELECT indexname FROM pg_indexes WHERE tablename='jobs'`;expect(indexes.map(i=>i.indexname)).toEqual(expect.arrayContaining(['jobs_search_document_idx','jobs_open_location_idx','jobs_open_published_idx']));const b=await actor('recruiter');const other=await admin.company.create({data:{ownerUserId:b.user.id,name:'Other'}});await expect(admin.job.update({where:{id:job.id},data:{companyId:other.id}})).rejects.toThrow();await expect(db.job.delete({where:{id:job.id}})).rejects.toThrow();});
});
