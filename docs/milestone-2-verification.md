# Milestone 2 verification report

Date: 2026-11-01. Status: **foundation implemented; full milestone sign-off blocked by execution/deployment prerequisites**. No later-milestone domain features were implemented.

## Actually created

A local Git repository with npm workspaces, React/TypeScript/Vite web foundation, Express/TypeScript API, shared Zod health contract, PostgreSQL/pgvector readiness checks, Python worker foundation, exact direct dependency pins and transitive lockfiles, environment generator, multi-stage API Dockerfile, worker Dockerfile, local Compose stack, GitHub Actions workflow, tests, runbooks and the approved M1 document.

The worker is a process/dependency foundation only. It does not parse resumes, consume a task queue or run an embedding model. The page shows real service status and does not simulate job features. Prisma is deferred to M3 schema/migration work; no ORM setup has been falsely reported.

## Actual execution results

| Check / command | Result and meaning |
|---|---|
| node --version; npm --version; python3 --version; uv --version | 24.22.1; 11.9.0; 3.12.14; 0.13.4 |
| npm install | Passed after resolving the TypeScript/linter peer conflict; no force or legacy-peer-deps used |
| npm ci --no-audit --fetch-retries=0 --fetch-timeout=20000 | Passed: 270 packages installed from lockfile |
| npm run check | Passed: shared-contract build, ESLint with zero warnings, all three workspace type checks, seven Vitest tests, API/contracts compile and Vite production build |
| npm audit --json --fetch-timeout=10000 --fetch-retries=0 | Final exit 0; zero reported vulnerabilities after minimatch override |
| uv sync --frozen | Passed against uv.lock |
| UV_PROJECT_ENVIRONMENT=<fresh-path> uv sync --frozen --project services/ai-worker | Passed in a fresh virtual environment; 13 packages installed |
| uv run --frozen ruff check . | Passed in worker directory; also checked the worker from fresh environment |
| uv run --frozen mypy src | Passed strict checking of three worker source files |
| uv run --frozen pytest | Six tests passed; fresh-environment run also performed |
| uv build --project services/ai-worker | Source distribution and wheel built successfully |
| EXPECT_READY_STATUS=503 python3 scripts/check-runtime.py | Passed actual compiled-process checks: liveness 200, readiness 503, unknown API 404, root HTML 200, built JS/CSS returned, worker probe and graceful shutdown, API graceful shutdown |
| npm run test:db | Exit 1: no PostgreSQL service available. Real database/vector success NOT verified |
| worker --check-db and --check | Exit 1 / unavailable because PostgreSQL is absent. Healthy worker+DB integration NOT verified |
| Python YAML parsing of compose.yaml and CI workflow | Syntax parsed; not equivalent to Docker Compose schema/build verification |
| docker compose config --quiet | Could not execute: docker command not found |
| apt-get update | Failed on restricted container user/group operations; PostgreSQL could not be installed through system packages |
| Direct cross-command localhost smoke attempt | Connection refused due execution/network isolation; corrected by starting server and smoke client within the same process harness |
| GitHub Actions execution | Not run remotely: no GitHub remote connected |
| Staging deployment and HTTPS health | Not run: no host/account/budget provisioned |
| Browser visual/interaction checks | Not performed; web checked by compilation, health-client tests, HTTP and asset serving only |

The initial JavaScript test run found that malformed DATABASE_URL caused a URL-construction exception before sanitized validation. Fixed the refinement and reran the suite successfully. Initial dependency selection TypeScript 7.0.2 conflicted with typescript-eslint; pinned 5.9.3. Initial audit reported 11 moderate affected development-tool packages from a minimatch advisory; pinning minimatch 11.0.1 removed reported advisories, followed by a clean-install full verification pass. Host npm emits an inherited http-proxy configuration warning; this is not committed project configuration.

## Definition of done, criterion by criterion

| Criterion | Status |
|---|---|
| Actual repository/app/service structure | Verified locally |
| Pinned dependencies and reproducible Node/Python installation | Verified locally; exact release manifests and locks included |
| Frontend/API/worker compile or package | Verified locally |
| Lint, static types and foundation tests | Verified locally: seven JS + six Python tests |
| API liveness and unavailable-dependency behavior | Verified with live compiled process |
| Development environment / Compose setup | Files created, YAML syntax checked; Docker execution blocked |
| Successful PostgreSQL + pgvector connection from Node and Python | Not verified; blocked by unavailable database |
| Healthy complete Compose stack | Not verified; Docker absent |
| CI definition and remote run | Workflow created; remote execution unverified |
| Staging path documented | Completed in docs/staging.md |
| Staging health endpoint deployed and tested | Not completed; no staging host selected |
| Environment constraints recorded | Completed here |

**Not every M2 definition-of-done criterion is verified.** Do not treat M2 as fully signed off or advance silently past its missing database/container/staging evidence.

## Manual/environment actions still needed

On a machine with Docker Desktop/Engine and Compose v2, extract the source, install the pinned Node/Python toolchains, run the README setup and `docker compose up --build --wait --wait-timeout 180`, then `npm run test:db`, `npm run smoke`, and the worker health command. These are unexecuted verification steps, not guaranteed successful commands. Fix any image/build/runtime issue before closing M2. No real credentials are included; the local environment generator creates a new random password.

To run hosted CI, publish/connect this repository to the intended GitHub account and run the included workflow. To close staging, select a container host and spending limit, provide account access through the normal connection flow, and follow docs/staging.md. Do not paste secrets in chat. This source archive does not require cloud credentials to inspect or build.

## Next milestone

M3 will select/pin Prisma, create the relational schema and migrations, add least-privilege database roles, implement password hashing/session authentication/CSRF/role authorization, and run real PostgreSQL tests for unique constraints, sessions and access denial. M3 does not include profiles, job business workflows, parsing or semantic ranking. First resolve remaining M2 execution gates.


## User-verified Windows follow-up (2026-11-01)
The user reports successful Docker build/start, healthy API/database/worker, npm ci with zero reported vulnerabilities, test:db (pgvector 0.8.1 and cosine check), smoke (200 live/ready/root, 404 unknown route), and worker --check. Their versions: Node 24.22.2, npm 11.19.1, Compose v2.39.2-desktop.1. The conflicting Windows PostgreSQL 15 service was stopped. These are user-supplied results, not checks re-executed here. Local M2 gates are accepted complete; remote CI and staging remain pending.
