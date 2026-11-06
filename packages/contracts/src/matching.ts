import {z} from 'zod';
import type {Job} from './jobs.js';
import type {Skill} from './profiles.js';
export const recommendationQuerySchema=z.object({
 limit:z.coerce.number().int().min(1).max(20).default(20),
 workMode:z.enum(['remote','hybrid','onsite']).optional(),
 jobType:z.enum(['internship','full_time','part_time','contract']).optional(),
 city:z.string().trim().min(1).max(100).optional(),country:z.string().trim().min(1).max(100).optional(),
 roleCategory:z.string().trim().min(1).max(80).optional(),
 skillIds:z.string().max(1200).transform(v=>v.split(',')).pipe(z.array(z.string().uuid()).max(30)).optional(),
}).strict();
export type RecommendationQuery=z.infer<typeof recommendationQuerySchema>;
export type Compatibility='match'|'mismatch'|'unknown'|'not_applicable';
export type MatchComponent={name:'skills'|'experience'|'preferences';value:number|null;weight:number;effectiveWeight:number};
export type MatchReason={code:string;field:string;state:Compatibility;expected:string[];actual:string[]};
export type MatchExplanation={
 mode:'hybrid'|'structured_only'|'insufficient_profile';alignment:null;baselineScore:number|null;
 hybridScore?:number|null; semantic?:{status:'ready'|'pending'|'stale'|'failed'|'empty';score:number|null;applied:boolean;model:string;revision:string};
 components:MatchComponent[];supportedRequiredSkills:Skill[];supportedPreferredSkills:Skill[];
 notEvidencedRequiredSkills:Skill[];notEvidencedPreferredSkills:Skill[];additionalCandidateSkills:Skill[];
 evidence:{source:string;excerpt:string}[];reasons:MatchReason[];warnings:string[];
 experience:{confirmedMonths:number|null;minimumMonths:number;maximumMonths:number|null;state:Compatibility};
 profileVersion:number|null;jobVersion:number;modelRevision:string|null;scoringVersion:'structured-v1'|'hybrid-v1';asOfMonth:string;
};
export type Recommendation={job:Job;match:MatchExplanation};
export type RecommendationPage={data:Recommendation[];meta:{total:number;limit:number;mode:MatchExplanation['mode'];profileVersion:number|null;scoringVersion:'structured-v1'|'hybrid-v1';asOfMonth:string;semanticReady?:number;semanticTotal?:number}};
