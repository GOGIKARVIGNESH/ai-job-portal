import type { RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { ApiError } from '../errors.js';
import { loadSession,publicUser } from './security.js';
import type { AuthConfig,AuthStore,Role } from './types.js';
export type Principal={id:string;email:string;displayName:string;role:Role};
export function requireAuth(store:AuthStore,config:AuthConfig):RequestHandler{
 return async(req,res,next)=>{
  const current=await loadSession(req,store,config,new Date());
  if(!current?.user)throw new ApiError(401,'UNAUTHENTICATED','Sign in to continue');
  res.locals.principal=publicUser(current.user);res.locals.session=current.session;next();
 };
}
export function requireRole(role:Role):RequestHandler{return(_req,res,next)=>{
 const user=res.locals.principal as Principal|undefined;
 if(!user)throw new ApiError(401,'UNAUTHENTICATED','Sign in to continue');
 if(user.role!==role)throw new ApiError(403,'FORBIDDEN','This role cannot perform this action');next();
};}
// Scoped queries return null for both absent and nonowned resources. They are
// infrastructure for later routes, not new job/application endpoints in M3.
export function ownership(db:PrismaClient){return {
 company:(id:string,user:Principal)=>user.role==='recruiter'?db.company.findFirst({where:{id,ownerUserId:user.id}}):Promise.resolve(null),
 job:(id:string,user:Principal)=>user.role==='recruiter'?db.job.findFirst({where:{id,company:{ownerUserId:user.id}}}):Promise.resolve(null),
 application:(id:string,user:Principal)=>db.application.findFirst({where:{id,...(user.role==='candidate'?{candidateId:user.id}:{job:{company:{ownerUserId:user.id}}})}}),
 resume:(id:string,user:Principal)=>db.resume.findFirst({where:{id,deletedAt:null,...(user.role==='candidate'?{candidateId:user.id}:{applications:{some:{job:{company:{ownerUserId:user.id}}}}})}}),
};}
export function requireOwned<T>(value:T|null):T{if(!value)throw new ApiError(404,'NOT_FOUND','Resource not found');return value;}
