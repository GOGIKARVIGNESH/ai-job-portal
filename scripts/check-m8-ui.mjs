import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
// Optional browser-check tool: point M8_PLAYWRIGHT_MODULE to a local Playwright ESM entry.
const {chromium:playwright}=await import(process.env.M8_PLAYWRIGHT_MODULE??'playwright');
import {emptyProfile,jobWriteSchema} from '../packages/contracts/dist/index.js';
import {scoreJob} from '../apps/api/dist/matching/score.js';
const root=fileURLToPath(new URL('../apps/web/dist/',import.meta.url));
const server=createServer(async(req,res)=>{try{const path=req.url.startsWith('/assets/')?req.url:'/index.html';const data=await readFile(join(root,path));res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(path)]??'text/plain');res.end(data);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(3217,'127.0.0.1',r));
const browser=await playwright.launch({...(process.env.M8_CHROMIUM_EXECUTABLE?{executablePath:process.env.M8_CHROMIUM_EXECUTABLE}:{}),args:JSON.parse(process.env.M8_CHROMIUM_ARGS??'[]'),headless:true});
const id='11111111-1111-4111-8111-111111111111',skill={id,canonicalName:'React',category:'technical'},gap={...skill,id:'22222222-2222-4222-8222-222222222222',canonicalName:'Docker'};
const profile={...emptyProfile('Synthetic Candidate'),version:1,confirmedAt:'2026-11-01T00:00:00Z',skills:[skill],skillIds:[id],summary:'Confirmed frontend profile',preferredRoleCategories:['Frontend'],remotePreference:'remote',targetRole:'Frontend developer'};
const user={id,displayName:'Synthetic Candidate',email:'synthetic@example.test',role:'candidate'};
const job={...jobWriteSchema.parse({title:'Frontend developer',description:'Build accessible interfaces.',roleCategory:'Frontend',workMode:'remote',jobType:'full_time',requiredSkillIds:[skill.id,gap.id]}),id,company:{id,name:'Orchid Systems',description:'Synthetic company',city:'Bengaluru',country:'India',website:null},requiredSkills:[skill,gap],preferredSkills:[],status:'open',version:1,createdAt:'2026-11-01T00:00:00Z',publishedAt:'2026-11-01T00:00:00Z'};
const items=Array.from({length:8},(_,i)=>({job:{...job,id:`11111111-1111-4111-8111-${String(i).padStart(12,'0')}`},match:scoreJob(profile,job,'2026-11')}));
const results=[];
try{
 const page=await browser.newPage();
 for(const width of [1440,1280,768,390]){
  await page.setViewportSize({width,height:900});await page.unrouteAll();let role='candidate';let signedIn=true;
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/**',async route=>{
   const path=new URL(route.request().url()).pathname;let data;let status=200;
   if(path.endsWith('/auth/me')){if(!signedIn){status=401;data={error:{message:'Sign in'}};}else data={data:{...user,role}};}
   else if(path.endsWith('/auth/csrf'))data={data:{csrfToken:'test'}};
   else if(path.endsWith('/auth/logout')){signedIn=false;return route.fulfill({status:204});}
   else if(path.endsWith('/recommendations/me'))data={data:items,meta:{total:8,limit:20,mode:'structured_only',profileVersion:1,asOfMonth:'2026-11',scoringVersion:'structured-v1'}};
   else if(path.endsWith('/candidates/me'))data={data:profile};
   else if(path.endsWith('/companies/me'))data={data:{...job.company,version:1}};
   else if(path.endsWith('/skills'))data={data:{items:[skill],nextCursor:null}};
   else if(path.endsWith('/resumes'))data={data:[]};
   else if(path.endsWith('/jobs/'+id))data={data:job};
   else if(path.endsWith('/jobs'))data={data:[job],pageInfo:{nextCursor:null,hasMore:false}};
   else data={data:[],pageInfo:{nextCursor:null,hasMore:false}};
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto('http://127.0.0.1:3217/candidate/recommendations');await page.getByText('Showing 8 of 8 open roles.',{exact:false}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth),`overflow ${width}`);
  await page.getByText('Why this job?',{exact:true}).first().click();
  assert(await page.getByText('Missing from confirmed profile',{exact:true}).count()===8);
  await page.evaluate(()=>globalThis.scrollTo(0,document.body.scrollHeight));
  const box=await page.getByRole('button',{name:'Sign out'}).boundingBox();assert(box&&box.y>=0&&box.y<150,`sticky ${width}`);
  if(width<761){const toggle=page.getByRole('button',{name:'Menu'});await toggle.click();assert(await toggle.getAttribute('aria-expanded')==='true');await page.getByRole('navigation').press('Escape');assert(await toggle.getAttribute('aria-expanded')==='false');}
  await page.evaluate(()=>globalThis.scrollTo(0,0));if(process.env.M8_UI_SCREENSHOTS)await page.screenshot({path:join(process.env.M8_UI_SCREENSHOTS,`m8-ui-${width}.png`),fullPage:false});
  await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Welcome back'}).waitFor();assert(await page.getByRole('link',{name:'Sign in',exact:true}).count()===1);assert(await page.getByRole('heading',{name:'Recommended jobs'}).count()===0);
  await page.goto('http://127.0.0.1:3217/candidate/resumes');await page.getByRole('heading',{name:'Welcome back'}).waitFor();
  signedIn=true;role='recruiter';await page.goto('http://127.0.0.1:3217/recruiter/company');await page.getByRole('heading',{name:'Your company',exact:true}).first().waitFor();assert(await page.getByRole('link',{name:'Recommended jobs'}).count()===0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth));
  role='candidate';await page.goto('http://127.0.0.1:3217/candidate/profile');await page.getByLabel('Summary',{exact:true}).waitFor();await page.evaluate(()=>globalThis.scrollTo(0,document.body.scrollHeight));const profileBox=await page.getByRole('button',{name:'Sign out'}).boundingBox();assert(profileBox&&profileBox.y<150);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=globalThis.innerWidth));
  assert.deepEqual(errors,[]);results.push({width,checks:'recommendations, gaps, sticky header, responsive overflow, mobile menu/Escape, logout, protected route, recruiter navigation, long profile',passed:true});
 }
 console.log(JSON.stringify({scope:'Built frontend with mocked API responses; no PostgreSQL/session/server authorization claim',results},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
