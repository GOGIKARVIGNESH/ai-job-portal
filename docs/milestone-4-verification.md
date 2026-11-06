# Milestone 4 — profiles and companies

Date: 2026-11-01. Scope: the originally approved 12-milestone roadmap, M4 only.

**Updated status: local M4 implementation and normal local verification gates are complete, based on the user's explicit Windows report.** The user verified npm/Compose checks, healthy services, migration exit 0, seed, 44/44 PostgreSQL tests, pgvector/cosine, smoke, worker health and persistent profile/company browser flows. M3 authentication still works. Remote GitHub CI and staging remain pending. The execution table below preserves the historical results from the M4 build environment; its pending local checks have since been completed by the user.

## Implemented behavior

| Area | Implementation |
|---|---|
| Candidate profile | Display name, summary, target role, city/country; education, employment/internships, projects and certifications; add/remove repeated sections; stable section order |
| Candidate skills | Bounded public canonical-skill catalog; alias-aware lookup, cursor pagination; up to 50 distinct existing skill IDs; selected skill chips; manual declaration/confirmation stored |
| Preferences | Nullable work mode, distinct job types, up to 10 role-category preferences; explicit unspecified values |
| Recruiter/company | Create one owned company; edit its name, description, HTTP(S) website and location; persist recruiter-profile association; public company projection |
| Ownership | Candidate key and company owner derived from authenticated session; foreign IDs and owner fields rejected; no arbitrary profile/other-company update routes; immutable company owner in SQL |
| Consistency | Atomic profile replacement, display-name update and skill save; compare-and-increment versions; stale writes return 409; transactional rollback on invalid skills |
| UI | Role-specific editors integrated with existing login/logout; loading, retry, validation errors, save messages, dirty-form protection and conflict comparison; explicit discard/load action |

Normalized profile sections remain in separate tables and skills reference the canonical catalog. No arbitrary skill-creation endpoint was added. The initial seven-skill reference seed remains unchanged. There are no calculated experience scores, no recommendation labels and no premature matching logic: overlapping/unknown dates are stored as entered, without inventing or double-counting an experience total. Future matching owns interval aggregation under the approved roadmap.

## API contracts implemented

All routes use `/api/v1` and standard `{data: ...}` or error envelopes.

| Endpoint | Access and behavior |
|---|---|
| `GET /skills?q=&cursor=&limit=` | Public; canonical skill/alias search, limit 1–50, cursor pagination; no writes |
| `GET /candidates/me` | Candidate only; full editable profile; unsaved existing accounts receive version 0 without a GET-side mutation |
| `PUT /candidates/me` | Candidate only; complete bounded sections and skill IDs plus expectedVersion; first save creates version 1, subsequent saves increment; 409 on stale version |
| `GET /companies/me` | Recruiter only; owned company or 404 |
| `POST /companies` | Recruiter only; creates one company and recruiter-profile association; 409 if one exists |
| `PATCH /companies/me` | Recruiter owner only; expectedVersion and at least one editable field; 409 on stale version |
| `GET /companies/:id` | Public allowlisted fields only: id, name, description, website, city, country |

Existing authentication routes remain unchanged. Auth middleware now retains the loaded session in request-local state so the new protected writes use the same session-bound CSRF checks. The runtime readiness probe also checks that the M4 position column exists.

## Validation and security

- Shared strict Zod contracts validate API input and UI forms; reject unknown top-level/nested fields, injected owner/user IDs and foreign child IDs.
- Trim strings, enforce field limits: display name 100, summary 3000, descriptions 5000, role title 160, company name 200, URLs 2048; bounded repeated sections (20 each) and skills (50).
- Validate real calendar dates, 1900–2100 bounds, end >= start and ongoing/end-date consistency. Unknown dates remain null.
- Reject duplicate section entries, skill IDs, job types and role categories (case-insensitive role preference comparisons).
- Accept only HTTP/HTTPS URLs, disallow embedded URL credentials; plain React text rendering escapes markup.
- Every private request requires an active authenticated session and the correct role. Every new write requires exact Origin, CSRF and JSON content type; retain 256 KiB request limit.
- Public company response excludes owner ID, email, version and all internal account fields.
- Prisma parameterized queries; scopes include authenticated candidate/owner. Database-backed session behavior, password hashing, auth throttling and logging protections from M3 remain in place.

## Migration and upgrade integrity

- One **new** migration: `202611010003_profiles_companies`.
- Adds `position` with default 0 and nonnegative checks to four existing section tables, plus ordered lookup indexes.
- Adds profile preference/summary and company name/description checks as `NOT VALID`: preexisting rows are preserved, while new/updated rows must satisfy them.
- Adds company-owner immutability trigger.
- No existing tables, account data, sessions, profile rows or skills are dropped/reset. No new application tables are needed.
- The two M3 migration files were byte-compared against commit `aaca227` and are unchanged.
- Migration provisioning grants the API only the new profile/company operations and read-only catalog access. The worker's grants are unchanged; it still cannot read account data.
- `.env` generation/update behavior and Compose project/volume configuration are unchanged. Normal upgrade never calls reset or removes volumes.

