import {it,expect,vi} from 'vitest';
import type {PrismaClient} from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {memoryFixture} from './helpers/profile-memory.js';
function fixture(){const f=memoryFixture(),transaction=vi.fn(),db={$transaction:transaction} as unknown as PrismaClient;return {...f,transaction,app:createApp({logger:pino({level:'silent'}),probe:async()=>{},insights:db,auth:{store:f.auth,config:{origin:'http://localhost:3000',secureCookie:false,rateSecret:'s'.repeat(64)}}})};}
it('leaves unknown endpoints public 404 and health public 200',async()=>{const f=fixture();expect((await request(f.app).get('/api/v1/not-implemented')).status).toBe(404);expect((await request(f.app).get('/api/v1/health/live')).status).toBe(200);expect(f.transaction).not.toHaveBeenCalled();});
it('requires authentication for new overview and ranking routes',async()=>{const f=fixture();for(const path of ['/api/v1/workspace/overview','/api/v1/recruiter/jobs/11111111-1111-4111-8111-111111111111/ranking'])expect((await request(f.app).get(path)).status).toBe(401);expect(f.transaction).not.toHaveBeenCalled();});
it('denies candidates before ranking queries run',async()=>{const f=fixture();expect((await request(f.app).get('/api/v1/recruiter/jobs/11111111-1111-4111-8111-111111111111/ranking').set('Cookie',f.actor('candidate').cookie)).status).toBe(403);expect(f.transaction).not.toHaveBeenCalled();});
it('validates ranking input before database queries',async()=>{const f=fixture();expect((await request(f.app).get('/api/v1/recruiter/jobs/invalid/ranking').set('Cookie',f.actor('recruiter').cookie)).status).toBe(422);expect(f.transaction).not.toHaveBeenCalled();});
it('throttles expensive recruiter ranking and gives retry guidance',async()=>{const f=fixture();vi.spyOn(f.auth,'consumeLimit').mockResolvedValue(31);const r=await request(f.app).get('/api/v1/recruiter/jobs/11111111-1111-4111-8111-111111111111/ranking').set('Cookie',f.actor('recruiter').cookie);expect(r.status).toBe(429);expect(r.headers['retry-after']).toBe('60');expect(f.transaction).not.toHaveBeenCalled();});
it('rejects dashboard identity injection',async()=>{const f=fixture();expect((await request(f.app).get('/api/v1/workspace/overview?userId=other').set('Cookie',f.actor('candidate').cookie)).status).toBe(422);expect(f.transaction).not.toHaveBeenCalled();});
