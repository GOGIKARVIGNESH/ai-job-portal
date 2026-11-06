import {z} from 'zod';
import {jobSchema,type JobWrite,type jobPatchSchema,type jobStatusSchema,type JobPage} from '@job-portal/contracts';
import {readData,writeWithCsrf} from '../auth-api';
export async function listJobs(params:URLSearchParams,owned=false):Promise<JobPage>{const response=await fetch('/api/v1/'+(owned?'recruiter/jobs':'jobs')+'?'+params,{credentials:'same-origin',cache:'no-store'});if(!response.ok)await readData(response);return z.object({data:z.array(jobSchema),pageInfo:z.object({nextCursor:z.string().nullable(),hasMore:z.boolean()})}).parse(await response.json());}
export async function getJob(id:string){return jobSchema.parse(await readData(await fetch('/api/v1/jobs/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'})));}
export async function createJob(input:JobWrite){return jobSchema.parse(await writeWithCsrf('jobs','POST',input));}
export async function editJob(id:string,input:z.infer<typeof jobPatchSchema>){return jobSchema.parse(await writeWithCsrf('jobs/'+id,'PATCH',input));}
export async function changeJobStatus(id:string,input:z.infer<typeof jobStatusSchema>){return jobSchema.parse(await writeWithCsrf('jobs/'+id+'/status','PATCH',input));}
