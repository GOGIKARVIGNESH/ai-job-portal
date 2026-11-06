import {createConnection} from 'node:net';
import {ApiError} from '../errors.js';
export type FileScanner=(bytes:Buffer)=>Promise<void>;
/** Private ClamAV INSTREAM transport; never logs content or original filenames. */
export function clamScanner(host:string,port=3310):FileScanner {
 return bytes=>new Promise((resolve,reject)=>{
  const socket=createConnection({host,port});let response='';let done=false;
  const finish=(error?:Error)=>{if(done)return;done=true;socket.destroy();if(error)reject(error);else resolve();};
  const unavailable=()=>finish(new ApiError(503,'SCANNER_UNAVAILABLE','File security scanning is temporarily unavailable. Try again later.'));
  socket.setTimeout(15000,unavailable);socket.on('error',unavailable);socket.on('end',()=>{if(!done)unavailable();});
  socket.on('connect',()=>{const length=Buffer.alloc(4);length.writeUInt32BE(bytes.length);socket.write(Buffer.from('zINSTREAM\0'));if(bytes.length){socket.write(length);socket.write(bytes);}socket.write(Buffer.alloc(4));});
  socket.on('data',chunk=>{
   response+=chunk.toString('utf8');if(response.length>1024)return unavailable();if(!response.includes('\0'))return;
   const result=response.split('\0')[0];
   if(result==='stream: OK')finish();
   else if(result?.endsWith(' FOUND'))finish(new ApiError(422,'FILE_BLOCKED','This file was blocked by security scanning.'));
   else unavailable();
  });
 });
}
