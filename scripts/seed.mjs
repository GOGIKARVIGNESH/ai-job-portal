// Deliberately no demo passwords or accounts. Safe to run repeatedly.
import pg from 'pg';
if(!process.env.MIGRATION_DATABASE_URL)throw new Error('MIGRATION_DATABASE_URL required');
const client=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});
await client.connect();
try {
 await client.query('BEGIN');
 for(const [name,aliases] of [['Java',['java']],['JavaScript',['javascript','js']],['React',['react','react.js','reactjs']],['Node.js',['node.js','nodejs']],['PostgreSQL',['postgresql','postgres']],['MySQL',['mysql']],['REST APIs',['rest apis','restful apis','rest api']]]){
  const {rows:[skill]}=await client.query("INSERT INTO skills(canonical_name,normalized_name,category) VALUES($1,$2,'technical') ON CONFLICT(normalized_name) DO UPDATE SET canonical_name=EXCLUDED.canonical_name RETURNING id",[name,name.toLowerCase()]);
  for(const alias of aliases)await client.query('INSERT INTO skill_aliases(normalized_alias,skill_id) VALUES($1,$2) ON CONFLICT(normalized_alias) DO NOTHING',[alias,skill.id]);
 }
 await client.query('COMMIT');console.log('Reference skills seeded; no accounts created.');
}finally {await client.end();}
