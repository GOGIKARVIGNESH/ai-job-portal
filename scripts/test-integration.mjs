// Tests create and drop their OWN uniquely named database; never reset the app DB.
import {spawnSync} from 'node:child_process';
if(!process.env.MIGRATION_DATABASE_URL)throw new Error('MIGRATION_DATABASE_URL required for isolated test database creation');
const result=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','--config','vitest.integration.config.ts'],{stdio:'inherit',env:process.env});
process.exit(result.status??1);
