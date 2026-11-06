# Job Portal Milestone 10 — implementation, verification and Windows upgrade

4 November 2026. Baseline: cumulative M9 commit `54e83a25e6ea96c77df81c0f453501f799150850`. The supplied M10 instructions supersede historical M7–M9 stop instructions. Your reported M9 native baseline is 155/155 integration tests. M11 and M12 have not begun.

**M10 is implemented for local acceptance. Its full definition of done is not yet verified: native PostgreSQL, Docker and real-data browser acceptance remain pending on your machine.** Work results below must not be read as Windows/Docker results.

## 1. Gap analysis and implementation

| M9 capability audited | M10 action |
|---|---|
| Candidate recommendation endpoints, confirmed-skill evidence, experience and preference scoring | Reused unchanged; no formula changes |
| Versioned semantic vectors, SQL cosine, whole-result-set hybrid/structured fallback | Reused unchanged, including pending/stale/failed states |
| Text-heavy explanations and hidden methodology | Added reusable visual evidence rows, required/preferred skill chips, component meters, provenance and explicit limitations |
| No recruiter applicant alignment | Added ownership-scoped ranking of immutable submission snapshots |
| No full role dashboards | Added scoped database summaries, candidate readiness, saved/recommended jobs, recruiter job counts and application pipeline |
| Horizontal navigation and translucent sticky header | Replaced with persistent collapsible sidebar, opaque contextual top bar, mobile navigation and profile dropdown |
| No appearance settings or command palette | Added persistent light/dark/system choice and role-aware Ctrl/Cmd+K navigation |
| Discovery state lost after reload/navigation | Added validated tab-session persistence of search inputs, selected skills, sorting, cursor and list scroll |
| Existing profile/company/job/resume/application forms | Retained validation and mutations; redesigned shared surfaces, hierarchy, responsive layout and feedback |

### Candidate experience

Dashboard (`/candidate/dashboard`, also `/` for a signed-in candidate) uses real data: application status counts, recent submissions, saved count/previews, ready-resume count and resume state counts. Profile completion reports **six sections with information**, not a qualification score. Recommendations use the existing authenticated recommendation API. Independent profile/recommendation failures produce honest unavailable copy while other dashboard data remains usable.

Discovery retains M5 filtering and signed cursor semantics. Saving a job is now available directly from discovery and recommendation cards. Saving is idempotent; a card does not initially pretend to know whether an unseen existing bookmark is present. After a successful save it offers removal. The Saved Jobs screen remains the authoritative saved collection. Existing job details, resume selector, application review and submission workflows remain available.

Recommendation evidence displays actual matched/missing required skills, preferred skills, role/employment/work-mode preferences, professional experience and education. Unknown values are labeled unknown, education is explicitly unscored, and projects never become employment. Methodology shows effective structured weights and, only when applied, 75% structured + 25% semantic composition. No score is described as hiring probability.

Resume management adds drag-and-drop for one document, private-upload guidance, real state badges, document revisions, review/retry/download controls, and a native modal for deletion/discard confirmation. Upload still uses the established fetch/multipart transport: there is **no fabricated percentage progress**. Existing metadata-only fixtures remain non-downloadable. Processing/review security and storage code are unchanged.

### Recruiter experience

Dashboard shows owned job counts, draft/open roles, applicant status counts, recent submissions and up to ten recently updated roles. Analytics is a functional current-count view of the same owned data; it makes no unsupported conversion, revenue or trend claims.

Applications and Applicants navigation open an owned-job selector with cursor pagination. The existing applicant list retains date order, submitted-skill and status filters. A new **Alignment ranking** tab displays snapshot-based scores, missing requirements and evidence, plus a link to the existing authorized application details/status workflow. Job creation/editing/publish/close/reopen and company ownership remain on the established APIs.

## 2. Applicant ranking evidence policy

