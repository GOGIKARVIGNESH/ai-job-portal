import type {FileScanner} from './resumes/scanner.js';
import {accountRouter} from './accounts/routes.js';
import type {AccountTokens,Mailer} from './accounts/service.js';
import {loadSession} from './auth/security.js';
import {insightRouter} from './insights/routes.js';
import {matchingRouter} from './matching/routes.js';
import type {MatchingStore} from './matching/store.js';
import {resumeRouter} from './resumes/routes.js';
import type {PrismaClient} from '@prisma/client';
import {applicationRouter} from './applications/routes.js';
import type {ApplicationStore} from './applications/store.js';
import {jobRouters} from './jobs/routes.js';
import type {JobStore} from './jobs/store.js';
import express from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Logger } from 'pino';
import {profileRouters} from './profiles/routes.js';
import type {ProfileStore} from './profiles/store.js';
import { authRouter } from './auth/routes.js';
import type { AuthConfig,AuthStore } from './auth/types.js';
import { ApiError } from './errors.js';
import type { HealthResponse } from '@job-portal/contracts';
export function createApp(options: { probe: () => Promise<void>; logger: Logger; webDirectory?: string; site?:{operatorName:string;supportEmail:string}; accounts?:{tokens:AccountTokens;mailer:Mailer|null;requireVerified:boolean}; auth?: {store:AuthStore;config:AuthConfig}; insights?:PrismaClient; profiles?:ProfileStore; matching?:MatchingStore; jobs?:JobStore; applications?:ApplicationStore; resumes?:{db:PrismaClient;root:string;scan?:FileScanner}; trustProxy?: string[] }) {
  const app = express();
  app.disable('x-powered-by');
  if(options.trustProxy?.length)app.set('trust proxy',options.trustProxy);
  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    const start = performance.now();
    res.on('finish', () => options.logger.info({requestId, method:req.method, route: req.route?.path ?? 'unmatched', status:res.statusCode, durationMs:Math.round(performance.now()-start)}, 'request_completed'));
    next();
  });
  app.get('/api/v1/health/live', (_req, res) => {
    res.setHeader('Cache-Control','no-store');
    res.json({data:{service:'api',status:'ok'}} satisfies HealthResponse);
  });
  app.get('/api/v1/health/ready', async (_req, res) => {
    res.setHeader('Cache-Control','no-store');
    try { await options.probe(); res.json({data:{service:'api',status:'ok'}} satisfies HealthResponse); }
    catch { res.status(503).json({data:{service:'api',status:'unavailable'}} satisfies HealthResponse); }
  });
  app.get('/api/v1/site',(_req,res)=>res.json({data:options.site??{operatorName:'',supportEmail:''}}));
  if(options.auth)app.use('/api/v1/auth',authRouter(options.auth.store,options.auth.config));
  if(options.accounts&&options.auth){
    app.use('/api/v1/auth',accountRouter(options.auth.store,options.auth.config,options.accounts.tokens,options.accounts.mailer,options.logger));
    if(options.accounts.requireVerified)app.use('/api/v1',async(req,_res,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(req.method)){const current=await loadSession(req,options.auth!.store,options.auth!.config,new Date());if(current?.user&&!await options.accounts!.tokens.verified(current.user.id))throw new ApiError(403,'EMAIL_UNVERIFIED','Verify your email in Account settings before making changes');}next();});
  }
  if(options.profiles && options.auth){
    const routes=profileRouters(options.profiles,options.auth.store,options.auth.config);
    app.use('/api/v1/candidates',routes.candidate);app.use('/api/v1/companies',routes.company);app.use('/api/v1/skills',routes.skills);
  }
  if(options.jobs && options.auth){const routes=jobRouters(options.jobs,options.auth.store,options.auth.config);app.use('/api/v1/jobs',routes.jobs);app.use('/api/v1/recruiter',routes.recruiter);}
  if(options.applications && options.auth)app.use('/api/v1',applicationRouter(options.applications,options.auth.store,options.auth.config));
  if(options.resumes&&options.auth)app.use('/api/v1/resumes',resumeRouter(options.resumes.db,options.resumes.root,options.auth.store,options.auth.config,options.resumes.scan));
  if(options.matching&&options.auth)app.use('/api/v1',matchingRouter(options.matching,options.auth.store,options.auth.config));
  if(options.insights&&options.auth)app.use('/api/v1',insightRouter(options.insights,options.auth.store,options.auth.config));
  app.use('/api', (_req,res) => res.status(404).json({error:{code:'NOT_FOUND',message:'Endpoint not found',fieldErrors:{},requestId:res.locals.requestId}}));
  if (options.webDirectory) {
    const directory = options.webDirectory;
    if (!existsSync(join(directory,'index.html'))) throw new Error('WEB_BUILD_MISSING');
    app.use(express.static(directory));
    app.get('/{*path}', (req,res,next) => {
      if (!req.accepts('html') || req.path.includes('.')) return next();
      res.sendFile(join(directory,'index.html'));
    });
  }
  app.use((_req,res) => res.status(404).json({error:{code:'NOT_FOUND',message:'Resource not found',fieldErrors:{},requestId:res.locals.requestId}}));
  const handleError: express.ErrorRequestHandler = (err,_req,res,_next) => {
    if(err instanceof ApiError)return void res.status(err.status).json({error:{code:err.code,message:err.message,fieldErrors:err.fieldErrors,requestId:res.locals.requestId}});
    if(err?.type==='entity.parse.failed')return void res.status(400).json({error:{code:'INVALID_JSON',message:'Malformed JSON',fieldErrors:{},requestId:res.locals.requestId}});
    if(err?.type==='entity.too.large')return void res.status(413).json({error:{code:'BODY_TOO_LARGE',message:'Request is too large',fieldErrors:{},requestId:res.locals.requestId}});
    if(['P1001','P1002','P1017'].includes(err?.code))return void res.status(503).json({error:{code:'DEPENDENCY_UNAVAILABLE',message:'Service temporarily unavailable',fieldErrors:{},requestId:res.locals.requestId}});
    options.logger.error({requestId:res.locals.requestId,code:'UNEXPECTED_ERROR'},'request_failed');
    res.status(500).json({error:{code:'INTERNAL_ERROR',message:'Unexpected error',fieldErrors:{},requestId:res.locals.requestId}});
  };
  app.use(handleError);
  return app;
}
