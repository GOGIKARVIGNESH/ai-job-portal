import {randomUUID} from 'node:crypto';
import {ApiError} from '../../src/errors.js';
import type {Account,AuthStore,SessionRecord} from '../../src/auth/types.js';
export const users=new Map<string,Account>(),sessions=new Map<string,SessionRecord>();
const limits=new Map<string,{count:number;expires:number}>();
export const config={origin:'http://localhost:3000',secureCookie:false,rateSecret:'s'.repeat(64)};
// This adapter tests HTTP/auth logic only. PostgreSQL has a separate integration suite.
export const store:AuthStore={
 async findUser(email){return [...users.values()].find(u=>u.emailNormalized===email)??null;},
 async createUser(data){if([...users.values()].some(u=>u.emailNormalized===data.emailNormalized))throw new ApiError(409,'ACCOUNT_EXISTS','Account exists');const user={...data,id:randomUUID(),state:'active' as const};users.set(user.id,user);return user;},
 async getSession(id){const session=sessions.get(id);return session?{session,user:users.get(session.userId??'')??null}:null;},
 async createSession(data){sessions.set(data.id,data);},
 async rotateSession(id,data){if(!sessions.delete(id))return false;sessions.set(data.id,data);return true;},
 async touchSession(id,expiry){const session=sessions.get(id);if(session)session.idleExpiresAt=expiry;},
 async deleteSession(id){sessions.delete(id);},
 async consumeLimit(key,window,now){let entry=limits.get(key);if(!entry || entry.expires<=now.getTime()){entry={count:0,expires:now.getTime()+window};limits.set(key,entry);}return ++entry.count;},
};

export function clear(){users.clear();sessions.clear();limits.clear();}
