# Milestone 3 — implementation and verification

Date: 2026-11-01. Status: **source implemented; real PostgreSQL and updated Docker verification pending. Do not advance to M4 as though these gates passed.**

## Implemented

- Prisma 6.19.3 schema/client integration with 25 tables and two ordered migrations.
- Initial migration: users, sessions, auth tokens/rate limits, candidate sections, recruiter/company, canonical skills/aliases, jobs/requirements, resumes/extractions, applications/status history/saved jobs, three vector tables, durable processing-task schema.
- Integrity migration: normalized unique emails, immutable roles, profile/company role guards, experience/salary/date/file constraints, composite resume ownership FK, duplicate-application protection, immutable submitted snapshots and append-only status history. This creates later features' data structures, not their product functionality.
- Argon2id password hashing (19 MiB, 2 iterations, parallelism 1), normalized registration, strict validation and generic login failures.
- PostgreSQL-backed sessions: random 256-bit cookie tokens, only SHA-256 token hashes stored, separate session-bound CSRF token, login rotation, logout revocation, 2-hour idle / 7-day absolute expiry, suspended-account rejection.
- Exact Origin plus CSRF checks on authentication writes; JSON-only inputs, body limits, Helmet headers, no-store auth responses, safe error envelopes and redacted logs.
- Database-backed atomic IP/account-IP throttling, plus maintenance command for expired session/limit cleanup.
- Auth/role middleware and scoped company/job/application/resume lookups. Future routes must call these helpers; no job/profile CRUD endpoints are exposed yet.
- React registration/sign-in/sign-out forms, session restoration, loading/errors, CSRF-aware client. Browser credentials are not stored in localStorage.
- Separate migration-owner, API and worker credentials; migration job before application startup; seed, environment upgrade, cleanup, CI and Windows instructions.

## Important decisions

Registration returns a public user and leaves the caller anonymous; sign-in is a separate step, matching M1. Recruiters can only resolve submitted resumes for their own jobs. New users do not receive fabricated profiles or demo jobs. Seed data contains seven canonical skills and aliases; no passwords or user accounts.

The API role currently has auth-table CRUD plus SELECT on ownership-scoped domain tables. The worker can check PostgreSQL's extension catalog but cannot read application account tables. Future modules add only the grants they require. Owner credentials belong only to migrations/seed/testing.

For local Docker, HTTP cookies are permitted on loopback even when serving the production build. Deployment outside loopback requires HTTPS and secure cookies. Trust-proxy values must be configured explicitly for the actual ingress, not enabled globally.

Argon2id parameters follow the [OWASP baseline](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Timing measurements from a shared build container would not establish production capacity; production calibration/load testing remains M11 work.

## Executed evidence

Final clean installation and `npm run check` passed. Prisma schema validation also passed. The real-database suite is deliberately separate from `npm test`; a passing boundary suite is not proof that migrations or PostgreSQL authorization work.

| Check | Result |
|---|---|
| TypeScript build and lint | Passed again after clean installation and patched dependency reconciliation |
| API source and both test suites type-check | Passed |
| HTTP/auth/client tests | 28 passed (17 auth, 4 browser client, 7 existing tests) |
| Python Ruff / strict mypy / pytest | Passed; 6 tests |
| Compiled HTTP/assets/process smoke | Passed: live 200, ready 503 with DB absent, unknown API 404, root/assets 200; API and worker graceful shutdown |
| Environment upgrade checks | Fresh generation, M2 password preservation, restricted URL conversion and repeat-run idempotence passed |
| Compose and CI parsing | YAML syntax passed; Docker execution not available |
| Real PostgreSQL integration attempt | Failed at setup: ECONNREFUSED 127.0.0.1:5432. All 24 tests skipped; zero DB success claims |

The test harness creates a unique `jp_test_*` database and covers fresh/repeated migrations, test-only reset, seed idempotence, constraints, concurrent registration/login, durable sessions, expiry/logout, CSRF, roles, ownership and restricted-role privileges. It drops only its own database in cleanup. It is included and type-checked, but these database tests have NOT passed here.

Attempts to obtain PostgreSQL locally encountered package installation restrictions; the available UID mapping also exposes only root, which PostgreSQL refuses to run as. Docker is absent. No user-machine or hosted database connection is available in this workspace.

## Remaining gates / manual verification

Follow the root README's M2 upgrade steps. Preserve `.env` and the Docker volume. After Compose starts, run the real integration suite, seed, connection/vector checks and smoke checks. Confirm the migrate container exited 0, API/database/worker are healthy, and manually exercise registration, login, reload and logout for both roles at http://localhost:3000.

| M3 definition of done | Current status |
|---|---|
| Schema/migrations and runtime source created | Implemented |
| Fresh migration, repeat deployment and reset verified on PostgreSQL | Pending |
| Real DB authentication/session tests pass | Pending |
| Real DB ownership/integrity/privilege tests pass | Pending |
| Prior local M2 gates accepted | User-verified Windows results recorded separately |
| Updated Docker stack / browser-to-DB authentication | Pending |
| Remote GitHub CI / staging / production HTTPS | Pending, unchanged |

Email verification, password recovery and unrestricted public registration hardening remain M11 gates. No email delivery is simulated. No production deployment, resume processing, matching quality or job workflow is claimed.

## Next milestone

M4: candidate profile sections, skills/preferences, recruiter/company ownership, profile/company API endpoints and UI, corresponding runtime grants, and cross-account integration tests. Start only after closing the M3 database/integration gates.

## Final dependency and packaging checks

- `npm ci`: passed after regenerating the lockfile with pinned overrides.
- `npm audit`: zero reported vulnerabilities. The initial audit reported three high findings through Prisma tooling's deepmerge-ts dependency; the source now overrides it to 8.0.0.
- `npm run check`: passed with 28 tests, source/test type checks, lint and production builds after that change.
- Prisma 6.19.3 client generation and schema validation: passed.
- `npm ls deepmerge-ts` reports the patched 8.0.0 against Prisma config's original exact 7.1.5 request as invalid under npm 11.9.0; this is an intentional root override. The CLI generation/validation checks pass; actual migration execution remains pending with the other PostgreSQL gates.
- Five synthetic Argon2id hash samples were 58, 48, 43, 31 and 30 ms (median 43 ms) in this shared environment; verification succeeded. These are local observations, not production throughput claims.
- Browser visual interaction and cookie behavior over real deployed HTTPS have not been executed.

New pinned packages: Prisma/@prisma/client 6.19.3, argon2 0.45.1, Helmet 8.3.0; deepmerge-ts override 8.0.0. Existing React/Express/TypeScript/Python versions remain in the manifests and dependency inventory.

## User-verified Windows completion (2026-11-01)

The user explicitly reports successful local M3 setup preserving credentials, npm ci (309 installed / 313 audited / zero vulnerabilities), npm run check, Docker build/start, migration exit 0, idempotent reference-skill seed, all 24/24 PostgreSQL integration tests, live pgvector 0.8.1/cosine and smoke checks, and healthy API/database/worker services. They also verified Candidate registration, correct identity/role, sign-in, authenticated refresh, sign-out, signed-out refresh and subsequent sign-in in the real browser against Docker/PostgreSQL.

These are **user-verified results**, not tests re-executed by this workspace. They close M3's previously pending local database and browser-authentication gates. Remote GitHub CI and staging remain pending. M4 has its own independent verification status.
