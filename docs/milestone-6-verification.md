> **Correction notice:** the original release failed the user’s PostgreSQL run (71 passed, 18 failed). Read `docs/milestone-6-correction.md` for the repaired implementation and current verification. The report below is the original release record.

# Milestone 6 — Applications and Bookmarks

Date: 2026-11-02 (Asia/Calcutta). The original M1 contracts and 12-milestone boundaries remain authoritative. **M6 implementation is complete for local verification; its real-database/browser definition of done is not yet verified here.**

## Accepted M5 evidence

M5 is locally complete based on the user's explicit Windows report: existing `.env`, PostgreSQL volume/accounts/profile/company/jobs preserved; setup/install/check/Compose/migration/seed passed; **60/60 PostgreSQL integration tests in 3 files passed**; pgvector 0.8.1/cosine, four standard smoke checks and worker check passed; services healthy and migration exit 0. User browser verification covered draft save/reload, publication, title/mode/type/React/combined search, job detail, published-job edit/reload and closed-job exclusion. Pagination was verified by the database suite, **not manually with many browser-created jobs**. The Windows PostgreSQL service collision on port 5432 was resolved by stopping that separate service. Remote GitHub CI and staging remain pending.

## Implemented scope

| Area | Implementation |
|---|---|
| Bookmarks | Candidate-only save/remove/list; composite uniqueness; idempotent repeated writes; owned cursor lists; closed/archived saved jobs retain current status and can be removed |
| Applying | Candidate selects an owned, nondeleted ready resume; saved name/target role/confirmed skill eligibility; open-job validation; no qualification-based blocking; duplicate prevention, including after withdrawal |
| Snapshots | Server-generated schema-versioned profile, confirmed skill evidence, contact email and job/company/requirements snapshots stored at submission; later profile/company/job edits do not rewrite them |
| Candidate history | Owned application lists/details, saved snapshots, resume metadata, status timeline and withdrawal from nonterminal states |
| Recruiter review | Applicant list only for owned jobs, status/submitted-skill/date filters, paginated summaries, permitted application detail/contact, valid state updates and history |
| Concurrency | Job row locked for apply, coordinating with existing job close UPDATE; profile locked during snapshot capture; selected resume locked during eligibility check; version-checked status update and history insert in one transaction |
| Security | Existing session/role/CSRF/origin controls, strict JSON validation/body limits, parameterized SQL, owner scoping, no-store private responses and safe DTO projections; no object-storage keys/passwords/private notes exposed |
| UI | Review/confirm submission, fixture disclosure, bookmarks/application workspace, recruiter applicant panel, loading/empty/error/retry states, status history, valid actions and stale-update reload |

Bookmarked jobs do not bypass application eligibility. Only new open-job bookmarks are accepted; an existing saved closed job remains saved. Draft/archive public detail visibility remains the M5 contract. Saved archive summaries disclose only title/company/state/time, not private job details. Existing applications remain visible to their parties after closure/archival.

The role-specific transition table is unchanged: recruiter Submitted→Reviewing→Shortlisted→Interviewing→Offered→Hired, with Rejected available at each nonterminal step; candidate Withdrawn from each nonterminal step. Hired/Rejected/Withdrawn are terminal. The first event is null→Submitted; later events record actor, time, sequence and previous/new state. No private recruiter notes are introduced.

## Permitted fixture boundary

M1 explicitly permits a controlled ready-resume fixture for M6. Added `npm run m6:resume-fixture -- candidate@example.com`, an explicit local-development-only command using owner credentials. It requires an existing candidate with a saved profile, creates no accounts, and upserts one clearly labeled metadata-only fixture per candidate. It is never invoked by startup or normal skill seeding. There is no actual file, upload, parsing, extraction/review, download, durable task, embedding, ranking or recommendation implementation.

The minimal `GET /resumes` metadata selector is needed for the contract's `resumeId` submission. Responses contain only owned nondeleted metadata; they do not return object keys. Application detail includes the selected resume's safe metadata. Actual resume processing remains M7.

## API endpoints

| Method | Route (prefix `/api/v1`) | Authorization/result |
|---|---|---|
| PUT | `/saved-jobs/:jobId` | Candidate, empty JSON; 204, idempotent save |
| DELETE | `/saved-jobs/:jobId` | Candidate, empty JSON; 204, idempotent owned removal |
| GET | `/saved-jobs` | Candidate owned cursor list with current job status |
| POST | `/jobs/:id/applications` | Candidate `{resumeId}`; 201 snapshot application |
| GET | `/applications/me` | Candidate status-filtered cursor summaries |
| GET | `/applications/:id` | Candidate owner or job-owning recruiter; snapshots/history/resume metadata |
| PATCH | `/applications/:id/status` | Authorized party; `{expectedVersion,status}`; transactional status/history |
| GET | `/jobs/:id/applications` | Owning recruiter; status, comma-separated skillIds, newest/oldest, cursor, limit |
| GET | `/resumes` | Candidate owned nondeleted resume metadata for selection only |
| GET | `/health/ready` | Also verifies M6 history sequence column |

List envelope is `{data, pageInfo:{nextCursor,hasMore}}`, default 20/max 50. Signed cursors bind kind/account/job/filters/sort/page size, with timestamp/UUID tie-breakers and PostgreSQL timestamp precision. Within-page projections use repeatable-read; no cross-page ranking snapshot is promised. Skill filters inspect the **submitted** confirmed-skill IDs, not mutable current profiles. No matching endpoints were added.

Frontend modules are under `apps/web/src/applications`: `JobActions`, `CandidateApplications`, `RecruiterApplicants`, `ApplicationDetail`, and API client. They integrate with the existing public job detail and authenticated candidate/recruiter workspace. No earlier feature was intentionally removed.

