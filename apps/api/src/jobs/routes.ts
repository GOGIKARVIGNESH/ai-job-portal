import {Router,json,type RequestHandler} from 'express';
import {z} from 'zod';
import {jobWriteSchema,jobPatchSchema,jobStatusSchema,jobQuerySchema,ownedJobQuerySchema} from '@job-portal/contracts';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import {assertOrigin,assertCsrf,loadSession} from '../auth/security.js';
import type {AuthStore,AuthConfig,SessionRecord} from '../auth/types.js';
import {ApiError} from '../errors.js';
import {parse} from './prisma-store.js';
import type {JobStore} from './store.js';
export function jobRouters(store:JobStore,auth:AuthStore,config:AuthConfig){
 const jobs=Router(),recruiter=Router();const noStore:RequestHandler=(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();};jobs.use(noStore);recruiter.use(noStore,requireAuth(auth,config),requireRole('recruiter'));
 const guard:RequestHandler=(req,res,next)=>{assertOrigin(req,config);assertCsrf(req,res.locals.session as SessionRecord);if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use application/json');next();};
 const writes=[requireAuth(auth,config),requireRole('recruiter'),guard,json({limit:'256kb'})];
 const owner=(res:{locals:Record<string,unknown>})=>(res.locals.principal as Principal).id;
 jobs.get('/',async(req,res)=>res.json(await store.list(parse(jobQuerySchema,req.query))));
 jobs.get('/:id',async(req,res)=>{const id=parse(z.string().uuid(),req.params.id);const session=await loadSession(req,auth,config,new Date());res.json({data:await store.detail(id,session?.user?.role==='recruiter'?session.user.id:undefined)});});
 jobs.post('/',...writes,async(req,res)=>res.status(201).json({data:await store.create(owner(res),parse(jobWriteSchema,req.body))}));
 jobs.patch('/:id',...writes,async(req,res)=>res.json({data:await store.edit(owner(res),parse(z.string().uuid(),req.params.id),parse(jobPatchSchema,req.body))}));
 jobs.patch('/:id/status',...writes,async(req,res)=>res.json({data:await store.status(owner(res),parse(z.string().uuid(),req.params.id),parse(jobStatusSchema,req.body))}));
 recruiter.get('/jobs',async(req,res)=>res.json(await store.owned(owner(res),parse(ownedJobQuerySchema,req.query))));
 return {jobs,recruiter};
}
