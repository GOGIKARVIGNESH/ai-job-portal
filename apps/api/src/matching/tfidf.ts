/** Offline lexical comparator only. Never creates skill evidence or live qualification scores. */
export function tokens(text:string):Set<string>{return new Set(text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+(?:[.+#][\p{L}\p{N}]+)*/gu)??[]);}
export function tfidfScores(query:string,documents:string[]):number[]{
 const sets=documents.map(tokens),q=tokens(query),df=new Map<string,number>();
 for(const set of sets)for(const token of set)df.set(token,(df.get(token)??0)+1);
 const idf=(token:string)=>Math.log((1+documents.length)/(1+(df.get(token)??0)))+1;
 const norm=(set:Set<string>)=>Math.sqrt([...set].reduce((s,t)=>s+idf(t)**2,0));
 const qnorm=norm(q);
 return sets.map(set=>{const denom=qnorm*norm(set);return denom?[...set].reduce((s,t)=>s+(q.has(t)?idf(t)**2:0),0)/denom:0;});
}
