import type {MatchExplanation,Recommendation} from '@job-portal/contracts';
export const semanticRevision='minilm-1110a243-sections-v1';
export const model='sentence-transformers/all-MiniLM-L6-v2';
export const modelCommit='1110a243fdf4706b3f48f1d95db1a4f5529b4d41';
export type SemanticResult={id:string;score:number|null;status:'ready'|'pending'|'stale'|'failed'|'empty'};
/** Preserve structured-v1 verbatim. Use one comparable mode throughout a ranked cohort. */
export function hybrid(base:MatchExplanation,semantic:SemanticResult|undefined,cohortReady=true):MatchExplanation{
 const score=semantic?.score;
 const ready=semantic?.status==='ready'&&score!==null&&score!==undefined&&Number.isFinite(score);
 const applied=ready&&cohortReady&&base.baselineScore!==null;
 const normalized=ready?Math.max(0,Math.min(1,score)):null;
 const warnings=base.warnings.filter(w=>w!=='Structured evidence only; no semantic model or hiring probability.');
 warnings.unshift(applied?'Semantic relevance is textual similarity, not evidence of qualifications or hiring probability.':'Structured-only ranking: semantic evidence is incomplete, stale, empty or unavailable.');
 if(ready&&!cohortReady)warnings.push('Ranking uses the structured baseline for this entire result set until every eligible role has current semantic evidence.');
 if(base.notEvidencedRequiredSkills.length)warnings.push(`${base.notEvidencedRequiredSkills.length} required skills are not evidenced. Semantic similarity does not fill these gaps.`);
 return {...base,mode:applied?'hybrid':base.mode,scoringVersion:applied?'hybrid-v1':'structured-v1',modelRevision:ready?semanticRevision:null,
 hybridScore:applied?Math.round((.75*base.baselineScore!+.25*normalized!*100)*100)/100:null,
 semantic:{status:semantic?.status??'pending',score:normalized,applied,model,revision:modelCommit},warnings};
}
export function compareHybrid(a:Recommendation,b:Recommendation):number{
 return (b.match.hybridScore??b.match.baselineScore??-1)-(a.match.hybridScore??a.match.baselineScore??-1)
 ||(b.match.baselineScore??-1)-(a.match.baselineScore??-1)
 ||(b.job.publishedAt??'').localeCompare(a.job.publishedAt??'')||a.job.id.localeCompare(b.job.id);
}
