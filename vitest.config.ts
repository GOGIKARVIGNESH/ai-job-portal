import { defineConfig } from 'vitest/config';
export default defineConfig({test:{include:['apps/**/tests/**/*.test.{ts,tsx}','packages/**/tests/**/*.test.ts'],exclude:['**/*.integration.test.ts','**/node_modules/**'],environment:'node'}});
