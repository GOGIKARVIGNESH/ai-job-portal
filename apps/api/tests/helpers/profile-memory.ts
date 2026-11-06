import {randomUUID} from 'node:crypto';
import {emptyProfile,type Profile,type Company,type Skill} from '@job-portal/contracts';
import type {AuthStore,Account,SessionRecord} from '../../src/auth/types.js';
import type {ProfileStore} from '../../src/profiles/store.js';
import {newSession} from '../../src/auth/security.js';
import {ApiError} from '../../src/errors.js';
// Boundary-test adapter only. Real transactions, SQL and ownership use the DB suite.
export function memoryFixture(){
 const users=new Map<string,Account>(),sessions=new Map<string,SessionRecord>(),profiles=new Map<string,Profile>(),companies=new Map<string,Company>();
 const skills:Skill[]=[{id:randomUUID(),canonicalName:'React',category:'technical'},{id:randomUUID(),canonicalName:'Java',category:'technical'}];
 const auth:AuthStore={
  async findUser(email){return [...users.values()].find(u=>u.emailNormalized===email)??null;},
  async createUser(input){const value={...input,id:randomUUID(),state:'active' as const};users.set(value.id,value);return value;},
  async getSession(id){const session=sessions.get(id);return session?{session,user:users.get(session.userId??'')??null}:null;},
  async createSession(s){sessions.set(s.id,s);},async rotateSession(id,s){if(!sessions.delete(id))return false;sessions.set(s.id,s);return true;},
  async touchSession(id,expiry){const s=sessions.get(id);if(s)s.idleExpiresAt=expiry;},async deleteSession(id){sessions.delete(id);},async consumeLimit(){return 1;},
 };
 const store:ProfileStore={
  async getProfile(id){return structuredClone(profiles.get(id)??null);},
  async saveProfile(id,{expectedVersion,...data}){
   if((profiles.get(id)?.version??0)!==expectedVersion)throw new ApiError(409,'VERSION_CONFLICT','Saved version changed');
   if(data.skillIds.some(id=>!skills.some(s=>s.id===id)))throw new ApiError(422,'VALIDATION_FAILED','Unknown skill',{skillIds:['Unknown skill']});
   const p:Profile={...data,version:expectedVersion+1,confirmedAt:new Date().toISOString(),skills:skills.filter(s=>data.skillIds.includes(s.id))};
   profiles.set(id,structuredClone(p));const user=users.get(id);if(user)user.displayName=data.displayName;return structuredClone(p);
  },
  async listSkills({q,limit,cursor}){const filtered=skills.filter(s=>s.canonicalName.toLowerCase().includes(q.toLowerCase()));const offset=cursor?filtered.findIndex(s=>s.id===cursor)+1:0;const items=filtered.slice(offset,offset+limit);return {items,nextCursor:filtered.length>offset+limit?items.at(-1)!.id:null};},
  async getCompany(id){return structuredClone(companies.get(id)??null);},
  async createCompany(id,data){if(companies.has(id))throw new ApiError(409,'COMPANY_EXISTS','Company already exists');const company={...data,id:randomUUID(),version:1};companies.set(id,company);return structuredClone(company);},
  async updateCompany(id,{expectedVersion,...data}){const old=companies.get(id);if(!old)throw new ApiError(404,'NOT_FOUND','Company not found');if(old.version!==expectedVersion)throw new ApiError(409,'VERSION_CONFLICT','Saved version changed');const company:Company={...old,...Object.fromEntries(Object.entries(data).filter(([,value])=>value!==undefined)),version:old.version+1};companies.set(id,company);return structuredClone(company);},
  async publicCompany(id){const company=[...companies.values()].find(c=>c.id===id);if(!company)return null;return {id:company.id,name:company.name,description:company.description,website:company.website,city:company.city,country:company.country};},
 };
 function actor(role:'candidate'|'recruiter'){
  const id=randomUUID(),email=id+'@example.test';const user:Account={id,email,emailNormalized:email,displayName:role==='candidate'?'Candidate':'Recruiter',passwordHash:'not-used-by-fixture',role,state:'active'};
  users.set(id,user);const session=newSession(id,new Date());sessions.set(session.session.id,session.session);
  return {user,cookie:'jp.sid='+session.raw,csrf:session.session.csrfToken};
 }
 return {auth,store,actor,profiles,companies,skills,users,empty:emptyProfile};
}
