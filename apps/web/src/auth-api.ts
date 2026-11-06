export type User={id:string;email:string;displayName:string;role:'candidate'|'recruiter'};
export class AuthError extends Error{constructor(message:string,public status:number,public fieldErrors:Record<string,string[]>={}){super(message);}}
export async function readData(response:Response){
 if(response.status===204)return null;
 const body=await response.json();
 if(!response.ok)throw new AuthError(body.error?.message??'Request failed. Please try again.',response.status,body.error?.fieldErrors??{});
 return body.data;
}
export async function currentUser():Promise<User|null>{
 const response=await fetch('/api/v1/auth/me',{credentials:'same-origin',cache:'no-store'});
 if(response.status===401)return null;
 return readData(response);
}
export async function writeWithCsrf(path:string,method:'POST'|'PUT'|'PATCH'|'DELETE',body:object){
 const csrf=await readData(await fetch('/api/v1/auth/csrf',{credentials:'same-origin',cache:'no-store'}));
 return readData(await fetch('/api/v1/'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrfToken},body:JSON.stringify(body)}));
}
export async function authWrite(path:'register'|'login'|'logout',body:object):Promise<User|null>{return writeWithCsrf('auth/'+path,'POST',body);}