- Input: each application's `submittedProfile` and `submittedJob`; only skills present in the preserved `confirmedSkills` list are considered confirmed.
- The unchanged M8 `scoreJob` function computes `structured-v1` against that application's **job snapshot**, not today's edited job.
- Ongoing experience is evaluated at the submission's calendar month. It cannot grow silently as time passes.
- Name/contact/current profile changes do not change saved evidence. Rank responses include the submitted name, application ID/status/version/date, job title and explanation; they exclude email, resume bytes/text, object keys and candidate IDs.
- Candidate/job versions, scoring version, submission month and `submittedProfile.profile.skills.<id>` provenance are visible.
- Unsupported legacy snapshot schemas become explicitly unscored historical entries. The system does not invent missing requirements or crash the complete list because one old snapshot cannot be interpreted.
- Applicant ranking is **structured only**. M9 current-profile/job vectors cannot represent historical submission snapshots. No semantic scores are invented or borrowed, and no application embeddings are created in M10.
- Different job revisions may have different requirements; this limitation is visible. These scores support human review and do not automatically reject, shortlist or change status.
- Sort: structured score descending; unscored entries last; earlier submission timestamp; stable application ID.
- A read-only repeatable-read transaction checks job ownership and loads the filtered cohort in one batched query. No per-applicant queries or HTTP inference.
- Pagination returns at most 50 records (default 20). A signed cursor binds owner/job/status/limit and the ordered application ID/version cohort. Changes invalidate the cursor with HTTP 409 and require refreshing; this avoids silently skipping or duplicating applicants.
- Full-cohort scoring is O(n) in a job's applicant count. It has no recency sampling bias. Very large recruiting datasets have not been load-tested; production-scale indexing/caching work belongs to M11.

## 3. API and database changes

| Endpoint | Behavior |
|---|---|
| `GET /api/v1/recruiter/jobs/:id/ranking` | Recruiter-only, owned job; strict `status`, `limit` 1–50 and signed `cursor`; returns data, pageInfo and evidence-policy metadata |
| `GET /api/v1/workspace/overview` | Authenticated actor's dashboard counts and bounded recent records; no caller-supplied identity parameters |
| Existing recommendations, jobs, applications, resumes, auth and profile/company endpoints | Their semantics and mutation implementations are unchanged |

Ranking is throttled to 30 calls per minute per recruiter through the existing durable limiter and returns Retry-After guidance. New responses use `Cache-Control: no-store`. Unknown API routes continue returning 404; the new authentication guards attach only to matched routes.

**Migrations added by M10: none.** All eight existing migration SQL files, including `202611020006_resume_lock`, `202611020007_resume_pipeline` and `202611030009_semantic_matching`, remain byte-for-byte identical to M9. There is no migration 008; M8 did not require one. Prisma schema, Compose configuration, migration runner, auth/application/resume storage implementations, score formulas, Python worker/model code and dependency lockfiles are unchanged. Exact hashes are in `milestone-10-preservation.json`.

No existing application, history, user, profile, company, job, bookmark, resume, task or embedding record is rewritten by an upgrade. No new DB privilege grants are needed. Work has not connected to your local database, so preservation of **your actual records** must still be confirmed by the local checks below.

## 4. Design system and components

Neutral layered surfaces and one indigo accent; semantic success/warning/error tokens; system UI/Inter fallback typography without remote font requests; compact spacing and responsive grids; 180–200 ms interactions; visible focus and reduced-motion overrides. Dark/light colors are shared across job cards, forms, tables/lists, dialogs and dashboard panels.

The header uses a fully opaque `--surface` background, `opacity: 1`, no backdrop filter, sticky top positioning and an isolated stacking context. Its z-index is below the sidebar/dropdown and native modal top layer. This addresses the translucent M9 header cause rather than covering content with another overlay.

| Component area | Implementation |
|---|---|
| Shell/navigation | AppShell, role destinations, persistent collapse preference, mobile drawer-style navigation, contextual breadcrumb and profile dropdown |
| Quick navigation | CommandPalette with Ctrl/Cmd+K, filtering, arrow selection, Enter, Escape and native modal focus containment |
| Appearance/account | ThemeToggle, pre-render `public/theme.js`, Settings identity/preferences screen; blocked preference storage does not break the app |
| Dashboard | Overview, MetricCard, scoped pipeline meters, recent application and role lists, readiness panel |
| Recruiter review | HiringInbox, ApplicantRanking, existing RecruiterApplicants and ApplicationDetail |
| Recommendations | RecommendationCard, MatchMeter, reusable EvidencePanel, existing filter and information dialog |
| Job discovery | JobSearch, BookmarkButton, validated discovery-state persistence, existing JobOverview/JobDetail |
| Resume/application actions | Native ConfirmDialog hook, ResumeManager dropzone, existing review/status/history components |
| Shared feedback | PageHeader, Badge, Alert, EmptyState, LoadingCards skeletons, Feedback notifications, existing typed form fields |

