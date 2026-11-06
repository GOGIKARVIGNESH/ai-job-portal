export type Role='candidate'|'recruiter';
export type Account={id:string;email:string;emailNormalized:string;displayName:string;passwordHash:string;role:Role;state:'active'|'suspended'};
export type SessionRecord={id:string;userId:string|null;csrfToken:string;createdAt:Date;idleExpiresAt:Date;absoluteExpiresAt:Date};
export interface AuthStore {
  findUser(emailNormalized:string):Promise<Account|null>;
  createUser(data:Omit<Account,'id'|'state'>):Promise<Account>;
  getSession(id:string):Promise<{session:SessionRecord;user:Account|null}|null>;
  createSession(data:SessionRecord):Promise<void>;
  rotateSession(oldId:string,data:SessionRecord,expectedPasswordHash?:string):Promise<boolean>;
  touchSession(id:string,idleExpiresAt:Date):Promise<void>;
  deleteSession(id:string):Promise<void>;
  consumeLimit(key:string,windowMs:number,now:Date):Promise<number>;
}
export type AuthConfig={origin:string;secureCookie:boolean;rateSecret:string};
