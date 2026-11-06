import {useEffect} from 'react';

export function requestNavigation(path:string){globalThis.dispatchEvent(new CustomEvent<string>('workspace-route-request',{detail:path}));}

/** Retain native links (new tabs, downloads, external URLs) and route workspace
 * clicks in place. Nested views can consume their own links first. */
export function useNavigation(onRoute:(path:string)=>void,dirty:boolean){
 useEffect(()=>{
  let current=location.href;
  const allowed=(url:URL)=>url.origin===location.origin&&(url.pathname==='/'||/^\/(?:candidate|recruiter|jobs|signin|register|forgot-password|reset-password|verify-email|privacy)(?:\/|$)/.test(url.pathname));
  const commit=()=>{current=location.href;onRoute(location.pathname);globalThis.dispatchEvent(new Event('workspace-navigation'));requestAnimationFrame(()=>{document.querySelector<HTMLElement>('#main-content')?.focus();if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();else globalThis.scrollTo({top:0,behavior:'instant'});});};
  const click=(event:MouseEvent)=>{
   if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const link=(event.target as Element).closest?.('a[href]');
   if(!(link instanceof HTMLAnchorElement)||link.target||link.hasAttribute('download'))return;
   const url=new URL(link.href);
   if(!allowed(url)||url.pathname===location.pathname&&url.search===location.search)return;
   event.preventDefault();
   if(dirty&&!globalThis.confirm('Discard your unsaved changes and leave this page?'))return;
   history.pushState(null,'',url);commit();
  };
  const pop=(event:PopStateEvent)=>{
   if(dirty&&!globalThis.confirm('Discard your unsaved changes and leave this page?')){event.stopImmediatePropagation();history.pushState(null,'',current);return;}
   commit();
  };
  const request=(event:Event)=>{const url=new URL((event as CustomEvent<string>).detail,location.origin);if(!allowed(url))return;if(dirty&&!globalThis.confirm('Discard your unsaved changes and leave this page?'))return;history.pushState(null,'',url);commit();};
  globalThis.addEventListener('workspace-route-request',request);
  document.addEventListener('click',click);globalThis.addEventListener('popstate',pop);
  return()=>{globalThis.removeEventListener('workspace-route-request',request);document.removeEventListener('click',click);globalThis.removeEventListener('popstate',pop);};
 },[onRoute,dirty]);
}
