import type {ReactNode} from 'react';
export function PageHeader({eyebrow,title,children}:{eyebrow?:string;title:string;children?:ReactNode}){return <div className="page-heading">{eyebrow&&<p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{children&&<p className="intro">{children}</p>}</div>;}
export function Badge({children,tone='neutral'}:{children:ReactNode;tone?:'neutral'|'success'|'warning'}){return <span className={'pill pill-'+tone}>{children}</span>;}
export function EmptyState({title,children}:{title:string;children:ReactNode}){return <div className="empty-state"><h3>{title}</h3><p>{children}</p></div>;}
export function LoadingCards(){return <div role="status" aria-label="Loading recommendations"><p>Finding opportunities…</p>{[1,2,3].map(n=><div key={n} className="skeleton" aria-hidden="true"/>)}</div>;}
export function Alert({children}:{children:ReactNode}){return <div className="alert" role="alert">{children}</div>;}
