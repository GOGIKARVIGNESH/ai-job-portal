import {useEffect,useRef,useState} from 'react';
/** Native modal semantics provide focus containment, Escape and restored trigger focus. */
export function useConfirmation(){
 const ref=useRef<HTMLDialogElement>(null),resolve=useRef<((value:boolean)=>void)|null>(null),[message,setMessage]=useState('');
 useEffect(()=>()=>{resolve.current?.(false);},[]);
 function finish(value:boolean){resolve.current?.(value);resolve.current=null;ref.current?.close();}
 function confirm(text:string):Promise<boolean>{if(resolve.current)return Promise.resolve(false);setMessage(text);return new Promise(done=>{resolve.current=done;ref.current?.showModal();});}
 const dialog=<dialog ref={ref} aria-label="Confirm action" onCancel={()=>finish(false)}><h2>Before you continue</h2><p>{message}</p><div className="card-actions"><button className="secondary" autoFocus onClick={()=>finish(false)}>Cancel</button><button onClick={()=>finish(true)}>Confirm</button></div></dialog>;
 return {confirm,dialog};
}
