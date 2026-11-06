import { Router, json, type Request, type Response } from 'express';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { hashPassword,verifyPassword } from './password.js';
import { assertCsrf,assertOrigin,clearSessionCookie,loadSession,newSession,publicUser,setSessionCookie } from './security.js';
import type { AuthStore,AuthConfig } from './types.js';
const email=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
const password=z.string().min(12).max(128);
const registerSchema=z.object({email,password,displayName:z.string().trim().min(1).max(100),role:z.enum(['candidate','recruiter'])}).strict();
const loginSchema=z.object({email,password:z.string().min(1).max(128)}).strict();
function parse<T>(schema:z.ZodType<T>,body:unknown):T {
 const result=schema.safeParse(body);if(result.success)return result.data;
 const fields:Record<string,string[]>={};
 for(const issue of result.error.issues){const key=issue.path.join('.')||'body';(fields[key]??=[]).push(issue.message);}
 throw new ApiError(422,'VALIDATION_FAILED','Check the submitted fields',fields);
}
export function authRouter(store:AuthStore,config:AuthConfig,clock:()=>Date=()=>new Date()){
 const router=Router();
 router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
 async function limit(req:Request,res:Response,scope:string,identity:string,maximum:number,windowMs:number){
  const key=createHmac('sha256',config.rateSecret).update(`${scope}:${identity}`).digest('hex');
  const count=await store.consumeLimit(key,windowMs,clock());
  if(count>maximum){res.setHeader('Retry-After',String(Math.ceil(windowMs/1000)));throw new ApiError(429,'RATE_LIMITED','Too many attempts; try again later');}
 }
 router.get('/csrf',async(req,res)=>{
  if(req.get('sec-fetch-site')==='cross-site' || (req.get('origin') && req.get('origin')!==config.origin))throw new ApiError(403,'CSRF_REJECTED','Request origin is not allowed');
  await limit(req,res,'csrf',req.ip??'unknown',60,60000);
  const existing=await loadSession(req,store,config,clock());
  if(existing)return res.json({data:{csrfToken:existing.session.csrfToken}});
  const fresh=newSession(null,clock());await store.createSession(fresh.session);setSessionCookie(res,fresh.raw,config);
  res.json({data:{csrfToken:fresh.session.csrfToken}});
 });
 router.use((req,_res,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(req.method)){assertOrigin(req,config);if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use application/json');}next();});
 router.use(json({limit:'256kb'}));
 router.post('/register',async(req,res)=>{
  await limit(req,res,'register',req.ip??'unknown',5,3600000);
  const current=await loadSession(req,store,config,clock());assertCsrf(req,current?.session??null);
  if(current?.user)throw new ApiError(409,'ALREADY_AUTHENTICATED','Sign out before registering');
  const input=parse(registerSchema,req.body);
  const hash=await hashPassword(input.password);
  const user=await store.createUser({email:input.email,emailNormalized:input.email,displayName:input.displayName,role:input.role,passwordHash:hash});
  res.status(201).json({data:publicUser(user)});
 });
 router.post('/login',async(req,res)=>{
  await limit(req,res,'login-ip',req.ip??'unknown',30,60000);
  const current=await loadSession(req,store,config,clock());assertCsrf(req,current?.session??null);
  const input=parse(loginSchema,req.body);
  await limit(req,res,'login-account-ip',`${req.ip}:${input.email}`,5,60000);
  const user=await store.findUser(input.email);
  const valid=await verifyPassword(user?.passwordHash??null,input.password);
  if(!user || !valid || user.state!=='active')throw new ApiError(401,'INVALID_CREDENTIALS','Invalid email or password');
  const fresh=newSession(user.id,clock());
  if(!await store.rotateSession(current!.session.id,fresh.session,user.passwordHash))throw new ApiError(409,'SESSION_CHANGED','Refresh the session and retry');
  setSessionCookie(res,fresh.raw,config);res.json({data:publicUser(user)});
 });
 router.get('/me',async(req,res)=>{
  const current=await loadSession(req,store,config,clock());
  if(!current?.user)throw new ApiError(401,'UNAUTHENTICATED','Sign in to continue');
  res.json({data:publicUser(current.user)});
 });
 router.post('/logout',async(req,res)=>{
  const current=await loadSession(req,store,config,clock());assertCsrf(req,current?.session??null);
  await store.deleteSession(current!.session.id);clearSessionCookie(res,config);res.status(204).end();
 });
 return router;
}
