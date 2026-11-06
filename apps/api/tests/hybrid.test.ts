import {describe,it,expect} from 'vitest';
import {emptyProfile,jobWriteSchema,type Job,type Recommendation} from '@job-portal/contracts';
import {scoreJob} from '../src/matching/score.js';
import {hybrid,compareHybrid,semanticRevision} from '../src/matching/hybrid.js';
const skill={id:'00000000-0000-4000-8000-000000000001',canonicalName:'React',category:'technical'};
const job={...jobWriteSchema.parse({title:'Developer'}),id:'a',company:{id:'c',name:'Team',description:'',website:null,city:null,country:null},version:1,status:'open',publishedAt:'2026-01-01',createdAt:'',updatedAt:'',requiredSkills:[skill],preferredSkills:[]} as Job;
const profile={...emptyProfile('Candidate'),version:1,confirmedAt:'2026-01-01',skillIds:[skill.id],skills:[skill]};
const base=()=>scoreJob(profile,job,'2026-11');
describe('M9 hybrid score',()=>{
 it('keeps the frozen structured baseline and applies 75/25 weights',()=>{const b=base(),r=hybrid(b,{id:'a',status:'ready',score:.8});expect(r.baselineScore).toBe(b.baselineScore);expect(r.hybridScore).toBe(Math.round((b.baselineScore!*.75+20)*100)/100);expect(r.mode).toBe('hybrid');expect(r.modelRevision).toBe(semanticRevision);expect(b.modelRevision).toBeNull();});
 it.each(['pending','stale','failed','empty'] as const)('explicitly falls back for %s',status=>{const r=hybrid(base(),{id:'a',status,score:null});expect(r.mode).toBe('structured_only');expect(r.hybridScore).toBeNull();expect(r.semantic?.status).toBe(status);});
 it('does not mix scores across incomplete cohorts',()=>{const r=hybrid(base(),{id:'a',status:'ready',score:1},false);expect(r.mode).toBe('structured_only');expect(r.semantic?.applied).toBe(false);});
 it('never invents required evidence from high cosine',()=>{const r=hybrid(scoreJob({...profile,skillIds:['other'],skills:[]},job,'2026-11'),{id:'a',status:'ready',score:1});expect(r.notEvidencedRequiredSkills).toEqual([skill]);expect(r.supportedRequiredSkills).toEqual([]);expect(r.warnings.some(w=>w.includes('does not fill'))).toBe(true);});
 it('leaves insufficient profiles unranked',()=>{const r=hybrid(scoreJob(null,job,'2026-11'),{id:'a',status:'ready',score:1});expect(r.hybridScore).toBeNull();expect(r.mode).toBe('insufficient_profile');});
 it.each([-1,0,1,2,NaN])('bounds cosine %s',score=>{const r=hybrid(base(),{id:'a',status:'ready',score});if(Number.isFinite(score))expect(r.semantic?.score).toBe(Math.max(0,Math.min(1,score)));else expect(r.hybridScore).toBeNull();});
 it('breaks ties by structured score, publication and ID',()=>{const a:Recommendation={job,match:{...base(),hybridScore:80,baselineScore:90}},b={job:{...job,id:'b'},match:{...a.match,baselineScore:80}};expect(compareHybrid(a,b)).toBeLessThan(0);b.match.baselineScore=90;expect(compareHybrid(a,b)).toBeLessThan(0);b.job.publishedAt='2026-02-01';expect(compareHybrid(a,b)).toBeGreaterThan(0);});
});
