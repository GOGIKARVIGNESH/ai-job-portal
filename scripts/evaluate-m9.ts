import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {emptyProfile,jobWriteSchema,type Job,type Profile,type Skill} from '@job-portal/contracts';
import {scoreJob} from '../apps/api/src/matching/score.js';
import {spawnSync} from 'node:child_process';
import {hybrid} from '../apps/api/src/matching/hybrid.js';
type Candidate={id:string;split:string;family:string;role:string;skillIds:string[];workMode:Profile['remotePreference'];jobType:Profile['preferredJobTypes'][number];experienceMonths:number;text:string};
type FixtureJob={id:string;title:string;role:string;requiredSkillIds:string[];preferredSkillIds:string[];workMode:Job['workMode'];jobType:Job['jobType'];minExperienceMonths:number;text:string};
const raw=readFileSync('fixtures/matching/baseline-v1.json');
const corpus=JSON.parse(raw.toString()) as {skills:Skill[];candidates:Candidate[];jobs:FixtureJob[];labels:{candidateId:string;grades:number[]}[]};
const skills=(ids:string[])=>corpus.skills.filter(s=>ids.includes(s.id));
const jobs:Job[]=corpus.jobs.map(j=>({...jobWriteSchema.parse({title:j.title,description:j.text,roleCategory:j.role,workMode:j.workMode,jobType:j.jobType,requiredSkillIds:j.requiredSkillIds,preferredSkillIds:j.preferredSkillIds,minExperienceMonths:j.minExperienceMonths}),id:j.id,status:'open',version:1,publishedAt:'2026-11-01T00:00:00Z',createdAt:'2026-11-01T00:00:00Z',company:{id:j.id,name:'Synthetic team',description:'',city:null,country:null,website:null},requiredSkills:skills(j.requiredSkillIds),preferredSkills:skills(j.preferredSkillIds)}));
const profiles=corpus.candidates.map(c=>{const start=new Date(Date.UTC(2026,10-c.experienceMonths,1)).toISOString().slice(0,10);return {...emptyProfile(c.id),version:1,confirmedAt:'2026-11-01T00:00:00Z',skills:skills(c.skillIds),skillIds:c.skillIds,remotePreference:c.workMode,preferredJobTypes:[c.jobType],preferredRoleCategories:[c.role],experience:c.experienceMonths?[{title:'Synthetic work',organization:'Synthetic',kind:'employment' as const,description:'',startDate:start,endDate:'2026-11-01',ongoing:false}]:[]};});
const python=process.env.M9_PYTHON??(process.platform==='win32'?'services/ai-worker/.venv/Scripts/python.exe':'services/ai-worker/.venv/bin/python');
const encoded=spawnSync(python,['scripts/evaluate-m9.py'],{input:raw.toString(),encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});
if(encoded.status!==0)throw new Error('Pinned model evaluation unavailable: run the documented model download first. '+encoded.stderr);
const semantic=JSON.parse(encoded.stdout) as {model:string;revision:string;scores:number[][];scenarios:Record<string,number>;inferenceSeconds:number};
const algorithms=['normalized_skills','structured_v1','semantic_only','hybrid_v1'] as const;
const rows:{split:string;role:string;algorithm:string;p5:number;ndcg10:number}[]=[];
let gaps=0,evidence=0;
const started=performance.now();
for(const [ci,c] of corpus.candidates.entries()){
 const grades=corpus.labels.find(l=>l.candidateId===c.id)!.grades;
 const matches=jobs.map((j,ji)=>hybrid(scoreJob(profiles[ci]!,j,'2026-11'),{id:j.id,status:'ready',score:semantic.scores[ci]![ji]!}));
 for(const [ji,m] of matches.entries()){
  if(JSON.stringify(m.notEvidencedRequiredSkills.map(s=>s.id).sort())===JSON.stringify(jobs[ji]!.requiredSkillIds.filter(id=>!c.skillIds.includes(id)).sort()))gaps++;
  if(m.evidence.every(e=>c.skillIds.includes(e.source.split('.').at(-1)!)))evidence++;
 }
 for(const algorithm of algorithms){
  const scores=jobs.map((j,i)=>algorithm==='normalized_skills'?100*j.requiredSkillIds.filter(id=>c.skillIds.includes(id)).length/j.requiredSkillIds.length:algorithm==='structured_v1'?matches[i]!.baselineScore??0:algorithm==='semantic_only'?100*semantic.scores[ci]![i]!:matches[i]!.hybridScore??0);
  const order=scores.map((score,i)=>({score,i})).sort((a,b)=>b.score-a.score||(algorithm==='hybrid_v1'?(matches[b.i]!.baselineScore??0)-(matches[a.i]!.baselineScore??0):0)||jobs[a.i]!.id.localeCompare(jobs[b.i]!.id)).map(x=>x.i);
  const dcg=(values:number[])=>values.slice(0,10).reduce((n,g,i)=>n+(2**g-1)/Math.log2(i+2),0);
  const ideal=dcg([...grades].sort((a,b)=>b-a));
  rows.push({split:c.split,role:c.role,algorithm,p5:order.slice(0,5).filter(i=>grades[i]!>=2).length/5,ndcg10:ideal?dcg(order.map(i=>grades[i]!))/ideal:0});
 }
}
const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
const aggregate=(selected:typeof rows)=>algorithms.map(algorithm=>{const r=selected.filter(x=>x.algorithm===algorithm);return {algorithm,candidates:r.length,precisionAt5:mean(r.map(x=>x.p5)),ndcgAt10:mean(r.map(x=>x.ndcg10))};});
const heldOut=aggregate(rows.filter(r=>r.split==='held_out')),baseline=heldOut[0]!,hybridResult=heldOut[3]!;
const report={fixtureSha256:createHash('sha256').update(raw).digest('hex'),labelSource:'Frozen assistant-authored synthetic oracle, not independent human labels. No weight tuning against labels.',model:semantic.model,modelRevision:semantic.revision,formula:'0.75 * structured-v1 + 0.25 * clamped cosine * 100',coverage:{candidates:30,jobs:100,pairs:3000,development:20,heldOut:10,independentHumanLabels:0},development:aggregate(rows.filter(r=>r.split==='development')),heldOut,perRole:Object.fromEntries([...new Set(rows.map(r=>r.role))].map(role=>[role,aggregate(rows.filter(r=>r.role===role&&r.split==='held_out'))])),gapCorrectness:{correct:gaps,total:3000},evidenceConsistency:{correct:evidence,total:3000},scenarios:semantic.scenarios,syntheticGate:{comparedWith:'normalized_skills',passed:hybridResult.precisionAt5>=baseline.precisionAt5&&hybridResult.ndcgAt10>baseline.ndcgAt10,note:'Synthetic regression gate only; no real-world ranking-quality or hiring claim.'},performance:{inferenceSeconds:semantic.inferenceSeconds,scoringMs:performance.now()-started,nodeRssBytes:process.memoryUsage().rss,node:process.version,cpu:cpus()[0]?.model,includesDatabaseOrHTTP:false}};
writeFileSync('docs/milestone-9-evaluation.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
if(!report.syntheticGate.passed||gaps!==3000||evidence!==3000)process.exitCode=1;
