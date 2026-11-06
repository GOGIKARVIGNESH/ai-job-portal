/** Only existing, role-appropriate same-origin paths may be restored after login. */
export function authDestination(role:'candidate'|'recruiter',requested:string|null):string{
 const id='[a-f0-9-]{36}';
 if(requested&&new RegExp('^/jobs(?:/'+id+')?$','i').test(requested))return requested;
 if(role==='candidate'&&requested&&new RegExp('^/candidate/(?:dashboard|settings|saved|profile|resumes|recommendations|applications(?:/'+id+')?)$','i').test(requested))return requested;
 if(role==='recruiter'&&requested&&new RegExp('^/recruiter/(?:dashboard|settings|analytics|applicants|jobs|company|applications|applications/'+id+')$','i').test(requested))return requested;
 return role==='candidate'?'/candidate/recommendations':'/recruiter/jobs';
}
