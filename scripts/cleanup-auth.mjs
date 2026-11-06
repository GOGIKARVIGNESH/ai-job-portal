import pg from 'pg';
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try {
 const sessions=await client.query('DELETE FROM sessions WHERE idle_expires_at <= now() OR absolute_expires_at <= now()');
 const limits=await client.query('DELETE FROM auth_rate_limits WHERE expires_at <= now()');
 console.log(JSON.stringify({expiredSessions:sessions.rowCount,expiredLimits:limits.rowCount}));
}finally{await client.end();}
