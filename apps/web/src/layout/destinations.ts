import type {User} from '../auth-api';
export function destinations(role?:User['role']){
 return role==='candidate'?[
 ['/candidate/dashboard','Dashboard','company'],['/jobs','Discover jobs','search'],['/candidate/recommendations','Recommendations','spark'],['/candidate/applications','Applications','briefcase'],['/candidate/saved','Saved jobs','bookmark'],['/candidate/profile','Profile','person'],['/candidate/resumes','Resumes','document'],['/candidate/settings','Settings','person']
 ]:role==='recruiter'?[
 ['/recruiter/dashboard','Dashboard','company'],['/recruiter/jobs/new','Post a job','briefcase'],['/recruiter/jobs','Manage jobs','briefcase'],['/recruiter/applications','Applications','document'],['/recruiter/applicants','Applicants','person'],['/recruiter/company','Company','company'],['/recruiter/analytics','Analytics','spark'],['/recruiter/settings','Settings','person']
 ]:[['/jobs','Discover jobs','search']];
}
