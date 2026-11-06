import {beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {ApiError} from '../src/errors.js';
import {randomUUID} from 'node:crypto';
import {verifyPassword} from '../src/auth/password.js';
import {tokenHash} from '../src/auth/security.js';
import type {Account,AuthStore,SessionRecord} from '../src/auth/types.js';
import {readConfig} from '../src/config.js';

const users=new Map<string,Account>(),sessions=new Map<string,SessionRecord>();
const limits=new Map<string,{count:number;expires:number}>();
const config={origin:'http://localhost:3000',secureCookie:false,rateSecret:'s'.repeat(64)};
// This adapter tests HTTP/auth logic only. PostgreSQL has a separate integration suite.
const store:AuthStore={
 async findUser(email){return [...users.values()].find(u=>u.emailNormalized===email)??null;},
 async createUser(data){if([...users.values()].some(u=>u.emailNormalized===data.emailNormalized))throw new ApiError(409,'ACCOUNT_EXISTS','Account exists');const user={...data,id:randomUUID(),state:'active' as const};users.set(user.id,user);return user;},
 async getSession(id){const session=sessions.get(id);return session?{session,user:users.get(session.userId??'')??null}:null;},
 async createSession(data){sessions.set(data.id,data);},
 async rotateSession(id,data){if(!sessions.delete(id))return false;sessions.set(data.id,data);return true;},
 async touchSession(id,expiry){const session=sessions.get(id);if(session)session.idleExpiresAt=expiry;},
 async deleteSession(id){sessions.delete(id);},
 async consumeLimit(key,window,now){let entry=limits.get(key);if(!entry || entry.expires<=now.getTime()){entry={count:0,expires:now.getTime()+window};limits.set(key,entry);}return ++entry.count;},
};
const app=()=>createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{store,config}});
const account={email:'person@example.test',displayName:'Person',role:'candidate',password:'this is a long password'};
async function setup(){const agent=request.agent(app());const res=await agent.get('/api/v1/auth/csrf');expect(res.status).toBe(200);return {agent,csrf:res.body.data.csrfToken as string,cookie:res.headers['set-cookie']![0]!.split(';')[0]!};}
async function register(){const s=await setup();expect((await s.agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',s.csrf).send(account)).status).toBe(201);return s;}
async function login(){const s=await register();const res=await s.agent.post('/api/v1/auth/login').set('Origin',config.origin).set('X-CSRF-Token',s.csrf).send({email:account.email,password:account.password});expect(res.status).toBe(200);return {...s,login:res};}
beforeEach(()=>{users.clear();sessions.clear();limits.clear();});
describe('authentication HTTP boundary (test store)',()=>{
 it('hashes passwords with Argon2id and keeps registration anonymous',async()=>{const {agent}=await register();const user=[...users.values()][0]!;expect(user.passwordHash).toMatch(/^\$argon2id\$v=19\$/);expect(user.passwordHash.split('$')[3]!.split(',').sort()).toEqual(['m=19456','p=1','t=2']);expect(await verifyPassword(user.passwordHash,account.password)).toBe(true);expect((await agent.get('/api/v1/auth/me')).status).toBe(401);});
 it('normalizes email and rejects duplicates',async()=>{const {agent,csrf}=await register();expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({...account,email:account.email.toUpperCase()})).status).toBe(409);expect(users.size).toBe(1);});
 it('validates passwords, role and unknown fields',async()=>{const {agent,csrf}=await setup();for(const body of [{...account,password:'short'},{...account,role:'admin'},{...account,ownerId:'injected'}])expect((await agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf).send(body)).status).toBe(422);});
 it('requires both Origin and CSRF and blocks cross-site CSRF reads',async()=>{const {agent,csrf}=await setup();for(const [origin,token] of [['https://evil.test',csrf],[config.origin,'0'.repeat(64)],['',csrf]] as const)expect((await agent.post('/api/v1/auth/register').set('Origin',origin).set('X-CSRF-Token',token).send(account)).status).toBe(403);expect((await agent.get('/api/v1/auth/csrf').set('Sec-Fetch-Site','cross-site')).status).toBe(403);});
 it('binds tokens to sessions',async()=>{const a=await setup(),b=await setup();expect((await a.agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',b.csrf).send(account)).status).toBe(403);});
 it('rotates session/CSRF, hashes stored cookie token, and hides password fields',async()=>{const s=await login();const newCookie=s.login.headers['set-cookie']![0]!.split(';')[0]!;expect(newCookie).not.toBe(s.cookie);expect(sessions.has(tokenHash(newCookie.split('=')[1]!))).toBe(true);expect((await request(app()).get('/api/v1/auth/me').set('Cookie',s.cookie)).status).toBe(401);const me=await s.agent.get('/api/v1/auth/me');expect(me.status).toBe(200);expect(Object.keys(me.body.data).sort()).toEqual(['displayName','email','id','role']);expect((await s.agent.get('/api/v1/auth/csrf')).body.data.csrfToken).not.toBe(s.csrf);});
 it('revokes logout and clears cookie',async()=>{const {agent}=await login();const csrf=(await agent.get('/api/v1/auth/csrf')).body.data.csrfToken;expect((await agent.post('/api/v1/auth/logout').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({})).status).toBe(204);expect(sessions.size).toBe(0);expect((await agent.get('/api/v1/auth/me')).status).toBe(401);});
 it.each(['idle','absolute','suspended'])('rejects %s session',async kind=>{const {agent}=await login();const session=[...sessions.values()][0]!;if(kind==='idle')session.idleExpiresAt=new Date(0);if(kind==='absolute')session.absoluteExpiresAt=new Date(0);if(kind==='suspended')[...users.values()][0]!.state='suspended';expect((await agent.get('/api/v1/auth/me')).status).toBe(401);expect(sessions.size).toBe(0);});
 it('caps idle refresh at absolute expiry',async()=>{const {agent}=await login();const session=[...sessions.values()][0]!;session.absoluteExpiresAt=new Date(Date.now()+5000);await agent.get('/api/v1/auth/me');expect(session.idleExpiresAt).toEqual(session.absoluteExpiresAt);});
 it('rejects malformed/duplicate session cookies',async()=>{const {login:res}=await login();const cookie=res.headers['set-cookie']![0]!.split(';')[0]!;for(const value of ['jp.sid=bad',cookie+'; '+cookie])expect((await request(app()).get('/api/v1/auth/me').set('Cookie',value)).status).toBe(401);});
 it('returns generic errors and throttles failed login attempts',async()=>{const {agent,csrf}=await register();for(let i=0;i<5;i++){const r=await agent.post('/api/v1/auth/login').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({email:account.email,password:'wrong'});expect(r.status).toBe(401);expect(r.body.error.code).toBe('INVALID_CREDENTIALS');}const r=await agent.post('/api/v1/auth/login').set('Origin',config.origin).set('X-CSRF-Token',csrf).send({email:account.email,password:account.password});expect(r.status).toBe(429);expect(r.headers['retry-after']).toBe('60');});
 it('handles concurrent login rotation',async()=>{const {cookie,csrf}=await register();const responses=await Promise.all([1,2].map(()=>request(app()).post('/api/v1/auth/login').set('Cookie',cookie).set('Origin',config.origin).set('X-CSRF-Token',csrf).send({email:account.email,password:account.password})));expect(responses.map(r=>r.status).sort()).toEqual([200,409]);});
 it('rejects malformed JSON, non-JSON content and oversized requests',async()=>{const {agent,csrf}=await setup();const post=()=>agent.post('/api/v1/auth/register').set('Origin',config.origin).set('X-CSRF-Token',csrf);expect((await post().type('json').send('{')).status).toBe(400);expect((await post().type('form').send(account)).status).toBe(415);expect((await post().send({large:'x'.repeat(270000)})).status).toBe(413);});
 it('adds secure cookie attributes in HTTPS mode',async()=>{const secure=createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{store,config:{...config,secureCookie:true}}});const r=await request(secure).get('/api/v1/auth/csrf');const cookie=r.headers['set-cookie']![0]!;for(const part of ['__Host-jp.sid=','HttpOnly','Secure','SameSite=Lax','Path=/'])expect(cookie).toContain(part);expect(cookie).not.toContain('Domain=');expect(r.headers['cache-control']).toBe('no-store');});
 it('validates HTTPS, origin and rate secret configuration',()=>{const base={DATABASE_URL:'postgresql://user:pass@localhost/db',AUTH_RATE_SECRET:'a'.repeat(64)};expect(readConfig(base).COOKIE_SECURE).toBe(false);expect(()=>readConfig({...base,APP_ORIGIN:'http://example.com'})).toThrow();expect(()=>readConfig({...base,APP_ORIGIN:'https://example.com'})).toThrow();expect(()=>readConfig({...base,APP_ORIGIN:'https://example.com/path',COOKIE_SECURE:'true'})).toThrow();expect(readConfig({...base,APP_ORIGIN:'https://example.com',COOKIE_SECURE:'true'}).COOKIE_SECURE).toBe(true);});
});
