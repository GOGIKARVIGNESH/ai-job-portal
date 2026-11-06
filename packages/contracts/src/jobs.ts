import {z} from 'zod';
import {skillSchema,publicCompanySchema} from './profiles.js';
const optionalText=(max:number)=>z.string().trim().min(1).max(max).nullable();
const money=z.number().finite().min(0).max(999999999999.99).refine(n=>Math.abs(n*100-Math.round(n*100))<0.01,'Use at most two decimal places').nullable();
export const jobFields=z.object({title:z.string().trim().max(160).default(''),description:z.string().trim().max(12000).default(''),roleCategory:optionalText(80).default(null),city:optionalText(100).default(null),country:optionalText(100).default(null),workMode:z.enum(['remote','hybrid','onsite']).nullable().default(null),jobType:z.enum(['internship','full_time','part_time','contract']).nullable().default(null),minExperienceMonths:z.number().int().min(0).max(1200).default(0),maxExperienceMonths:z.number().int().min(0).max(1200).nullable().default(null),experienceRequired:z.boolean().default(false),educationLevel:optionalText(100).default(null),educationField:optionalText(160).default(null),salaryMin:money.default(null),salaryMax:money.default(null),currency:z.string().regex(/^[A-Z]{3}$/).nullable().default(null),salaryPeriod:z.enum(['hour','month','year']).nullable().default(null),requiredSkillIds:z.array(z.string().uuid()).max(30).default([]),preferredSkillIds:z.array(z.string().uuid()).max(30).default([])}).strict();
export const jobWriteSchema=jobFields.superRefine((v,c)=>{
 const issue=(path:string,message:string)=>c.addIssue({code:'custom',path:[path],message});
 if(v.maxExperienceMonths!==null&&v.maxExperienceMonths<v.minExperienceMonths)issue('maxExperienceMonths','Maximum must be at least minimum');
 const salary=[v.salaryMin,v.salaryMax,v.currency,v.salaryPeriod];if(salary.some(x=>x!==null)&&salary.some(x=>x===null))issue('salaryMin','Supply both salary amounts, currency and period');
 if(v.salaryMin!==null&&v.salaryMax!==null&&v.salaryMax<v.salaryMin)issue('salaryMax','Maximum must be at least minimum');
 const ids=[...v.requiredSkillIds,...v.preferredSkillIds];if(ids.length>30||new Set(ids).size!==ids.length)issue('requiredSkillIds','Choose at most 30 distinct skills across both groups');
});
export type JobWrite=z.infer<typeof jobWriteSchema>;
const patchFields=Object.fromEntries(Object.entries(jobFields.shape).map(([key,schema])=>[key,schema.removeDefault().optional()])) as {[K in keyof typeof jobFields.shape]:z.ZodOptional<ReturnType<typeof jobFields.shape[K]['removeDefault']>>};
export const jobPatchSchema=z.object(patchFields).extend({expectedVersion:z.number().int().positive().max(2147483646)}).strict().refine(v=>Object.keys(v).length>1,'Supply an editable field');
export const jobStatusSchema=z.object({expectedVersion:z.number().int().positive().max(2147483646),status:z.enum(['open','closed','archived'])}).strict();
export const jobSchema=jobFields.extend({id:z.string().uuid(),company:publicCompanySchema,status:z.enum(['draft','open','closed','archived']),version:z.number().int(),createdAt:z.string(),publishedAt:z.string().nullable(),requiredSkills:z.array(skillSchema),preferredSkills:z.array(skillSchema)});
export type Job=z.infer<typeof jobSchema>;
export type JobPage={data:Job[];pageInfo:{nextCursor:string|null;hasMore:boolean}};
const integer=z.coerce.number().int().min(0).max(1200);
export const jobQuerySchema=z.object({q:z.string().trim().max(200).default(''),skillIds:z.string().max(1200).transform(v=>v?v.split(','):[]).pipe(z.array(z.string().uuid()).max(30)).default([]),city:z.string().trim().max(100).optional(),country:z.string().trim().max(100).optional(),workMode:z.enum(['remote','hybrid','onsite']).optional(),jobType:z.enum(['internship','full_time','part_time','contract']).optional(),experienceMonths:integer.optional(),salaryMin:z.coerce.number().finite().min(0).max(999999999999.99).optional(),currency:z.string().regex(/^[A-Z]{3}$/).optional(),salaryPeriod:z.enum(['hour','month','year']).optional(),sort:z.enum(['newest','oldest']).default('newest'),cursor:z.string().max(2048).optional(),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict().refine(v=>v.salaryMin===undefined?(!v.currency&&!v.salaryPeriod):Boolean(v.currency&&v.salaryPeriod),'Salary filtering requires amount, currency and period');
export type JobQuery=z.infer<typeof jobQuerySchema>;
export const ownedJobQuerySchema=z.object({status:z.enum(['draft','open','closed','archived']).optional(),cursor:z.string().max(2048).optional(),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict();
export type OwnedJobQuery=z.infer<typeof ownedJobQuerySchema>;
export function publicationErrors(v:JobWrite):Record<string,string[]>{const errors:Record<string,string[]>={};for(const key of ['title','description','roleCategory','workMode','jobType'] as const)if(!v[key])errors[key]=['Required to publish'];if(v.workMode!=='remote')for(const key of ['city','country'] as const)if(!v[key])errors[key]=['Required for nonremote work'];if(!v.requiredSkillIds.length)errors.requiredSkillIds=['Choose at least one required skill'];return errors;}
export const jobTransitions={draft:['open','archived'],open:['closed'],closed:['open','archived'],archived:[]} as const;
