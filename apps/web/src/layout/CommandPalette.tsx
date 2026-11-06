import {Icon} from '../ui/Icon';
import {useEffect,useRef,useState} from 'react';
import type {User} from '../auth-api';
import {destinations} from './destinations';
export function CommandPalette({user}:{user:User|null}){
 const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);const [query,setQuery]=useState(''),[index,setIndex]=useState(0);
 const items=destinations(user?.role).filter(([,label])=>label!.toLowerCase().includes(query.toLowerCase()));
 function show(){setQuery('');setIndex(0);dialog.current?.showModal();input.current?.focus();}
 useEffect(()=>{const handler=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(dialog.current?.open)dialog.current.close();else show();}};document.addEventListener('keydown',handler);return()=>document.removeEventListener('keydown',handler);},[]);
 return <><button className="secondary palette-trigger" onClick={show}><Icon name="search"/>Jump to… <kbd>⌘ / Ctrl K</kbd></button><dialog ref={dialog} className="command-palette" aria-label="Quick navigation"><div className="dialog-heading"><h2>Go anywhere</h2><button className="secondary" onClick={()=>dialog.current?.close()}>Close</button></div><input ref={input} aria-label="Find a destination" aria-describedby="palette-selection" placeholder="Search your workspace…" value={query} onChange={e=>{setQuery(e.target.value);setIndex(0);}} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setIndex(i=>items.length?(i+(e.key==='ArrowDown'?1:items.length-1))%items.length:0);}if(e.key==='Enter'&&items[index]){dialog.current?.querySelectorAll<HTMLAnchorElement>('nav a')[index]?.click();}}}/>{!items.length&&<p>No destinations match.</p>}<nav aria-label="Search results">{items.map(([href,label],i)=><a className={i===index?'selected':''} href={href} key={href} onClick={()=>dialog.current?.close()}>{label}<span aria-hidden="true">↗</span></a>)}</nav><p id="palette-selection" className="visually-hidden" role="status">{items[index]?.[1]??'No destinations'}</p><p className="note">↑ ↓ to choose · Enter to open · Escape to close</p></dialog></>;
}
