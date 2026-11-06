import {Router,json,type RequestHandler} from 'express';
import {z} from 'zod';
import {applySchema,applicationStatusWriteSchema,applicationQuerySchema,applicantQuerySchema,savedQuerySchema} from '@job-portal/contracts';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import {assertOrigin,assertCsrf} from '../auth/security.js';
import type {AuthStore,AuthConfig,SessionRecord} from '../auth/types.js';
import {ApiError} from '../errors.js';
import {parse} from '../jobs/prisma-store.js';
import type {ApplicationStore} from './store.js';
export function applicationRouter(store:ApplicationStore,auth:AuthStore,config:AuthConfig){
 const router=Router();const guard:RequestHandler=(req,res,next)=>{res.setHeader('Cache-Control','no-store');if(['POST','PUT','PATCH','DELETE'].includes(req.method)){assertOrigin(req,config);assertCsrf(req,res.locals.session as SessionRecord);if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use application/json');}next();};
 // Authenticate only matched M6 routes, leaving public M5 routes public.
 const protectedRoute=[requireAuth(auth,config),guard,json({limit:'256kb'})];const candidate=[...protectedRoute,requireRole('candidate')],recruiter=[...protectedRoute,requireRole('recruiter')];
 const actor=(res:{locals:Record<string,unknown>})=>res.locals.principal as Principal;
 router.put('/saved-jobs/:jobId',...candidate,async(req,res)=>{parse(z.object({}).strict(),req.body??{});await store.save(actor(res).id,parse(z.string().uuid(),req.params.jobId));res.status(204).end();});
 router.delete('/saved-jobs/:jobId',...candidate,async(req,res)=>{parse(z.object({}).strict(),req.body??{});await store.unsave(actor(res).id,parse(z.string().uuid(),req.params.jobId));res.status(204).end();});
 router.get('/saved-jobs',...candidate,async(req,res)=>res.json(await store.saved(actor(res).id,parse(savedQuerySchema,req.query))));
 router.get('/resumes',...candidate,async(_req,res)=>res.json({data:await store.resumes(actor(res).id)}));
 router.post('/jobs/:id/applications',...candidate,async(req,res)=>res.status(201).json({data:await store.apply(actor(res).id,parse(z.string().uuid(),req.params.id),parse(applySchema,req.body).resumeId)}));
 router.get('/jobs/:id/applications',...recruiter,async(req,res)=>res.json(await store.applicants(actor(res).id,parse(z.string().uuid(),req.params.id),parse(applicantQuerySchema,req.query))));
 router.get('/applications/me',...candidate,async(req,res)=>res.json(await store.mine(actor(res).id,parse(applicationQuerySchema,req.query))));
 router.get('/applications/:id',...protectedRoute,async(req,res)=>res.json({data:await store.detail(actor(res),parse(z.string().uuid(),req.params.id))}));
 router.patch('/applications/:id/status',...protectedRoute,async(req,res)=>res.json({data:await store.status(actor(res),parse(z.string().uuid(),req.params.id),parse(applicationStatusWriteSchema,req.body))}));
 return router;
}
