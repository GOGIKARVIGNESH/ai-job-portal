// @vitest-environment jsdom
import {emptyProfile} from '@job-portal/contracts';
import {profileAreas} from '../src/profiles/readiness';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {useState} from 'react';
import {useNavigation} from '../src/layout/useNavigation';
import {ResumeLifecycle,resumeMessage} from '../src/resumes/ResumeStatus';
import {ProfileSection} from '../src/profiles/ProfileSection';
beforeEach(()=>{history.replaceState(null,'','/candidate/profile');vi.spyOn(globalThis,'scrollTo').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function Navigation({dirty=false}:{dirty?:boolean}){const [path,setPath]=useState(location.pathname);useNavigation(setPath,dirty);return <main id="main-content"><p>{path}</p><a href="/candidate/resumes">Resumes</a><a href="/api/v1/resumes/one/download">Download</a></main>;}
it('navigates without unloading the document and supports back history',async()=>{render(<Navigation/>);fireEvent.click(screen.getByText('Resumes'));expect(location.pathname).toBe('/candidate/resumes');expect(screen.getByText('/candidate/resumes')).toBeTruthy();history.replaceState(null,'','/candidate/profile');fireEvent.popState(window);await waitFor(()=>expect(screen.getByText('/candidate/profile')).toBeTruthy());});
it('keeps dirty edits when navigation is cancelled',()=>{vi.spyOn(globalThis,'confirm').mockReturnValue(false);render(<Navigation dirty/>);fireEvent.click(screen.getByText('Resumes'));expect(location.pathname).toBe('/candidate/profile');});
it('allows explicitly discarded edits to navigate',()=>{vi.spyOn(globalThis,'confirm').mockReturnValue(true);render(<Navigation dirty/>);fireEvent.click(screen.getByText('Resumes'));expect(location.pathname).toBe('/candidate/resumes');});
it('does not intercept private download endpoints',()=>{render(<Navigation/>);const event=new MouseEvent('click',{bubbles:true,cancelable:true});screen.getByText('Download').dispatchEvent(event);expect(event.defaultPrevented).toBe(false);});
it('summarizes a profile section while preserving its editor',()=>{const {container}=render(<ProfileSection title="Skills" summary="React · SQL"><input aria-label="Example editor"/></ProfileSection>);const details=container.querySelector('details')!;expect(details.open).toBe(false);expect(screen.getByText('React · SQL')).toBeTruthy();fireEvent.click(container.querySelector('summary')!);expect(details.open).toBe(true);expect(screen.getByLabelText('Example editor')).toBeTruthy();});
it('shows review as the active lifecycle stage without fabricated percentages',()=>{const {container}=render(<ResumeLifecycle status="needs_review"/>);expect(container.querySelector('[aria-current=step]')?.textContent).toContain('Your review');expect(container.querySelector('progress')).toBeNull();});
it('does not claim failed resumes reached the ready stage',()=>{const {container}=render(<ResumeLifecycle status="failed"/>);expect(container.querySelector('[aria-current]')).toBeNull();});
it('provides actionable privacy-safe parsing errors',()=>{expect(resumeMessage('ACTIVE_CONTENT')).toContain('blocked action');expect(resumeMessage('ENCRYPTED_PDF')).toContain('password protected');expect(resumeMessage('UNRECOGNIZED')).not.toContain('UNRECOGNIZED');expect(resumeMessage(null)).toBe('');});

it('shares the same factual completeness definition across profile and dashboard',()=>{expect(profileAreas(emptyProfile('Name')).filter(a=>a.complete)).toHaveLength(0);expect(profileAreas({...emptyProfile('Name'),summary:'About me',skillIds:['skill'],remotePreference:'remote'}).filter(a=>a.complete).map(a=>a.label)).toEqual(['Summary','Skills','Preferences']);});
