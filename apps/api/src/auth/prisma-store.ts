import { Prisma, type PrismaClient } from '@prisma/client';
import { ApiError } from '../errors.js';
import type { Account,AuthStore } from './types.js';
export function prismaAuthStore(db:PrismaClient):AuthStore {
 return {
  findUser:emailNormalized=>db.user.findUnique({where:{emailNormalized}}),
  async createUser(data:Omit<Account,'id'|'state'>){
   try{return await db.user.create({data});}
   catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002')throw new ApiError(409,'ACCOUNT_EXISTS','An account with this email already exists');throw e;}
  },
  async getSession(id){const value=await db.session.findUnique({where:{id},include:{user:true}});if(!value)return null;const {user,...session}=value;return {session,user};},
  async createSession(data){await db.session.create({data});},
  async rotateSession(oldId,data,expectedPasswordHash){return db.$transaction(async tx=>{if(data.userId&&expectedPasswordHash){const rows=await tx.$queryRaw<{password_hash:string;state:string}[]>`SELECT password_hash,state FROM users WHERE id=${data.userId}::uuid FOR UPDATE`;if(rows[0]?.password_hash!==expectedPasswordHash||rows[0]?.state!=='active')return false;}const removed=await tx.session.deleteMany({where:{id:oldId}});if(!removed.count)return false;await tx.session.create({data});return true;});},
  async touchSession(id,idleExpiresAt){await db.session.updateMany({where:{id},data:{idleExpiresAt}});},
  async deleteSession(id){await db.session.deleteMany({where:{id}});},
  async consumeLimit(key,windowMs,now){
   const expiresAt=new Date(now.getTime()+windowMs);
   const rows=await db.$queryRaw<{count:number}[]>`
    INSERT INTO auth_rate_limits (key,count,expires_at) VALUES (${key},1,${expiresAt})
    ON CONFLICT (key) DO UPDATE SET
     count=CASE WHEN auth_rate_limits.expires_at <= ${now} THEN 1 ELSE auth_rate_limits.count+1 END,
     expires_at=CASE WHEN auth_rate_limits.expires_at <= ${now} THEN ${expiresAt} ELSE auth_rate_limits.expires_at END
    RETURNING count`;
   if(!rows[0])throw new Error('RATE_LIMIT_STORE_FAILED');return rows[0].count;
  }
 };
}
