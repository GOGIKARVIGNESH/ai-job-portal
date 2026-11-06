import {Router,json} from 'express';
import {createHmac} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {z} from 'zod';
import type {Logger} from 'pino';
import type {AuthConfig,AuthStore} from '../auth/types.js';
import {assertCsrf,assertOrigin,clearSessionCookie,loadSession,tokenHash} from '../auth/security.js';
import {hashPassword} from '../auth/password.js';
import {ApiError} from '../errors.js';
import {issueMail,type AccountTokens,type Mailer} from './service.js';
const email=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
const token=z.string().regex(/^[a-f0-9]{64}$/);
function parse<T>(schema:z.ZodType<T>,body:unknown):T {
 const result=schema.safeParse(body);
 if(!result.success)throw new ApiError(422,'VALIDATION_FAILED','Check the submitted fields');
 return result.data;
}
export function accountRouter(auth:AuthStore,config:AuthConfig,tokens:AccountTokens,mailer:Mailer|null,logger:Logger) {
 const router=Router();
 const limitKey=(value:string)=>createHmac('sha256',config.rateSecret).update(value).digest('hex');
 router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');next();});
 router.use(async(req,res,next)=>{
  if(req.method==='GET')return next();
  assertOrigin(req,config);
  if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA','Use application/json');
  const current=await loadSession(req,auth,config,new Date());assertCsrf(req,current?.session??null);
  if(await auth.consumeLimit(limitKey('account:'+req.ip),3600000,new Date())>20){res.setHeader('Retry-After','3600');throw new ApiError(429,'RATE_LIMITED','Try again later');}
  next();
 });
 router.use(json({limit:'16kb'}));
 router.post('/password-reset-requests',async(req,res)=>{
  const input=parse(z.object({email}).strict(),req.body);
  if(!mailer)throw new ApiError(503,'MAIL_UNAVAILABLE','Account email is not configured. Contact the service operator.');
  // Fixed response window covers the provider's 8-second deadline for both account cases.
  await Promise.all([delay(8500),(async()=>{
   if(await auth.consumeLimit(limitKey('reset:'+input.email),3600000,new Date())<=3){
    const user=await auth.findUser(input.email);
    if(user?.state==='active')try{await issueMail(tokens,mailer,user,'password_reset');}catch{logger.error({code:'ACCOUNT_MAIL_FAILED'},'account_mail_failed');}
   }
  })()]);
  res.status(202).json({data:{message:'If the account is eligible, a reset link will be sent. Check your inbox and spam folder.'}});
 });
 router.post('/password-resets',async(req,res)=>{
  const input=parse(z.object({token,newPassword:z.string().min(12).max(128)}).strict(),req.body);
  if(!await tokens.consume(tokenHash(input.token),'password_reset',await hashPassword(input.newPassword)))throw new ApiError(422,'TOKEN_INVALID','This link is invalid, expired or already used');
  clearSessionCookie(res,config);res.status(204).end();
 });
 router.get('/account-status',async(req,res)=>{
  const current=await loadSession(req,auth,config,new Date());
  if(!current?.user)throw new ApiError(401,'UNAUTHENTICATED','Sign in to continue');
  res.json({data:{emailVerified:await tokens.verified(current.user.id),emailAvailable:!!mailer}});
 });
 router.post('/email-verification-requests',async(req,res)=>{
  parse(z.object({}).strict(),req.body);const current=await loadSession(req,auth,config,new Date());
  if(!current?.user)throw new ApiError(401,'UNAUTHENTICATED','Sign in to continue');
  if(!mailer)throw new ApiError(503,'MAIL_UNAVAILABLE','Account email is not configured. Contact the service operator.');
  if(await auth.consumeLimit(limitKey('verify:'+current.user.id),3600000,new Date())<=3&&!await tokens.verified(current.user.id)){
   try{await issueMail(tokens,mailer,current.user,'email_verification');}catch{logger.error({code:'ACCOUNT_MAIL_FAILED'},'account_mail_failed');}
  }
  res.status(202).json({data:{message:'If needed, a verification link will be sent. Check your inbox and spam folder.'}});
 });
 router.post('/email-verifications',async(req,res)=>{
  const input=parse(z.object({token}).strict(),req.body);
  if(!await tokens.consume(tokenHash(input.token),'email_verification',null))throw new ApiError(422,'TOKEN_INVALID','This link is invalid, expired or already used');
  res.status(204).end();
 });
 return router;
}
