const origin=process.env.SMOKE_ORIGIN ?? 'http://127.0.0.1:3000';
for(const [path,expected] of [['/api/v1/health/live',200],['/api/v1/health/ready',Number(process.env.EXPECT_READY_STATUS ?? 200)],['/api/v1/not-implemented',404],['/',200]]){
 const res=await fetch(origin+path,{signal:AbortSignal.timeout(5000)});
 if(res.status!==expected)throw new Error(`${path}: expected ${expected}, got ${res.status}`);
 if(path==='/'){if(!(await res.text()).includes('Job Portal'))throw new Error('Web shell missing');}
 console.log(`${path}: ${res.status} PASS`);
}
