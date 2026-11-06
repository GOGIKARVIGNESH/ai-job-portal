import {it,expect,vi} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {memoryFixture} from './helpers/profile-memory.js';
import type {MatchingStore} from '../src/matching/store.js';
function fixture(){const f=memoryFixture();const matching:MatchingStore={list:vi.fn().mockResolvedValue({data:[],meta:{}}),detail:vi.fn().mockResolvedValue({})};const app=createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{store:f.auth,config:{origin:'http://localhost:3000',secureCookie:false,rateSecret:'s'.repeat(64)}},matching});return {...f,matching,app};}
it('candidate identity comes exclusively from the authenticated session',async()=>{const f=fixture(),a=f.actor('candidate');expect((await request(f.app).get('/api/v1/recommendations/me?workMode=remote').set('Cookie',a.cookie)).status).toBe(200);expect(f.matching.list).toHaveBeenCalledWith(a.user.id,{limit:20,workMode:'remote'});});
it('rejects anonymous and recruiter access before calling the matching store',async()=>{const f=fixture();expect((await request(f.app).get('/api/v1/recommendations/me')).status).toBe(401);expect((await request(f.app).get('/api/v1/recommendations/me').set('Cookie',f.actor('recruiter').cookie)).status).toBe(403);expect(f.matching.list).not.toHaveBeenCalled();});
it('rejects identity injection and invalid job IDs',async()=>{const f=fixture(),a=f.actor('candidate');expect((await request(f.app).get('/api/v1/recommendations/me?candidateId=another').set('Cookie',a.cookie)).status).toBe(422);expect((await request(f.app).get('/api/v1/jobs/invalid/match').set('Cookie',a.cookie)).status).toBe(422);expect(f.matching.list).not.toHaveBeenCalled();expect(f.matching.detail).not.toHaveBeenCalled();});
it('returns rate limiting with retry guidance',async()=>{const f=fixture(),a=f.actor('candidate');vi.spyOn(f.auth,'consumeLimit').mockResolvedValue(31);const r=await request(f.app).get('/api/v1/recommendations/me').set('Cookie',a.cookie);expect(r.status).toBe(429);expect(r.headers['retry-after']).toBe('60');expect(f.matching.list).not.toHaveBeenCalled();});
it('keeps personalized responses out of caches',async()=>{const f=fixture(),a=f.actor('candidate');const r=await request(f.app).get('/api/v1/recommendations/me').set('Cookie',a.cookie);expect(r.headers['cache-control']).toBe('no-store');});
