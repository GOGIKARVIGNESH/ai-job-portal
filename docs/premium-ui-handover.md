# Chapter — premium UI handover

5 November 2026. Cumulative M1–M11 project, with the additional premium UI design pass. M12 has not begun.

## Baseline and implementation

The authoritative baseline is the delivered M11 archive, SHA-256 `6842fd2f7b53bba64b6e891159c178ccb4a221b54fce80368acc25ca74d4fb46`, plus your supplied corrected semantic integration test (three explicit `::integer` casts in task-function calls). The previous M11 PDF compatibility correction is retained. No backend production code, worker, API contract, schema, migration, dependency lockfile or Compose configuration was changed for this redesign.

Chapter is the presentation identity; the underlying project and Compose name remain `job-portal`. The design uses warm paper surfaces, dark ink, terracotta accents, licensed locally served Latin Modern serif typography, compact operational controls and an original CSS/SVG career-path illustration. No external font service, animation framework, fake listings, fabricated metrics or invented match scores was introduced.

| Area | Change |
|---|---|
| Public home | New signed-out `/` page, real latest-job API results, keyword/city search, candidate/recruiter journey switch, functional registration links, privacy/explainability information, FAQ and footer |
| Authentication | Split editorial/form composition, explicit role preselection from journey links; existing authentication and CSRF client retained |
| Shared shell | Chapter identity, public navigation, role-aware workspace sidebar, shared light/dark design tokens and interaction styling |
| Dashboard | New editorial welcome area, contextual working shortcuts, restyled actual counts/readiness/application lists |
| Profile | Existing atomic section editors restyled; section index opens the chosen section, focuses its summary and scrolls to it |
| Discovery/recommendations | Restyled cards, typography, evidence surfaces and controls; server filters, cursors, scores and explanations retained |
| Resumes | Restyled private upload and version cards, retained lifecycle/review/correction/error/retry flows |
| Applications/recruiter | Shared timeline, table, form, panel and dialog styling; immutable snapshots, status transitions, ownership and company/job actions retained |

The redesign inventory and implementation plan are in `docs/premium-ui-plan.md`. This is an incremental design pass over the complete existing application, not a backend rewrite. The shared stylesheet intentionally updates existing feature components without replacing their data and mutation logic.

## Preservation

**No migrations were added or modified.** All eight existing migration directories remain byte-for-byte identical to delivered M11:

- `202611010001_initial`
- `202611010002_integrity`
- `202611010003_profiles_companies`
- `202611010004_jobs_search`
- `202611020005_applications_bookmarks`
- `202611020006_resume_lock`
- `202611020007_resume_pipeline`
- `202611030009_semantic_matching`

See the exact path/hash manifest in `docs/premium-ui-preservation.json`; the manifest is authoritative if an abbreviated historic label differs. The scoped resume lock, `User.candidate` relation, restricted database permissions, durable resume/embedding queues, private file adapter, algorithms and submitted snapshots are preserved.

No connection to your Windows database was available in Work. File preservation checks demonstrate the release did not alter schema/backend implementations; they do not independently prove the state of your local data. The upgrade uses the same named volumes without resetting them.

## Verification and limits

See `docs/premium-ui-verification.json` for exact final counts and outcomes.

| Executed check | Exact final result |
|---|---|
| `npm run check` | Passed: 26 files, 335/335 tests, 0 failures; lint, type checks, generation and production builds passed |
| Frozen Python dependency sync | Passed |
| Python pytest | 87/87 passed, 0 skipped; 1 upstream pypdf deprecation warning |
| Ruff | All checks passed |
| mypy | No issues in 9 source files |
| Prisma schema validation | Passed |
| Chromium synthetic-API acceptance | 130 layouts: 20 dashboard + 90 workspace + 20 public/auth; both themes and five widths; 0 page errors; interaction assertions passed |
| `git diff --check` | Passed |
| Native integration attempt | 8 setup failures, 173 skipped, 0 passed; PostgreSQL unavailable |
| `npm run test:db` | Failed: no available database |
| Compose validation attempt | Unavailable: Docker executable absent |
| Compiled dependency-outage runtime | Expected 200/503/404/200 responses, assets and clean API/worker shutdown passed |
 Browser checks use synthetic intercepted API responses to test frontend behavior; the production application itself uses real APIs. These checks are not native PostgreSQL, real extraction, real authentication or real-data browser acceptance.

Native integration was attempted: 8 suite setup failures due to `ECONNREFUSED 127.0.0.1:5432`, 173 tests skipped. This is **not** a passing integration run. The database/vector diagnostic failed because the database was unavailable. Docker Compose validation could not run (`docker: command not found`). Remote CI and staging remain pending.

The compiled local runtime was tested in dependency-outage mode: liveness 200, readiness 503 as expected, unknown API 404, root 200, compiled assets served, API/worker start and shutdown passed. Readiness 503 is correct outage behavior, not a healthy-database claim.

All automated failures encountered during implementation were corrected: a nullable job-type display, new browser-script globals, a premature footer sign-in link during unresolved sessions, and a back-navigation race after explicitly discarding profile edits. Existing tests and security assertions were not weakened.

## Safe Windows upgrade from your CURRENT M11 installation

**Copy the `.env` from the currently working M11 folder**, including credentials, storage and model settings. Do not use an older M6/M7 environment or regenerate credentials. Keep the existing Compose project name `job-portal`. Preserve **both** `job-portal_postgres-data` and `job-portal_resume-data` (and any existing model/cache configuration). No reseeding, account recreation or new migration is required for the UI pass.

1. Close browser sessions doing writes. In the old project folder, optionally take fresh backups using the same procedure already used successfully for previous milestones. Keep the old project folder for rollback. Do not delete either volume.
2. Stop the old stack without removing volumes:

