import { healthSchema } from '@job-portal/contracts';
export async function readHealth(kind:'live'|'ready', signal?:AbortSignal) {
  const res=await fetch(`/api/v1/health/${kind}`,{signal:signal ?? null});
  const body=healthSchema.parse(await res.json());
  if (!res.ok && res.status!==503) throw new Error('Health request failed');
  return body.data.status;
}
