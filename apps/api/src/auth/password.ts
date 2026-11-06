import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
export const passwordOptions={type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1} as const;
export const hashPassword=(password:string)=>argon2.hash(password,passwordOptions);
let dummy:Promise<string>|undefined;
export async function verifyPassword(hash:string|null,password:string):Promise<boolean>{
 dummy??=hashPassword(randomBytes(32).toString('hex'));
 const target=hash??await dummy;
 try{const valid=await argon2.verify(target,password);return hash!==null && valid;}catch{return false;}
}
