import {BookmarkButton} from '../jobs/BookmarkButton';
import {EvidencePanel} from './EvidencePanel';
import {MatchMeter} from './MatchMeter';
import type {Recommendation,Skill} from '@job-portal/contracts';
import {Badge} from '../ui/primitives';
function Skills({items,tone}:{items:Skill[];tone:'success'|'warning'}){return <div className="skill-chips">{items.length?items.map(s=><Badge key={s.id} tone={tone}>{s.canonicalName}</Badge>):<span className="muted">None</span>}</div>;}
const human=(value:string)=>value.replaceAll('_',' ');
export function RecommendationCard({item}:{item:Recommendation}){
 const {job,match}=item;
 return <article className="job-card recommendation-card"><div className="card-heading"><div><p className="company-name">{job.company.name}</p><h2><a href={'/jobs/'+job.id}>{job.title}</a></h2></div><Badge>{match.mode==='hybrid'?'Hybrid match':match.mode==='structured_only'?'Structured match':'Browse opportunity'}</Badge></div><p className="muted">{[job.city,job.country,job.workMode,job.jobType].filter(Boolean).map(v=>human(v!)).join(' · ')}</p>
 <MatchMeter match={match}/><p className="coverage"><strong>{match.supportedRequiredSkills.length} of {job.requiredSkills.length}</strong> required skills in your confirmed profile</p>
 <div className="evidence-grid"><div><h3>Matched required skills</h3><Skills items={match.supportedRequiredSkills} tone="success"/></div><div><h3>Missing from confirmed profile</h3><Skills items={match.notEvidencedRequiredSkills} tone="warning"/></div></div>
 <details><summary>Why this job?</summary><EvidencePanel match={match}/></details>
 <div className="card-actions"><BookmarkButton jobId={job.id}/><a className="button secondary" href={'/jobs/'+job.id}>View job & save</a><a className="button" href={'/jobs/'+job.id+'#application'}>Apply</a></div></article>;
}
