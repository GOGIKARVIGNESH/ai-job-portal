import {PrismaClient} from '@prisma/client';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
const db=new PrismaClient();
try{
 const root=resolve(process.env.RESUME_STORAGE_ROOT??'.private/resumes');let checked=0,legacy=0;
 const records=await db.resume.findMany({where:{deletedAt:null},select:{objectKey:true,sha256:true,byteSize:true,status:true,safeFile:true}});
 for(const row of records){
  if(row.objectKey.startsWith('m6-fixtures/')&&!row.safeFile){legacy++;continue;}
  // Terminal failed file cleanup may have removed bytes by retention policy.
  if(row.status==='failed')continue;
  if(!/^[0-9a-f-]{36}$/.test(row.objectKey))throw new Error('UNSAFE_STORAGE_KEY');
  const file=resolve(root,row.objectKey);if(!file.startsWith(root+sep))throw new Error('UNSAFE_STORAGE_KEY');
  const bytes=await readFile(file);if(bytes.length!==row.byteSize||createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw new Error('RESTORE_FILE_MISMATCH');checked++;
 }
 await db.$queryRaw`SELECT '[1,0,0]'::vector <=> '[1,0,0]'::vector`;
 console.log(JSON.stringify({restore:'integrity_checked',users:await db.user.count(),jobs:await db.job.count(),applications:await db.application.count(),resumesChecked:checked,legacyMetadataOnly:legacy}));
}catch{console.error('RESTORE_INTEGRITY_FAILED');process.exitCode=1;}finally{await db.$disconnect();}
