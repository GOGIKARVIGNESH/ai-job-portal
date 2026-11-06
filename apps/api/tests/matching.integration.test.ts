import {prismaApplicationStore} from '../src/applications/prisma-store.js';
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
afterAll(async()=>{await Promise.all([admin.$disconnect(),db.$disconnect()]);if(connected){await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);await control.end();}});
beforeEach(async()=>{await admin.$executeRawUnsafe('TRUNCATE users, skills, auth_rate_limits CASCADE');});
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
describe('M8 native PostgreSQL recommendations',()=>{
 it('ranks published jobs from confirmed profile and exposes only public fields',async()=>{const {candidate,job}=await setup();const r=await get(candidate);expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');expect(r.body.data[0].job.id).toBe(job.id);expect(r.body.data[0].match.supportedRequiredSkills[0].canonicalName).toBe('React');expect(JSON.stringify(r.body)).not.toMatch(/ownerUserId|passwordHash|objectKey|emailNormalized/);});
 it('requires authentication',async()=>{expect((await request(makeApp()).get('/api/v1/recommendations/me')).status).toBe(401);});
 it('denies recruiter role on both routes',async()=>{const {recruiter,job}=await setup();expect((await get(recruiter)).status).toBe(403);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id+'/match').set('Cookie',recruiter.cookie)).status).toBe(403);});
 it('does not accept another candidate identity from the browser',async()=>{const {candidate,other}=await setup();expect((await get(candidate,{candidateId:other.user.id})).status).toBe(422);expect((await get(other)).body.meta.mode).toBe('insufficient_profile');});
 it('excludes closed jobs and denies closed match details',async()=>{const {candidate,recruiter,job,store}=await setup();await store.status(recruiter.user.id,job.id,{expectedVersion:2,status:'closed'});expect((await get(candidate)).body.data).toEqual([]);expect((await request(makeApp()).get('/api/v1/jobs/'+job.id+'/match').set('Cookie',candidate.cookie)).status).toBe(404);});
 it('excludes draft and archived jobs',async()=>{const {candidate,recruiter,store}=await setup();const draft=await store.create(recruiter.user.id,jobWriteSchema.parse({title:'Private'}));expect((await get(candidate)).body.data).toHaveLength(1);await store.status(recruiter.user.id,draft.id,{expectedVersion:1,status:'archived'});expect((await get(candidate)).body.data).toHaveLength(1);});
 it('applies explicit work-mode filters before scoring (AI-13)',async()=>{const {candidate}=await setup();expect((await get(candidate,{workMode:'onsite'})).body.data).toEqual([]);expect((await get(candidate,{workMode:'remote'})).body.data).toHaveLength(1);});
 it('applies type, location, role and canonical skill filters',async()=>{const {candidate,skill}=await setup();expect((await get(candidate,{jobType:'full_time',roleCategory:'FRONTEND',skillIds:skill.id})).body.data).toHaveLength(1);expect((await get(candidate,{city:'Bengaluru'})).body.data).toEqual([]);});
 it('reads current profiles without mutating existing application snapshots (AI-15)',async()=>{const {candidate,skill,gap,job}=await setup();const resume=await admin.resume.create({data:{candidateId:candidate.user.id,objectKey:'m6-fixtures/'+randomUUID(),originalFilename:'legacy.pdf',mediaType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),status:'ready'}});const application=await prismaApplicationStore(db,config.rateSecret).apply(candidate.user.id,job.id,resume.id);const saved=await admin.application.findUniqueOrThrow({where:{id:application.id},include:{events:true}});const before=await get(candidate);await prismaProfileStore(db).saveProfile(candidate.user.id,{...toProfileWrite(emptyProfile('Changed')),expectedVersion:1,skillIds:[gap.id]});const after=await get(candidate);expect(after.body.meta.profileVersion).toBe(2);expect(before.body.data[0].match.supportedRequiredSkills[0].id).toBe(skill.id);expect(after.body.data[0].match.notEvidencedRequiredSkills[0].id).toBe(skill.id);expect(await admin.application.findUniqueOrThrow({where:{id:application.id},include:{events:true}})).toEqual(saved);});
 it('does not trust unconfirmed catalog skill rows or extraction proposals',async()=>{const {candidate,skill}=await setup();await admin.candidateSkill.update({where:{candidateId_skillId:{candidateId:candidate.user.id,skillId:skill.id}},data:{confirmedAt:null}});const resume=await admin.resume.create({data:{candidateId:candidate.user.id,objectKey:'unconfirmed-'+randomUUID(),originalFilename:'draft.pdf',mediaType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),status:'needs_review'}});await admin.resumeExtraction.create({data:{resumeId:resume.id,parserVersion:'test',proposedProfile:{skills:[skill.id]},evidence:{},warnings:[],expiresAt:new Date(Date.now()+100000)}});const r=await get(candidate);expect(r.body.meta.mode).toBe('insufficient_profile');expect(r.body.data[0].match.supportedRequiredSkills).toEqual([]);});
 it('exposes the same explanation on job-specific route',async()=>{const {candidate,job}=await setup();const r=await request(makeApp()).get('/api/v1/jobs/'+job.id+'/match').set('Cookie',candidate.cookie);expect(r.status).toBe(200);expect(r.body.data).toEqual((await get(candidate)).body.data[0].match);});
 it('rejects invalid filter bounds and forged UUIDs',async()=>{const {candidate}=await setup();expect((await get(candidate,{limit:'21'})).status).toBe(422);expect((await request(makeApp()).get('/api/v1/jobs/nope/match').set('Cookie',candidate.cookie)).status).toBe(422);});
 it('has stable ordering and a bounded top-20 result',async()=>{const {candidate,recruiter,store,job}=await setup();for(let i=0;i<3;i++){const draft=await store.create(recruiter.user.id,jobWriteSchema.parse({...Object.fromEntries(Object.keys(jobWriteSchema.shape).map(k=>[k,job[k as keyof typeof job]]))}));await store.status(recruiter.user.id,draft.id,{expectedVersion:1,status:'open'});}expect((await get(candidate,{limit:'2'})).body).toEqual((await get(candidate,{limit:'2'})).body);expect((await get(candidate,{limit:'2'})).body.data).toHaveLength(2);});
 it('resolves catalog aliases to the same confirmed identity (AI-01)',async()=>{const {candidate,skill}=await setup();await admin.skillAlias.create({data:{skillId:skill.id,normalizedAlias:'react.js'}});const catalog=await request(makeApp()).get('/api/v1/skills?q=React.js');expect(catalog.body.data.items[0].id).toBe(skill.id);expect((await get(candidate)).body.data[0].match.supportedRequiredSkills[0].id).toBe(skill.id);});
 it('job edits expose fresh versions and additional requirements (AI-19)',async()=>{const {candidate,recruiter,job,store,skill,gap}=await setup();await store.edit(recruiter.user.id,job.id,{expectedVersion:2,requiredSkillIds:[skill.id,gap.id],preferredSkillIds:[]});const r=await get(candidate);expect(r.body.data[0].match.jobVersion).toBe(3);expect(r.body.data[0].match.notEvidencedRequiredSkills.map((s:{id:string})=>s.id)).toContain(gap.id);});
 it('throttles through the shared database counter',async()=>{const {candidate}=await setup();for(let i=0;i<30;i++)expect((await get(candidate)).status).toBe(200);const r=await get(candidate);expect(r.status).toBe(429);expect(r.headers['retry-after']).toBe('60');});
});
