import type {z} from 'zod';
import type {Application,ApplicationSummary,SavedJob,ResumeMetadata,Page,applicationQuerySchema,applicantQuerySchema,savedQuerySchema,applicationStatusWriteSchema} from '@job-portal/contracts';
import type {Principal} from '../auth/authorization.js';
export interface ApplicationStore{
 save(candidate:string,jobId:string):Promise<void>;
 unsave(candidate:string,jobId:string):Promise<void>;
 saved(candidate:string,query:z.infer<typeof savedQuerySchema>):Promise<Page<SavedJob>>;
 resumes(candidate:string):Promise<ResumeMetadata[]>;
 apply(candidate:string,jobId:string,resumeId:string):Promise<Application>;
 mine(candidate:string,query:z.infer<typeof applicationQuerySchema>):Promise<Page<ApplicationSummary>>;
 applicants(owner:string,jobId:string,query:z.infer<typeof applicantQuerySchema>):Promise<Page<ApplicationSummary>>;
 detail(actor:Principal,id:string):Promise<Application>;
 status(actor:Principal,id:string,input:z.infer<typeof applicationStatusWriteSchema>):Promise<Application>;
}
