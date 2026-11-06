import type {z} from 'zod';
import type {Job,JobPage,JobWrite,JobQuery,OwnedJobQuery,jobPatchSchema,jobStatusSchema} from '@job-portal/contracts';
export interface JobStore{
 create(owner:string,input:JobWrite):Promise<Job>;
 edit(owner:string,id:string,input:z.infer<typeof jobPatchSchema>):Promise<Job>;
 status(owner:string,id:string,input:z.infer<typeof jobStatusSchema>):Promise<Job>;
 detail(id:string,owner?:string):Promise<Job>;
 list(query:JobQuery):Promise<JobPage>;
 owned(owner:string,query:OwnedJobQuery):Promise<JobPage>;
}
