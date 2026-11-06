import pg from 'pg';
export function createPool(connectionString: string) {
  return new pg.Pool({connectionString, max:5, connectionTimeoutMillis:2000, idleTimeoutMillis:10000, query_timeout:2000, statement_timeout:2000});
}
export async function probeDatabase(pool: pg.Pool): Promise<void> {
  await pool.query('SELECT 1');
  const result = await pool.query<{ extversion: string }>("SELECT extversion FROM pg_extension WHERE extname = 'vector'");
  if (!result.rowCount) throw new Error('VECTOR_EXTENSION_UNAVAILABLE');
}
