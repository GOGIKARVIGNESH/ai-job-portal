import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
it('keeps the frozen evaluation complete and separates lexical candidate families',()=>{
 const f=JSON.parse(readFileSync('fixtures/matching/baseline-v1.json','utf8')) as {candidates:{id:string;split:string;text:string}[];jobs:{id:string}[];labels:{candidateId:string;grades:number[]}[]};
 expect(f.candidates).toHaveLength(30);expect(f.jobs).toHaveLength(100);expect(f.labels).toHaveLength(30);
 expect(new Set(f.jobs.map(j=>j.id)).size).toBe(100);
 const dev=f.candidates.filter(c=>c.split==='development'),held=f.candidates.filter(c=>c.split==='held_out');expect(dev).toHaveLength(20);expect(held).toHaveLength(10);
 const developmentText=new Set(dev.map(c=>c.text));for(const c of held)expect(developmentText.has(c.text)).toBe(false);
 for(const c of f.candidates){const row=f.labels.find(l=>l.candidateId===c.id);expect(row?.grades).toHaveLength(100);expect(row!.grades.every(g=>[0,1,2,3].includes(g))).toBe(true);}
});
