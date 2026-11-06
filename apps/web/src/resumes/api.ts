import {extractionSchema,resumeStateSchema,profileSchema,type ProfileWrite} from '@job-portal/contracts';
import {readData,writeWithCsrf} from '../auth-api';
export async function status(id:string){return resumeStateSchema.parse(await readData(await fetch('/api/v1/resumes/'+id+'/status',{cache:'no-store'})));}
export async function extraction(id:string){return extractionSchema.parse(await readData(await fetch('/api/v1/resumes/'+id+'/extraction',{cache:'no-store'})));}
export async function upload(file:File){const csrf=await readData(await fetch('/api/v1/auth/csrf',{cache:'no-store'}));const form=new FormData();form.set('file',file);return readData(await fetch('/api/v1/resumes',{method:'POST',headers:{'X-CSRF-Token':csrf.csrfToken},body:form}));}
export async function confirm(id:string,version:number,input:ProfileWrite){const {expectedVersion,...correctedProfile}=input;return profileSchema.parse(await writeWithCsrf('resumes/'+id+'/confirm','POST',{expectedResumeVersion:version,expectedProfileVersion:expectedVersion,correctedProfile}));}
export const remove=(id:string)=>writeWithCsrf('resumes/'+id,'DELETE',{});
export const retry=(id:string,expectedResumeVersion:number)=>writeWithCsrf('resumes/'+id+'/retry','POST',{expectedResumeVersion});
