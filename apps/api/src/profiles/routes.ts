import {Router,json,type RequestHandler} from 'express';
import {z} from 'zod';
import {emptyProfile,profileWriteSchema,companyCreateSchema,companyPatchSchema,skillQuerySchema} from '@job-portal/contracts';
import {requireAuth,requireRole,type Principal} from '../auth/authorization.js';
import {assertCsrf,assertOrigin} from '../auth/security.js';
import type {AuthConfig,AuthStore,SessionRecord} from '../auth/types.js';
import {ApiError} from '../errors.js';
import type {ProfileStore} from './store.js';
function parse<T>(schema:z.ZodType<T>,input:unknown):T{
 const result=schema.safeParse(input);if(result.success)return result.data;
 const fields:Record<string,string[]>={};
 for(const issue of result.error.issues)(fields[issue.path.join('.')||'body']??=[]).push(issue.message);
 throw new ApiError(422,'VALIDATION_FAILED','Check the highlighted fields',fields);
}
export function profileRouters(store:ProfileStore,auth:AuthStore,config:AuthConfig){
 const noStore:RequestHandler=(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();};
 const writeGuard:RequestHandler=(req,res,next)=>{
  if(['POST','PUT','PATCH','DELETE'].includes(req.method)){
   assertOrigin(req,config);assertCsrf(req,res.locals.session as SessionRecord|null);
   if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use application/json');
  }next();
 };
 const candidate=Router();candidate.use(noStore,requireAuth(auth,config),requireRole('candidate'),writeGuard,json({limit:'256kb'}));
 candidate.get('/me',async(_req,res)=>{const user=res.locals.principal as Principal;res.json({data:await store.getProfile(user.id)??emptyProfile(user.displayName)});});
 candidate.put('/me',async(req,res)=>{const user=res.locals.principal as Principal;res.json({data:await store.saveProfile(user.id,parse(profileWriteSchema,req.body))});});
 const company=Router();company.use(noStore);
 const privateCompany=[requireAuth(auth,config),requireRole('recruiter'),writeGuard,json({limit:'256kb'})];
 company.get('/me',...privateCompany,async(_req,res)=>{const value=await store.getCompany((res.locals.principal as Principal).id);if(!value)throw new ApiError(404,'NOT_FOUND','Company not found');res.json({data:value});});
 company.post('/',...privateCompany,async(req,res)=>{res.status(201).json({data:await store.createCompany((res.locals.principal as Principal).id,parse(companyCreateSchema,req.body))});});
 company.patch('/me',...privateCompany,async(req,res)=>{res.json({data:await store.updateCompany((res.locals.principal as Principal).id,parse(companyPatchSchema,req.body))});});
 company.get('/:id',async(req,res)=>{const id=parse(z.string().uuid(),req.params.id);const value=await store.publicCompany(id);if(!value)throw new ApiError(404,'NOT_FOUND','Company not found');res.json({data:value});});
 const skills=Router();skills.use(noStore);skills.get('/',async(req,res)=>res.json({data:await store.listSkills(parse(skillQuerySchema,req.query))}));
 return {candidate,company,skills};
}
