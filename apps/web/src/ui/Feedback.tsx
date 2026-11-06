import {useEffect,useState} from 'react';
/** Persistent until dismissed: success is announced without stealing keyboard focus. */
export function Feedback({message}:{message:string}){
 const [dismissed,setDismissed]=useState(false);
 useEffect(()=>setDismissed(false),[message]);
 if(!message||dismissed)return null;
 return <div className="feedback-toast" role="status"><span>{message}</span><button type="button" className="secondary" aria-label="Dismiss notification" onClick={()=>setDismissed(true)}>Dismiss</button></div>;
}
