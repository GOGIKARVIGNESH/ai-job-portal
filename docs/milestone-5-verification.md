# Milestone 5 — Jobs and Search: implementation and verification

Build work: 2026-11-01; final source check and packaging: 2026-11-02 (Asia/Calcutta). Scope follows the unchanged M1 contracts and 12-milestone roadmap. **Updated status: M5 local verification is complete, as explicitly reported by the user on Windows.** All 60 PostgreSQL integration tests and local environment checks passed. Browser verification covered draft/publish/edit persistence, search/filters, details and closed-job exclusion. Pagination was integration-tested, not manually exercised with many browser-created jobs. Remote GitHub CI and staging remain pending. The remaining report preserves the historical M5 build-environment evidence and limitations.

## Prior milestone evidence

The user explicitly verified M4 on Windows: npm install with zero vulnerabilities; full check; Compose configuration/build/start; healthy database/API/worker; migration exit 0; idempotent reference seed; **44/44 PostgreSQL tests in 2 files**; pgvector 0.8.1 and cosine test; four standard smoke endpoints; worker health; persistent candidate profile/education and company create/edit (including Hyderabad → Bengaluru), plus continuing M3 authentication. These are accepted as **user-verified M4 results**, not tests performed in this M5 environment. Remote GitHub CI and staging remain pending.

## Implemented

- Recruiter draft creation, partial editing, publishing, closing, reopening and archival. No hard-delete endpoint. Archived jobs are terminal and read-only.
- Job descriptions, role category, city/country, work mode, job type, experience policy/ranges, optional education requirements and optional complete salary tuples.
- Required and preferred canonical skill associations, with no duplicates and at most 30 combined; publication requires at least one required skill.
- Company derived from the authenticated recruiter; no client ownership fields. Nonowned writes return 404. Candidate writes return 403. Draft/archive details are owner-only; open and labeled closed details are public.
- Transactional writes, skill existence checks, rollback on invalid catalog IDs, optimistic version checks, and dedicated status transitions. Concurrent writes with the same version are designed to permit one winner and reject stale writes with 409; actual PostgreSQL race verification is pending.
- Parameterized SQL discovery restricted to open jobs; weighted full-text title/description/company search plus canonical-skill/alias lookup without assuming punctuation survives full-text tokenization. Selected skill IDs are AND filters across required/preferred associations.
- Case-insensitive exact city/country filters, mode/type, minimum/maximum experience bounds, and salary filtering in the same currency and period. Salary filtering compares the requested minimum with the listing's disclosed maximum; no conversion. Unfiltered results include undisclosed salaries.
- `newest` (default) and `oldest` sort allowlist. Cursor pagination defaults to 20, max 50, with timestamp/UUID tie-breakers. HMAC cursors bind filters, sort, page size and owner. Timestamp anchors preserve PostgreSQL microseconds. No snapshot is promised across separate page requests while data changes; the IDs and projections within one page share a repeatable-read transaction.
- Public job search/detail and recruiter management integrated with existing auth/company/profile editors. Loading/empty/error states, field errors, saved versions, unsaved-change guards and conflict comparison are included. Shareable `/jobs/<id>` links reload persisted details. Status changes require saved edits.

No Applications/bookmarks, resume pipeline, matching, recommendations, production hardening project or handover milestone was implemented prematurely. No later-milestone dependency was introduced.

## API surface

| Method | Endpoint | Behavior |
|---|---|---|
| GET | `/api/v1/jobs` | Public open-job SQL search, filters and cursor list |
| POST | `/api/v1/jobs` | Recruiter creates draft for owned company |
| GET | `/api/v1/jobs/:id` | Visible detail with company and both skill groups |
| PATCH | `/api/v1/jobs/:id` | Owner edits supplied fields using expectedVersion |
| PATCH | `/api/v1/jobs/:id/status` | Owner changes state with version/publication checks |
| GET | `/api/v1/recruiter/jobs` | Authenticated owner's status-filtered cursor list |
| GET | `/api/v1/health/ready` | Also checks presence of M5 search-document column |

Job lists use the contract's top-level `{data, pageInfo:{nextCursor,hasMore}}` envelope. `skillIds` is a comma-separated list of UUIDs. Query values, write keys, UUIDs, lengths, ranges, complete salary tuples, duplicate skills and publication fields are validated. Existing origin/CSRF/session/cookie controls and 256 KiB JSON limit apply to job writes. Read responses are no-store. SQL values are parameterized and sorts are fixed SQL fragments. React escapes user text.

Frontend source: `apps/web/src/jobs/JobSearch.tsx`, `JobDetail.tsx`, `JobEditor.tsx`, `RecruiterJobs.tsx`, `api.ts`; integrated through `main.tsx` and `AuthPanel.tsx`. Existing `SkillPicker` gained a configurable selection cap for the 30-skill job limit while retaining the 50-skill profile limit. Existing profile/company workflows and their tests remain present.

## Database and migration

Exactly one new migration: **`202611010004_jobs_search`**.

- Adds a derived `search_document` tsvector column with a safe empty default and backfills existing jobs.
- Adds title/description/company search-refresh triggers, including refresh after a company rename; prevents changing a job's company.
- Adds partial open-job GIN index `jobs_search_document_idx` and case-insensitive location/order index `jobs_open_location_idx`. Existing `jobs_open_published_idx`, company/date/ID and skill FK indexes remain.
- Adds `jobs_write_bounds` as NOT VALID to preserve preexisting rows; it enforces bounds on subsequent inserts/updates. No destructive schema changes, user/account creation, resets or volume deletion.
- Prisma schema records the unsupported tsvector. `scripts/migrate.mjs` grants API SELECT/INSERT/UPDATE on jobs and SELECT/INSERT/DELETE on job_skills. API cannot hard-delete jobs, create catalog skills, create tables or read migration history. Worker grants remain unchanged.