Only working routes/actions are shown. Settings is browser appearance/account information, not an invented password/email mutation API. No unrestricted candidate discovery, notifications inbox or fabricated analytics was added. Existing dirty-form warnings remain active when leaving editable screens.

## 5. Verification actually executed in Work

| Check | Actual result |
|---|---|
| `npm ci` | Passed; 360 packages added |
| `npm audit --json` | Passed; 0 vulnerabilities |
| `npm run check` | 24 files, **318/318 tests passed**; lint, type checks, script checks, Prisma generation and API/web production builds passed |
| Prisma schema validation | Passed |
| Frozen uv sync | Passed; Python environment recreated from the unchanged lockfile |
| Python pytest with pinned model available | **60/60 passed**, no skips; one existing pypdf test-fixture deprecation warning |
| Ruff | All checks passed |
| Strict mypy | No issues in 8 worker source files |
| Pinned semantic model health | Passed; model revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41` |
| Native PostgreSQL integration | Attempted: **8 suite setup failures, 171 tests skipped, 0 passed**; `ECONNREFUSED 127.0.0.1:5432` |
| `npm run test:db` | Attempted; database unavailable, check failed |
| Docker Compose validation | Attempted; Docker executable unavailable |
| Built API outage smoke | live 200, ready **503 expected for missing DB**, unknown route 404, root 200; JS/CSS served successfully |
| API/worker process lifecycle | Started and shut down cleanly in the outage diagnostic; this is not a healthy database-backed worker claim |
| Built frontend browser tests with mocked API | Both roles × light/dark × 1440/1280/1024/768/390; dashboard/header/palette checks and 90 additional page-layout checks passed; no browser JS errors |
| Remote GitHub CI / staging | Pending; not connected or executed |

New Node coverage: snapshot scoring/provenance/privacy, historical unknown snapshots, stable ties, signed pagination/cohort conflicts and input validation; HTTP authentication/role/limiting/404 behavior; themes, palette, settings, navigation, persisted discovery and explicit confirmation. Existing UI tests were adapted to the new navigation names/profile routes and modal interaction; their authorization, payload/version and cancellation assertions remain. All 155 existing native tests are unchanged; 16 new native tests cover ranking persistence, current-data edits, ownership, closed jobs, cursor changes, strict validation, scoped summaries and existing status/CSRF behavior.

The browser automation uses synthetic mocked responses. It verifies layout and UI wiring, **not real uploads, DB persistence, native extraction or recruiter download authorization**. Real-data browser acceptance remains pending. The outage smoke's readiness 503 is expected only in Work; your Docker acceptance target remains 200.

Implementation diagnostics caught old navigation assumptions, a missing JSDOM modal shim, browser test selector ambiguity, and an unmatched-route authentication risk; these were corrected. One first post-`npm ci` native attempt ran before regenerating Prisma and could not collect tests; the final native attempt ran after generation and collected all 171, but was blocked by the unavailable DB. No skipped native test is counted as passing.

## 6. Safe Windows upgrade from your verified M9

Use PowerShell, Docker Desktop Linux containers, Node 24.22.x/npm 11.x, Python 3.12 and your existing uv 0.13.4 installation. Stop at any failed command. Retain the M9 folder.

### Back up M9 and both durable stores

```powershell
Set-Location D:\Projects\Job-Portal-M9\job-portal
$Backup = 'D:\Projects\Job-Portal-M9-Backup-Before-M10'
New-Item -ItemType Directory -Force $Backup | Out-Null
Copy-Item .env "$Backup\.env"
docker compose -p job-portal stop api worker
docker compose -p job-portal exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/pre-m10.dump'
$DbId = docker compose -p job-portal ps -q db
docker cp "${DbId}:/tmp/pre-m10.dump" "$Backup\database.dump"
docker compose -p job-portal run --rm --no-deps --user root --entrypoint sh -v "${Backup}:/backup" worker -c 'tar -C /private/resumes -czf /backup/resume-data.tar.gz .'
Get-Item "$Backup\database.dump", "$Backup\resume-data.tar.gz", "$Backup\.env"
docker compose -p job-portal stop
```

If DB is stopped, start it first with `docker compose -p job-portal up -d db`. The dump is created inside the container and copied to avoid PowerShell binary-redirection corruption. Backups contain private information; keep them private.

### Extract separately and copy the current environment

Extract the supplied ZIP to `D:\Projects\Job-Portal-M10`. It contains a `job-portal` directory. **Yes: copy the existing `.env` from your verified M9 installation. Do not use an older milestone's environment or replace it with `.env.example`.**

```powershell
Copy-Item D:\Projects\Job-Portal-M9\job-portal\.env D:\Projects\Job-Portal-M10\job-portal\.env
Set-Location D:\Projects\Job-Portal-M10\job-portal
py scripts/setup-env.py
npm ci
npm run check
npm audit
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --download
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --check
py -m uv run --project services/ai-worker pytest services/ai-worker/tests -q
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
npx prisma validate --schema apps/api/prisma/schema.prisma
```

The model/revision is unchanged. The download command reuses the host cache and verifies the pinned files; Docker has its own model image. If you set a custom `EMBEDDING_MODEL_ROOT`, retain it. No private resume files belong in the extracted source tree.

### Preserve project identity and start M10

```powershell
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose -p job-portal config --quiet
docker compose -p job-portal up --build --wait --wait-timeout 180
docker compose -p job-portal ps -a
docker compose -p job-portal logs --tail 80 migrate worker
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
docker compose -p job-portal exec -T worker python -m job_portal_worker.semantic --check
```

Expected local targets: **8/8 integration files and 171/171 tests**, no failures/skips; DB connected with pgvector 0.8.1; live/ready/root 200 and unknown API 404; API/DB/worker healthy and migration service exited 0. These are targets, not Work-verified native results.

Compose explicitly keeps project name `job-portal`, so the new folder mounts the **same** `job-portal_postgres-data` and `job-portal_resume-data`. No volume is recreated. The migration service checks the existing chain; M10 adds no migration. Existing credentials/accounts, resume files, queue work and embeddings remain in those stores. Seeding is unnecessary for this M9-to-M10 upgrade; do not blindly reseed or initialize data.

Do not run a volume-deleting Compose command or Prisma reset. If port 5432 is occupied by your separate Windows PostgreSQL service, stop that conflicting service as in your previous verification rather than changing/deleting the Docker volume.

Open `http://localhost:3000` (or your retained APP_ORIGIN). Sign in using existing candidate/recruiter accounts. If needed, hard-refresh once to load the new frontend assets.

