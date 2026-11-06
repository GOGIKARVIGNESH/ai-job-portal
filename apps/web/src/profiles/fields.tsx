import {useEffect,useId,type ReactNode} from 'react';
import type {Profile,ProfileWrite,CompanyCreate} from '@job-portal/contracts';
export function Field({label,value,onChange,maxLength=200,required=false,type='text',multiline=false,hint}:{label:string;value:string;onChange:(value:string)=>void;maxLength?:number;required?:boolean;type?:string;multiline?:boolean;hint?:string}){
 const id=useId();
 return <div className="field"><label htmlFor={id}>{label}{required?' *':''}</label>{multiline?<textarea id={id} aria-describedby={hint?id+'-hint':undefined} value={value} maxLength={maxLength} required={required} rows={4} onChange={e=>onChange(e.target.value)}/>:<input id={id} aria-describedby={hint?id+'-hint':undefined} value={value} type={type} maxLength={maxLength} required={required} onChange={e=>onChange(e.target.value)}/>} {hint&&<small id={id+'-hint'}>{hint}</small>}</div>;
}
export function Collection<T>({title,items,onChange,create,render}:{title:string;items:T[];onChange:(items:T[])=>void;create:()=>T;render:(item:T,onChange:(item:T)=>void)=>ReactNode}){
 return <section className="editor-section"><h3>{title}</h3>{items.length===0&&<p className="note">No entries yet. Add only information you want to include.</p>}{items.map((item,index)=><fieldset className="entry" key={index}><legend>{title} {index+1}</legend>{render(item,value=>onChange(items.map((old,i)=>i===index?value:old)))}<button className="secondary" type="button" onClick={()=>onChange(items.filter((_,i)=>i!==index))}>Remove {title.toLowerCase()} {index+1}</button></fieldset>)}<button type="button" className="secondary" disabled={items.length>=20} onClick={()=>onChange([...items,create()])}>Add {title.toLowerCase()}</button><small> {items.length}/20 entries</small></section>;
}
export function Dates({value,onChange}:{value:{startDate:string|null;endDate:string|null;ongoing:boolean};onChange:(dates:{startDate:string|null;endDate:string|null;ongoing:boolean})=>void}){
 return <div className="date-fields"><Field label="Start date" type="date" value={value.startDate??''} onChange={startDate=>onChange({...value,startDate:startDate||null})}/>{!value.ongoing&&<Field label="End date" type="date" value={value.endDate??''} onChange={endDate=>onChange({...value,endDate:endDate||null})}/>}<label className="check"><input type="checkbox" checked={value.ongoing} onChange={e=>onChange({...value,ongoing:e.target.checked,endDate:e.target.checked?null:value.endDate})}/>Ongoing</label><small>Leave unknown dates blank.</small></div>;
}
export function useDirtyGuard(dirty:boolean,onDirty:(dirty:boolean)=>void){
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
 useEffect(()=>{if(!dirty)return;const handler=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};globalThis.addEventListener('beforeunload',handler);return()=>globalThis.removeEventListener('beforeunload',handler);},[dirty]);
}
const labelNames:Record<string,string>={displayName:'Display name',targetRole:'Target role',locationCity:'City',locationCountry:'Country',remotePreference:'Work-mode preference',preferredJobTypes:'Job types',preferredRoleCategories:'Role preferences',skillIds:'Skills',startDate:'Start date',endDate:'End date',qualificationLevel:'Qualification',issuedDate:'Issue date',expectedVersion:'Saved version'};
export function Errors({message,fields={}}:{message:string;fields?:Record<string,string[]>}){
 if(!message)return null;
 return <div className="error" role="alert"><p>{message}</p>{Object.keys(fields).length>0&&<ul>{Object.entries(fields).map(([path,errors])=><li key={path}>{path.split('.').map(part=>labelNames[part]??part).join(' › ')}: {errors.join('; ')}</li>)}</ul>}</div>;
}
export function profileSummary(p:Profile|ProfileWrite):Record<string,string>{return {
 'Display name':p.displayName,'Summary':p.summary,'Target role':p.targetRole??'','City':p.locationCity??'','Country':p.locationCountry??'',
 'Work mode':p.remotePreference??'Unspecified','Job types':p.preferredJobTypes.join(', '),'Role preferences':p.preferredRoleCategories.join(', '),
 Education:p.education.map(e=>`${e.qualificationLevel}, ${e.field}, ${e.institution} (${e.startDate??'?'} – ${e.ongoing?'ongoing':e.endDate??'?'})`).join('\n'),
 Experience:p.experience.map(e=>`${e.title}, ${e.organization}, ${e.kind} (${e.startDate??'?'} – ${e.ongoing?'ongoing':e.endDate??'?'})\n${e.description}`).join('\n'),
 Projects:p.projects.map(e=>`${e.title}\n${e.description}\n${e.url??''}`).join('\n'),Certifications:p.certifications.map(e=>`${e.name}, ${e.issuer}, ${e.issuedDate??''}, ${e.url??''}`).join('\n'),
};}
export function companySummary(p:CompanyCreate):Record<string,string>{return {Name:p.name,Description:p.description,Website:p.website??'',City:p.city??'',Country:p.country??''};}
export function Conflict({local,remote,onLoad}:{local:Record<string,string>;remote:Record<string,string>;onLoad:()=>void}){
 const changes=Object.keys(local).filter(key=>local[key]!==remote[key]);
 return <aside className="conflict" role="alert"><h3>A newer version was saved</h3><p>Your draft is still here. Compare it with the saved version below. Loading the saved version replaces your draft, so copy any edits you want to keep first.</p>{changes.length?<div className="comparison"><table><thead><tr><th>Field</th><th>Your draft</th><th>Saved version</th></tr></thead><tbody>{changes.map(key=><tr key={key}><th>{key}</th><td>{local[key]||'Empty'}</td><td>{remote[key]||'Empty'}</td></tr>)}</tbody></table></div>:<p>The displayed values are the same; the saved version has changed.</p>}<button type="button" onClick={onLoad}>Load saved version and discard my draft</button></aside>;
}
