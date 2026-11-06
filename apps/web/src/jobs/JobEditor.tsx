import {Feedback} from '../ui/Feedback';
import {useState,type FormEvent} from 'react';
import {jobWriteSchema,jobFields,jobTransitions,type Job,type JobWrite,type Skill} from '@job-portal/contracts';
import {AuthError} from '../auth-api';
import {Field,Errors,Conflict,useDirtyGuard} from '../profiles/fields';
import {SkillPicker} from '../profiles/SkillPicker';
import {createJob,editJob,changeJobStatus,getJob} from './api';
const write=(job:Job):JobWrite=>jobWriteSchema.parse(Object.fromEntries(Object.keys(jobFields.shape).map(k=>[k,job[k as keyof Job]])));
const summary=(value:JobWrite)=>Object.fromEntries(Object.entries(value).map(([k,v])=>[k,Array.isArray(v)?v.join(', '):String(v??'')]));
export function JobEditor({initial,onSaved,onDirty}:{initial:Job|null;onSaved:(job:Job)=>void;onDirty:(dirty:boolean)=>void}){
 const [saved,setSaved]=useState(initial),[draft,setDraft]=useState<JobWrite>(initial?write(initial):jobWriteSchema.parse({}));
 const [required,setRequired]=useState<Skill[]>(initial?.requiredSkills??[]),[preferred,setPreferred]=useState<Skill[]>(initial?.preferredSkills??[]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[fields,setFields]=useState<Record<string,string[]>>({}),[message,setMessage]=useState(''),[remote,setRemote]=useState<Job|null>(null);
 const dirty=JSON.stringify(draft)!==JSON.stringify(saved?write(saved):jobWriteSchema.parse({}));useDirtyGuard(dirty,onDirty);
 function field<K extends keyof JobWrite>(key:K,value:JobWrite[K]){setDraft(d=>({...d,[key]:value}));}
 function accept(job:Job){setSaved(job);setDraft(write(job));setRequired(job.requiredSkills);setPreferred(job.preferredSkills);setRemote(null);onSaved(job);}
 async function action(status?:'open'|'closed'|'archived'){
  setBusy(true);setError('');setFields({});setMessage('');try{
   const parsed=jobWriteSchema.safeParse(draft);if(!parsed.success){setError('Check the highlighted fields');const errors:Record<string,string[]>={};for(const i of parsed.error.issues)(errors[i.path.join('.')]??=[]).push(i.message);setFields(errors);return;}
   const value=status&&saved?await changeJobStatus(saved.id,{expectedVersion:saved.version,status}):saved?await editJob(saved.id,{...parsed.data,expectedVersion:saved.version}):await createJob(parsed.data);accept(value);setMessage(status?'Job status updated.':'Job saved.');
  }catch(e){setError(e instanceof Error?e.message:'Unable to save job');if(e instanceof AuthError){setFields(e.fieldErrors);if(e.status===409&&saved)try{setRemote(await getJob(saved.id));}catch{/* Keep the draft if reload is unavailable. */}}}finally{setBusy(false);}
 }
 function submit(e:FormEvent){e.preventDefault();void action();}
 return <section className="job-editor"><h3>{saved?'Edit job':'Create a draft job'}</h3><p>Drafts are private. Publishing requires a title, description, role category, work mode, job type and at least one required skill. Onsite and hybrid jobs also need a city and country.</p>{saved&&<p>Status: {saved.status} · Revision {saved.version}</p>}<form onSubmit={submit}><fieldset disabled={busy||saved?.status==='archived'}>
 <h4>Role overview</h4><Field label="Job title" value={draft.title} maxLength={160} onChange={v=>field('title',v)}/><Field label="Job description" value={draft.description} multiline maxLength={12000} onChange={v=>field('description',v)}/>
 <h4>Location, requirements & compensation</h4><div className="form-grid">{(['roleCategory','city','country','educationLevel','educationField'] as const).map(key=><Field key={key} label={{roleCategory:'Role category',city:'Job city',country:'Job country',educationLevel:'Education level',educationField:'Education field'}[key]} value={draft[key]??''} onChange={v=>field(key,v||null)}/>)}
 <label>Work mode<select value={draft.workMode??''} onChange={e=>field('workMode',(e.target.value||null) as JobWrite['workMode'])}><option value="">Choose work mode</option>{['remote','hybrid','onsite'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Job type<select value={draft.jobType??''} onChange={e=>field('jobType',(e.target.value||null) as JobWrite['jobType'])}><option value="">Choose job type</option>{['internship','full_time','part_time','contract'].map(v=><option key={v}>{v}</option>)}</select></label>
 <Field label="Minimum experience (months)" type="number" value={String(draft.minExperienceMonths)} onChange={v=>field('minExperienceMonths',Number(v))}/><Field label="Maximum experience (months)" type="number" value={draft.maxExperienceMonths===null?'':String(draft.maxExperienceMonths)} onChange={v=>field('maxExperienceMonths',v===''?null:Number(v))}/>
 <label className="check"><input type="checkbox" checked={draft.experienceRequired} onChange={e=>field('experienceRequired',e.target.checked)}/>Experience is required</label>
 {(['salaryMin','salaryMax'] as const).map(key=><Field key={key} label={key==='salaryMin'?'Minimum salary':'Maximum salary'} value={draft[key]===null?'':String(draft[key])} onChange={v=>field(key,v===''?null:Number(v))}/>)}
 <Field label="Currency (three uppercase letters)" maxLength={3} value={draft.currency??''} onChange={v=>field('currency',v.toUpperCase()||null)}/><label>Salary period<select value={draft.salaryPeriod??''} onChange={e=>field('salaryPeriod',(e.target.value||null) as JobWrite['salaryPeriod'])}><option value="">Not disclosed</option>{['hour','month','year'].map(v=><option key={v}>{v}</option>)}</select></label></div>
 <p>Choose up to 30 distinct skills in total. A skill cannot be both required and preferred.</p><fieldset><legend>Required skills</legend><SkillPicker max={30-preferred.length} selected={required} onChange={v=>{setRequired(v);field('requiredSkillIds',v.map(s=>s.id));}} disabled={busy}/></fieldset><fieldset><legend>Preferred skills</legend><SkillPicker max={30-required.length} selected={preferred} onChange={v=>{setPreferred(v);field('preferredSkillIds',v.map(s=>s.id));}} disabled={busy}/></fieldset>
 <button disabled={busy||Boolean(remote)||Boolean(saved&&!dirty)}>Save job</button></fieldset></form><Errors message={error} fields={fields}/><Feedback message={message}/>{remote&&<Conflict local={summary(draft)} remote={summary(write(remote))} onLoad={()=>accept(remote)}/>}
 {saved&&<div className="job-actions">{jobTransitions[saved.status].map(status=><button key={status} disabled={busy||dirty||Boolean(remote)} onClick={()=>{void action(status);}}>{status==='open'?(saved.status==='closed'?'Reopen job':'Publish job'):status==='closed'?'Close job':'Archive job'}</button>)}{dirty&&<p>Save your edits before changing status.</p>}</div>}
 </section>;
}