## 7. Browser acceptance checklist

### Candidate

1. Sign in with the existing M9 candidate; refresh and confirm identity/session. Verify Dashboard counts against Applications, Saved Jobs and Resumes. An account with no data must show honest empty states.
2. Check Profile edits/save/refresh and stale-version conflict handling in two tabs. Verify the six-section completion count reflects actual information, not inferred qualifications.
3. Discover Jobs: search, combine work-mode/type/skill/location filters, sort, change page size and paginate. Open a job, return, and reload. Confirm filters, sort/cursor and list scroll restore. Clear filters and verify results reset.
4. Save a job from a card, open Saved Jobs, remove it, and check feedback. Closed saved jobs remain labeled and do not accept new applications.
5. Recommendations: inspect hybrid/structured method, required gaps and preferred skills. Open Why this job, compare each explanation with the saved profile/job and reconstruct component weighting. Education is unscored; missing dates are unknown; project descriptions do not count as employment.
6. Fallback: stop the worker temporarily, edit a disposable candidate profile or job to change its version, and refresh recommendations. Stale/missing vectors must produce structured fallback with no invented semantic score. Ordinary job/apply/bookmark actions must remain available. Restart worker and wait for current embeddings. Cached current vectors may remain usable while a worker is stopped; the UI does not claim to monitor instantaneous worker availability.
7. Resume: drop a real synthetic PDF/DOCX, then press Upload. Verify queued → processing → review state using real Docker. Review/correct/confirm, inspect provenance, download authorized bytes and check the ready selector. Test corrupt/unsupported/oversized files, failed/retry states and removal cancellation. Historical M6 fixtures must remain non-downloadable.
8. Apply using a real ready resume; review before submit. Confirm duplicate denial, persisted submitted snapshot/history, candidate-only withdrawal and terminal-state behavior. Compare an old M6/M9 application's original profile/job/resume evidence before and after current edits.
9. Settings: switch light/dark/system, refresh, verify persistence and no incorrect-theme flash. Open Ctrl/Cmd+K, filter, use arrows/Enter, then Escape. Confirm only candidate destinations appear.
10. At 1440, 1280, 1024, 768 and 390 widths, inspect navigation, cards, forms and dialogs. Scroll content behind the header in both themes: no text should bleed through. Test reduced motion and keyboard focus. Sign out from the account dropdown, refresh and confirm protected content stays unavailable.

