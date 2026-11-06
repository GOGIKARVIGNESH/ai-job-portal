import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {emptyProfile,jobWriteSchema,type Job,type Profile,type Skill} from '@job-portal/contracts';
import {scoreJob} from '../apps/api/src/matching/score.js';
import {tfidfScores,tokens} from '../apps/api/src/matching/tfidf.js';
type Candidate={id:string;split:string;family:string;role:string;skillIds:string[];workMode:Profile['remotePreference'];jobType:Profile['preferredJobTypes'][number];experienceMonths:number;text:string};
type FixtureJob={id:string;title:string;role:string;requiredSkillIds:string[];preferredSkillIds:string[];workMode:Job['workMode'];jobType:Job['jobType'];minExperienceMonths:number;text:string};
const raw=readFileSync('fixtures/matching/baseline-v1.json');
const corpus=JSON.parse(raw.toString()) as {skills:Skill[];candidates:Candidate[];jobs:FixtureJob[];labels:{candidateId:string;grades:number[]}[]};
const skills=(ids:string[])=>corpus.skills.filter(s=>ids.includes(s.id));
const jobs:Job[]=corpus.jobs.map(j=>({...jobWriteSchema.parse({title:j.title,description:j.text,roleCategory:j.role,workMode:j.workMode,jobType:j.jobType,requiredSkillIds:j.requiredSkillIds,preferredSkillIds:j.preferredSkillIds,minExperienceMonths:j.minExperienceMonths}),id:j.id,status:'open',version:1,publishedAt:'2026-11-01T00:00:00Z',createdAt:'2026-11-01T00:00:00Z',company:{id:j.id,name:'Synthetic team',description:'',city:null,country:null,website:null},requiredSkills:skills(j.requiredSkillIds),preferredSkills:skills(j.preferredSkillIds)}));
const profiles=corpus.candidates.map(c=>{const start=new Date(Date.UTC(2026,10-c.experienceMonths,1)).toISOString().slice(0,10);return {...emptyProfile(c.id),version:1,confirmedAt:'2026-11-01T00:00:00Z',skills:skills(c.skillIds),skillIds:c.skillIds,remotePreference:c.workMode,preferredJobTypes:[c.jobType],preferredRoleCategories:[c.role],experience:c.experienceMonths?[{title:'Synthetic work',organization:'Synthetic',kind:'employment' as const,description:'',startDate:start,endDate:'2026-11-01',ongoing:false}]:[]};});
const algorithms=['keyword','normalized_skills','tfidf','structured_v1'] as const;
const rows:{split:string;role:string;algorithm:string;p5:number;ndcg10:number}[]=[];
const started=performance.now();
for(const [ci,c] of corpus.candidates.entries()){
 const grades=corpus.labels.find(l=>l.candidateId===c.id)!.grades;
 const lexical=tfidfScores(c.text,corpus.jobs.map(j=>j.text));
 for(const algorithm of algorithms){
  const scores=jobs.map((j,i)=>algorithm==='structured_v1'?scoreJob(profiles[ci]!,j,'2026-11').baselineScore??0:algorithm==='tfidf'?lexical[i]!:algorithm==='normalized_skills'?j.requiredSkillIds.filter(id=>c.skillIds.includes(id)).length/j.requiredSkillIds.length:[...tokens(corpus.jobs[i]!.text)].filter(t=>tokens(c.text).has(t)).length);
  const order=scores.map((score,i)=>({score,i})).sort((a,b)=>b.score-a.score||jobs[a.i]!.id.localeCompare(jobs[b.i]!.id)).map(x=>x.i);
  const dcg=(values:number[])=>values.slice(0,10).reduce((n,g,i)=>n+(2**g-1)/Math.log2(i+2),0);
  const ideal=dcg([...grades].sort((a,b)=>b-a));
  rows.push({split:c.split,role:c.role,algorithm,p5:order.slice(0,5).filter(i=>grades[i]!>=2).length/5,ndcg10:ideal?dcg(order.map(i=>grades[i]!))/ideal:0});
 }
}
const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/values.length;
const aggregate=(selected:typeof rows)=>algorithms.map(algorithm=>{const r=selected.filter(x=>x.algorithm===algorithm);return {algorithm,candidates:r.length,precisionAt5:mean(r.map(x=>x.p5)),ndcgAt10:mean(r.map(x=>x.ndcg10))};});
let correctGaps=0,correctEvidence=0;
for(const [i,c] of corpus.candidates.entries())for(const job of jobs){const m=scoreJob(profiles[i]!,job,'2026-11');if(JSON.stringify(m.notEvidencedRequiredSkills.map(s=>s.id).sort())===JSON.stringify(job.requiredSkillIds.filter(id=>!c.skillIds.includes(id)).sort()))correctGaps++;if(m.evidence.every(e=>c.skillIds.includes(e.source.split('.').at(-1)!)))correctEvidence++;}
const benchmarkJobs=Array.from({length:5000},(_,i)=>({...jobs[i%jobs.length]!,id:String(i)}));
const latencies:number[]=[];
for(let run=0;run<12;run++){const start=performance.now();benchmarkJobs.map(job=>({job,match:scoreJob(profiles[0]!,job,'2026-11')})).sort((a,b)=>(b.match.baselineScore??0)-(a.match.baselineScore??0));if(run>=2)latencies.push(performance.now()-start);}
const report={fixtureSha256:createHash('sha256').update(raw).digest('hex'),labelSource:'Assistant-authored synthetic oracle; not human or blind evaluation. No weights tuned against these labels.',coverage:{candidates:30,jobs:100,pairs:3000,developmentCandidates:20,heldOutCandidates:10,independentHumanLabels:0},development:aggregate(rows.filter(r=>r.split==='development')),heldOut:aggregate(rows.filter(r=>r.split==='held_out')),perRole:Object.fromEntries([...new Set(rows.map(r=>r.role))].map(role=>[role,aggregate(rows.filter(r=>r.role===role&&r.split==='held_out'))])),gapCorrectness:{correct:correctGaps,total:3000},evidenceConsistency:{correct:correctEvidence,total:3000},skillExtractionPrecisionRecall:'Not measured: M8 consumes already confirmed catalog skills; parser precision/recall needs separately labeled extraction data.',semanticOnlyHybrid:'Not implemented; M9. No release-gate claim.',elapsedMs:performance.now()-started,memoryRssBytes:process.memoryUsage().rss,scoringBenchmark:{jobs:5000,candidates:1,warmRuns:10,p95Ms:[...latencies].sort((a,b)=>a-b)[9],includesDatabaseOrHTTP:false,node:process.version,platform:process.platform,cpu:cpus()[0]?.model}};
writeFileSync('docs/milestone-8-evaluation.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
