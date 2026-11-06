import {mkdir,open,readFile} from 'node:fs/promises';
import {resolve,join,dirname,isAbsolute} from 'node:path';
import {constants,existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ApiError} from '../errors.js';
export const maxResumeBytes=5*1024*1024;
export function storageRoot(env:NodeJS.ProcessEnv=process.env,cwd=process.cwd()):string {
 const configured=env.RESUME_STORAGE_ROOT??'.private/resumes';
 if(!configured.trim())throw new Error('INVALID_STORAGE_ROOT');
 if(isAbsolute(configured))return resolve(configured);
 for(let directory=resolve(cwd);;directory=dirname(directory)){
  const manifest=join(directory,'package.json');
  if(existsSync(manifest)&&existsSync(join(directory,'compose.yaml'))&&JSON.parse(readFileSync(manifest,'utf8')).name==='job-portal')return resolve(directory,configured);
  if(dirname(directory)===directory)break;
 }
 throw new Error('ABSOLUTE_STORAGE_ROOT_REQUIRED');
}
export function storagePath(root:string,key:string){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key))throw new ApiError(404,'NOT_FOUND','File unavailable');return join(resolve(root),key);}
export function validateUpload(name:string,media:string,bytes:Buffer){
 name=name.normalize('NFKC');
 if(bytes.length===0||bytes.length>maxResumeBytes)throw new ApiError(413,'FILE_SIZE','Upload a nonempty file up to 5 MiB');
 if(/[\\/]/.test(name)||[...name].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)||name.startsWith('.')||name.length>160)throw new ApiError(422,'UNSAFE_FILENAME','Use a simple filename without paths');
 const filename=name.normalize('NFKC').replace(/[^a-zA-Z0-9._ -]/g,'_');
 const pdf=filename.toLowerCase().endsWith('.pdf')&&media==='application/pdf'&&bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-1024).includes(Buffer.from('%%EOF'));
 const docx=filename.toLowerCase().endsWith('.docx')&&media==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'&&bytes.subarray(0,4).equals(Buffer.from([80,75,3,4]));
 if(!pdf&&!docx)throw new ApiError(422,'INVALID_FILE_TYPE','Upload a PDF or DOCX with matching content and media type');
 return {filename,sha256:createHash('sha256').update(bytes).digest('hex')};
}
export async function storeFile(root:string,key:string,bytes:Buffer){await mkdir(root,{recursive:true,mode:0o700});const file=await open(storagePath(root,key),'wx',0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}}
export async function loadFile(root:string,key:string,hash:string){
 try{const file=await open(storagePath(root,key),constants.O_RDONLY|constants.O_NOFOLLOW);let bytes:Buffer;try{if((await file.stat()).size>maxResumeBytes)throw Error();bytes=await readFile(file);}finally{await file.close();}if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error();return bytes;}
 catch{throw new ApiError(404,'FILE_UNAVAILABLE','Private file is unavailable');}
}
