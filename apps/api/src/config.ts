import { z } from 'zod';
const configSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().url().refine(v => { try { return ['postgres:','postgresql:'].includes(new URL(v).protocol); } catch { return false; } }),
  APP_ORIGIN: z.string().url().default('http://localhost:3000'),
  COOKIE_SECURE: z.enum(['true','false']).default('false').transform(v=>v==='true'),
  AUTH_RATE_SECRET: z.string().min(32),
  TRUST_PROXY: z.string().default('').transform(v=>v.split(',').map(x=>x.trim()).filter(Boolean)),
  OPERATOR_NAME:z.string().max(160).default(''),
  SUPPORT_EMAIL:z.union([z.literal(''),z.string().email().max(254)]).default(''),
  CLAMAV_HOST:z.string().default(''),
  CLAMAV_PORT:z.coerce.number().int().min(1).max(65535).default(3310),
  RESEND_API_KEY:z.string().default(''),
  MAIL_FROM:z.string().default(''),
  REQUIRE_VERIFIED_EMAIL:z.enum(['true','false']).default('false').transform(v=>v==='true'),
  LOG_LEVEL: z.enum(['debug','info','warn','error','silent']).default('info'),
});
export function readConfig(env: NodeJS.ProcessEnv) {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    // Report field names only: schema diagnostics can contain credential values.
    throw new Error(`Invalid configuration fields: ${parsed.error.issues.map(i=>i.path.join('.')).join(', ')}`);
  }
  const origin=new URL(parsed.data.APP_ORIGIN);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(origin.hostname);
  if(origin.origin!==parsed.data.APP_ORIGIN || !['http:','https:'].includes(origin.protocol) || ((!loopback || parsed.data.COOKIE_SECURE) && origin.protocol!=='https:') || (!loopback && !parsed.data.COOKIE_SECURE))throw new Error('APP_ORIGIN/COOKIE_SECURE require HTTPS and secure cookies outside loopback');
  if(parsed.data.REQUIRE_VERIFIED_EMAIL&&(!parsed.data.RESEND_API_KEY||!parsed.data.MAIL_FROM))throw new Error('Verified-email policy requires configured mail delivery');
  if((!!parsed.data.RESEND_API_KEY)!=(!!parsed.data.MAIL_FROM)||/[\r\n]/.test(parsed.data.MAIL_FROM))throw new Error('Invalid account mail configuration');
  return parsed.data;
}
