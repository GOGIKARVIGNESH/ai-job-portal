# Pinned dependencies

Direct dependencies are exact in package manifests; transitive resolutions and integrity hashes are recorded in package-lock.json and services/ai-worker/uv.lock.

| Manifest | Kind | Package | Version |
|---|---|---|---|
| package.json | devDependencies | @eslint/js | 10.0.1 |
| package.json | devDependencies | eslint | 10.14.0 |
| package.json | devDependencies | typescript-eslint | 8.72.1 |
| package.json | devDependencies | typescript | 5.9.3 |
| package.json | devDependencies | vitest | 5.0.5 |
| package.json | devDependencies | tsx | 4.23.15 |
| package.json | devDependencies | @types/node | 24.10.1 |
| package.json | overrides | minimatch | 11.0.1 |
| apps/api/package.json | dependencies | @job-portal/contracts | 0.1.0 |
| apps/api/package.json | dependencies | express | 5.3.0 |
| apps/api/package.json | dependencies | pg | 8.23.1 |
| apps/api/package.json | dependencies | helmet | 8.3.0 |
| apps/api/package.json | dependencies | pino | 10.4.0 |
| apps/api/package.json | dependencies | zod | 4.6.7 |
| apps/api/package.json | devDependencies | @types/express | 5.0.6 |
| apps/api/package.json | devDependencies | @types/pg | 8.23.1 |
| apps/api/package.json | devDependencies | supertest | 7.3.1 |
| apps/api/package.json | devDependencies | @types/supertest | 7.2.1 |
| apps/web/package.json | dependencies | @job-portal/contracts | 0.1.0 |
| apps/web/package.json | dependencies | react | 19.3.1 |
| apps/web/package.json | dependencies | react-dom | 19.3.1 |
| apps/web/package.json | devDependencies | vite | 8.3.5 |
| apps/web/package.json | devDependencies | @vitejs/plugin-react | 6.1.2 |
| apps/web/package.json | devDependencies | @types/react | 19.3.0 |
| apps/web/package.json | devDependencies | @types/react-dom | 19.3.0 |
| packages/contracts/package.json | dependencies | zod | 4.6.7 |

Python: 3.12.14; uv: 0.13.4; psycopg and psycopg-binary: 3.2.10; pytest: 8.4.2; Ruff: 0.14.4; mypy: 1.18.2; Hatchling build backend: 1.27.0.

Node: 24.22.1; npm: 11.9.0.

Container release tags: node:24.22.1-bookworm-slim; python:3.12.14-slim-bookworm; pgvector/pgvector:0.8.1-pg17. These are configured tags, not executed/verified image versions or immutable digest pins.

Compatibility decision: TypeScript 7.0.2 was rejected by typescript-eslint peer constraints; TypeScript 5.9.3 is used and passed verification. minimatch 11.0.1 is pinned through an override to fix GHSA-g3hv-75wg-m249 in the development toolchain. Lint, type checking, tests and build passed after the override; npm audit subsequently reported zero advisories. This is not a guarantee against undisclosed vulnerabilities.

Prisma is deliberately selected with the database schema in M3, rather than installing the registry default prerelease discovered during M2. No ORM integration is claimed.


## Milestone 3 additions
Prisma CLI and client 6.19.3; argon2 0.45.1; Helmet 8.3.0. Root override deepmerge-ts 8.0.0 addresses GHSA-ggr8-5vv4-36mx in Prisma CLI configuration tooling. The regenerated lockfile pins the actual graph; npm audit reports zero findings. See the M3 verification report for the npm ls diagnostic and unexecuted migration boundary.


## Milestone 4 additions
Test-only packages: @testing-library/react 16.3.3 and jsdom 30.1.3, pinned in the web workspace. They exercise real React DOM forms with mocked API responses. No new production dependency, infrastructure service, AI library or datastore was added.
