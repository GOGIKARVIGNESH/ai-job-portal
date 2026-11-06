import {describe,it,expect} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import type {PrismaClient,Prisma} from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {storeFile} from '../src/resumes/storage.js';
import {memoryFixture} from './helpers/profile-memory.js';
import {binaryResponse} from './support/binary-response.js';
// HTTP/storage regression only: database lookup is a test double. Real ownership
// and persistence remain covered by the unchanged/strengthened PostgreSQL suites.
describe('real private file bytes over HTTP (test metadata lookup)',()=>{
 for(const role of ['candidate','recruiter'] as const)for(const [extension,mediaType] of [['pdf','application/pdf'],['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document']]){
  it(`${role} receives exact ${extension} bytes and private attachment headers`,async()=>{
   const root=await mkdtemp(join(tmpdir(),'download-')),id=randomUUID();
   const bytes=await readFile('fixtures/resumes/synthetic.'+extension);
   const fixture=memoryFixture(),actor=fixture.actor(role);
   const metadata={id,originalFilename:'synthetic.'+extension,objectKey:id,sha256:createHash('sha256').update(bytes).digest('hex'),safeFile:true,mediaType};
   const db={resume:{findFirst:async({where}:{where:Prisma.ResumeWhereInput})=>{expect(where).toEqual({id,deletedAt:null,...(role==='candidate'?{candidateId:actor.user.id}:{applications:{some:{job:{company:{ownerUserId:actor.user.id}}}}})});return metadata;}}} as unknown as PrismaClient;
   const app=createApp({logger:pino({level:'silent'}),probe:async()=>{},auth:{store:fixture.auth,config:{origin:'http://localhost:3000',secureCookie:false,rateSecret:'a'.repeat(64)}},resumes:{db,root}});
   try{
    await storeFile(root,id,bytes);
    const response=await request(app).get('/api/v1/resumes/'+id+'/download').set('Cookie',actor.cookie).buffer(true).parse(binaryResponse);
    expect(response.status).toBe(200);expect(response.headers['content-type']).toBe(mediaType);
    expect(response.headers['content-disposition']).toBe(`attachment; filename="synthetic.${extension}"`);
    expect(response.headers['cache-control']).toBe('no-store');expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(Number(response.headers['content-length'])).toBe(bytes.length);expect(Buffer.isBuffer(response.body)).toBe(true);expect(response.body).toEqual(bytes);
    // Independent HTTP client confirms the parser did not manufacture the bytes.
    const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
    try{const address=server.address();if(!address||typeof address==='string')throw Error('Missing port');const raw=await fetch(`http://127.0.0.1:${address.port}/api/v1/resumes/${id}/download`,{headers:{Cookie:actor.cookie}});expect(raw.status).toBe(200);expect(Buffer.from(await raw.arrayBuffer())).toEqual(bytes);}finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
   }finally{await rm(root,{recursive:true,force:true});}
  });
 }
});
