import {z} from 'zod';
import {applicationSchema,applicationSummarySchema,savedJobSchema,resumeMetadataSchema,pageInfoSchema,type ApplicationStatus} from '@job-portal/contracts';
import {readData,writeWithCsrf} from '../auth-api';
async function get(path:string){return readData(await fetch('/api/v1/'+path,{credentials:'same-origin',cache:'no-store'}));}
async function page<T>(path:string,params:URLSearchParams,schema:z.ZodType<T>){const response=await fetch('/api/v1/'+path+'?'+params,{credentials:'same-origin',cache:'no-store'});if(!response.ok)await readData(response);return z.object({data:z.array(schema),pageInfo:pageInfoSchema}).parse(await response.json());}
export const resumes=async()=>z.array(resumeMetadataSchema).parse(await get('resumes'));
export const saveJob=(id:string)=>writeWithCsrf('saved-jobs/'+id,'PUT',{});
export const unsaveJob=(id:string)=>writeWithCsrf('saved-jobs/'+id,'DELETE',{});
export const savedJobs=(p:URLSearchParams)=>page('saved-jobs',p,savedJobSchema);
export const myApplications=(p:URLSearchParams)=>page('applications/me',p,applicationSummarySchema);
export const applicants=(id:string,p:URLSearchParams)=>page('jobs/'+id+'/applications',p,applicationSummarySchema);
export const getApplication=async(id:string)=>applicationSchema.parse(await get('applications/'+id));
export const apply=async(jobId:string,resumeId:string)=>applicationSchema.parse(await writeWithCsrf('jobs/'+jobId+'/applications','POST',{resumeId}));
export const updateStatus=async(id:string,expectedVersion:number,status:ApplicationStatus)=>applicationSchema.parse(await writeWithCsrf('applications/'+id+'/status','PATCH',{expectedVersion,status}));
export function announceApplications(){globalThis.dispatchEvent(new Event('applications-changed'));}
