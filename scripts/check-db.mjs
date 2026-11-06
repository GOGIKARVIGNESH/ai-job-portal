import pg from 'pg';
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL required');
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:3000,query_timeout:3000});
try {
 const result=await pool.query("SELECT extversion FROM pg_extension WHERE extname='vector'");
 if(!result.rowCount)throw new Error('vector extension missing');
 const distance=await pool.query("SELECT '[1,0,0]'::vector <=> '[1,0,0]'::vector AS distance");
 if(Number(distance.rows[0].distance)!==0)throw new Error('vector operator failed');
 console.log(JSON.stringify({database:'connected',pgvector:result.rows[0].extversion,cosineCheck:'passed'}));
} catch {console.error('Database/vector check failed; verify service, credentials and extension.');process.exitCode=1;}
finally{await pool.end();}
