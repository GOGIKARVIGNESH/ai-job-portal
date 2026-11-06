/** Browser preferences are optional; blocked storage must not break authentication or navigation. */
export function preference(key:string,fallback:string){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}}
export function remember(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Preference remains active for this page. */}}
