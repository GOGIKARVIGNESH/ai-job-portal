import {useRef,useId,type ReactNode} from 'react';
export function InfoDialog({label,children}:{label:string;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),button=useRef<HTMLButtonElement>(null),id=useId();
 return <><button ref={button} type="button" className="secondary" onClick={()=>ref.current?.showModal()}>{label}</button><dialog ref={ref} aria-labelledby={id} onClose={()=>button.current?.focus()}><h2 id={id}>{label}</h2>{children}<form method="dialog"><button autoFocus>Close</button></form></dialog></>;
}
