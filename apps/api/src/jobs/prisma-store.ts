import {Prisma,type PrismaClient} from '@prisma/client';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {jobWriteSchema,publicationErrors,jobTransitions,type Job,type JobQuery,type OwnedJobQuery} from '@job-portal/contracts';
import {ApiError} from '../errors.js';
import type {JobStore} from './store.js';
export const jobInclude={company:true,skills:{include:{skill:true},orderBy:{skillId:'asc' as const}}};
type Row=Prisma.JobGetPayload<{include:typeof jobInclude}>;
export function jobView(r:Row):Job{const skills=(importance:string)=>r.skills.filter(s=>s.importance===importance).map(({skill:s})=>({id:s.id,canonicalName:s.canonicalName,category:s.category}));return {...jobWriteSchema.parse({...Object.fromEntries(Object.keys(jobWriteSchema.shape).filter(k=>k!=='requiredSkillIds'&&k!=='preferredSkillIds').map(k=>[k,r[k as keyof Row]])),salaryMin:r.salaryMin?.toNumber()??null,salaryMax:r.salaryMax?.toNumber()??null,requiredSkillIds:skills('required').map(s=>s.id),preferredSkillIds:skills('preferred').map(s=>s.id)}),id:r.id,status:r.status,version:r.version,createdAt:r.createdAt.toISOString(),publishedAt:r.publishedAt?.toISOString()??null,company:{id:r.company.id,name:r.company.name,description:r.company.description,website:r.company.website,city:r.company.city,country:r.company.country},requiredSkills:skills('required'),preferredSkills:skills('preferred')};}
export function parse<T>(schema:z.ZodType<T>,input:unknown):T{const r=schema.safeParse(input);if(r.success)return r.data;const errors:Record<string,string[]>={};for(const i of r.error.issues)(errors[i.path.join('.')||'body']??=[]).push(i.message);throw new ApiError(422,'VALIDATION_FAILED','Check the highlighted fields',errors);}
function publish(input:z.infer<typeof jobWriteSchema>){const errors=publicationErrors(input);if(Object.keys(errors).length)throw new ApiError(422,'VALIDATION_FAILED','Complete the publication requirements',errors);}
const missing=()=>new ApiError(404,'NOT_FOUND','Job not found');
const conflict=()=>new ApiError(409,'VERSION_CONFLICT','This job changed. Reload the latest version before saving.');
export function prismaJobStore(db:PrismaClient,secret:string):JobStore{
 const sign=(s:string)=>createHmac('sha256',secret).update(s).digest('hex');
 async function page(query:JobQuery|OwnedJobQuery,owner?:string){
  const {cursor,limit,...filters}=query;const binding=createHash('sha256').update(JSON.stringify({owner:owner??null,filters,limit})).digest('hex');
  let after:{id:string;key:string}|undefined;
  if(cursor){try{const [body,signature]=cursor.split('.');if(!body||!signature||signature.length!==64||!timingSafeEqual(Buffer.from(sign(body)),Buffer.from(signature)))throw Error();const decoded=z.object({id:z.string().uuid(),key:z.string().max(100),binding:z.literal(binding)}).strict().parse(JSON.parse(Buffer.from(body,'base64url').toString()));if(!Number.isFinite(Date.parse(decoded.key)))throw Error();after=decoded;}catch{throw new ApiError(422,'INVALID_CURSOR','Start a new search; this cursor does not match the filters');}}
  const filtersSql:Prisma.Sql[]=[];const publicQuery=query as JobQuery;const ownedQuery=query as OwnedJobQuery;
  if(owner){filtersSql.push(Prisma.sql`c.owner_user_id=${owner}::uuid`);if(ownedQuery.status)filtersSql.push(Prisma.sql`j.status::text=${ownedQuery.status}`);}else{
   filtersSql.push(Prisma.sql`j.status='open'`);
   if(publicQuery.q)filtersSql.push(Prisma.sql`(j.search_document @@ plainto_tsquery('simple',${publicQuery.q}) OR EXISTS(SELECT 1 FROM job_skills js JOIN skills s ON s.id=js.skill_id WHERE js.job_id=j.id AND (strpos(lower(s.canonical_name),lower(${publicQuery.q}))>0 OR EXISTS(SELECT 1 FROM skill_aliases a WHERE a.skill_id=s.id AND strpos(lower(a.normalized_alias),lower(${publicQuery.q}))>0))))`);
   for(const id of publicQuery.skillIds)filtersSql.push(Prisma.sql`EXISTS(SELECT 1 FROM job_skills js WHERE js.job_id=j.id AND js.skill_id=${id}::uuid)`);
   if(publicQuery.city)filtersSql.push(Prisma.sql`lower(j.city)=lower(${publicQuery.city})`);
   if(publicQuery.country)filtersSql.push(Prisma.sql`lower(j.country)=lower(${publicQuery.country})`);
   if(publicQuery.workMode)filtersSql.push(Prisma.sql`j.work_mode=${publicQuery.workMode}`);
   if(publicQuery.jobType)filtersSql.push(Prisma.sql`j.job_type=${publicQuery.jobType}`);
   if(publicQuery.experienceMonths!==undefined)filtersSql.push(Prisma.sql`j.min_experience_months<=${publicQuery.experienceMonths} AND (j.max_experience_months IS NULL OR j.max_experience_months>=${publicQuery.experienceMonths})`);
   if(publicQuery.salaryMin!==undefined)filtersSql.push(Prisma.sql`j.salary_max>=${publicQuery.salaryMin} AND j.currency=${publicQuery.currency} AND j.salary_period=${publicQuery.salaryPeriod}`);
  }
  const column=owner?Prisma.sql`j.created_at`:Prisma.sql`j.published_at`;const ascending=!owner&&publicQuery.sort==='oldest';const direction=ascending?Prisma.sql`ASC`:Prisma.sql`DESC`;
  if(after)filtersSql.push(ascending?Prisma.sql`(${column},j.id)>(${after.key}::timestamptz,${after.id}::uuid)`:Prisma.sql`(${column},j.id)<(${after.key}::timestamptz,${after.id}::uuid)`);
  // Repeatable read keeps the SQL ID page and its projected rows consistent with each other.
  return db.$transaction(async tx=>{
   const rows=await tx.$queryRaw<{id:string;key:string}[]>(Prisma.sql`SELECT j.id,${column}::text AS key FROM jobs j JOIN companies c ON c.id=j.company_id WHERE ${Prisma.join(filtersSql,' AND ')} ORDER BY ${column} ${direction},j.id ${direction} LIMIT ${limit+1}`);
   const hasMore=rows.length>limit;const selected=rows.slice(0,limit);const values=await tx.job.findMany({where:{id:{in:selected.map(r=>r.id)}},include:jobInclude});const byId=new Map(values.map(r=>[r.id,r]));const last=selected.at(-1);const body=last&&hasMore?Buffer.from(JSON.stringify({...last,binding})).toString('base64url'):null;
   return {data:selected.map(r=>jobView(byId.get(r.id)!)),pageInfo:{nextCursor:body?body+'.'+sign(body):null,hasMore}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async function validateSkills(tx:Prisma.TransactionClient,ids:string[]){if(await tx.skill.count({where:{id:{in:ids}}})!==ids.length)throw new ApiError(422,'VALIDATION_FAILED','Unknown catalog skill',{requiredSkillIds:['Choose existing catalog skills']});}
 const store:JobStore={
  async create(owner,input){return db.$transaction(async tx=>{const company=await tx.company.findUnique({where:{ownerUserId:owner}});if(!company)throw new ApiError(409,'COMPANY_REQUIRED','Create your company before creating a job');const {requiredSkillIds,preferredSkillIds,...fields}=input;await validateSkills(tx,[...requiredSkillIds,...preferredSkillIds]);return jobView(await tx.job.create({data:{...fields,companyId:company.id,skills:{create:[...requiredSkillIds.map(skillId=>({skillId,importance:'required' as const})),...preferredSkillIds.map(skillId=>({skillId,importance:'preferred' as const}))]}},include:jobInclude}));});},
  async edit(owner,id,{expectedVersion,...patch}){return db.$transaction(async tx=>{
   const old=await tx.job.findFirst({where:{id,company:{ownerUserId:owner}},include:jobInclude});if(!old)throw missing();if(old.version!==expectedVersion)throw conflict();if(old.status==='archived')throw new ApiError(409,'INVALID_TRANSITION','Archived jobs cannot be edited');
   const previous=jobView(old);const fields=parse(jobWriteSchema,{...Object.fromEntries(Object.keys(jobWriteSchema.shape).map(k=>[k,previous[k as keyof Job]])),...patch});if(old.status==='open')publish(fields);
   const {requiredSkillIds,preferredSkillIds,...data}=fields;await validateSkills(tx,[...requiredSkillIds,...preferredSkillIds]);const result=await tx.job.updateMany({where:{id,version:expectedVersion,company:{ownerUserId:owner}},data:{...data,version:{increment:1}}});if(!result.count)throw conflict();await tx.jobSkill.deleteMany({where:{jobId:id}});await tx.jobSkill.createMany({data:[...requiredSkillIds.map(skillId=>({jobId:id,skillId,importance:'required' as const})),...preferredSkillIds.map(skillId=>({jobId:id,skillId,importance:'preferred' as const}))]});return jobView(await tx.job.findUniqueOrThrow({where:{id},include:jobInclude}));
  });},
  async status(owner,id,{expectedVersion,status}){return db.$transaction(async tx=>{const old=await tx.job.findFirst({where:{id,company:{ownerUserId:owner}},include:jobInclude});if(!old)throw missing();if(old.version!==expectedVersion)throw conflict();if(!(jobTransitions[old.status] as readonly string[]).includes(status))throw new ApiError(409,'INVALID_TRANSITION','That status change is not allowed');if(status==='open')publish(jobView(old));const updated=await tx.job.updateMany({where:{id,version:expectedVersion,company:{ownerUserId:owner}},data:{status,version:{increment:1},...(status==='open'?{publishedAt:new Date()}:{})}});if(!updated.count)throw conflict();return jobView(await tx.job.findUniqueOrThrow({where:{id},include:jobInclude}));});},
  async detail(id,owner){const value=await db.job.findFirst({where:{id,OR:[{status:{in:['open','closed']}},...(owner?[{company:{ownerUserId:owner}}]:[])]},include:jobInclude});if(!value)throw missing();return jobView(value);},
  list:query=>page(query),owned:(owner,query)=>page(query,owner),
 };return store;
}
