import {it,expect} from 'vitest';
import {authDestination} from '../src/layout/navigation';
it('restores protected application links for the correct role',()=>{const id='11111111-1111-4111-8111-111111111111';expect(authDestination('candidate','/candidate/applications/'+id)).toBe('/candidate/applications/'+id);expect(authDestination('recruiter','/recruiter/applications/'+id)).toBe('/recruiter/applications/'+id);});
it('restores public discovery and detail after signing in',()=>expect(authDestination('candidate','/jobs')).toBe('/jobs'));
it.each(['https://attacker.test','//attacker.test','/recruiter/jobs','/candidate/profile?redirect=bad',null])('rejects unsafe or wrong-role candidate return path %s',path=>expect(authDestination('candidate',path)).toBe('/candidate/recommendations'));
