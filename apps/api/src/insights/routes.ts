import {createHmac} from 'node:crypto';
import {Router,type RequestHandler} from 'express';
import {Prisma,type PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import type {AuthStore,AuthConfig} from '../auth/types.js';
import {ApiError} from '../errors.js';
import {parse} from '../jobs/prisma-store.js';
import {rankPage,rankingQuery} from './ranking.js';
export function insightRouter(db:PrismaClient,auth:AuthStore,config:AuthConfig){
 const router=Router();
 const noStore:RequestHandler=(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();};
 const guards=[noStore,requireAuth(auth,config)];
 router.get('/recruiter/jobs/:id/ranking',...guards,requireRole('recruiter'),async(req,res)=>{
  const id=parse(z.string().uuid(),req.params.id),query=parse(rankingQuery,req.query),owner=(res.locals.principal as Principal).id;
  const rateKey=createHmac('sha256',config.rateSecret).update('applicant-ranking:'+owner).digest('hex');
  if(await auth.consumeLimit(rateKey,60000,new Date())>30){res.setHeader('Retry-After','60');throw new ApiError(429,'RATE_LIMITED','Ranking limit reached. Try again shortly.');}
  const result=await db.$transaction(async tx=>{
   if(!await tx.job.findFirst({where:{id,company:{ownerUserId:owner}},select:{id:true}}))throw new ApiError(404,'NOT_FOUND','Job not found');
   const rows=await tx.application.findMany({where:{jobId:id,...(query.status?{status:query.status}:{})},select:{id:true,status:true,version:true,submittedAt:true,submittedProfile:true,submittedJob:true}});
   return rankPage(rows,query,owner+':'+id,config.rateSecret);
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:15000});res.json(result);
 });
 router.get('/workspace/overview',...guards,async(req,res)=>{
  parse(z.object({}).strict(),req.query);const actor=res.locals.principal as Principal;
  const data=await db.$transaction(async tx=>{
   const where=actor.role==='candidate'?{candidateId:actor.id}:{job:{company:{ownerUserId:actor.id}}};
   const statuses=await tx.application.groupBy({by:['status'],where,_count:true});
   const recent=await tx.application.findMany({where,orderBy:[{submittedAt:'desc'},{id:'desc'}],take:6,select:{id:true,status:true,submittedAt:true,job:{select:{title:true,id:true}}}});
   const common={role:actor.role,statuses:statuses.map(s=>({status:s.status,count:s._count})),recent:recent.map(r=>({id:r.id,status:r.status,submittedAt:r.submittedAt.toISOString(),jobTitle:r.job.title,jobId:r.job.id}))};
   if(actor.role==='recruiter'){
    const jobs=await tx.job.groupBy({by:['status'],where:{company:{ownerUserId:actor.id}},_count:true});
    const roles=await tx.job.findMany({where:{company:{ownerUserId:actor.id}},orderBy:[{updatedAt:'desc'},{id:'desc'}],take:10,select:{id:true,title:true,status:true,_count:{select:{applications:true}}}});
    return {...common,jobs:jobs.map(j=>({status:j.status,count:j._count})),roles:roles.map(j=>({id:j.id,title:j.title,status:j.status,applicants:j._count.applications}))};
   }
   const resumes=await tx.resume.groupBy({by:['status'],where:{candidateId:actor.id,deletedAt:null},_count:true});
   const saved=await tx.savedJob.findMany({where:{candidateId:actor.id},take:4,orderBy:[{createdAt:'desc'},{jobId:'desc'}],select:{job:{select:{id:true,title:true,status:true}}}});
   const savedCount=await tx.savedJob.count({where:{candidateId:actor.id}});
   return {...common,resumes:resumes.map(r=>({status:r.status,count:r._count})),saved:saved.map(s=>s.job),savedCount};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});res.json({data});
 });return router;
}
