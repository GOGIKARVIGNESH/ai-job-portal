import {afterEach,describe,it,expect,vi} from 'vitest';
import {authWrite,currentUser} from '../src/auth-api';
afterEach(()=>vi.unstubAllGlobals());
describe('browser authentication client',()=>{
 it('treats an anonymous session as signed out',async()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:401})));expect(await currentUser()).toBeNull();});
 it('fetches a CSRF token before writing and keeps cookie handling in the browser',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({data:{csrfToken:'token'}}))).mockResolvedValueOnce(new Response(JSON.stringify({data:{id:'user'}})));
  vi.stubGlobal('fetch',fetch);await authWrite('login',{email:'a@test.test',password:'secret'});
  expect(fetch.mock.calls[0]![0]).toBe('/api/v1/auth/csrf');expect(fetch.mock.calls[1]![1]).toMatchObject({method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':'token','Content-Type':'application/json'}});
 });
 it('does not submit credentials if CSRF initialization fails',async()=>{const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{message:'Unavailable'}}),{status:503}));vi.stubGlobal('fetch',fetch);await expect(authWrite('login',{})).rejects.toThrow('Unavailable');expect(fetch).toHaveBeenCalledTimes(1);});
 it('accepts a 204 logout response',async()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({data:{csrfToken:'token'}}))).mockResolvedValueOnce(new Response(null,{status:204})));expect(await authWrite('logout',{})).toBeNull();});
});
