import { afterEach,it,expect,vi } from 'vitest';
import { readHealth } from '../src/api';
afterEach(()=>vi.unstubAllGlobals());
it('rejects malformed health data',async()=>{
 vi.stubGlobal('fetch',async()=>({ok:true,status:200,json:async()=>({pretend:'healthy'})}));
 await expect(readHealth('live')).rejects.toThrow();
});
it('preserves database unavailable status',async()=>{
 vi.stubGlobal('fetch',async()=>({ok:false,status:503,json:async()=>({data:{service:'api',status:'unavailable'}})}));
 await expect(readHealth('ready')).resolves.toBe('unavailable');
});
