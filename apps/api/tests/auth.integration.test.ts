import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {PrismaClient} from '@prisma/client';
import pg from 'pg';
import request from 'supertest';
import express from 'express';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {prismaAuthStore} from '../src/auth/prisma-store.js';
import {hashPassword,verifyPassword} from '../src/auth/password.js';
import {newSession,tokenHash} from '../src/auth/security.js';
import {ownership,requireAuth,requireRole} from '../src/auth/authorization.js';
import type {AuthConfig} from '../src/auth/types.js';

const database='jp_test_'+randomBytes(8).toString('hex');
const ownerUrl=new URL(process.env.MIGRATION_DATABASE_URL!);
const control=new pg.Client({connectionString:ownerUrl.toString(),connectionTimeoutMillis:5000});
let controlConnected=false;
const testUrl=new URL(ownerUrl);testUrl.pathname='/'+database;
const runtimeUrl=new URL(testUrl);runtimeUrl.username='jp_api';runtimeUrl.password=process.env.API_DB_PASSWORD!;
const admin=new PrismaClient({datasources:{db:{url:testUrl.toString()}}});
const db=new PrismaClient({datasources:{db:{url:runtimeUrl.toString()}}});
const config:AuthConfig={origin:'http://localhost:3000',secureCookie:false,rateSecret:randomBytes(32).toString('hex')};
const store=prismaAuthStore(db);
const makeApp=()=>createApp({logger:pino({level:'silent'}),probe:async()=>{await db.user.count();},auth:{store,config}});
const account={email:'candidate@example.test',password:'a valid long password',displayName:'Candidate',role:'candidate'};
function command(args:string[]){const r=spawnSync(process.execPath,args,{env:{...process.env,DATABASE_URL:testUrl.toString(),MIGRATION_DATABASE_URL:testUrl.toString()},encoding:'utf8'});if(r.status!==0)throw new Error('Isolated test migration command failed: '+r.stderr.replaceAll(testUrl.toString(),'[database]'));}
beforeAll(async()=>{
 await control.connect();controlConnected=true;await control.query(`CREATE DATABASE ${database}`);
 command(['scripts/migrate.mjs']);
 command(['scripts/migrate.mjs']); // idempotent release application
 command(['node_modules/prisma/build/index.js','migrate','reset','--force','--skip-seed','--skip-generate','--schema','apps/api/prisma/schema.prisma']);
 command(['scripts/migrate.mjs']); // grants restored after test-only reset
 await admin.$connect();await db.$connect();
},60000);
afterAll(async()=>{await Promise.all([admin.$disconnect(),db.$disconnect()]);if(controlConnected){await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);await control.end();}});
beforeEach(async()=>{await admin.$executeRawUnsafe('TRUNCATE users, skills, auth_rate_limits CASCADE');});
async function anonymous(){const agent=request.agent(makeApp());const res=await agent.get('/api/v1/auth/csrf');expect(res.status).toBe(200);return {agent,csrf:res.body.data.csrfToken as string,cookie:res.headers['set-cookie']![0]!.split(';')[0]!};}
async function registered(){const state=await anonymous();expect((await state.agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',state.csrf).send(account)).status).toBe(201);return state;}
async function loggedIn(){const state=await registered();const res=await state.agent.post('/api/v1/auth/login').set('Origin',config.origin).set('X-CSRF-Token',state.csrf).send({email:account.email,password:account.password});expect(res.status).toBe(200);return {...state,user:res.body.data,newCookie:res.headers['set-cookie']![0]!.split(';')[0]!};}

describe('real PostgreSQL authentication',()=>{
 it('registers normalized users and stores only a salted Argon2id hash',async()=>{
  const {agent,csrf}=await anonymous();
  const res=await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({...account,email:' Candidate@Example.Test '});
  expect(res.status).toBe(201);expect(res.body.data.email).toBe(account.email);expect(res.body.data.passwordHash).toBeUndefined();
  const user=await admin.user.findUniqueOrThrow({where:{emailNormalized:account.email}});
  expect(user.passwordHash).toMatch(/^\$argon2id\$/);expect(await verifyPassword(user.passwordHash,account.password)).toBe(true);
  expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
 });
 it('allows only one concurrent case-insensitive registration',async()=>{
  const {agent,csrf}=await anonymous();
  const results=await Promise.all([account.email,account.email.toUpperCase()].map(email=>agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({...account,email})));
  expect(results.map(r=>r.status).sort()).toEqual([201,409]);expect(await admin.user.count()).toBe(1);
 });
 it('rejects short passwords, unknown fields and role escalation',async()=>{
  const {agent,csrf}=await anonymous();
  for(const body of [{...account,password:'short'},{...account,role:'admin'},{...account,userId:'injected'}])expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send(body)).status).toBe(422);
  expect(await admin.user.count()).toBe(0);
 });
 it('requires both correct Origin and session-bound CSRF token',async()=>{
  const {agent,csrf}=await anonymous();const other=await anonymous();
  for(const [origin,token] of [['https://evil.test',csrf],[config.origin,''],[config.origin,other.csrf],['',csrf]] as const){
   expect((await agent.post('/api/v1/auth/register').set('Origin',origin).set('X-CSRF-Token',token).send(account)).status).toBe(403);
  }
  expect((await agent.get('/api/v1/auth/csrf').set('Origin','https://evil.test')).status).toBe(403);
  expect((await agent.get('/api/v1/auth/csrf').set('Sec-Fetch-Site','cross-site')).status).toBe(403);
 });
 it('rotates cookie and CSRF on login; old session cannot authenticate',async()=>{
  const {agent,cookie,newCookie,csrf}=await loggedIn();expect(newCookie).not.toBe(cookie);
  expect((await request(makeApp()).get('/api/v1/auth/me').set('Cookie',cookie)).status).toBe(401);
  const me=await agent.get('/api/v1/auth/me');expect(me.status).toBe(200);expect(me.body.data.role).toBe('candidate');
  const fresh=await agent.get('/api/v1/auth/csrf');expect(fresh.body.data.csrfToken).not.toBe(csrf);
  expect((await agent.post('/api/v1/auth/logout').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({})).status).toBe(403);
  const sessions=await admin.session.findMany();expect(sessions).toHaveLength(1);expect(sessions[0]!.id).toBe(tokenHash(newCookie.split('=')[1]!));
 });
 it('authenticates across app instances and revokes logout on the server',async()=>{
  const {newCookie}=await loggedIn();const second=request.agent(makeApp());
  expect((await second.get('/api/v1/auth/me').set('Cookie',newCookie)).status).toBe(200);
  const csrf=(await second.get('/api/v1/auth/csrf').set('Cookie',newCookie)).body.data.csrfToken;
  const logout=await second.post('/api/v1/auth/logout').set('Cookie',newCookie).set('Origin',config.origin).set('X-CSRF-Token',csrf).send({});
  expect(logout.status).toBe(204);expect((await second.get('/api/v1/auth/me').set('Cookie',newCookie)).status).toBe(401);
 });
 it.each(['idle','absolute','suspended'])('rejects %s sessions',async kind=>{
  const {agent,user}=await loggedIn();
  if(kind==='suspended')await admin.user.update({where:{id:user.id},data:{state:'suspended'}});
  else {const now=Date.now();await admin.session.updateMany({data:{createdAt:new Date(now-10*86400000),idleExpiresAt:new Date(now-1000),...(kind==='absolute'?{absoluteExpiresAt:new Date(now-500)}:{})}});}
  expect((await agent.get('/api/v1/auth/me')).status).toBe(401);expect(await admin.session.count()).toBe(0);
 });
 it('enforces absolute lifetime even when idle deadline is refreshed',async()=>{
  const {newCookie}=await loggedIn();const id=tokenHash(newCookie.split('=')[1]!);const absolute=new Date(Date.now()+60000);
  await admin.session.update({where:{id},data:{absoluteExpiresAt:absolute,idleExpiresAt:absolute}});
  await request(makeApp()).get('/api/v1/auth/me').set('Cookie',newCookie);
  expect((await admin.session.findUniqueOrThrow({where:{id}})).idleExpiresAt).toEqual(absolute);
 });
 it('returns generic credential errors and throttles repeated attempts',async()=>{
  const {agent,csrf}=await registered();
  const attempt=(email:string)=>agent.post('/api/v1/auth/login').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({email,password:'wrong'});
  expect((await attempt('absent@example.test')).body.error.code).toBe('INVALID_CREDENTIALS');
  for(let i=0;i<5;i++)expect((await attempt(account.email)).status).toBe(401);
  const limited=await attempt(account.email);expect(limited.status).toBe(429);expect(limited.headers['retry-after']).toBe('60');
 });
 it('enforces registration rate limit in the shared database',async()=>{
  const {agent,csrf}=await anonymous();
  for(let i=0;i<5;i++)expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({})).status).toBe(422);
  expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send(account)).status).toBe(429);
 });
 it('fails closed for malformed JSON, oversized bodies and unsupported content',async()=>{
  const {agent,csrf}=await anonymous();
  const post=()=>agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf);
  expect((await post().set('Content-Type','application/json').send('{')).status).toBe(400);
  expect((await post().send({...account,displayName:'x'.repeat(270000)})).status).toBe(413);
  expect((await post().type('form').send(account)).status).toBe(415);
 });
 it('sets hardened production cookies and does not expose secrets in errors',async()=>{
  const app=createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{store,config:{...config,secureCookie:true}}});
  const res=await request(app).get('/api/v1/auth/csrf');const cookie=res.headers['set-cookie']![0]!;
  expect(cookie).toContain('__Host-jp.sid=');expect(cookie).toContain('HttpOnly');expect(cookie).toContain('Secure');expect(cookie).toContain('SameSite=Lax');expect(cookie).not.toContain('Domain=');expect(res.headers['cache-control']).toBe('no-store');
  const broken=createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{config,store:{...store,consumeLimit:async()=>{throw new Error('secret-db-password');}}}});
  const error=await request(broken).get('/api/v1/auth/csrf');expect(error.status).toBe(500);expect(error.text).not.toContain('secret-db-password');
 });
 it('handles a concurrent login rotation exactly once',async()=>{
  const {cookie,csrf}=await registered();
  const responses=await Promise.all([1,2].map(()=>request(makeApp()).post('/api/v1/auth/login').set('Cookie',cookie).set('Origin',config.origin).set('X-CSRF-Token',csrf).send({email:account.email,password:account.password})));
  expect(responses.map(r=>r.status).sort()).toEqual([200,409]);expect(await admin.session.count()).toBe(1);
 });
 it('rejects SQL-injection-looking email input without altering users',async()=>{
  const {agent,csrf}=await anonymous();
  expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({...account,email:"x'; DROP TABLE users;--"})).status).toBe(422);expect(await admin.user.count()).toBe(0);
 });
});

