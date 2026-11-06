import {Prisma,type PrismaClient} from '@prisma/client';
import type {Company,Profile,ProfileWrite} from '@job-portal/contracts';
import {ApiError} from '../errors.js';
import type {ProfileStore} from './store.js';
const ordered={orderBy:[{position:'asc' as const},{id:'asc' as const}]};
const include={user:{select:{displayName:true}},education:ordered,experience:ordered,projects:ordered,certifications:ordered,skills:{include:{skill:true},orderBy:{skill:{normalizedName:'asc' as const}}}} satisfies Prisma.CandidateProfileInclude;
type Loaded=Prisma.CandidateProfileGetPayload<{include:typeof include}>;
const date=(value:Date|null)=>value?.toISOString().slice(0,10)??null;
const dbDate=(value:string|null)=>value===null?null:new Date(value+'T00:00:00.000Z');
function profileView(p:Loaded):Profile{return {
 displayName:p.user.displayName,summary:p.summary,targetRole:p.targetRole,locationCity:p.locationCity,locationCountry:p.locationCountry,
 remotePreference:p.remotePreference as Profile['remotePreference'],preferredJobTypes:p.preferredJobTypes as Profile['preferredJobTypes'],preferredRoleCategories:p.preferredRoleCategories,
 version:p.version,confirmedAt:p.confirmedAt?.toISOString()??null,
 education:p.education.map(e=>({qualificationLevel:e.qualificationLevel,field:e.field,institution:e.institution,startDate:date(e.startDate),endDate:date(e.endDate),ongoing:e.ongoing})),
 experience:p.experience.map(e=>({title:e.title,organization:e.organization,kind:e.kind as 'employment'|'internship',description:e.description,startDate:date(e.startDate),endDate:date(e.endDate),ongoing:e.ongoing})),
 projects:p.projects.map(e=>({title:e.title,description:e.description,url:e.url})),
 certifications:p.certifications.map(e=>({name:e.name,issuer:e.issuer,issuedDate:date(e.issuedDate),url:e.url})),
 skillIds:p.skills.map(e=>e.skillId),skills:p.skills.map(e=>({id:e.skill.id,canonicalName:e.skill.canonicalName,category:e.skill.category})),
};}
const companySelect={id:true,name:true,description:true,website:true,city:true,country:true,version:true} satisfies Prisma.CompanySelect;
const conflict=()=>new ApiError(409,'VERSION_CONFLICT','Your saved data changed. Review the latest version before saving again.');
function mapConflict(error:unknown):never{
 if(error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2034'].includes(error.code))throw conflict();
 throw error;
}
function profileFields(input:ProfileWrite){return {summary:input.summary,targetRole:input.targetRole,locationCity:input.locationCity,locationCountry:input.locationCountry,remotePreference:input.remotePreference,preferredJobTypes:input.preferredJobTypes,preferredRoleCategories:input.preferredRoleCategories};}
export async function readProfile(db:Pick<Prisma.TransactionClient,"candidateProfile">,userId:string){const p=await db.candidateProfile.findUnique({where:{userId},include});return p?profileView(p):null;}
export async function saveProfileInTransaction(tx:Prisma.TransactionClient,userId:string,input:ProfileWrite){
   // Compare-and-increment acquires the profile row lock before replacing sections.
   // All replacements and the display-name update commit together, or all roll back.
   if(input.expectedVersion===0)await tx.candidateProfile.create({data:{userId,...profileFields(input),confirmedAt:new Date()}});
   else {
    const result=await tx.candidateProfile.updateMany({where:{userId,version:input.expectedVersion},data:{...profileFields(input),version:{increment:1},confirmedAt:new Date()}});
    if(result.count!==1)throw conflict();
   }
   const skills=await tx.skill.findMany({where:{id:{in:input.skillIds}},select:{id:true}});
   if(skills.length!==input.skillIds.length)throw new ApiError(422,'VALIDATION_FAILED','Select skills from the catalog',{skillIds:['One or more skills no longer exist']});
   await tx.user.update({where:{id:userId},data:{displayName:input.displayName}});
   await tx.candidateEducation.deleteMany({where:{candidateId:userId}});
   await tx.candidateExperience.deleteMany({where:{candidateId:userId}});
   await tx.candidateProject.deleteMany({where:{candidateId:userId}});
   await tx.candidateCertification.deleteMany({where:{candidateId:userId}});
   await tx.candidateSkill.deleteMany({where:{candidateId:userId}});
   if(input.education.length)await tx.candidateEducation.createMany({data:input.education.map((e,position)=>({...e,candidateId:userId,position,startDate:dbDate(e.startDate),endDate:dbDate(e.endDate)}))});
   if(input.experience.length)await tx.candidateExperience.createMany({data:input.experience.map((e,position)=>({...e,candidateId:userId,position,startDate:dbDate(e.startDate),endDate:dbDate(e.endDate)}))});
   if(input.projects.length)await tx.candidateProject.createMany({data:input.projects.map((e,position)=>({...e,candidateId:userId,position}))});
   if(input.certifications.length)await tx.candidateCertification.createMany({data:input.certifications.map((e,position)=>({...e,candidateId:userId,position,issuedDate:dbDate(e.issuedDate)}))});
   if(input.skillIds.length)await tx.candidateSkill.createMany({data:input.skillIds.map(skillId=>({candidateId:userId,skillId,source:'manual',confirmedAt:new Date()}))});
   return profileView(await tx.candidateProfile.findUniqueOrThrow({where:{userId},include}));
}
export function prismaProfileStore(db:PrismaClient):ProfileStore{return {
 async getProfile(userId){const p=await db.candidateProfile.findUnique({where:{userId},include});return p?profileView(p):null;},
 async saveProfile(userId,input){
  try{return await db.$transaction(async tx=>{
   return saveProfileInTransaction(tx,userId,input);
  });}catch(error){return mapConflict(error);}
 },
 async listSkills({q,cursor,limit}){
  const anchor=cursor?await db.skill.findUnique({where:{id:cursor},select:{normalizedName:true}}):null;
  if(cursor&&!anchor)throw new ApiError(422,'INVALID_CURSOR','The skills cursor is no longer valid');
  const rows=await db.skill.findMany({where:{AND:[...(q?[{OR:[{canonicalName:{contains:q,mode:'insensitive' as const}},{aliases:{some:{normalizedAlias:{contains:q,mode:'insensitive' as const}}}}]}]:[]),...(anchor?[{normalizedName:{gt:anchor.normalizedName}}]:[])]},orderBy:{normalizedName:'asc'},take:limit+1,select:{id:true,canonicalName:true,category:true}});
  return {items:rows.slice(0,limit),nextCursor:rows.length>limit?rows[limit-1]!.id:null};
 },
 getCompany:ownerUserId=>db.company.findUnique({where:{ownerUserId},select:companySelect}),
 async createCompany(ownerUserId,input){
  try{return await db.$transaction(async tx=>{
   await tx.recruiterProfile.upsert({where:{userId:ownerUserId},create:{userId:ownerUserId},update:{}});
   return tx.company.create({data:{...input,ownerUserId},select:companySelect});
  });}catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw new ApiError(409,'COMPANY_EXISTS','You already have a company. Reload it to edit.');throw error;}
 },
 async updateCompany(ownerUserId,{expectedVersion,...input}){
  return db.$transaction(async tx=>{
   const updated=await tx.company.updateMany({where:{ownerUserId,version:expectedVersion},data:{...(input.name!==undefined?{name:input.name}:{}),...(input.description!==undefined?{description:input.description}:{}),...(input.website!==undefined?{website:input.website}:{}),...(input.city!==undefined?{city:input.city}:{}),...(input.country!==undefined?{country:input.country}:{}),version:{increment:1}}});
   if(updated.count!==1){if(!await tx.company.findUnique({where:{ownerUserId},select:{id:true}}))throw new ApiError(404,'NOT_FOUND','Company not found');throw conflict();}
   return await tx.company.findUniqueOrThrow({where:{ownerUserId},select:companySelect}) as Company;
  });
 },
 async publicCompany(id){const value=await db.company.findUnique({where:{id},select:companySelect});if(!value)return null;return {id:value.id,name:value.name,description:value.description,website:value.website,city:value.city,country:value.country};},
};}
