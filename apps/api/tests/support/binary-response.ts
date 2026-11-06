import type {Stream} from 'node:stream';
// Superagent does not recognize every registered binary MIME (notably DOCX).
// Never decode file chunks as UTF-8 or interpret an unparsed response as JSON.
export function binaryResponse(response:Stream,done:(error:Error|null,body?:Buffer)=>void){
 const chunks:Buffer[]=[];
 response.on('data',(chunk:Buffer)=>chunks.push(chunk));
 response.once('error',error=>done(error));
 response.once('end',()=>done(null,Buffer.concat(chunks)));
}
