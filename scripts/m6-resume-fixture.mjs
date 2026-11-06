// @ts-check
// Explicit development fixture, never run by seed/startup. No file upload or parsing.
import {PrismaClient} from '@prisma/client';
import {createHash} from 'node:crypto';
const email=process.argv[2]?.trim().toLowerCase();
if(!email||!email.includes('@'))throw new Error('Usage: npm run m6:resume-fixture -- candidate@example.com');
const url=new URL(process.env.MIGRATION_DATABASE_URL??'');
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||process.env.NODE_ENV==='production')throw new Error('Controlled M6 fixtures are restricted to a local development database');
const db=new PrismaClient({datasources:{db:{url:url.toString()}}});
try{
 const user=await db.user.findUnique({where:{emailNormalized:email},select:{id:true,role:true,candidate:{select:{userId:true}}}});
 if(!user||user.role!=='candidate'||!user.candidate)throw new Error('Sign in as this candidate and save a profile first; this command never creates accounts');
 const objectKey=`m6-fixtures/${user.id}/controlled-resume.pdf`;
 const resume=await db.resume.upsert({where:{objectKey},create:{candidateId:user.id,objectKey,originalFilename:'M6 controlled fixture — no uploaded file.pdf',mediaType:'application/pdf',byteSize:1,sha256:createHash('sha256').update('M6 metadata-only controlled fixture').digest('hex'),status:'ready'},update:{}});
 console.log(JSON.stringify({resumeId:resume.id,status:resume.status,notice:'Controlled metadata-only fixture. No file exists, was uploaded or parsed. No download is implemented.'}));
}finally{await db.$disconnect();}
