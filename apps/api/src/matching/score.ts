import type {Profile,Job,MatchExplanation,MatchReason,MatchComponent,Recommendation} from '@job-portal/contracts';
export const scoringVersion='structured-v1' as const;
const normalize=(value:string)=>value.normalize('NFKC').trim().toLowerCase();
const month=(value:string)=>Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
/** Complete calendar-month intervals [start month, end month); overlapping work is counted once. */
export function experienceMonths(entries:Profile['experience'],asOfMonth:string):number|null{
 const now=month(asOfMonth),intervals:[number,number][]=[];
 for(const entry of entries){
  if(!entry.startDate||(!entry.ongoing&&!entry.endDate))return null;
  const start=month(entry.startDate),end=entry.ongoing?now:Math.min(month(entry.endDate!),now);
  if(start>now||end<start)return null;
  intervals.push([start,end]);
 }
 intervals.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let total=0,end=-Infinity;
 for(const [start,stop] of intervals){total+=Math.max(0,stop-Math.max(start,end));end=Math.max(end,stop);}
 return total;
}
export function scoreJob(profile:Profile|null,job:Job,asOfMonth:string):MatchExplanation{
 const usable=Boolean(profile?.confirmedAt&&profile.skillIds.length);
 const skills=profile?.confirmedAt?profile.skills:[];
 const ids=new Set(skills.map(s=>s.id));
 const required=job.requiredSkills,preferred=job.preferredSkills;
 const supportedRequiredSkills=required.filter(s=>ids.has(s.id)),supportedPreferredSkills=preferred.filter(s=>ids.has(s.id));
 const reasons:MatchReason[]=[];
 const preference=(field:string,expected:string[],actual:string|null)=>{
  const state=expected.length===0?'not_applicable':actual===null?'unknown':expected.some(s=>normalize(s)===normalize(actual))?'match':'mismatch';
  reasons.push({code:'PREFERENCE_'+state.toUpperCase(),field,state,expected,actual:actual?[actual]:[]});return state;
 };
 const p=profile?.confirmedAt?profile:null;
 const states=[preference('roleCategory',p?.preferredRoleCategories??[],job.roleCategory),preference('jobType',p?.preferredJobTypes??[],job.jobType),preference('workMode',p?.remotePreference?[p.remotePreference]:[],job.workMode)];
 const known=states.filter(s=>s==='match'||s==='mismatch');
 const P=known.length?known.filter(s=>s==='match').length/known.length:null;
 const months=p?experienceMonths(p.experience,asOfMonth):null;
 const E=job.minExperienceMonths===0?1:months===null?null:Math.min(months/job.minExperienceMonths,1);
 const experienceState=E===null?'unknown':E===1?'match':'mismatch';
 reasons.push({code:E===null?'EXPERIENCE_UNKNOWN':E===1?'EXPERIENCE_MINIMUM_MET':'EXPERIENCE_BELOW_MINIMUM',field:'experience',state:experienceState,expected:[String(job.minExperienceMonths)],actual:months===null?[]:[String(months)]});
 const warnings=['Structured evidence only; no semantic model or hiring probability.'];
 if(months===null)warnings.push('Employment dates are incomplete; experience is unknown and omitted from scoring.');
 if(p&&p.experience.length===0)warnings.push('No employment or internships listed in the confirmed profile; recorded experience is 0 months. Projects are not employment.');
 if(months!==null&&job.maxExperienceMonths!==null&&months>job.maxExperienceMonths)warnings.push('Recorded experience exceeds the listed maximum; this does not reduce the score.');
 const educationMatches=p?.education.some(e=>(!job.educationLevel||normalize(e.qualificationLevel)===normalize(job.educationLevel))&&(!job.educationField||normalize(e.field)===normalize(job.educationField)))??false;
 reasons.push({code:'EDUCATION_EXPLICIT_CHECK',field:'education',state:!job.educationLevel&&!job.educationField?'not_applicable':!p?.education.length?'unknown':educationMatches?'match':'mismatch',expected:[job.educationLevel,job.educationField].filter((s):s is string=>s!==null),actual:p?.education.map(e=>e.qualificationLevel+' · '+e.field)??[]});
 if((job.educationLevel||job.educationField)&&!educationMatches)warnings.push('The explicit education requirement is not evidenced by an exact level/field match. Review it separately; it is not a score component.');
 if(!usable)warnings.push('Save a profile with confirmed catalog skills to receive personalized ranking.');
 const coverage=required.length?supportedRequiredSkills.length/required.length:0;
 const K=preferred.length?.8*coverage+.2*supportedPreferredSkills.length/preferred.length:coverage;
 const components:MatchComponent[]=[{name:'skills',value:usable?K:null,weight:.45,effectiveWeight:0},{name:'experience',value:usable?E:null,weight:.1,effectiveWeight:0},{name:'preferences',value:usable?P:null,weight:.1,effectiveWeight:0}];
 const available=components.reduce((sum,c)=>sum+(c.value===null?0:c.weight),0);
 for(const c of components)c.effectiveWeight=c.value===null?0:c.weight/available;
 const score=usable?Math.round(10000*components.reduce((sum,c)=>sum+(c.value??0)*c.effectiveWeight,0))/100:null;
 return {mode:usable?'structured_only':'insufficient_profile',alignment:null,baselineScore:score,components,supportedRequiredSkills,supportedPreferredSkills,
 notEvidencedRequiredSkills:required.filter(s=>!ids.has(s.id)),notEvidencedPreferredSkills:preferred.filter(s=>!ids.has(s.id)),
 additionalCandidateSkills:skills.filter(s=>!required.concat(preferred).some(r=>r.id===s.id)),
 evidence:[...supportedRequiredSkills,...supportedPreferredSkills].map(s=>({source:'profile.skills.'+s.id,excerpt:s.canonicalName+' — candidate confirmed'})),
 reasons,warnings,experience:{confirmedMonths:months,minimumMonths:job.minExperienceMonths,maximumMonths:job.maxExperienceMonths,state:experienceState},profileVersion:profile?.version??null,jobVersion:job.version,modelRevision:null,scoringVersion,asOfMonth};
}
export function compareRecommendations(a:Recommendation,b:Recommendation):number{
 return (b.match.baselineScore??-1)-(a.match.baselineScore??-1)||(b.job.publishedAt??'').localeCompare(a.job.publishedAt??'')||(a.job.id<b.job.id?-1:a.job.id>b.job.id?1:0);
}
