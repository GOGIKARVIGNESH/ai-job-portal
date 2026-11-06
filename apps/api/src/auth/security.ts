import { createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import type { Request,Response } from 'express';
import { ApiError } from '../errors.js';
import type { AuthConfig,AuthStore,Account,SessionRecord } from './types.js';
export const IDLE_MS=2*60*60*1000;
export const ABSOLUTE_MS=7*24*60*60*1000;
export const token=()=>randomBytes(32).toString('hex');
export const tokenHash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const cookieName=(config:AuthConfig)=>config.secureCookie?'__Host-jp.sid':'jp.sid';
export function cookieToken(req:Request,config:AuthConfig):string|null {
 const matches=(req.headers.cookie??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName(config)+'='));
 if(matches.length!==1)return null;const value=matches[0]!.slice(cookieName(config).length+1);
 return /^[a-f0-9]{64}$/.test(value)?value:null;
}
export function setSessionCookie(res:Response,value:string,config:AuthConfig){
 res.cookie(cookieName(config),value,{httpOnly:true,secure:config.secureCookie,sameSite:'lax',path:'/',maxAge:ABSOLUTE_MS});
}
export function clearSessionCookie(res:Response,config:AuthConfig){res.clearCookie(cookieName(config),{httpOnly:true,secure:config.secureCookie,sameSite:'lax',path:'/'});}
export function newSession(userId:string|null,now:Date){
 const raw=token();const session:SessionRecord={id:tokenHash(raw),userId,csrfToken:token(),createdAt:now,idleExpiresAt:new Date(now.getTime()+IDLE_MS),absoluteExpiresAt:new Date(now.getTime()+ABSOLUTE_MS)};
 return {raw,session};
}
export async function loadSession(req:Request,store:AuthStore,config:AuthConfig,now:Date){
 const raw=cookieToken(req,config);if(!raw)return null;
 const result=await store.getSession(tokenHash(raw));if(!result)return null;
 const {session,user}=result;
 if(session.idleExpiresAt<=now || session.absoluteExpiresAt<=now || (session.userId!==null && (!user || user.state!=='active'))){await store.deleteSession(session.id);return null;}
 await store.touchSession(session.id,new Date(Math.min(now.getTime()+IDLE_MS,session.absoluteExpiresAt.getTime())));
 return result;
}
export function assertOrigin(req:Request,config:AuthConfig){if(req.get('origin')!==config.origin)throw new ApiError(403,'CSRF_REJECTED','Request origin is not allowed');}
export function assertCsrf(req:Request,session:SessionRecord|null){
 const supplied=req.get('x-csrf-token');
 if(!session || !supplied || !/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied),Buffer.from(session.csrfToken)))throw new ApiError(403,'CSRF_REJECTED','Refresh the CSRF token and retry');
}
export function publicUser(user:Account){return {id:user.id,email:user.email,role:user.role,displayName:user.displayName};}
