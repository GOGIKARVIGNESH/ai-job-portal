import {preference,remember} from './preferences';
import {useState} from 'react';
export function ThemeToggle(){
 const [theme,setTheme]=useState(()=>preference('jp-theme','system'));
 function update(value:string){remember('jp-theme',value);document.documentElement.dataset.theme=value==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):value;setTheme(value);}
 return <label className="theme-toggle">Appearance<select aria-label="Appearance" value={theme} onChange={e=>update(e.target.value)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>;
}
