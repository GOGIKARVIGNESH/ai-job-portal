import {Buffer} from 'node:buffer';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
// M11 mocked-API browser acceptance (not PostgreSQL acceptance).
// Optional browser-check tool: point M9_PLAYWRIGHT_MODULE to a local Playwright ESM entry.
const {chromium:playwright}=await import(process.env.M9_PLAYWRIGHT_MODULE??'playwright');
import {emptyProfile,jobWriteSchema} from '../packages/contracts/dist/index.js';
import {scoreJob} from '../apps/api/dist/matching/score.js';
import {hybrid} from '../apps/api/dist/matching/hybrid.js';
const root=fileURLToPath(new URL('../apps/web/dist/',import.meta.url));
const server=createServer(async(req,res)=>{try{const path=(req.url.startsWith('/assets/')||req.url.startsWith('/fonts/')||req.url==='/theme.js')?req.url:'/index.html';const data=await readFile(join(root,path));res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.otf':'font/otf','.woff2':'font/woff2'})[extname(path)]??'text/plain');res.end(data);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(3217,'127.0.0.1',r));
const browser=await playwright.launch({...(process.env.M9_CHROMIUM_EXECUTABLE?{executablePath:process.env.M9_CHROMIUM_EXECUTABLE}:{}),args:JSON.parse(process.env.M9_CHROMIUM_ARGS??'[]'),headless:true});
const id='11111111-1111-4111-8111-111111111111',skill={id,canonicalName:'React',category:'technical'},gap={...skill,id:'22222222-2222-4222-8222-222222222222',canonicalName:'Docker'};
const profile={...emptyProfile('Synthetic Candidate'),version:1,confirmedAt:'2026-11-01T00:00:00Z',skills:[skill],skillIds:[id],summary:'Confirmed frontend profile',preferredRoleCategories:['Frontend'],remotePreference:'remote',targetRole:'Frontend developer'};
const user={id,displayName:'Synthetic Candidate',email:'synthetic@example.test',role:'candidate'};
const job={...jobWriteSchema.parse({title:'Frontend developer',description:'Build accessible interfaces.',roleCategory:'Frontend',workMode:'remote',jobType:'full_time',requiredSkillIds:[skill.id,gap.id]}),id,company:{id,name:'Orchid Systems',description:'Synthetic company',city:'Bengaluru',country:'India',website:null},requiredSkills:[skill,gap],preferredSkills:[],status:'open',version:1,createdAt:'2026-11-01T00:00:00Z',publishedAt:'2026-11-01T00:00:00Z'};
const items=Array.from({length:8},(_,i)=>({job:{...job,id:`11111111-1111-4111-8111-${String(i).padStart(12,'0')}`},match:hybrid(scoreJob(profile,job,'2026-11'),{id:job.id,status:'ready',score:.81})}));
const results=[];
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let role='candidate';let mode='hybrid';let signedIn=true;let resumeRows=[];
 await page.route('**/api/v1/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let data;
  if(path.endsWith('/auth/me')){if(!signedIn)return route.fulfill({status:401,contentType:'application/json',body:'{"error":{"message":"Sign in"}}'});data={data:{...user,role}};}
  else if(path.endsWith('/site'))data={data:{operatorName:'Synthetic operator',supportEmail:'support@example.test'}};
  else if(path.endsWith('/auth/account-status'))data={data:{emailVerified:false,emailAvailable:true}};
  else if(path.endsWith('/auth/email-verification-requests')||path.endsWith('/auth/password-reset-requests'))data={data:{message:'If eligible, a link will be sent.'}};
  else if(path.endsWith('/auth/email-verifications')||path.endsWith('/auth/password-resets'))return route.fulfill({status:204});
  else if(path.endsWith('/auth/csrf'))data={data:{csrfToken:'test'}};
  else if(path.endsWith('/auth/logout')){signedIn=false;return route.fulfill({status:204});}
  else if(path.endsWith('/workspace/overview'))data={data:{role,statuses:[{status:'submitted',count:4},{status:'reviewing',count:2},{status:'shortlisted',count:1}],recent:[{id,jobId:id,jobTitle:job.title,status:'submitted',submittedAt:job.createdAt}],jobs:[{status:'open',count:3},{status:'draft',count:1}],roles:[{id,title:job.title,status:'open',applicants:7}],resumes:[{status:'ready',count:1},{status:'needs_review',count:1}],saved:[{id,title:job.title,status:'open'}],savedCount:1}};
  else if(path.endsWith('/ranking'))data={data:[{id,candidateName:user.displayName,submittedAt:job.createdAt,status:'submitted',match:scoreJob(profile,job,'2026-11')}],meta:{total:1},pageInfo:{nextCursor:null,hasMore:false}};
  else if(path.endsWith('/recommendations/me'))data={data:items.slice(0,Number(url.searchParams.get('limit')??8)).map(i=>({...i,match:mode==='hybrid'?i.match:hybrid(scoreJob(profile,i.job,'2026-11'),{id:i.job.id,status:'stale',score:null})})),meta:{total:8,limit:20,mode,profileVersion:1,asOfMonth:'2026-11',scoringVersion:mode==='hybrid'?'hybrid-v1':'structured-v1'}};
  else if(path.endsWith('/candidates/me'))data={data:profile};
  else if(path.endsWith('/companies/me'))data={data:{...job.company,version:1}};
  else if(path.endsWith('/skills'))data={data:{items:[skill],nextCursor:null}};
  else if(path.includes('/resumes/')&&path.endsWith('/extraction'))data={data:{proposedProfile:{skillIds:[id]},evidence:{text:'Synthetic reviewed evidence only',validationPolicy:'pdf-actions-v2'},parserVersion:'m7-v1',warnings:[]}};
  else if(path.includes('/resumes/')&&path.endsWith('/confirm')){const input=route.request().postDataJSON();assert.equal(input.expectedResumeVersion,2);assert.equal(input.correctedProfile.summary,'Corrected synthetic summary');resumeRows=resumeRows.map(r=>r.status==='needs_review'?{...r,status:'ready',version:3}:r);data={data:{...profile,...input.correctedProfile,version:2}};}
  else if(path.includes('/resumes/')&&path.endsWith('/status'))data={data:resumeRows.find(r=>path.includes(r.id))};
  else if(path.endsWith('/resumes')){if(route.request().method()==='POST')return route.fulfill({status:201,contentType:'application/json',body:'{"data":{"id":"test"}}'});data={data:resumeRows};}
  else if(path.endsWith('/match'))data={data:items[0].match};
  else if(path.endsWith('/jobs/'+id))data={data:job};
  else if(path.endsWith('/jobs'))data={data:[job],pageInfo:{nextCursor:null,hasMore:false}};
  else if(path.includes('/saved-jobs/')&&route.request().method()==='PUT')return route.fulfill({status:204});
  else data={data:[],pageInfo:{nextCursor:null,hasMore:false}};
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 const origin='http://127.0.0.1:3217';
 signedIn=false;
 for(const width of [1440,1280,1024,768,390]){for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:900});await page.goto(origin+'/');await page.getByRole('heading',{name:/Your work/}).waitFor();await page.getByRole('heading',{name:job.title,exact:true}).waitFor();
  await page.evaluate(t=>{document.documentElement.dataset.theme=t;globalThis.localStorage.setItem('jp-theme',t);},theme);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),`public overflow ${width} ${theme}`);
  await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(200);
  if([1440,390].includes(width))await page.screenshot({path:(process.env.M11_UI_SCREENSHOTS??'/tmp')+`/chapter-home-${theme}-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'I’m building a team'}).click();await page.getByRole('link',{name:/Build your hiring workspace/}).click();await page.getByRole('heading',{name:'Create your account'}).waitFor();assert.equal(await page.getByLabel('Account type').inputValue(),'recruiter');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),`auth overflow ${width} ${theme}`);
 }}
 await page.goto(origin+'/');await page.getByLabel('What would you like to do?').fill('React & SQL');await page.getByLabel('Where?').fill('Bengaluru');await page.getByRole('button',{name:'Find opportunities'}).click();await page.getByLabel('Search jobs').waitFor();assert.equal(await page.getByLabel('Search jobs').inputValue(),'React & SQL');await page.locator('.search-toolbar summary').click();assert.equal(await page.getByLabel('City',{exact:true}).inputValue(),'Bengaluru');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('button').first().evaluate(el=>globalThis.getComputedStyle(el).transitionDuration),'0s');await page.emulateMedia({reducedMotion:'no-preference'});
 signedIn=true;

 for(const width of [1440,1280,1024,768,390]){
  await page.setViewportSize({width,height:900});
  for(role of ['candidate','recruiter']){
   for(const theme of ['light','dark']){
    await page.goto(origin+'/'+role+'/dashboard');await page.getByRole('heading',{name:/Welcome back/}).waitFor();await page.getByText('Recent submissions',{exact:true}).waitFor();
    await page.evaluate(t=>{globalThis.localStorage.setItem('jp-theme',t);document.documentElement.dataset.theme=t;},theme);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),`dashboard overflow ${role} ${width} ${theme}`);
    await page.evaluate(()=>globalThis.scrollTo(0,500));
    const header=await page.locator('.app-header').evaluate(el=>{const s=globalThis.getComputedStyle(el);return {background:s.backgroundColor,opacity:s.opacity,filter:s.backdropFilter,top:el.getBoundingClientRect().top};});
    assert(header.background!=='rgba(0, 0, 0, 0)'&&!header.background.startsWith('rgba('));assert.equal(header.opacity,'1');assert.equal(header.filter,'none');assert.equal(header.top,0);
    await page.evaluate(()=>globalThis.scrollTo(0,0));await page.waitForTimeout(250);
    if(width===1440||width===390)await page.screenshot({path:(process.env.M11_UI_SCREENSHOTS??'/tmp')+`/m11-${role}-${theme}-${width}.png`,fullPage:true});
    await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'Quick navigation'}).waitFor();await page.getByLabel('Find a destination').fill('settings');assert(await page.getByRole('dialog').getByRole('link',{name:/Settings/}).count()===1);await page.keyboard.press('Escape');assert(!(await page.getByRole('dialog').isVisible()));
    if(width<=768){await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('navigation',{name:'Primary',exact:true}).getByRole('link',{name:'Settings',exact:true}).click();await page.getByRole('heading',{name:'Account & appearance'}).waitFor();}
    results.push({role,width,theme,dashboard:true,opaqueStickyHeader:true,commandPalette:true});
   }
  }
 }
 role='candidate';await page.setViewportSize({width:1280,height:900});
 await page.goto(origin+'/candidate/profile');await page.getByRole('heading',{name:'Professional profile'}).waitFor();
 const documentToken=await page.evaluate(()=>{globalThis.__m11Document='persistent-document';return globalThis.__m11Document;});
 await page.locator('.profile-section summary').filter({hasText:'About you'}).click();
 await page.getByLabel('Summary',{exact:true}).fill('Unsaved test draft');
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('navigation',{name:'Primary',exact:true}).getByRole('link',{name:'Resumes',exact:true}).click();
 assert.equal(await page.getByLabel('Summary',{exact:true}).inputValue(),'Unsaved test draft');
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('navigation',{name:'Primary',exact:true}).getByRole('link',{name:'Resumes',exact:true}).click();
 await page.getByRole('heading',{name:'Document library'}).waitFor();assert.equal(await page.evaluate(()=>globalThis.__m11Document),documentToken);
 await page.goBack();await page.getByRole('heading',{name:'Professional profile'}).waitFor().catch(async error=>{throw new Error(error.message+'; URL: '+page.url()+'; content: '+(await page.locator('main').innerText()).slice(0,400)+'; page errors: '+errors.join('; '));});assert.equal(await page.evaluate(()=>globalThis.__m11Document),documentToken);
 await page.keyboard.press('Control+k');await page.getByLabel('Find a destination').fill('recommendations');await page.getByLabel('Find a destination').press('Enter');await page.getByRole('heading',{name:'Recommended jobs',exact:true}).waitFor();assert.equal(await page.evaluate(()=>globalThis.__m11Document),documentToken);assert(!(await page.getByRole('dialog').isVisible()));

 await page.goto(origin+'/candidate/settings');await page.getByRole('heading',{name:'Account & appearance'}).waitFor();await page.locator('main').getByLabel('Appearance').selectOption('dark');await page.reload();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await page.goto(origin+'/candidate/recommendations');await page.getByText('Showing 8 of 8 open roles.',{exact:false}).waitFor();await page.getByText('Why this job?',{exact:true}).first().click();assert(await page.getByText('Required · not evidenced',{exact:true}).first().isVisible());await page.getByRole('button',{name:'Save job',exact:true}).first().click();await page.getByText('Job saved.',{exact:true}).waitFor();
 mode='structured_only';await page.reload();await page.getByText('Semantic evidence: stale. Using structured ranking.',{exact:true}).first().waitFor();
 await page.goto(origin+'/jobs');await page.getByLabel('Search jobs').fill('Frontend');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('button',{name:/View details/}).click();await page.getByRole('heading',{name:job.title,exact:true}).first().waitFor();await page.getByRole('button',{name:'Back to discover jobs'}).click();assert.equal(await page.getByLabel('Search jobs').inputValue(),'Frontend');await page.reload();assert.equal(await page.getByLabel('Search jobs').inputValue(),'Frontend');
 await page.goto(origin+'/candidate/resumes');await page.getByLabel('Resume file').setInputFiles({name:'synthetic.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from('mocked upload transport')});await page.getByRole('button',{name:'Upload resume',exact:true}).click();await page.getByText('Upload stored privately.',{exact:false}).waitFor();
 resumeRows=['ready','needs_review','failed'].map((status,i)=>({id:`33333333-3333-4333-8333-${String(i).padStart(12,'0')}`,originalFilename:['Reviewed resume.pdf','New resume.docx','Needs export.pdf'][i],status,version:i+1,safeFile:status!=='failed',safeErrorCode:status==='failed'?'ACTIVE_CONTENT':null,createdAt:job.createdAt,reviewedAt:status==='ready'?job.createdAt:null,retryAvailable:false,warnings:[],isFixture:false}));
 await page.getByRole('button',{name:'Refresh resumes',exact:true}).click();await page.getByText('Reviewed resume.pdf',{exact:true}).waitFor();assert(await page.getByText('This document contains a blocked action',{exact:false}).isVisible());assert.equal(await page.getByRole('link',{name:'Download private file',exact:true}).count(),2);assert(await page.getByRole('button',{name:'Review and correct',exact:true}).isVisible());
 await page.getByRole('button',{name:'Review and correct',exact:true}).click();await page.getByText('Validation: pdf-actions-v2',{exact:false}).waitFor();await page.locator('.profile-section summary').filter({hasText:'About you'}).click();await page.getByLabel('Summary',{exact:true}).fill('Corrected synthetic summary');await page.getByRole('button',{name:'Confirm corrected profile and resume',exact:true}).click();await page.getByText('Profile confirmed and resume ready.',{exact:true}).waitFor();
 role='recruiter';await page.goto(origin+'/recruiter/applicants');await page.getByLabel('Select a role').selectOption(id);await page.getByRole('button',{name:'Alignment ranking'}).click();await page.getByRole('heading',{name:'Applicant alignment'}).waitFor();await page.getByText('Review alignment evidence',{exact:true}).click();assert(await page.getByRole('link',{name:/Review application & update status/}).isVisible());assert(await page.getByText('Structured alignment',{exact:true}).isVisible());
 await page.goto(origin+'/recruiter/company');await page.getByLabel('Company name',{exact:false}).waitFor();await page.goto(origin+'/recruiter/jobs/new');await page.getByRole('heading',{name:'Create a draft job'}).waitFor();
 for(const width of [1440,1280,1024,768,390]){
  await page.setViewportSize({width,height:900});
  for(const theme of ['light','dark']){
   for(const path of ['/candidate/profile','/candidate/resumes','/candidate/recommendations','/candidate/applications','/candidate/saved','/jobs','/recruiter/company','/recruiter/jobs','/recruiter/analytics']){
    role=path.startsWith('/recruiter')?'recruiter':'candidate';await page.goto(origin+path);await page.locator('main h1').waitFor().catch(error=>{throw new Error(`Layout route ${path} / ${width} / ${theme}: ${error.message}; browser errors: ${errors.join('; ')}`);});await page.evaluate(t=>{globalThis.localStorage.setItem('jp-theme',t);document.documentElement.dataset.theme=t;},theme);await page.waitForTimeout(250);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),`page overflow ${path} ${width} ${theme}`);
    if([1440,390].includes(width)&&theme==='light'&&['/candidate/profile','/candidate/resumes','/candidate/recommendations'].includes(path))await page.screenshot({path:(process.env.M11_UI_SCREENSHOTS??'/tmp')+'/m11-'+path.split('/').pop()+'-'+width+'.png',fullPage:true});
   }
  }
 }
 await page.locator('.profile-dropdown summary').click();await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Welcome back'}).waitFor();assert.deepEqual(errors,[]);
 signedIn=false;
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});
  await page.goto(origin+'/forgot-password');await page.getByLabel('Email',{exact:true}).fill('synthetic@example.test');await page.getByRole('button',{name:'Send reset link'}).click();await page.getByRole('status').filter({hasText:'If eligible'}).waitFor();
  await page.goto(origin+'/reset-password#token='+'a'.repeat(64));await page.getByLabel('New password',{exact:true}).fill('a safe replacement password');assert.equal(new URL(page.url()).hash,'');await page.getByRole('button',{name:'Update password'}).click();await page.getByText(/Password updated. All previous/).waitFor();
  await page.goto(origin+'/verify-email#token='+'b'.repeat(64));await page.getByRole('button',{name:'Confirm email verification'}).click();await page.getByText(/Email verified. Return/).waitFor();
  await page.goto(origin+'/privacy');await page.getByRole('link',{name:'Contact support: support@example.test'}).waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),'privacy overflow');
  await page.evaluate(()=>document.fonts.ready);assert(await page.evaluate(()=>document.fonts.check('14px Geist')),'local font loaded');
 }
 console.log(JSON.stringify({results,flows:['client navigation preserves document','dirty navigation cancellation','explicit discard navigation','browser history','keyboard command navigation','theme persistence','candidate evidence','stale fallback','bookmark','discovery filter restoration','mock upload transport','ready/review/failed document states','explicit corrected review payload and validation provenance','recruiter ranking','company','draft editor','logout'],pageLayoutChecks:90,publicAndAuthLayouts:20,accountSecurityLayouts:8,accountSecurityFlows:true,localFont:true,publicSearch:true,roleJourney:true,reducedMotion:true,browserErrors:errors},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