See [exact Windows upgrade instructions](milestone-4-upgrade.md).

## Source components

- `packages/contracts/src/profiles.ts`: editable/read contracts and shared types.
- `apps/api/src/profiles/`: routes, store interface, transactional Prisma adapter.
- `apps/api/prisma/`: additive schema/migration.
- `apps/web/src/profiles/`: ProfileEditor, CompanyEditor, SkillPicker, field/collection/date/conflict components.
- `apps/web/src/workspace-api.ts`: schema-checked profile/company/catalog requests using the existing CSRF/session client.
- `apps/api/tests/profiles.test.ts`: 32 HTTP boundary tests with a clearly labeled test store.
- `apps/api/tests/profiles.integration.test.ts`: 20 new real-PostgreSQL tests, including M3→M4 data-preservation upgrade, transaction rollback, concurrency and ownership.
- `apps/web/tests/profile-editors.test.tsx`: 16 React DOM interaction tests with mocked API responses.

## Executed results

| Command/check | Actual result |
|---|---|
| `npm run check` | Passed: client generation, lint, API/web/contracts type checks (including test sources), **76 tests in 6 files**, and production builds |
| M3 test regression coverage | Existing 28 JavaScript tests remain passing within the 76 total |
| New boundary tests | **32 passed** |
| New React interaction tests | **16 passed** using jsdom and React Testing Library; mocked API, not live PostgreSQL |
| Real integration attempt | **Failed at database connection setup**: `ECONNREFUSED 127.0.0.1:5432`; both suites failed setup and all **44 tests skipped**; none counted as passed here |
| M3 migration checksum/content comparison | Passed: both prior migrations unchanged |
| Compose and CI YAML syntax | Parsed successfully; not Docker execution |

Final clean-install, audit, schema, worker and process-smoke results are recorded below.

The React tests initially found that a field hint was included in its accessible label. The component now uses an explicit input label and separately associated description; the suite passes after the fix. Type checks also caught optional-patch handling and literal-type issues, which were fixed before the passing check.

## Local/manual verification still required

Run the exact upgrade commands and checklist in `milestone-4-upgrade.md`. Verify the additive migration, all 44 PostgreSQL tests, healthy Docker services, persistent candidate/company data across browser reload and sign-out/in, two-account ownership isolation and two-tab conflicts. Browser layout/responsiveness also needs visual confirmation on the user's machine; jsdom is not a visual browser test.

The current workspace has no running PostgreSQL or Docker engine. It cannot execute the real database upgrade or prove that persisted data survives a browser reload against that database. The user's M3 evidence remains accepted; it does not automatically validate the newly written M4 behavior.

| M4 definition of done | Current evidence |
|---|---|
| Cross-account edits denied | Boundary tests pass; real-PostgreSQL checks authored, pending local execution |
| Profile/company data survives reload | Read/save and React behavior tested with test adapters; real browser/database persistence pending |
| Candidate/recruiter functionality works against PostgreSQL | Implemented with Prisma; live execution pending |
| Correct role/ownership authorization | Boundary tests pass; SQL ownership/grant tests pending |
| Existing M3 auth/session/security remains working | Existing non-DB suite passes; M3 user-verified baseline recorded; rerun combined real suite locally |

**Not every M4 definition-of-done criterion has been verified.** There is no claim of completed remote CI, staging, production deployment or live M4 database verification.

## Next milestone (not started)

M5 remains **Jobs and search**: publish/edit/close jobs, structured requirements, search/filtering, stable pagination, database queries/indexes, role/ownership checks, and job/search API and UI tests. No M5 product endpoints or features were introduced. The only later-feature records used are isolated test fixtures to prove that profile edits preserve already submitted snapshots; those fixtures are not application functionality.

## Final checks after clean installation

| Check | Exact observed result |
|---|---|
| `npm ci` | Passed; 360 packages installed |
| `npm run check` after clean install | Passed; **6 files / 76 tests**, lint, API/web/contracts type checks and production builds |
| `npm audit` | **0 reported vulnerabilities** |
| Prisma `validate --schema apps/api/prisma/schema.prisma` with local environment loaded | Schema valid |
| Worker Ruff | All checks passed |
| Worker mypy | No issues in 3 source files |
| Worker pytest | **6 tests passed** |
| Compiled runtime smoke (intentional DB absence) | Live 200; ready 503; unknown API 404; root 200; compiled JS/CSS served; API and worker shutdown passed |
| Migration-history comparison | Both M3 SQL migrations unchanged from `aaca227` |
| `git diff --check` | Passed |

The readiness 503 is the verified dependency-failure path, not a successful database connection. No remaining lint/type/build/test-store/React-test failures were observed after fixes. Live migration, PostgreSQL transaction/ownership behavior, Docker build/start, actual browser-to-database persistence, remote CI and staging are still the explicit verification limitations.
