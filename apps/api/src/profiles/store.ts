import type {Company,CompanyCreate,CompanyPatch,Profile,ProfileWrite,PublicCompany,SkillPage,SkillQuery} from '@job-portal/contracts';
export interface ProfileStore{
 getProfile(userId:string):Promise<Profile|null>;
 saveProfile(userId:string,input:ProfileWrite):Promise<Profile>;
 listSkills(query:SkillQuery):Promise<SkillPage>;
 getCompany(userId:string):Promise<Company|null>;
 createCompany(userId:string,input:CompanyCreate):Promise<Company>;
 updateCompany(userId:string,input:CompanyPatch):Promise<Company>;
 publicCompany(id:string):Promise<PublicCompany|null>;
}
