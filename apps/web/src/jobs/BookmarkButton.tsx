import {useState} from 'react';
import {saveJob,unsaveJob} from '../applications/api';
export function BookmarkButton({jobId}:{jobId:string}){
 const [saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 async function toggle(){setBusy(true);setError('');try{if(saved)await unsaveJob(jobId);else await saveJob(jobId);setSaved(!saved);setMessage(saved?'Bookmark removed.':'Job saved.');globalThis.dispatchEvent(new Event('saved-jobs-changed'));}catch(e){setError(e instanceof Error?e.message:'Unable to update bookmark');}finally{setBusy(false);}}
 return <div className="bookmark-control"><button className="secondary" disabled={busy} onClick={()=>{void toggle();}}>{busy?'Saving…':saved?'Remove bookmark':'Save job'}</button>{message&&<small role="status">{message}</small>}{error&&<small role="alert">{error}</small>}</div>;
}