All three previous migration SQL files were compared byte-for-byte against M4 commit `fd47952`: unchanged. Migration SQL and index effects have **not executed here**. Real query plans, index usage under load and performance targets remain unmeasured; index existence/immutability and search-refresh checks are in the pending PostgreSQL suite.

## Automated coverage

- **37 new contract/HTTP tests**: normalization, draft fields, PATCH omission preservation, publication validation, range/salary/skill/query validation, state transitions, public envelope, identity derivation, anonymous/candidate denials, ownership injection, origin/CSRF, JSON/media/body size, IDs/status and recruiter-list authorization. Persistence is mocked at this layer.
- **10 new React DOM tests**: draft create/edit, saved versions, unsaved guard, publication, salary validation, conflict preservation/reload, duplicate skill groups, search filters, pagination, fresh closed detail, shared URLs and escaped descriptions. APIs are mocked; this is not browser-to-PostgreSQL verification.
- **16 new PostgreSQL integration tests**: additive M4 upgrade preserving records/session/hash/draft; company prerequisite; persistence/partial edits; draft/archive privacy; cross-account denial; state lifecycle; closed exclusion; catalog rollback/publication invariants; concurrent writes; full-text/canonical/alias search and injection input; refresh on company/job edit; combined SQL filters; salary unknown handling; timestamp-tied pagination and cursor tampering; owner/status pagination; indexes, immutable job company and restricted DELETE.
- Existing **76 JavaScript** tests and **44 PostgreSQL** tests retained for M3/M4 regression coverage. Python foundation still has 6 tests.

## Checks actually executed in this environment

| Check | Actual result |
|---|---|
| Clean `npm ci` | PASS; 360 packages installed |
| `npm run check` | PASS; Prisma client generation, ESLint with zero allowed warnings, all workspace type checks, **123/123 tests across 8 files**, contracts/API/web production builds |
| `npm audit --json` | PASS; 0 total vulnerabilities (all severity counts zero) |
| `npx prisma validate --schema apps/api/prisma/schema.prisma` | PASS; schema valid |
| Worker `uv run ruff check .` | PASS; all checks passed |
| Worker `uv run mypy src` | PASS; no issues in 3 source files |
| Worker `uv run pytest` | PASS; **6/6**, 0.11 seconds |
| `EXPECT_READY_STATUS=503 python3 scripts/check-runtime.py` | PASS for deliberate DB outage: live 200, ready **503**, unknown API 404, root 200; built JS/CSS served; worker/API startup and shutdown checks pass |
| Compose and CI YAML parsing | PASS syntax parsing only; not Docker validation or remote CI |
| Prior migration comparison | PASS; all 3 unchanged byte-for-byte |
| `npm run test:integration` | **FAILED setup:** ECONNREFUSED 127.0.0.1:5432; **3 failed suites, 60 skipped tests**, no PostgreSQL test passed here |
| `npm run test:db` | **FAILED:** database/vector check could not connect; no pgvector behavior verified here |
| Docker Compose config/build/start and migration container | **Not executed:** Docker executable unavailable |
| Standard live-database smoke (`ready=200`) | **Not executed:** live PostgreSQL unavailable; outage smoke is not a substitute |
| Real browser against M5 PostgreSQL | **Not executed; pending user verification** |
| Remote GitHub CI | **Pending; not connected/executed** |
| Staging deployment | **Pending; not connected/executed** |

During development, a new test exposed Zod partial-schema defaults populating omitted PATCH fields. Fixed by removing field defaults from PATCH schemas; regression now passes. A test-only TypeScript option error was fixed. No failing source-level checks remain. The unresolved limitation is unavailable Docker/PostgreSQL/live-browser verification; do not interpret packaged integration tests as passing evidence. npm emitted an environment `http-proxy` config warning; commands completed successfully.

## Definition of done

| M5 criterion | Source implementation | Verification status |
|---|---|---|
| Draft creation/persistence | Complete | Contract/UI tests pass; real DB pending |
| Publishing/closing/requirements | Complete | Validation/UI tests pass; real lifecycle pending |
| Ownership/authorization | Complete | HTTP role/CSRF boundary tests pass; real cross-account checks pending |
| Search/filter/index behavior | Complete | Query validation/UI tests pass; SQL/index execution pending |
| Contract pagination/closed exclusion | Complete | UI/query tests pass; real tied-page/exclusion tests pending |
| M3/M4 preservation and safe upgrade | Additive migration and regressions included | Existing non-DB tests pass; M4→M5 DB/browser regression pending |

**Not every M5 definition-of-done criterion is yet satisfied by executed evidence.** Complete the Windows upgrade/checklist in `docs/milestone-5-upgrade.md`. M4 remains accepted as user-verified; M5 needs its own results.

M6, when explicitly authorized, implements **Applications and bookmarks**: application submission with immutable snapshots, duplicate/race handling, ownership, status/history and saved-job workflows. The approved roadmap allows controlled resume selection fixtures until M7 provides the real upload/extraction pipeline. M6 has not started.
