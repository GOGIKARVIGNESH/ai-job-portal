import {Router,type RequestHandler} from 'express';
import {createHmac} from 'node:crypto';
import {z} from 'zod';
import {recommendationQuerySchema} from '@job-portal/contracts';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import type {AuthStore,AuthConfig} from '../auth/types.js';
import {parse} from '../jobs/prisma-store.js';
import {ApiError} from '../errors.js';
import type {MatchingStore} from './store.js';
export function matchingRouter(store:MatchingStore,auth:AuthStore,config:AuthConfig){
 const router=Router();
 const guard:RequestHandler=async(_req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  const id=(res.locals.principal as Principal).id;
  const key=createHmac('sha256',config.rateSecret).update('recommendations:'+id).digest('hex');
  if(await auth.consumeLimit(key,60000,new Date())>30){res.setHeader('Retry-After','60');throw new ApiError(429,'RATE_LIMITED','Recommendation limit reached. Try again shortly.');}
  next();
 };
 const noStore:RequestHandler=(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();};
 const guards=[noStore,requireAuth(auth,config),requireRole('candidate'),guard];
 router.get('/recommendations/me',...guards,async(req,res)=>res.json(await store.list((res.locals.principal as Principal).id,parse(recommendationQuerySchema,req.query))));
 router.get('/jobs/:id/match',...guards,async(req,res)=>{parse(z.object({}).strict(),req.query);res.json({data:await store.detail((res.locals.principal as Principal).id,parse(z.string().uuid(),req.params.id))});});
 return router;
}
