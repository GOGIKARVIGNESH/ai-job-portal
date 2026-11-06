import { z } from 'zod';
export const healthSchema = z.object({ data: z.object({
  service: z.literal('api'), status: z.enum(['ok', 'unavailable']),
}) });
export type HealthResponse = z.infer<typeof healthSchema>;
export * from './profiles.js';

export * from "./jobs.js";

export * from "./applications.js";

export * from './resumes.js';

export * from './matching.js';
