import {AccountAction,PrivacyPage} from './accounts/AccountSecurity';
import {LandingPage,CareerArtwork} from './public/LandingPage';
import {useNavigation} from './layout/useNavigation';
import {Overview,Settings} from './dashboard/Overview';
import {HiringInbox} from './dashboard/HiringInbox';
import {authDestination} from './layout/navigation';
import {AppShell} from './layout/AppShell';
import {RecommendedJobs} from './recommendations/RecommendedJobs';
import {JobSearch} from './jobs/JobSearch';
import {PageHeader} from './ui/primitives';
import {ResumeManager} from './resumes/ResumeManager';
import {ApplicationDetail} from './applications/ApplicationDetail';
import {CandidateApplications} from './applications/CandidateApplications';
import {RecruiterJobs} from './jobs/RecruiterJobs';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {ProfileEditor} from './profiles/ProfileEditor';
import {CompanyEditor} from './profiles/CompanyEditor';
import {authWrite,currentUser,type User} from './auth-api';
export function AuthPanel({onUserChange}:{onUserChange?:(user:User|null)=>void}){
 const [path,setPath]=useState(()=>location.pathname);
 const [routeVersion,setRouteVersion]=useState(0);
 const directApplication=path.match(/^\/recruiter\/applications\/([a-f0-9-]+)$/i)?.[1];
 const [dirty,setDirty]=useState(false);
 const [resumeDirty,setResumeDirty]=useState(false);
 const [profileRevision,setProfileRevision]=useState(0);
 const [jobDirty,setJobDirty]=useState(false);
 const navigate=useCallback((next:string)=>{setDirty(false);setResumeDirty(false);setJobDirty(false);setPath(next);setRouteVersion(n=>n+1);},[]);
 useNavigation(navigate,dirty||resumeDirty||jobDirty);
 const [user,setUser]=useState<User|null>(null);
 useEffect(()=>{onUserChange?.(user);},[user,onUserChange]);
 const [mode,setMode]=useState<'login'|'register'>(location.pathname==='/register'?'register':'login');
 useEffect(()=>{if(path==='/signin'||path==='/register')setMode(path==='/register'?'register':'login');},[path]);
 const [checking,setChecking]=useState(true),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let active=true;currentUser().then(value=>{if(active)setUser(value);}).catch(()=>{if(active)setError('Unable to check your session. Please try signing in.');}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const form=event.currentTarget;const data=new FormData(form);
  const email=String(data.get('email')),password=String(data.get('password'));
  setBusy(true);setError('');setMessage('');
  try{
   if(mode==='register'){
    await authWrite('register',{email,password,displayName:String(data.get('displayName')),role:String(data.get('role'))});
    form.reset();setMode('login');setMessage('Account created. Sign in to continue.');
   }else{const account=await authWrite('login',{email,password});setUser(account);form.reset();const destination=authDestination(account?.role??'candidate',new URLSearchParams(location.search).get('next')??path);setPath(destination);history.replaceState(null,'',destination);}
  }catch(e){setError(e instanceof Error?e.message:'Unable to connect. Please try again.');}
  finally{setBusy(false);}
 }
 async function logout(){if((dirty||jobDirty||resumeDirty)&&!globalThis.confirm('Discard your unsaved changes and sign out?'))return;setBusy(true);setError('');try{await authWrite('logout',{});setUser(null);setDirty(false);setResumeDirty(false);setJobDirty(false);setPath('/signin');history.replaceState(null,'','/signin');setMessage('You have signed out.');}catch(e){setError(e instanceof Error?e.message:'Sign out failed.');}finally{setBusy(false);}}
 const publicJobs=path==='/jobs'||path.startsWith('/jobs/');
 const accountPage=['/forgot-password','/reset-password','/verify-email','/privacy'].includes(path);
 const authPage=!accountPage&&(['/signin','/register'].includes(path)||(!user&&!publicJobs&&path!=='/'));
 const candidatePage=user?.role==='candidate'&&(path.startsWith('/candidate')||path==='/');
 const recruiterPage=user?.role==='recruiter'&&(path.startsWith('/recruiter')||path==='/');
 return <AppShell user={user} checking={checking} busy={busy} onLogout={()=>{void logout();}}>
 {error&&<p className="alert" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
 {checking?<p role="status">Loading your workspace…</p>:<>
 {accountPage&&(path==='/privacy'?<PrivacyPage/>:<AccountAction key={path} mode={path==='/forgot-password'?'request':path==='/reset-password'?'reset':'verify'}/>)}
 {!user&&path==='/'&&<LandingPage/>}
 {publicJobs&&<JobSearch key={path+routeVersion} user={user}/>}
 {!user&&authPage&&<div className="auth-layout"><aside className="auth-story"><p className="eyebrow">WELCOME TO CHAPTER</p><h2>Good work begins<br/>with your story.</h2><CareerArtwork/><p>Private resumes. Reviewable evidence. A clearer next step.</p></aside><div className="status auth-panel auth-form" key={routeVersion}><PageHeader title={mode==='login'?'Welcome back':'Create your account'}>Your next opportunity starts with a conversation.</PageHeader>
  <form onSubmit={submit}>
 {mode==='register'&&<><label htmlFor="displayName">Display name</label><input id="displayName" name="displayName" autoComplete="name" required maxLength={100}/><label htmlFor="role">Account type</label><select id="role" name="role" defaultValue={new URLSearchParams(location.search).get('role')==='recruiter'?'recruiter':'candidate'}><option value="candidate">Candidate — find opportunities</option><option value="recruiter">Recruiter — manage hiring</option></select><p className="note">Choose carefully: account roles cannot be changed.</p></>}
 <label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254}/>
 <label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='register'?12:1} maxLength={128}/>
 {mode==='register'&&<p className="note">Use 12–128 characters. Spaces and pasted passwords are welcome.</p>}
 <button disabled={busy} type="submit">{busy?'Please wait…':mode==='login'?'Sign in':'Create account'}</button>
 </form>{mode==='login'&&<p><a href="/forgot-password">Forgot your password?</a></p>}<button className="secondary" disabled={busy} onClick={()=>{setMode(mode==='login'?'register':'login');setError('');setMessage('');}}>{mode==='login'?'Create an account':'Already registered? Sign in'}</button>
 </div></div>}
 {candidatePage&&<div key={routeVersion} className="workspace auth-panel">
 {(path==='/'||path==='/candidate/dashboard')?<Overview user={user}/>:path==='/candidate/settings'?<Settings user={user}/>:path==='/candidate/recommendations'?<RecommendedJobs/>:(path.startsWith('/candidate/applications')||path==='/candidate/saved')?<><PageHeader title="Applications & saved jobs"/><CandidateApplications key={'applications-'+user.id+path} user={user}/></>:path==='/candidate/resumes'?<><PageHeader title="Your resume workspace">Private documents. Reviewable evidence. You stay in control.</PageHeader><ResumeManager onDirty={setResumeDirty} onConfirmed={()=>{setProfileRevision(n=>n+1);void currentUser().then(setUser).catch(()=>{});}}/></>:<><PageHeader title="Your profile">Keep your skills, experience and preferences up to date.</PageHeader><ProfileEditor key={user.id+profileRevision} onDirty={setDirty} onSaved={()=>{void currentUser().then(setUser).catch(()=>{});}}/></>}
 </div>}
 {recruiterPage&&<div key={routeVersion} className="workspace auth-panel">{(path==='/'||path==='/recruiter/dashboard'||path==='/recruiter/analytics')?<Overview user={user} analytics={path==='/recruiter/analytics'}/>:path==='/recruiter/settings'?<Settings user={user}/>:['/recruiter/applications','/recruiter/applicants'].includes(path)?<HiringInbox user={user}/>:directApplication?<><PageHeader title="Applicant review"/><ApplicationDetail key={directApplication} id={directApplication} user={user}/></>:path.startsWith('/recruiter/jobs')?<><PageHeader title="Your hiring workspace">Create roles, manage publication and review applicants.</PageHeader><RecruiterJobs user={user} key={user.id} onDirty={setJobDirty}/></>:<><PageHeader title="Your company"/><CompanyEditor key={user.id} onDirty={setDirty}/></>}</div>}
 {user&&!accountPage&&!publicJobs&&!candidatePage&&!recruiterPage&&<div className="empty-state"><h1>This page is not available for your account</h1><a href={user.role==='candidate'?'/candidate/recommendations':'/recruiter/jobs'}>Go to your workspace</a></div>}
 </>}
 </AppShell>;
}