async function fixtures(){
 const passwordHash=await hashPassword(account.password);
 const create=(email:string,role:'candidate'|'recruiter')=>admin.user.create({data:{email,emailNormalized:email,displayName:email,passwordHash,role}});
 const candidate=await create('c@test.test','candidate'),other=await create('other@test.test','candidate');
 const recruiter=await create('r@test.test','recruiter'),outsider=await create('outside@test.test','recruiter');
 for(const user of [candidate,other])await admin.candidateProfile.create({data:{userId:user.id}});
 const company=await admin.company.create({data:{ownerUserId:recruiter.id,name:'Test'}});
 const job=await admin.job.create({data:{companyId:company.id}});
 const resume=await admin.resume.create({data:{candidateId:candidate.id,objectKey:'test-private',originalFilename:'test.pdf',mediaType:'application/pdf',byteSize:100,sha256:'a'.repeat(64)}});
 const application=await admin.application.create({data:{candidateId:candidate.id,jobId:job.id,resumeId:resume.id,submittedProfile:{schema_version:1},submittedJob:{schema_version:1}}});
 return {candidate,other,recruiter,outsider,company,job,resume,application};
}
describe('database integrity and authorization',()=>{
 it('enforces roles on a protected test route',async()=>{
  const {candidate,recruiter}=await fixtures();const app=express();
  app.get('/protected',requireAuth(store,config),requireRole('recruiter'),(_req,res)=>res.json({ok:true}));
  const handler:express.ErrorRequestHandler=(err,_req,res,_next)=>{res.status(err.status??500).end();};app.use(handler);
  expect((await request(app).get('/protected')).status).toBe(401);
  for(const [user,status] of [[candidate,403],[recruiter,200]] as const){const session=newSession(user.id,new Date());await store.createSession(session.session);expect((await request(app).get('/protected').set('Cookie','jp.sid='+session.raw)).status).toBe(status);}
 });
 it('scopes companies, jobs, applications and submitted resumes to their owners',async()=>{
  const f=await fixtures();const check=ownership(db);
  expect(await check.company(f.company.id,f.recruiter)).not.toBeNull();expect(await check.company(f.company.id,f.outsider)).toBeNull();
  expect(await check.job(f.job.id,f.recruiter)).not.toBeNull();expect(await check.job(f.job.id,f.candidate)).toBeNull();
  for(const owner of [f.recruiter,f.candidate]){expect(await check.application(f.application.id,owner)).not.toBeNull();expect(await check.resume(f.resume.id,owner)).not.toBeNull();}
  for(const outsider of [f.outsider,f.other]){expect(await check.application(f.application.id,outsider)).toBeNull();expect(await check.resume(f.resume.id,outsider)).toBeNull();}
 });
 it('prevents duplicate applications and another candidate’s resume reference',async()=>{
  const f=await fixtures();const data={candidateId:f.candidate.id,jobId:f.job.id,resumeId:f.resume.id,submittedProfile:{},submittedJob:{}};
  await expect(admin.application.create({data})).rejects.toThrow();
  await expect(admin.application.create({data:{...data,candidateId:f.other.id}})).rejects.toThrow();
 });
 it('preserves application evidence and append-only status history',async()=>{
  const f=await fixtures();await expect(admin.application.update({where:{id:f.application.id},data:{submittedProfile:{changed:true}}})).rejects.toThrow();
  const event=await admin.applicationStatusEvent.create({data:{applicationId:f.application.id,actorUserId:f.candidate.id,toStatus:'submitted'}});
  await expect(admin.applicationStatusEvent.delete({where:{id:event.id}})).rejects.toThrow();
  await expect(admin.applicationStatusEvent.update({where:{id:event.id},data:{toStatus:'hired'}})).rejects.toThrow();
 });
 it('enforces role integrity, ranges, dates and file-size constraints',async()=>{
  const f=await fixtures();
  await expect(admin.user.update({where:{id:f.candidate.id},data:{role:'recruiter'}})).rejects.toThrow();
  await expect(admin.company.create({data:{ownerUserId:f.candidate.id,name:'Bad'}})).rejects.toThrow();
  await expect(admin.candidateProfile.create({data:{userId:f.recruiter.id}})).rejects.toThrow();
  await expect(admin.job.update({where:{id:f.job.id},data:{minExperienceMonths:10,maxExperienceMonths:1}})).rejects.toThrow();
  await expect(admin.job.update({where:{id:f.job.id},data:{salaryMin:1,salaryMax:2}})).rejects.toThrow();
  await expect(admin.candidateEducation.create({data:{candidateId:f.candidate.id,qualificationLevel:'bachelor',field:'CS',institution:'Test',startDate:new Date('2026-01-01'),endDate:new Date('2025-01-01')}})).rejects.toThrow();
  await expect(admin.resume.update({where:{id:f.resume.id},data:{byteSize:5242881}})).rejects.toThrow();
 });
 it('denies runtime DDL, migration access and worker account access',async()=>{
  await expect(db.$executeRawUnsafe('CREATE TABLE forbidden(id integer)')).rejects.toThrow();
  await expect(db.$queryRawUnsafe('SELECT * FROM _prisma_migrations')).rejects.toThrow();
  const workerUrl=new URL(testUrl);workerUrl.username='jp_worker';workerUrl.password=process.env.WORKER_DB_PASSWORD!;
  const worker=new pg.Client({connectionString:workerUrl.toString()});await worker.connect();
  try{await expect(worker.query('SELECT password_hash FROM users')).rejects.toThrow();expect((await worker.query("SELECT extversion FROM pg_extension WHERE extname='vector'")).rowCount).toBe(1);}finally{await worker.end();}
 });
 it('stores vector columns and supports exact cosine comparison',async()=>{
  const rows=await admin.$queryRaw<{distance:number}[]>`SELECT '[1,0,0]'::vector <=> '[1,0,0]'::vector AS distance`;
  expect(rows[0]!.distance).toBe(0);
 });
 it('seeds reference skills idempotently without creating accounts',async()=>{
  command(['scripts/seed.mjs']);command(['scripts/seed.mjs']);expect(await admin.skill.count()).toBe(7);expect(await admin.user.count()).toBe(0);
 });
});
