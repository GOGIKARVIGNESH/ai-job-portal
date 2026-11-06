import type {ReactNode} from 'react';
export function ProfileSection({title,summary,children}:{title:string;summary:string;children:ReactNode}){
 return <details className="profile-section" data-section={title}><summary><span><strong>{title}</strong><span className="section-preview">{summary||'Add information when you are ready'}</span></span><span className="section-edit">Edit <span aria-hidden="true">↗</span></span></summary><div className="section-editor">{children}</div></details>;
}
