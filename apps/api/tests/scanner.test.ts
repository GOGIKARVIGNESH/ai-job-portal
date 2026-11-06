import {it,expect} from 'vitest';
import {createServer,type AddressInfo} from 'node:net';
import {clamScanner} from '../src/resumes/scanner.js';
async function fixture(reply:string,test:(scan:ReturnType<typeof clamScanner>,received:()=>Buffer)=>Promise<void>){let bytes=Buffer.alloc(0);const server=createServer(socket=>{socket.on('data',chunk=>{bytes=Buffer.concat([bytes,chunk]);if(bytes.length>=14&&bytes.length>=14+bytes.readUInt32BE(10)+(bytes.readUInt32BE(10)?4:0))socket.end(reply+'\0');});});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));try{await test(clamScanner('127.0.0.1',(server.address() as AddressInfo).port),()=>bytes);}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}}
it('streams exact bytes with INSTREAM framing',()=>fixture('stream: OK',async(scan,received)=>{await scan(Buffer.from('example'));expect(received().subarray(0,10).toString()).toBe('zINSTREAM\0');expect(received().readUInt32BE(10)).toBe(7);expect(received().subarray(14,21).toString()).toBe('example');}));
it('rejects found verdict without exposing signature',()=>fixture('stream: private FOUND',async scan=>{await expect(scan(Buffer.from('example'))).rejects.toMatchObject({status:422,code:'FILE_BLOCKED'});}));
it('fails closed on scanner error',()=>fixture('stream: ERROR',async scan=>{await expect(scan(Buffer.from('example'))).rejects.toMatchObject({status:503,code:'SCANNER_UNAVAILABLE'});}));
it('supports readiness without private content',()=>fixture('stream: OK',async scan=>{await expect(scan(Buffer.alloc(0))).resolves.toBeUndefined();}));
