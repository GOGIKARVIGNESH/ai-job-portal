import type {PrismaClient} from '@prisma/client';
import {token,tokenHash} from '../auth/security.js';
export type Purpose='password_reset'|'email_verification';
export interface AccountTokens {
 issue(id:string,hash:string,purpose:Purpose):Promise<boolean>;
 consume(hash:string,purpose:Purpose,passwordHash:string|null):Promise<boolean>;
 verified(id:string):Promise<boolean>;
}
export function accountTokens(db:PrismaClient):AccountTokens {
 return {
  async issue(id,hash,purpose) {
   const rows=await db.$queryRaw<{ok:boolean}[]>`SELECT public.account_token_issue(${id}::uuid,${hash},${purpose}) AS ok`;
   return rows[0]?.ok??false;
  },
  async consume(hash,purpose,passwordHash) {
   const rows=await db.$queryRaw<{ok:boolean}[]>`SELECT public.account_token_consume(${hash},${purpose},${passwordHash}) AS ok`;
   return rows[0]?.ok??false;
  },
  async verified(id) {return !!(await db.user.findUnique({where:{id},select:{emailVerifiedAt:true}}))?.emailVerifiedAt;}
 };
}
export type Mailer={send:(to:string,purpose:Purpose,raw:string)=>Promise<void>};
export function resendMailer(key:string,from:string,origin:string):Mailer {
 return {async send(to,purpose,raw) {
  const path=purpose==='password_reset'?'/reset-password':'/verify-email';
  const action=purpose==='password_reset'?'Reset your Chapter password':'Verify your Chapter email';
  // Fragments are not HTTP request targets or referrers.
  const link=origin+path+'#token='+raw;
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(8000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':tokenHash(raw)},
   body:JSON.stringify({from,to:[to],subject:action,text:action+'\n\n'+link+'\n\nThis one-use link expires in 30 minutes. If you did not request it, ignore this message.'})
  });
  if(!response.ok)throw new Error('MAIL_DELIVERY_FAILED');
 }};
}
export async function issueMail(tokens:AccountTokens,mailer:Mailer,user:{id:string;email:string},purpose:Purpose) {
 const raw=token();
 if(await tokens.issue(user.id,tokenHash(raw),purpose))await mailer.send(user.email,purpose,raw);
}