```powershell
docker compose -p job-portal stop
```

3. Extract `Job-Portal-Premium-UI.zip` into a separate folder. The ZIP contains a `job-portal` root. Copy the current M11 `.env` into that root. Do not copy `node_modules`, `.venv`, `dist` or old source files over the new source. If your `.env` intentionally uses a host bind-mounted private storage path rather than the delivered named volume, retain that exact absolute path and its files.
4. In the NEW `job-portal` root, run:

```powershell
py scripts/setup-env.py
npm ci
npm run check
py -m pip install uv==0.13.4
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker --frozen ruff check services/ai-worker
py -m uv run --project services/ai-worker --frozen mypy services/ai-worker/src
py -m uv run --project services/ai-worker --frozen pytest services/ai-worker/tests -ra
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose -p job-portal config --quiet
docker compose -p job-portal up --build --wait --wait-timeout 180
docker compose -p job-portal ps -a
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
```

The integration target remains **8 suites / 173 tests**, with no skipped tests due to unavailable PostgreSQL. The normal Python suite is **86 passed / 1 skipped** when the optional private original PDF fixture is absent; Work ran **87 passed** with that private file available. This ZIP deliberately does not contain private resumes or the reference recording. Model tests require the pinned cached model as documented in the unchanged M9–M11 guides.

The unchanged migration service should find the existing migration chain already applied. If it proposes unexpected schema changes, stop and inspect the project/environment selection. Never use `prisma migrate reset`, `docker compose down -v`, `docker volume rm`, or volume pruning as an upgrade step. Do not change `COMPOSE_PROJECT_NAME` to the new folder name. Queued work and stored documents remain in the same database and private resume volume.

For rollback, stop the new stack, return to the previous M11 folder with the same `.env`, and rebuild/start it with `-p job-portal`. There is no new schema migration to reverse.

## Browser acceptance checklist

Use existing accounts/data and an additional test account only when needed. Run at desktop, tablet and phone widths; check both themes. Real-data browser acceptance remains yours to perform.

### Public and authentication

- Signed out, open `/`: inspect the Chapter identity, illustration, FAQ, footer and actual open jobs. Empty database must show an honest empty state.
- Search an actual title/skill and city. Confirm those values reach job discovery, then test clear, sorting, skills/work-mode filters and cursor pagination.
- Open a real listing and return to results; filters should survive refresh. Closed jobs must remain excluded.
- Switch candidate/recruiter journey and verify the registration role defaults correctly. The role is still visible/selectable before registration.
- Register where appropriate, sign in using an existing account, refresh, sign out, refresh again. Check that private controls do not flash while session checking.

### Candidate

- Dashboard: compare counts, recent applications, saved jobs and readiness with your real data. Follow each shortcut.
- Profile: use section-index buttons, keyboard focus, add/edit sections and preferences, save, refresh. Attempt navigation with unsaved changes; cancel and then explicitly discard. Test stale saves in two tabs.
- Recommendations: compare confirmed skills, gaps, semantic evidence, structured fallback and scoring version with previous behavior. Expand explanations; bookmark and open/apply links must work. Do not interpret alignment as hiring probability.
- Resumes: upload a real supported PDF/DOCX, wait for durable processing, review/correct/confirm, download authorized bytes, then upload a second version. Check failed/retry state with a controlled bad file. Verify historical M6 fixtures stay non-downloadable and old M11 PDF compatibility is retained.
- Applications: submit with a real ready resume, inspect review/snapshot/history, check duplicate prevention, withdraw where permitted and verify terminal-state behavior. Compare an old application before/after profile/resume updates; historical evidence must remain unchanged.
- Check mobile menu, Ctrl/Cmd+K, Escape/focus, reduced-motion setting and theme persistence.

### Recruiter

- Existing company data should remain. Edit and refresh it.
- Create/edit a draft role, publish, close and reopen using existing controls; public discovery should follow state.
- Open owned applicants; filter, page, inspect snapshot alignment evidence, review the application and update only permitted statuses. History must persist.
- Confirm counts/analytics are scoped to your company. Test a second recruiter against another recruiter's job/application; access must remain denied.

### Privacy/security and errors

- Candidates cannot access recruiter actions or another candidate's resume. Arbitrary recruiter resume URLs must be denied; authorized application downloads must still return the original file.
- Mutations without valid CSRF/origin must fail. Check session expiry, network outage, retry, empty states and version conflicts without losing unrelated edits.
- Browser console should have no uncaught errors; failed requests should correspond to deliberate negative tests or visible errors.

## Acceptance status

Implemented and automatically checked in Work; **full definition of done remains pending native Docker/PostgreSQL and your real-data browser acceptance**. This handover does not claim production readiness, a complete accessibility audit, remote CI or staging verification. M12 has not started.

## Build footprint and browser harness

The final production build emits approximately 442.4 kB JavaScript (128.0 kB gzip) and 40.8 kB CSS (9.1 kB gzip). Two local OpenType files total about 226 kB uncompressed and load with `font-display: swap`; no third-party font request is made. Their upstream license and readme are included under `apps/web/public/fonts/`. These are build sizes, not a Lighthouse or field-performance score.

The optional `scripts/check-premium-ui.mjs` harness requires a locally installed Playwright/Chromium environment. It does not add a production dependency. Set `M9_PLAYWRIGHT_MODULE`, `M9_CHROMIUM_EXECUTABLE` and, when necessary, `M9_CHROMIUM_ARGS` to your actual tooling. It serves the built frontend on localhost:3217 and intercepts API calls with synthetic test responses. Do not mistake its successful frontend checks for a healthy Docker/database deployment.
