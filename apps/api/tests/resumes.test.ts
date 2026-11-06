import {describe,it,expect} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validateUpload,storagePath,storeFile,loadFile} from '../src/resumes/storage.js';
import {resumeConfirmSchema} from '@job-portal/contracts';
const pdf=Buffer.from('%PDF-1.4\n%%EOF');
describe('M7 upload boundaries and private storage',()=>{
 it('accepts matching PDF header, suffix, MIME and size for subsequent structural validation',()=>expect(validateUpload('resume.pdf','application/pdf',pdf).filename).toBe('resume.pdf'));
 it.each(['../resume.pdf','C:\\resume.pdf','/resume.pdf','bad\u0000.pdf','.resume.pdf'])('rejects unsafe filename %s',name=>expect(()=>validateUpload(name,'application/pdf',pdf)).toThrow());
 it.each([['resume.docx','application/pdf',pdf],['resume.pdf','text/plain',pdf],['resume.pdf','application/pdf',Buffer.from('not pdf')]])('rejects extension/MIME/signature mismatch %s',(name,mime,bytes)=>expect(()=>validateUpload(name as string,mime as string,bytes as Buffer)).toThrow());
 it('rejects empty and oversized data',()=>{for(const bytes of [Buffer.alloc(0),Buffer.alloc(5242881)])expect(()=>validateUpload('resume.pdf','application/pdf',bytes)).toThrow();});
 it('normalizes display filename without using it as the key',()=>expect(validateUpload('Résumé.pdf','application/pdf',pdf).filename).toBe('R_sum_.pdf'));
 it.each(['../a','/tmp/a','m6-fixtures/old','abcd'])('rejects storage traversal/nonopaque key %s',key=>expect(()=>storagePath('/tmp',key)).toThrow());
 it('writes exclusively, verifies content integrity, refuses collisions and missing files',async()=>{const root=await mkdtemp(join(tmpdir(),'m7-storage-')),key=randomUUID();try{const {sha256}=validateUpload('resume.pdf','application/pdf',pdf);await storeFile(root,key,pdf);expect(await loadFile(root,key,sha256)).toEqual(pdf);await expect(storeFile(root,key,pdf)).rejects.toThrow();await writeFile(storagePath(root,key),'tampered');await expect(loadFile(root,key,sha256)).rejects.toThrow();await expect(loadFile(root,randomUUID(),sha256)).rejects.toThrow();}finally{await rm(root,{recursive:true,force:true});}});
 it('requires profile and resume versions and validated correction fields',()=>{expect(resumeConfirmSchema.safeParse({expectedProfileVersion:1,correctedProfile:{}}).success).toBe(false);});
});
