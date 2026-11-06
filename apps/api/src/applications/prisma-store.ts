import {Prisma,type PrismaClient} from '@prisma/client';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {allowedApplicationStatuses,submittedProfileSchema,submittedJobSchema,type Application,type ApplicationSummary,type SavedJob} from '@job-portal/contracts';
import {readProfile} from '../profiles/prisma-store.js';
import {jobInclude,jobView} from '../jobs/prisma-store.js';
import {ApiError} from '../errors.js';
import type {Principal} from '../auth/authorization.js';
import type {ApplicationStore} from './store.js';
const include={resume:true,events:{orderBy:{sequence:'asc' as const}}};
type Row=Prisma.ApplicationGetPayload<{include:typeof include}>;
const missing=()=>new ApiError(404,'NOT_FOUND','Application or job not found');
function scope(actor:Principal):Prisma.ApplicationWhereInput{return actor.role==='candidate'?{candidateId:actor.id}:{job:{company:{ownerUserId:actor.id}}};}
const resumeView=(r:{id:string;originalFilename:string;status:string;createdAt:Date;objectKey:string})=>({id:r.id,originalFilename:r.originalFilename,status:r.status,createdAt:r.createdAt.toISOString(),isFixture:r.objectKey.startsWith('m6-fixtures/')});
function view(r:Row):Application{return {id:r.id,jobId:r.jobId,status:r.status,version:r.version,submittedAt:r.submittedAt.toISOString(),submittedProfile:submittedProfileSchema.parse(r.submittedProfile),submittedJob:submittedJobSchema.parse(r.submittedJob),resume:resumeView(r.resume),history:r.events.map(e=>({id:e.id,sequence:e.sequence,actorUserId:e.actorUserId,fromStatus:e.fromStatus,toStatus:e.toStatus,createdAt:e.createdAt.toISOString()}))};}
function summary(r:Row):ApplicationSummary{const p=submittedProfileSchema.parse(r.submittedProfile),j=submittedJobSchema.parse(r.submittedJob);return {id:r.id,jobId:r.jobId,jobTitle:j.job.title,companyName:j.job.company.name,candidateName:p.profile.displayName,status:r.status,version:r.version,submittedAt:r.submittedAt.toISOString()};}
export function prismaApplicationStore(db:PrismaClient,secret:string):ApplicationStore{
 const sign=(body:string)=>createHmac('sha256',secret).update(body).digest('hex');
 async function page<T>(bindingData:object,query:{cursor?:string|undefined;limit:number},base:Prisma.Sql,ascending:boolean,project:(tx:Prisma.TransactionClient,ids:string[])=>Promise<Map<string,T>>){
  const binding=createHash('sha256').update(JSON.stringify(bindingData)).digest('hex');let anchor:Prisma.Sql=Prisma.sql`TRUE`;
  if(query.cursor){try{const parts=query.cursor.split('.'),[body,signature]=parts;if(parts.length!==2||!body||!signature||signature.length!==64||!timingSafeEqual(Buffer.from(signature),Buffer.from(sign(body))))throw Error();const a=z.object({id:z.string().uuid(),key:z.string().max(100),binding:z.literal(binding)}).strict().parse(JSON.parse(Buffer.from(body,'base64url').toString()));if(!Number.isFinite(Date.parse(a.key)))throw Error();anchor=ascending?Prisma.sql`(p.key,p.id)>(${a.key}::timestamptz,${a.id}::uuid)`:Prisma.sql`(p.key,p.id)<(${a.key}::timestamptz,${a.id}::uuid)`;}catch{throw new ApiError(422,'INVALID_CURSOR','Restart this list; its filters or account changed');}}
  const order=ascending?Prisma.sql`ASC`:Prisma.sql`DESC`;
  return db.$transaction(async tx=>{const rows=await tx.$queryRaw<{id:string;key:string}[]>(Prisma.sql`SELECT p.id,p.key::text AS key FROM (${base}) p WHERE ${anchor} ORDER BY p.key ${order},p.id ${order} LIMIT ${query.limit+1}`);const selected=rows.slice(0,query.limit),hasMore=rows.length>query.limit;const values=await project(tx,selected.map(r=>r.id));const last=selected.at(-1);const body=last&&hasMore?Buffer.from(JSON.stringify({...last,binding})).toString('base64url'):null;return {data:selected.map(r=>values.get(r.id)!),pageInfo:{nextCursor:body?body+'.'+sign(body):null,hasMore}};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async function applicationPage(owner:string,jobId:string|undefined,query:Parameters<ApplicationStore['mine']>[1]&{skillIds?:string[];sort?:string}){
  const filters=Object.fromEntries(Object.entries(query).filter(([key])=>key!=='cursor'));const clauses:Prisma.Sql[]=[jobId?Prisma.sql`a.job_id=${jobId}::uuid AND c.owner_user_id=${owner}::uuid`:Prisma.sql`a.candidate_id=${owner}::uuid`];
  if(query.status)clauses.push(Prisma.sql`a.status::text=${query.status}`);
  for(const id of query.skillIds??[])clauses.push(Prisma.sql`a.submitted_profile->'profile'->'skillIds' @> ${JSON.stringify([id])}::jsonb`);
  return page<ApplicationSummary>({kind:'applications',owner,jobId:jobId??null,filters},query,Prisma.sql`SELECT a.id,a.submitted_at AS key FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=j.company_id WHERE ${Prisma.join(clauses,' AND ')}`,query.sort==='oldest',async(tx,ids)=>new Map((await tx.application.findMany({where:{id:{in:ids}},include})).map(r=>[r.id,summary(r)])));
 }
 return {
  async save(candidate,jobId){await db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM jobs WHERE id=${jobId}::uuid FOR UPDATE`;
   const job=await tx.job.findUnique({where:{id:jobId}});if(!job||['draft','archived'].includes(job.status))throw missing();
   if(await tx.savedJob.findUnique({where:{candidateId_jobId:{candidateId:candidate,jobId}}}))return;
   if(job.status!=='open')throw new ApiError(409,'JOB_CLOSED','Only open jobs can be saved');
   await tx.$executeRaw`INSERT INTO candidate_profiles(user_id) VALUES(${candidate}::uuid) ON CONFLICT(user_id) DO NOTHING`;
   await tx.savedJob.upsert({where:{candidateId_jobId:{candidateId:candidate,jobId}},create:{candidateId:candidate,jobId},update:{}});
  });},
  async unsave(candidate,jobId){await db.savedJob.deleteMany({where:{candidateId:candidate,jobId}});},
  async saved(candidate,query){return page<SavedJob>({kind:'saved',candidate,limit:query.limit},query,Prisma.sql`SELECT job_id AS id,created_at AS key FROM saved_jobs WHERE candidate_id=${candidate}::uuid`,false,async(tx,ids)=>new Map((await tx.savedJob.findMany({where:{candidateId:candidate,jobId:{in:ids}},include:{job:{include:{company:true}}}})).map(r=>[r.jobId,{jobId:r.jobId,title:r.job.title,companyName:r.job.company.name,status:r.job.status,savedAt:r.createdAt.toISOString()}])));},
  async resumes(candidate){return (await db.resume.findMany({where:{candidateId:candidate,deletedAt:null},orderBy:[{createdAt:'desc'},{id:'desc'}]})).map(resumeView);},
  async apply(candidate,jobId,resumeId){try{return await db.$transaction(async tx=>{
   // The same row is locked by job closing's UPDATE; the first transaction to commit decides eligibility.
   await tx.$queryRaw`SELECT id FROM jobs WHERE id=${jobId}::uuid FOR UPDATE`;
   const job=await tx.job.findUnique({where:{id:jobId},include:jobInclude});if(!job||['draft','archived'].includes(job.status))throw missing();if(job.status!=='open')throw new ApiError(409,'JOB_CLOSED','This job is closed');
   if(await tx.application.findUnique({where:{candidateId_jobId:{candidateId:candidate,jobId}}}))throw new ApiError(409,'ALREADY_APPLIED','You have already applied to this job; withdrawal does not permit reapplication');
   await tx.$queryRaw`SELECT user_id FROM candidate_profiles WHERE user_id=${candidate}::uuid FOR UPDATE`;
   const profile=await readProfile(tx,candidate);const skills=await tx.candidateSkill.findMany({where:{candidateId:candidate,confirmedAt:{not:null}}});
   if(!profile||!profile.displayName.trim()||!profile.targetRole?.trim()||!skills.length)throw new ApiError(422,'PROFILE_INCOMPLETE','Save your name, target role and at least one confirmed skill before applying');
   const locked=await tx.$queryRaw<{locked:boolean}[]>`SELECT public.lock_application_resume(${resumeId}::uuid,${candidate}::uuid) AS locked`;
   if(!locked[0]?.locked)throw new ApiError(422,'RESUME_NOT_READY','Select your own ready resume');
   const resume=await tx.resume.findFirst({where:{id:resumeId,candidateId:candidate,deletedAt:null,status:'ready'}});if(!resume)throw new ApiError(422,'RESUME_NOT_READY','Select your own ready resume');
   const user=await tx.user.findUniqueOrThrow({where:{id:candidate},select:{email:true}});const confirmedIds=new Set(skills.map(s=>s.skillId));
   const submittedProfile={schemaVersion:1,resume:{id:resume.id,originalFilename:resume.originalFilename,sha256:resume.sha256,mediaType:resume.mediaType,byteSize:resume.byteSize,version:resume.version,reviewedAt:resume.reviewedAt?.toISOString()??null},profile:{...profile,skillIds:profile.skillIds.filter(id=>confirmedIds.has(id)),skills:profile.skills.filter(s=>confirmedIds.has(s.id))},contact:{email:user.email},confirmedSkills:skills.map(s=>({skillId:s.skillId,source:s.source,confirmedAt:s.confirmedAt!.toISOString(),evidenceRef:s.evidenceRef}))};
   const submittedJob={schemaVersion:1,job:jobView(job)};
   return view(await tx.application.create({data:{candidateId:candidate,jobId,resumeId,submittedProfile:submittedProfile as Prisma.InputJsonValue,submittedJob:submittedJob as Prisma.InputJsonValue,events:{create:{actorUserId:candidate,fromStatus:null,toStatus:'submitted',sequence:1}}},include}));
  });}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ApiError(409,'ALREADY_APPLIED','You have already applied to this job');throw e;}},
  mine:(candidate,query)=>applicationPage(candidate,undefined,query),
  async applicants(owner,jobId,query){if(!await db.job.findFirst({where:{id:jobId,company:{ownerUserId:owner}},select:{id:true}}))throw missing();return applicationPage(owner,jobId,query);},
  async detail(actor,id){const r=await db.application.findFirst({where:{id,...scope(actor)},include});if(!r)throw missing();return view(r);},
  async status(actor,id,{expectedVersion,status}){return db.$transaction(async tx=>{
   const r=await tx.application.findFirst({where:{id,...scope(actor)},include});if(!r)throw missing();if(r.version!==expectedVersion)throw new ApiError(409,'VERSION_CONFLICT','Application changed. Reload before updating');
   if(!allowedApplicationStatuses(r.status,actor.role).includes(status))throw new ApiError(409,'INVALID_TRANSITION','That status transition is not allowed for your role');
   const updated=await tx.application.updateMany({where:{id,version:expectedVersion,...scope(actor)},data:{status,version:{increment:1}}});if(!updated.count)throw new ApiError(409,'VERSION_CONFLICT','Application changed. Reload before updating');
   await tx.applicationStatusEvent.create({data:{applicationId:id,actorUserId:actor.id,fromStatus:r.status,toStatus:status,sequence:expectedVersion+1}});
   return view(await tx.application.findUniqueOrThrow({where:{id},include}));
  });},
 };
}
