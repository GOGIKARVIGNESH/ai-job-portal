import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {AuthPanel} from './AuthPanel';
import './style.css';
import './public/premium.css';
const root=document.getElementById('root');
if(!root)throw new Error('Missing root');
createRoot(root).render(<StrictMode><AuthPanel/></StrictMode>);
