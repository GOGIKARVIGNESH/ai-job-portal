import {z} from 'zod';
import {skillSchema} from '@job-portal/contracts';
const schema=z.object({values:z.record(z.string(),z.string()),skills:z.array(skillSchema),params:z.string(),scroll:z.number().nonnegative()});
export type DiscoveryState=z.infer<typeof schema>;
export const defaultValues={q:'',city:'',country:'',workMode:'',jobType:'',experienceMonths:'',salaryMin:'',currency:'',salaryPeriod:'',sort:'newest',limit:'20'};
export function readDiscovery():DiscoveryState{try{const parsed=schema.parse(JSON.parse(sessionStorage.getItem('jp-discovery')??'null'));return {...parsed,values:{...defaultValues,...parsed.values}};}catch{return {values:defaultValues,skills:[],params:'limit=20&sort=newest',scroll:0};}}
export function saveDiscovery(value:DiscoveryState){try{sessionStorage.setItem('jp-discovery',JSON.stringify(value));}catch{/* Storage disabled; in-page state still works. */}}

export function initialDiscovery(search=location.search):DiscoveryState{const query=new URLSearchParams(search);if(!query.has("q")&&!query.has("city"))return readDiscovery();const values={...defaultValues,q:(query.get("q")??"").slice(0,200),city:(query.get("city")??"").slice(0,100)};const params=new URLSearchParams({limit:"20",sort:"newest"});for(const key of ["q","city"] as const)if(values[key].trim())params.set(key,values[key].trim());return {values,skills:[],params:params.toString(),scroll:0};}
