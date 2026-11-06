import type {FileScanner} from './scanner.js';
import {Router,json,raw,type RequestHandler} from 'express';
import {randomUUID,createHmac} from 'node:crypto';
import {type PrismaClient,Prisma} from '@prisma/client';
import {z} from 'zod';
import {resumeConfirmSchema,resumeVersionSchema} from '@job-portal/contracts';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import {assertOrigin,assertCsrf} from '../auth/security.js';
import type {AuthStore,AuthConfig,SessionRecord} from '../auth/types.js';
import {ApiError} from '../errors.js';
import {parse} from '../jobs/prisma-store.js';
import {saveProfileInTransaction} from '../profiles/prisma-store.js';
import {validateUpload,storeFile,loadFile} from './storage.js';
const missing=()=>new ApiError(404,'NOT_FOUND','Resume not found');
const conflict=()=>new ApiError(409,'VERSION_CONFLICT','Resume or profile changed. Reload before continuing.');
export function resumeRouter(db:PrismaClient,root:string,auth:AuthStore,config:AuthConfig,scan?:FileScanner){
 const router=Router();
 const retentionDays=parse(z.coerce.number().int().min(1).max(365),process.env.RESUME_DRAFT_DAYS??30);
 const guard:RequestHandler=(req,res,next)=>{res.setHeader('Cache-Control','no-store');if(['POST','DELETE'].includes(req.method)){assertOrigin(req,config);assertCsrf(req,res.locals.session as SessionRecord);}next();};
 router.use(requireAuth(auth,config),guard);
 const actor=(res:{locals:Record<string,unknown>})=>res.locals.principal as Principal;
 const candidate=requireRole('candidate');
 const uploadLimit=parse(z.coerce.number().int().min(1).max(100),process.env.RESUME_UPLOADS_PER_HOUR??10);
 const throttle:RequestHandler=async(_req,res,next)=>{const key=createHmac('sha256',config.rateSecret).update('resume-upload:'+actor(res).id).digest('hex');if(await auth.consumeLimit(key,3600000,new Date())>uploadLimit){res.setHeader('Retry-After','3600');throw new ApiError(429,'RATE_LIMITED','Upload limit reached. Try again later.');}next();};
 const owned=async(id:string,user:string)=>{const r=await db.resume.findFirst({where:{id,candidateId:user,deletedAt:null}});if(!r)throw missing();return r;};
 router.post('/',candidate,throttle,raw({type:'multipart/form-data',limit:6*1024*1024}),async(req,res)=>{
  if(!req.is('multipart/form-data')||!Buffer.isBuffer(req.body))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use multipart/form-data');
  let form:FormData;try{form=await new Response(new Uint8Array(req.body),{headers:{'Content-Type':req.get('Content-Type')!}}).formData();}catch{throw new ApiError(422,'INVALID_UPLOAD','Malformed multipart file');}
  const entries=[...form.entries()];const file=form.get('file');if(entries.length!==1||!(file instanceof File))throw new ApiError(422,'INVALID_UPLOAD','Provide exactly one file field');
  const bytes=Buffer.from(await file.arrayBuffer());const checked=validateUpload(file.name,file.type,bytes),id=randomUUID();
  // Store first, then commit metadata+task together. An ambiguous commit never deletes bytes;
  // the worker reconciles unreferenced objects older than 24 hours.
  if(scan)await scan(bytes);
  try{await storeFile(root,id,bytes);}catch{throw new ApiError(503,'STORAGE_UNAVAILABLE','Private storage is temporarily unavailable. Try again later.');}
  await db.$queryRaw`SELECT public.resume_upload(${id}::uuid,${actor(res).id}::uuid,${checked.filename},${file.type},${bytes.length}::integer,${checked.sha256})`;
  res.status(202).json({data:{id,status:'uploaded',statusUrl:'/api/v1/resumes/'+id+'/status'}});
 });
 router.get('/:id/status',candidate,async(req,res)=>{
  const r=await owned(parse(z.string().uuid(),req.params.id),actor(res).id);
  const task=await db.processingTask.findFirst({where:{targetId:r.id,kind:'resume_parse'}});
  const extraction=await db.resumeExtraction.findFirst({where:{resumeId:r.id,expiresAt:{gt:new Date()}}});
  res.json({data:{id:r.id,originalFilename:r.originalFilename,status:r.status,version:r.version,safeFile:r.safeFile,safeErrorCode:r.safeErrorCode,createdAt:r.createdAt.toISOString(),reviewedAt:r.reviewedAt?.toISOString()??null,retryAvailable:task?.state==='queued'&&task.attemptCount>0&&task.attemptCount<3,warnings:r.status==='ready'?[]:extraction?.warnings??[]}});
 });
 router.get('/:id/extraction',candidate,async(req,res)=>{
  const r=await owned(parse(z.string().uuid(),req.params.id),actor(res).id);
  const e=await db.resumeExtraction.findFirst({where:{resumeId:r.id,expiresAt:{gt:new Date()}}});
  if(!e)throw new ApiError(404,'EXTRACTION_UNAVAILABLE','Extraction is not available or its draft retention period has expired');
  res.json({data:{proposedProfile:e.proposedProfile,evidence:e.evidence,parserVersion:e.parserVersion,warnings:e.warnings}});
 });
 router.post('/:id/confirm',candidate,json({limit:'256kb'}),async(req,res)=>{
  const input=parse(resumeConfirmSchema,req.body),id=parse(z.string().uuid(),req.params.id),user=actor(res).id;
  await owned(id,user);
  const profile=await db.$transaction(async tx=>{
   // Same profile-before-resume lock order as application submission.
   const profile=await saveProfileInTransaction(tx,user,{...input.correctedProfile,expectedVersion:input.expectedProfileVersion});
   const extraction=await tx.resumeExtraction.findFirst({where:{resumeId:id,expiresAt:{gt:new Date()}}});
   const provenance={schemaVersion:1,confirmedProfile:profile,automaticProposal:extraction?.proposedProfile??null,evidence:extraction?.evidence?Object.fromEntries(Object.entries(extraction.evidence as Record<string,unknown>).filter(([key])=>key.startsWith('skill:'))):null,parserVersion:extraction?.parserVersion??null,confirmation:'candidate_reviewed_or_corrected'};
   const result=await tx.$queryRaw<{ok:boolean}[]>`SELECT public.resume_confirm(${id}::uuid,${user}::uuid,${input.expectedResumeVersion}::integer,${JSON.stringify(provenance)}::jsonb,${retentionDays}::integer) AS ok`;
   if(!result[0]?.ok)throw conflict();
   // Only exact accepted automatic skill suggestions retain resume provenance.
   const proposed=(extraction?.proposedProfile??{}) as {skillIds?:string[]};
   for(const skillId of input.correctedProfile.skillIds.filter(s=>proposed.skillIds?.includes(s)))await tx.candidateSkill.update({where:{candidateId_skillId:{candidateId:user,skillId}},data:{source:'resume',evidenceRef:id}});
   return profile;
  }).catch((error:unknown)=>{if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(error.code))throw conflict();throw error;});res.json({data:profile});
 });
 router.post('/:id/retry',candidate,json({limit:'4kb'}),async(req,res)=>{const id=parse(z.string().uuid(),req.params.id),input=parse(resumeVersionSchema,req.body);await owned(id,actor(res).id);const result=await db.$queryRaw<{ok:boolean}[]>`SELECT public.resume_retry(${id}::uuid,${actor(res).id}::uuid,${input.expectedResumeVersion}::integer) AS ok`;if(!result[0]?.ok)throw new ApiError(409,'RETRY_UNAVAILABLE','Only a queued retry may be accelerated; attempts cannot be reset');res.status(202).json({data:{accepted:true}});});
 router.delete('/:id',candidate,async(req,res)=>{const id=parse(z.string().uuid(),req.params.id);const result=await db.$queryRaw<{result:string}[]>`SELECT public.resume_remove(${id}::uuid,${actor(res).id}::uuid) AS result`;if(result[0]?.result==='missing')throw missing();if(result[0]?.result==='retained')throw new ApiError(409,'RESUME_RETAINED','This resume is retained as evidence for an application and cannot be removed');res.status(202).json({data:{accepted:true}});});
 router.get('/:id/download',async(req,res)=>{
  const id=parse(z.string().uuid(),req.params.id),user=actor(res);
  const where:Prisma.ResumeWhereInput=user.role==='candidate'?{candidateId:user.id}:{applications:{some:{job:{company:{ownerUserId:user.id}}}}};
  const r=await db.resume.findFirst({where:{id,deletedAt:null,...where}});if(!r)throw missing();
  if(!r.safeFile)throw new ApiError(409,'FILE_UNAVAILABLE','This file has not passed validation or is a metadata-only fixture');
  const bytes=await loadFile(root,r.objectKey,r.sha256);
  if(scan)await scan(bytes);
  res.setHeader('Content-Type',r.mediaType);res.setHeader('Content-Disposition',`attachment; filename="${r.originalFilename.replace(/[^a-zA-Z0-9._ -]/g,'_')}"`);res.setHeader('X-Content-Type-Options','nosniff');res.send(bytes);
 });
 return router;
}
