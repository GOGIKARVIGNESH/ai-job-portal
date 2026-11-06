import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {submittedProfileSchema,submittedJobSchema,applicationStatus,type MatchExplanation} from '@job-portal/contracts';
import {z} from 'zod';
import {scoreJob} from '../matching/score.js';
import {ApiError} from '../errors.js';
export const rankingQuery=z.object({limit:z.coerce.number().int().min(1).max(50).default(20),cursor:z.string().max(2048).optional(),status:applicationStatus.optional()}).strict();
export type RankingRow={id:string;status:string;version:number;submittedAt:Date;submittedProfile:unknown;submittedJob:unknown};
export function rankApplication(row:RankingRow){
 const p=submittedProfileSchema.safeParse(row.submittedProfile),j=submittedJobSchema.safeParse(row.submittedJob);
 if(!p.success||!j.success){const match:MatchExplanation={mode:'insufficient_profile',alignment:null,baselineScore:null,components:[],supportedRequiredSkills:[],supportedPreferredSkills:[],notEvidencedRequiredSkills:[],notEvidencedPreferredSkills:[],additionalCandidateSkills:[],evidence:[],reasons:[],warnings:['Historical snapshot evidence is unavailable or uses an unsupported schema. Requirements and qualifications are unknown; no alignment is calculated.'],experience:{confirmedMonths:null,minimumMonths:0,maximumMonths:null,state:'unknown'},profileVersion:null,jobVersion:0,modelRevision:null,scoringVersion:'structured-v1',asOfMonth:row.submittedAt.toISOString().slice(0,7)};return {id:row.id,status:row.status,version:row.version,submittedAt:row.submittedAt.toISOString(),candidateName:p.success?p.data.profile.displayName:'Historical applicant',jobTitle:j.success?j.data.job.title:'Historical job',match};}
 const saved=p.data,job=j.data.job;
 const ids=new Set(saved.confirmedSkills.map(s=>s.skillId));
 const profile={...saved.profile,skills:saved.profile.skills.filter(s=>ids.has(s.id)),skillIds:saved.profile.skillIds.filter(id=>ids.has(id))};
 const match:MatchExplanation=scoreJob(profile,job,row.submittedAt.toISOString().slice(0,7));
 match.evidence=match.evidence.map(e=>({...e,source:'submittedProfile.'+e.source}));
 match.warnings.push('Immutable submitted profile and job evidence, evaluated in the submission month. Semantic evidence is unavailable for this historical snapshot; current profile embeddings are not substituted. Different job revisions may have different requirements.');
 return {id:row.id,status:row.status,version:row.version,submittedAt:row.submittedAt.toISOString(),candidateName:profile.displayName,jobTitle:job.title,match};
}
export function rankPage(rows:RankingRow[],query:z.infer<typeof rankingQuery>,scope:string,secret:string){
 const ranked=rows.map(rankApplication).sort((a,b)=>(b.match.baselineScore??-1)-(a.match.baselineScore??-1)||a.submittedAt.localeCompare(b.submittedAt)||a.id.localeCompare(b.id));
 // Signed cohort cursors reject list changes rather than silently omitting/duplicating applicants.
 const fingerprint=createHash('sha256').update(JSON.stringify([scope,query.status??null,query.limit,ranked.map(r=>[r.id,r.version])])).digest('hex');
 const sign=(s:string)=>createHmac('sha256',secret).update(s).digest('hex');let offset=0;
 if(query.cursor){try{const [body,sig,...extra]=query.cursor.split('.');if(!body||!sig||extra.length||sig.length!==64||!timingSafeEqual(Buffer.from(sig),Buffer.from(sign(body))))throw Error();const c=z.object({fingerprint:z.literal(fingerprint),offset:z.number().int().positive().max(ranked.length)}).strict().parse(JSON.parse(Buffer.from(body,'base64url').toString()));offset=c.offset;}catch{throw new ApiError(409,'RANKING_CHANGED','Applicants or filters changed. Restart this ranking.');}}
 const end=offset+query.limit,body=end<ranked.length?Buffer.from(JSON.stringify({fingerprint,offset:end})).toString('base64url'):null;
 return {data:ranked.slice(offset,end),pageInfo:{nextCursor:body?body+'.'+sign(body):null,hasMore:!!body},meta:{total:ranked.length,evidencePolicy:'submitted_snapshot',mode:'structured_only',scoringVersion:'structured-v1'}};
}
