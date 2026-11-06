import {it,expect} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {storageRoot} from '../src/resumes/storage.js';
it.each(['','apps/api','apps/api/dist','services/ai-worker'])('resolves local private storage from project workspace %s',sub=>{
 const root=mkdtempSync(join(tmpdir(),'storage-root-'));
 try{
  writeFileSync(join(root,'package.json'),JSON.stringify({name:'job-portal'}));writeFileSync(join(root,'compose.yaml'),'');
  const cwd=join(root,sub);mkdirSync(cwd,{recursive:true});
  expect(storageRoot({},cwd)).toBe(join(root,'.private/resumes'));
  expect(storageRoot({RESUME_STORAGE_ROOT:'custom'},cwd)).toBe(join(root,'custom'));
 }finally{rmSync(root,{recursive:true,force:true});}
});
it('uses absolute container storage without consulting module or project location',()=>{
 expect(storageRoot({RESUME_STORAGE_ROOT:resolve('/private/resumes')},'/app')).toBe(resolve('/private/resumes'));
});
it('requires an absolute path outside a project and rejects empty configuration',()=>{
 const root=mkdtempSync(join(tmpdir(),'storage-external-'));
 try{expect(()=>storageRoot({},root)).toThrow('ABSOLUTE_STORAGE_ROOT_REQUIRED');expect(()=>storageRoot({RESUME_STORAGE_ROOT:''},root)).toThrow('INVALID_STORAGE_ROOT');}
 finally{rmSync(root,{recursive:true,force:true});}
});