## Database upgrade

Exactly one new migration: **`202611020005_applications_bookmarks`**.

The application/bookmark/history tables, candidate/job uniqueness, foreign keys and snapshot/history immutability guards already existed from M3. M6 reuses them rather than recreating data.

- Adds history `sequence`, backfilled deterministically by application/time/ID, then positive and unique-per-application constraints. The append-only trigger is temporarily disabled **inside the migration transaction** solely for this backfill and re-enabled before commit. Existing history payloads are retained.
- Adds `saved_jobs_candidate_created_job_idx` for owned bookmark pagination.
- Adds an application status/version transition trigger. It rejects invalid transitions or a status change without exactly one version increment. Actor authorization remains in the server; no frontend-only enforcement.
- Runtime grants add saved-job SELECT/INSERT/DELETE, application INSERT/UPDATE, and history SELECT/INSERT. Existing SELECT grants are reused. API cannot hard-delete applications, mutate/delete history, create resumes/catalog entries, or perform DDL. Worker privileges remain unchanged.
- No destructive migration/reset, new accounts, volume recreation or change to previous migrations.

All four M1–M5 migration SQL files were compared byte-for-byte with M5 commit `de93f8b`: **unchanged**. Migration execution, backfill and constraints remain pending real PostgreSQL verification here; the upgrade integration case includes preexisting user/session/profile/company/job/application/history data.

## Tests added

- **31 contract/HTTP tests**: actor-specific transitions and terminals, invalid/forged submissions/statuses, pagination/filter bounds, authentication, role separation, session-derived identity, origin/CSRF, IDs, JSON/media/size checks, no-store/envelope and expected-version forwarding. Persistence is mocked.
- **12 React DOM tests**: bookmark writes, explicit application review, fixture/empty-resume disclosure, closed-job controls, duplicate errors, snapshot/history rendering, candidate/recruiter transitions, stale reload, saved closed jobs/removal, cursor reset and recruiter retry. APIs are mocked; these are not live browser/database tests.
- **29 PostgreSQL tests**: M5 additive upgrade, bookmark concurrency/idempotency/isolation/closed behavior, application persistence, duplicate and apply-close races, eligibility, ready/owned/deleted resumes, candidate/recruiter ownership, auth/CSRF, full lifecycle/invalid/stale/competing transitions, snapshot preservation, immutable history/FK constraints, submitted-skill filters, cursor pagination/binding, fixture idempotency and restricted grants.
- Existing **123 JavaScript**, **60 PostgreSQL** and **6 Python** tests retained for M3–M5 regression coverage.

## Executed checks

| Check | Actual result |
|---|---|
| `python3 scripts/setup-env.py` | PASS; existing `.env` verified unchanged byte-for-byte |
| `npm ci` | PASS; clean install added 360 packages in 32 seconds |
| `npm run check` | PASS after clean install: Prisma generation, lint, all workspace type checks, **166/166 tests in 10 files**, contracts/API/web production builds |
| `npm audit --json` | PASS; all vulnerability counts zero |
| Prisma schema validation | PASS |
| Worker Ruff | PASS |
| Worker mypy | PASS; no issues in 3 source files |
| Worker pytest | PASS; **6/6**, 0.09 seconds |
| Prior migrations | PASS; 4 unchanged byte-for-byte |
| Compose/CI YAML parsing | PASS syntax only; not execution |
| `npm run test:integration` | **Setup failed**, ECONNREFUSED 127.0.0.1:5432; **4 failed suites, 89 skipped tests**; no PostgreSQL tests passed here |
| `npm run test:db` | FAILED; database/vector connection unavailable |
| Deliberate-outage compiled smoke | PASS: live 200, ready **503**, unknown API 404, root 200; JS/CSS served; worker/API startup/shutdown |
| Docker Compose/migration/live DB smoke | Not executed: Docker/PostgreSQL unavailable |
| Actual M6 browser against PostgreSQL | Pending local verification |
| Remote GitHub CI | **Pending, not connected/executed** |
| Staging deployment | **Pending, not connected/executed** |

Development fixes: removed an unused cursor binding variable flagged by lint and corrected exact optional-property/generic types in pagination. A final rerun also exposed a timing-sensitive existing profile test: it asserted cleanup before React flushed the passive effect. The test now waits for the actual beforeunload cleanup rather than asserting synchronously; production dirty-form behavior is unchanged. New source-level checks pass. No database test failure is represented as success; unavailable DB behavior remains unresolved verification, not evidence of a passing migration.

## Definition of done and next milestone

| Requirement | Implemented | Verification |
|---|---|---|
| Bookmarks, uniqueness, ownership and closed handling | Yes | API/UI tests pass; PostgreSQL pending |
| Submission, duplicate/race correctness, closed-job denial | Yes | Boundary/UI tests pass; coordinated DB race tests pending |
| Candidate/recruiter ownership and private data projection | Yes | Boundary/UI tests pass; real DB isolation pending |
| Valid transitions, version conflicts and audit history | Yes | Transition/UI tests pass; DB transactions/history pending |
| Immutable snapshots and referential integrity | Yes | Existing guards retained/new DB coverage; live execution pending |
| Safe M5 upgrade and regressions | Yes | Prior files unchanged and source regressions pass; M5→M6 DB/browser upgrade pending |

**Not every M6 definition-of-done requirement is yet satisfied by executed evidence.** Follow `docs/milestone-6-upgrade.md` for the safe Windows upgrade and both-role checklist, then report local results. M5 remains accepted as user-verified complete.

M7 will implement real private resume upload, extraction, review/confirmation, application attachment, retries and parser failure handling. It has not started. No AI/matching work was introduced in M6.
