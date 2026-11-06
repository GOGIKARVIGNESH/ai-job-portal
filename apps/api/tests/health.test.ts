import { describe,it,expect } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
const logger=pino({level:'silent'});
describe('health boundary',()=>{
  it('liveness works without database access',async()=>{
    const app=createApp({logger,probe:async()=>{throw new Error('offline');}});
    const res=await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
  it('readiness requires the dependency probe',async()=>{
    const res=await request(createApp({logger,probe:async()=>{}})).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
  });
  it('dependency failure is 503 without credentials',async()=>{
    const app=createApp({logger,probe:async()=>{throw new Error('postgres://secret-password');}});
    const res=await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);expect(JSON.stringify(res.body)).not.toContain('secret-password');
  });
  it('unknown APIs stay JSON 404 rather than SPA success',async()=>{
    const res=await request(createApp({logger,probe:async()=>{}})).get('/api/v1/jobs');
    expect(res.status).toBe(404);expect(res.body.error.code).toBe('NOT_FOUND');
  });
  it('configuration fails closed and omits raw secret values',()=>{
    expect(()=>readConfig({DATABASE_URL:'secret-value',PORT:'bad'})).toThrow('Invalid configuration fields');
    try{readConfig({DATABASE_URL:'secret-value'});}catch(e){expect(String(e)).not.toContain('secret-value');}
  });
});
