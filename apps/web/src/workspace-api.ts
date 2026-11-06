import {companySchema,profileSchema,skillSchema,publicCompanySchema,type Profile,type ProfileWrite,type CompanyCreate,type CompanyPatch,type Company,type SkillPage,type PublicCompany} from '@job-portal/contracts';
import {readData,writeWithCsrf} from './auth-api';
async function get(path:string){return readData(await fetch('/api/v1/'+path,{credentials:'same-origin',cache:'no-store'}));}
export async function getProfile():Promise<Profile>{return profileSchema.parse(await get('candidates/me'));}
export async function saveProfile(input:ProfileWrite):Promise<Profile>{return profileSchema.parse(await writeWithCsrf('candidates/me','PUT',input));}
export async function getCompany():Promise<Company>{return companySchema.parse(await get('companies/me'));}
export async function createCompany(input:CompanyCreate):Promise<Company>{return companySchema.parse(await writeWithCsrf('companies','POST',input));}
export async function updateCompany(input:CompanyPatch):Promise<Company>{return companySchema.parse(await writeWithCsrf('companies/me','PATCH',input));}
export async function getPublicCompany(id:string):Promise<PublicCompany>{return publicCompanySchema.parse(await get('companies/'+encodeURIComponent(id)));}
export async function searchSkills(q:string,cursor?:string):Promise<SkillPage>{
 const params=new URLSearchParams({q,limit:'20'});if(cursor)params.set('cursor',cursor);
 const data=await get('skills?'+params.toString());
 if(!Array.isArray(data.items) || (data.nextCursor!==null&&typeof data.nextCursor!=='string'))throw new Error('Invalid skills response');
 return {items:data.items.map((item:unknown)=>skillSchema.parse(item)),nextCursor:data.nextCursor};
}