### Recruiter

1. Sign in with the existing recruiter; verify company survives and edits persist. Dashboard/Analytics must show only this recruiter's company jobs and applications.
2. Create/edit a draft; publish, edit the published job, close and reopen using existing state controls. Confirm public discovery reflects the state. Test stale edits in two tabs.
3. Open Applications or Applicants; select an owned job. Verify date/status/submitted-skill filters and cursor pagination in Submission order.
4. Switch to Alignment ranking. Inspect required gaps, unknown evidence, component values, submission-month experience and scoring version. Confirm the label is structured snapshot alignment, not a semantic prediction.
5. With several applicants (including tied evidence), confirm deterministic order and pagination without duplicates. Use two tabs to change an applicant's status between ranking pages; the old cursor should return a refresh-required conflict.
6. Record a ranking explanation, edit that candidate's current profile and the job's current requirements, then reopen ranking. The historical snapshot score/evidence must remain unchanged. A newly submitted application may reflect newer job requirements; the revision limitation must remain visible.
7. Open the authorized application, review submitted evidence/download where permitted, update valid statuses and confirm history. Invalid skips and terminal-state changes remain forbidden; ranking must never itself change status.
8. Test empty owned jobs and jobs closed after submission. Test both themes, mobile navigation, keyboard palette and opaque sticky header.

### Security and preservation

- Signed out: direct new ranking and overview requests return 401; unknown `/api/v1/not-implemented` remains 404.
- Candidate requesting recruiter ranking receives 403. Recruiter B requesting recruiter A's job ranking/applications receives generic 404. Forged job IDs and injected identity query parameters must be rejected.
- Candidate A cannot read candidate B's resume. Recruiters cannot download arbitrary resumes; existing application-based access is required. No paths, resume contents or contact details appear in ranking responses or logs.
- Mutations without CSRF/origin validation fail. A ranking GET must not write status history or snapshots.
- Check the existing users, company, jobs, saved jobs, resume versions/files, applications/history and embeddings against the pre-upgrade state. Queued resume/embedding tasks should continue under the unchanged worker.
- The native suite uses uniquely named isolated test databases and cleans those test databases only. It does not reset the persistent `job-portal` database.

## 8. Completion status and limitations

Implementation and Work automated/browser checks are complete. **Do not treat the entire M10 definition of done as satisfied until your native 171-test run, Docker health, real-data browser checklist and preservation checks pass.** Remote CI and staging remain pending. No production-scale performance, comprehensive assistive-technology audit or deployment claim is made.

Ranking uses preserved structured evidence only; semantic applicant snapshot embeddings are intentionally not manufactured. Candidate semantic/hybrid recommendations remain the verified M9 implementation. Aggregate analytics show current counts, not historical funnel conversion. Whole-cohort ranking performance on very large job applicant pools is unmeasured. Theme and sidebar preferences are browser-local; discovery state is tab-local. Upload progress is an indeterminate busy state because the existing transport does not expose measured byte progress.

If rollback is needed, stop API/worker, return to the retained M9 directory and start with `docker compose -p job-portal up --build --wait --wait-timeout 180`. M10 adds no schema, so code rollback does not require dropping tables, reverting migrations or deleting volumes. Changes you intentionally made through the app remain in the shared database.

The cumulative ZIP contains source, dependency locks, fixtures, all existing migrations, this guide, preservation hashes and the full modified/added-file list. It excludes `.env`, dependencies, private resumes, model binaries and Docker volumes.

M11 will address hardening and production according to the approved roadmap. It has not started.
