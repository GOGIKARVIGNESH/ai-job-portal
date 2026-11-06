import {useEffect,useState} from 'react';
import {readHealth} from '../api';
function Checks(){
 const [attempt,setAttempt]=useState(0),[state,setState]=useState({api:'Checking…',database:'Checking…'});
 useEffect(()=>{let active=true;const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
 Promise.all([readHealth('live',controller.signal),readHealth('ready',controller.signal)]).then(([api,database])=>{if(active)setState({api:api==='ok'?'Connected':'Unavailable',database:database==='ok'?'Ready':'Not ready'});}).catch(()=>{if(active)setState({api:'Connection unavailable',database:'Unable to check'});}).finally(()=>clearTimeout(timeout));
 return()=>{active=false;clearTimeout(timeout);controller.abort();};},[attempt]);
 return <div aria-live="polite"><dl><div><dt>Application API</dt><dd>{state.api}</dd></div><div><dt>Database & vector extension</dt><dd>{state.database}</dd></div></dl><button className="secondary" onClick={()=>{setState({api:'Checking…',database:'Checking…'});setAttempt(n=>n+1);}}>Check again</button></div>;
}
export function ServiceStatus(){const [open,setOpen]=useState(false);return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Connection status</summary>{open&&<Checks/>}</details>;}
