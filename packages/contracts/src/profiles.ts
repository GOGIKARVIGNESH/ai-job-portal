import {z} from 'zod';
const text=(max:number)=>z.string().trim().max(max);
const required=(max:number)=>text(max).min(1,'This field is required');
const optionalText=(max:number)=>required(max).nullable();
export const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/,'Use YYYY-MM-DD').refine(value=>{
 const date=new Date(value+'T00:00:00.000Z');
 return /^\d{4}-\d{2}-\d{2}$/.test(value) && value>='1900-01-01' && value<='2100-12-31' && Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
},'Enter a valid date between 1900 and 2100');
export const websiteSchema=z.string().trim().max(2048).url().refine(value=>{
 try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}
},'Use an HTTP or HTTPS URL without embedded credentials').nullable();
const dates={startDate:dateSchema.nullable(),endDate:dateSchema.nullable(),ongoing:z.boolean()};
function validDates(value:{startDate:string|null;endDate:string|null;ongoing:boolean}){
 return !(value.ongoing&&value.endDate!==null) && !(value.startDate&&value.endDate&&value.endDate<value.startDate);
}
export const educationSchema=z.object({qualificationLevel:required(100),field:required(160),institution:required(200),...dates}).strict().refine(validDates,{message:'End date must follow start date; ongoing entries cannot have an end date',path:['endDate']});
export const experienceSchema=z.object({title:required(160),organization:required(200),kind:z.enum(['employment','internship']),description:text(5000),...dates}).strict().refine(validDates,{message:'End date must follow start date; ongoing entries cannot have an end date',path:['endDate']});
export const projectSchema=z.object({title:required(160),description:text(5000),url:websiteSchema}).strict();
export const certificationSchema=z.object({name:required(200),issuer:required(200),issuedDate:dateSchema.nullable(),url:websiteSchema}).strict();
function unique<T>(entries:T[]){return new Set(entries.map(entry=>JSON.stringify(entry).toLowerCase())).size===entries.length;}
const section=<T extends z.ZodType>(schema:T)=>z.array(schema).max(20).refine(unique,'Remove duplicate entries');
export const jobTypes=['internship','full_time','part_time','contract'] as const;
export const profileWriteSchema=z.object({
 expectedVersion:z.number().int().min(0).max(2147483646),
 displayName:required(100),summary:text(3000),targetRole:optionalText(160),locationCity:optionalText(100),locationCountry:optionalText(100),
 remotePreference:z.enum(['remote','hybrid','onsite']).nullable(),
 preferredJobTypes:z.array(z.enum(jobTypes)).max(4).refine(unique,'Remove duplicate job types'),
 preferredRoleCategories:z.array(required(80)).max(10).refine(unique,'Remove duplicate role preferences'),
 education:section(educationSchema),experience:section(experienceSchema),projects:section(projectSchema),certifications:section(certificationSchema),
 skillIds:z.array(z.string().uuid()).max(50).refine(unique,'Remove duplicate skills'),
}).strict();
export const skillSchema=z.object({id:z.string().uuid(),canonicalName:z.string(),category:z.string()});
export const profileSchema=profileWriteSchema.omit({expectedVersion:true}).extend({version:z.number().int().min(0),confirmedAt:z.string().nullable(),skills:z.array(skillSchema)});
export const companyCreateSchema=z.object({name:required(200),description:text(5000),website:websiteSchema,city:optionalText(100),country:optionalText(100)}).strict();
export const companyPatchSchema=companyCreateSchema.partial().extend({expectedVersion:z.number().int().min(1).max(2147483646)}).strict().refine(v=>Object.keys(v).some(k=>k!=='expectedVersion'),'Provide at least one field to update');
export const companySchema=companyCreateSchema.extend({id:z.string().uuid(),version:z.number().int().positive()});
export const publicCompanySchema=companySchema.omit({version:true});
export const skillQuerySchema=z.object({q:z.string().trim().max(100).default(''),cursor:z.string().uuid().optional(),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict();
export type ProfileWrite=z.infer<typeof profileWriteSchema>;
export type Profile=z.infer<typeof profileSchema>;
export type Skill=z.infer<typeof skillSchema>;
export type CompanyCreate=z.infer<typeof companyCreateSchema>;
export type CompanyPatch=z.infer<typeof companyPatchSchema>;
export type Company=z.infer<typeof companySchema>;
export type PublicCompany=z.infer<typeof publicCompanySchema>;
export type SkillQuery=z.infer<typeof skillQuerySchema>;
export type SkillPage={items:Skill[];nextCursor:string|null};
export function emptyProfile(displayName:string):Profile{return {displayName,summary:'',targetRole:null,locationCity:null,locationCountry:null,remotePreference:null,preferredJobTypes:[],preferredRoleCategories:[],education:[],experience:[],projects:[],certifications:[],skillIds:[],skills:[],version:0,confirmedAt:null};}
export function toProfileWrite(profile:Profile):ProfileWrite{
 const {version,confirmedAt:_confirmedAt,skills:_skills,...editable}=profile;
 void _confirmedAt;void _skills;
 return {...editable,expectedVersion:version};
}
