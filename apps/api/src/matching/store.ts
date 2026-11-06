import {Prisma,type PrismaClient} from '@prisma/client';
import type {RecommendationQuery,RecommendationPage,MatchExplanation} from '@job-portal/contracts';
import {readProfile} from '../profiles/prisma-store.js';
import {jobInclude,jobView} from '../jobs/prisma-store.js';
import {ApiError} from '../errors.js';
import {scoreJob} from './score.js';
import {hybrid,compareHybrid,semanticRevision,type SemanticResult} from './hybrid.js';
export interface MatchingStore{list(userId:string,query:RecommendationQuery):Promise<RecommendationPage>;detail(userId:string,jobId:string):Promise<MatchExplanation>}
export function prismaMatchingStore(db:PrismaClient,clock=()=>new Date()):MatchingStore{
 async function load(tx:Prisma.TransactionClient,userId:string){
  const profile=await readProfile(tx,userId);
  if(profile){const confirmed=await tx.candidateSkill.findMany({where:{candidateId:userId,confirmedAt:{not:null}},select:{skillId:true}});const ids=new Set(confirmed.map(s=>s.skillId));profile.skills=profile.skills.filter(s=>ids.has(s.id));profile.skillIds=profile.skills.map(s=>s.id);}
  return profile;
 }
 async function semantics(tx:Prisma.TransactionClient,userId:string,ids:string[]):Promise<Map<string,SemanticResult>>{
  if(!ids.length)return new Map();
  // PostgreSQL computes cosine; vectors never leave the database for HTTP ranking.
  const rows=await tx.$queryRaw<SemanticResult[]>(Prisma.sql`
   SELECT j.id, CASE WHEN c.source_version=p.version AND e.source_version=j.version
    AND c.model_revision=${semanticRevision} AND e.model_revision=${semanticRevision} AND p.confirmed_at IS NOT NULL
    THEN 1-(c.embedding <=> e.embedding) ELSE NULL END AS score,
   CASE WHEN c.source_version=p.version AND e.source_version=j.version AND c.model_revision=${semanticRevision} AND e.model_revision=${semanticRevision} AND p.confirmed_at IS NOT NULL THEN 'ready'
    WHEN EXISTS(SELECT 1 FROM processing_tasks t WHERE t.processing_version=${semanticRevision} AND t.state='failed' AND t.safe_error_code='EMPTY_INPUT' AND ((t.kind='candidate_embedding' AND t.target_id=${userId}::uuid AND t.source_version=p.version) OR (t.kind='job_embedding' AND t.target_id=j.id AND t.source_version=j.version))) THEN 'empty'
    WHEN EXISTS(SELECT 1 FROM processing_tasks t WHERE t.processing_version=${semanticRevision} AND t.state='failed' AND ((t.kind='candidate_embedding' AND t.target_id=${userId}::uuid AND t.source_version=p.version) OR (t.kind='job_embedding' AND t.target_id=j.id AND t.source_version=j.version))) THEN 'failed'
    WHEN c.candidate_id IS NOT NULL OR e.job_id IS NOT NULL THEN 'stale' ELSE 'pending' END AS status
   FROM jobs j LEFT JOIN candidate_profiles p ON p.user_id=${userId}::uuid
   LEFT JOIN candidate_embeddings c ON c.candidate_id=p.user_id LEFT JOIN job_embeddings e ON e.job_id=j.id
   WHERE j.id IN (${Prisma.join(ids.map(id=>Prisma.sql`${id}::uuid`))}) AND j.status='open'`);
  return new Map(rows.map(row=>[row.id,row]));
 }
 return {
  list:(userId,query)=>db.$transaction(async tx=>{
   const profile=await load(tx,userId),asOfMonth=clock().toISOString().slice(0,7);
   const where:Prisma.JobWhereInput={status:'open',publishedAt:{not:null},...(query.workMode?{workMode:query.workMode}:{}),...(query.jobType?{jobType:query.jobType}:{})};
   for(const field of ['city','country','roleCategory'] as const)if(query[field])where[field]={equals:query[field],mode:'insensitive'};
   if(query.skillIds?.length)where.AND=query.skillIds.map(skillId=>({skills:{some:{skillId}}}));
   // One batched relation load, no per-job queries. Rank the entire eligible set, not a recency sample.
   const rows=await tx.job.findMany({where,include:jobInclude});
   const semantic=await semantics(tx,userId,rows.map(row=>row.id));
   const ready=rows.length>0&&rows.every(row=>semantic.get(row.id)?.status==='ready');
   const ranked=rows.map(row=>{const job=jobView(row);return {job,match:hybrid(scoreJob(profile,job,asOfMonth),semantic.get(job.id),ready)};}).sort(compareHybrid);
   return {data:ranked.slice(0,query.limit),meta:{total:ranked.length,limit:query.limit,mode:profile?.confirmedAt&&profile.skillIds.length?(ready?'hybrid':'structured_only'):'insufficient_profile',profileVersion:profile?.version??null,scoringVersion:ready&&profile?.confirmedAt&&profile.skillIds.length?'hybrid-v1':'structured-v1',asOfMonth,semanticReady:[...semantic.values()].filter(s=>s.status==='ready').length,semanticTotal:rows.length}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:15000}),
  detail:(userId,jobId)=>db.$transaction(async tx=>{
   const row=await tx.job.findFirst({where:{id:jobId,status:'open',publishedAt:{not:null}},include:jobInclude});
   if(!row)throw new ApiError(404,'NOT_FOUND','Job not found');
   return hybrid(scoreJob(await load(tx,userId),jobView(row),clock().toISOString().slice(0,7)),(await semantics(tx,userId,[jobId])).get(jobId));
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}),
 };
}
