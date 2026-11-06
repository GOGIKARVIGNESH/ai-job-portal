import {useEffect,useState} from 'react';
import type {JobPage} from '@job-portal/contracts';
import type {User} from '../auth-api';
import {listJobs} from '../jobs/api';
import {RecruiterApplicants} from '../applications/RecruiterApplicants';
import {PageHeader,LoadingCards,Alert} from '../ui/primitives';
export function HiringInbox({user}:{user:User}){
 const [page,setPage]=useState<JobPage|null>(null),[cursor,setCursor]=useState(''),[job,setJob]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let active=true;setPage(null);setError('');listJobs(new URLSearchParams({limit:'20',...(cursor?{cursor}:{})}),true).then(p=>{if(active)setPage(p);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[cursor]);
 return <><PageHeader eyebrow="YOUR PEOPLE PIPELINE" title="Applications & applicants">Choose an owned role to review submitted evidence, ranking and status history.</PageHeader>{error?<Alert>{error}</Alert>:!page?<LoadingCards/>:<section className="panel"><label>Select a role<select value={job} onChange={e=>setJob(e.target.value)}><option value="">Choose a job</option>{page.data.map(j=><option key={j.id} value={j.id}>{j.title||'Untitled draft'} · {j.status}</option>)}</select></label>{!page.data.length&&<p>No roles yet. <a href="/recruiter/jobs/new">Create a draft</a>.</p>}{cursor&&<button className="secondary" onClick={()=>{setJob('');setCursor('');}}>First roles</button>}{page.pageInfo.nextCursor&&<button className="secondary" onClick={()=>{setJob('');setCursor(page.pageInfo.nextCursor!);}}>Next roles</button>}</section>}{job&&<RecruiterApplicants key={job} jobId={job} user={user}/>}</>;
}
