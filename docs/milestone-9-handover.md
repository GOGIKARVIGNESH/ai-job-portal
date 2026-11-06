# Job Portal Milestone 9 — handover and safe Windows upgrade

Date: 3 November 2026. Baseline: user-verified M8 commit `df0a89fb02aada880d27f1c1f49711622af2ead2`.

**M9 implementation is packaged for local acceptance. Native PostgreSQL/Docker and real-data browser acceptance are not yet verified in Work. Do not begin M10 until M9 is accepted locally.** Historical M7/M8 “pending” statements in older guides are superseded by your successful local verification.

## 1. What changed

### Semantic matching

- Real CPU inference using the official ONNX export of `sentence-transformers/all-MiniLM-L6-v2`, pinned to revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`.
- 384-dimensional unit-normalized vectors, stored in the existing `candidate_embeddings` and `job_embeddings` tables. No application embeddings or recruiter AI ranking were introduced.
- Durable `candidate_embedding` and `job_embedding` tasks in the existing `processing_tasks` table. The worker discovers current confirmed profiles/open jobs in batches of at most 200 each per poll. Existing M8 records are picked up automatically; no re-upload or destructive seed is required.
- Version-aware task deduplication, `FOR UPDATE SKIP LOCKED` claims, 120-second leases, attempt tokens, bounded retries, source-version fencing, and transactional completion. Inference runs in a subprocess with a 90-second timeout and one ONNX CPU thread.
- PostgreSQL computes cosine similarity. The API receives scalar scores, never vector arrays. There is no model inference in HTTP requests and no per-job query loop.
- M8 `structured-v1` remains unchanged and reproducible. M9 `hybrid-v1` is `0.75 × structured-v1 + 0.25 × clamp(cosine, 0, 1) × 100`, rounded to two decimals. This intentionally reduces the provisional M1 semantic contribution to keep confirmed evidence central, as permitted by the M9 instructions.
- Required/preferred skill gaps, education checks, unknown experience and preference mismatches remain explicit. Semantic relevance never fills missing skills or claims qualification/hiring probability. Uncalibrated “strong/good” labels remain disabled.
- Within a recommendation result set, hybrid ranking is used only when **every eligible filtered job** and the candidate have current vectors. Otherwise all rows use structured ranking, with semantic state and fallback reasons visible. An individual job-detail match may already be hybrid while a broader list is still waiting; the UI labels the mode. Filters can therefore change the cohort's mode.
- Tie-break: hybrid score (or structured score in fallback), structured score, newest publication time, stable job ID. Insufficient confirmed profiles remain unranked browsing results.

### Product UI

- Replaced accumulated styles with a coherent neutral/indigo token system, consistent type scale, surfaces, controls, spacing, icons, focus states and 180 ms interactions. No UI framework or external font download was added.
- Preserved the sticky global header and immediately available top-right sign-in/create-account/sign-out controls. Role-aware navigation now includes consistent SVG icons and active-route treatment.
- Marketplace cards show company, location, employment/work mode, skills, experience, salary disclosure and posting date. Search has a compact toolbar, expandable filters, applied-filter chips, clear filters and existing cursor pagination.
- Dedicated job-detail layout with job header, requirements/company information, a candidate evidence panel, and the existing resume-selection/review/application actions. It no longer displays the search form beneath the detail route.
- Recommendation cards have hybrid/structured labels, alignment meters, semantic contribution, explicit missing evidence and expandable provenance. “How matching works” opens a keyboard-accessible native dialog.
- Applications and saved jobs use selectable tabs and management cards; application history retains its actual event sequence and receives timeline presentation. No invented workflow stages or current-profile substitution.
- Profiles retain atomic versioned editing in logical section panels. Company forms retain ownership and conflict behavior.
- Resume presentation has a private-upload panel, document policy, state badges and reviewed/failed/fixture explanations. No upload progress is fabricated.
- Recruiter job management has a compact toolbar, publication badges and version/requirements metadata. Draft editing has grouped sections; applicant lists retain their real filters/actions.
- Real save/upload/application/status successes use dismissible, announced notifications. Sensitive existing confirmation/unsaved-change interactions are deliberately retained to preserve their regression-tested behavior.
- Loading, empty, error, disabled and reduced-motion states remain available. No fake dashboard statistics, settings, analytics, notifications inbox, candidate search or dead navigation destinations were introduced.

## 2. Protected behavior and database changes

**One new migration:** `202611030009_semantic_matching`.

There is no 008 migration because M8 did not need one. Migration 009 adds semantic lifecycle functions and a partial task-lookup index; it does not drop or rewrite existing data. Existing vector tables are reused. Exact cosine evaluation with primary-key joins is intentional at current local scale; no approximate vector index is introduced without a measured need.

All seven previous migration files were verified byte-for-byte against M8. Their SHA-256 values are in `docs/milestone-9-preservation.json`, including `202611020006_resume_lock` and `202611020007_resume_pipeline`.

The Prisma schema, Compose file/project name/volumes, auth stores/routes, profile/company stores, jobs/search stores, application/bookmark stores, resume stores/routes, Python resume parser, private storage resolver and resume pipeline implementation remain unchanged from M8. Existing test files were not weakened or rewritten. `User.candidate` and the scoped M6 resume lock remain intact. No broad resume UPDATE privileges were granted.

The release provisioning script grants only SELECT on embedding tables to the API and worker, and EXECUTE on the new task functions to the worker. Task and vector writes use restricted SECURITY DEFINER functions with a locked search path. The worker cannot read account credentials or arbitrarily modify profile/application/resume data.

### API contract additions

The existing candidate-only endpoints remain:

- `GET /api/v1/recommendations/me`
- `GET /api/v1/jobs/:id/match`

Responses retain the M8 evidence fields and add `hybridScore` plus `semantic` (`status`, `score`, `applied`, model and full model revision). `mode` supports `hybrid`; `scoringVersion` distinguishes `structured-v1` from `hybrid-v1`. List metadata includes semantic-ready/total counts. Scores remain heuristics. No new public mutation endpoint or relaxed auth/CSRF rule was introduced.

## 3. Model, input and privacy details

Model source: https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2 . The model is Apache-2.0 licensed; consult its upstream repository for model/license documentation. Exact downloaded file hashes are recorded in `docs/milestone-9-model.json`.

Candidate sections: confirmed target role, summary, confirmed catalog skill names, experience title/description, project title/description. Job sections: title, category, description, required skills, preferred skills. Each group is ordered deterministically. No raw resume, extraction draft, user/contact table, school institution, employer name field, photo, date of birth, address, or application snapshot is read for embeddings. Free-text descriptions can themselves contain personal information; known email/URL/phone patterns are removed, but this is not a general-purpose PII detector. All inference remains local/private.

Normalization: NFKC, whitespace collapse, contact-pattern removal, maximum 20,000 characters per section, removal of exact duplicate/empty sections. Tokenizer splits into chunks of at most 254 content tokens plus CLS/SEP, maximum four chunks per section. Duplicate token chunks within a section are removed. Mean token pooling → unit-normalized chunk vectors → mean and normalize within each section → mean available sections equally and normalize again. English uncased model; no multilingual or exhaustive long-document comprehension claim.

The input hash includes the recipe/processing revision `minilm-1110a243-sections-v1`. A new profile/job version creates a task; if its normalized semantic input is unchanged, the worker reuses the prior vector and safely advances its source version. A model/recipe change requires an explicit release updating the pinned constants and database revision function together. It is never silently selected from a moving “latest” model.

### Storage/network

- Docker: model files are downloaded during image build to `/opt/job-portal/model`; runtime is offline on the existing internal worker network. The model is not stored in the resume volume.
- Windows/local: default model cache is `%USERPROFILE%\.cache\job-portal\minilm-1110a243-sections-v1`. `EMBEDDING_MODEL_ROOT` can explicitly override it. Set that variable consistently for download, tests and local worker execution if you use it.
- The ZIP includes source/locks/manifest, not the approximately 90 MB ONNX model. The first local download and Docker build need access to Hugging Face and dependency registries. Later inference requires no network.
- Private resumes remain at `/private/resumes` in Docker, backed by **the same** `job-portal_resume-data` volume. Existing files and queued resume tasks remain usable.

## 4. Reliability and fallback

Each semantic attempt is leased for 120 seconds. Inference is bounded to 90 seconds; an interrupted worker's task becomes claimable after lease expiry. A late completion must match task ID, attempt, unexpired lease, current model and current source version. Duplicate completion is rejected. There can briefly be an obsolete process finishing after lease expiry, but it cannot overwrite a newer committed result.

Transient inference errors retry at 30 × attempt seconds, at most three attempts. `EMPTY_INPUT` is terminal immediately. Failed or stale vectors are never treated as current. Logs contain task IDs, attempts and safe classifications, not input text, vectors or credentials. Unexpected main-loop errors retain the M7 privacy-safe class/location diagnostics.

The worker checks model-file integrity before normal startup and each embedding iteration. Model/database/storage initialization failure prevents a fresh healthy heartbeat. `--check` requires a recent successful loop, DB function access and private storage; it does not assert that every document/task succeeded. Parser/model task failures are visible in their own states.

`python -m job_portal_worker --once` still runs the existing one-resume iteration, protecting M7 integration behavior. `--embedding-once` runs one semantic task for diagnostics. Normal long-running workers handle both pipelines.

After three failed attempts: fix the model/runtime cause, then save the affected candidate profile or edit/save the job to create a new version/task. A preference-only revision can reuse a valid previous vector. No unbounded retry endpoint is provided. Keep worker logs and the reported safe error code when investigating. There is no need to reset the database or re-upload a resume to regenerate profile embeddings.

## 5. Work verification results

| Check actually executed | Result |
|---|---|
| `npm ci` | Passed; 360 packages added |
| `npm audit --json` | 0 vulnerabilities |
| `npm run check` | 21 test files; **284/284 tests passed**, lint/type checks/script checks and API/web production builds passed |
| Prisma schema validation | Passed |
| `uv sync --project services/ai-worker --frozen` | Passed |
| Ruff (worker and M9 evaluation Python) | Passed |
| Strict mypy, worker config | Passed; 8 source files |
| Python tests with actual downloaded model | **60/60 passed**, none skipped; one existing pypdf test-fixture deprecation warning |
| Pinned model download/integrity/inference | Executed successfully; 384 dimensions, unit norm, deterministic output, paraphrase > unrelated checks passed |
| M8 evaluation regression | Re-executed; frozen fixture unchanged; ranking/evidence results preserved |
| M9 evaluation | Executed with real model, 30 synthetic candidates × 100 jobs; gate passed |
| Embedded PostgreSQL SQL diagnostic | Full 8-migration chain + vector/queue/permission checks passed with WASM pgvector 0.8.0; **not native PostgreSQL** |
| `npm run test:integration` | Attempted; **7 suite setup failures**, **155 tests skipped**, connection refused at 127.0.0.1:5432; zero native tests counted as passed |
| `npm run test:db` | Attempted; unavailable DB; failed dependency check |
| Docker Compose validation/build/start | Docker command unavailable in Work; not executed successfully |
| Compiled runtime outage smoke | live 200, ready **503 as expected with absent DB**, unknown route 404, root 200; JS/CSS served; API/worker shutdown passed |
| Built frontend browser checks | Passed at **1440/1280/1024/768/390** with mocked API data; screenshots inspected for hierarchy, overflow and control placement |
| Remote GitHub CI / staging | Pending; not connected or executed |

The browser script covers hybrid cards/gaps, dialog/Escape, sticky auth, responsive navigation, logout/protected-route behavior, company/profile layouts, dedicated job details/application controls, resume upload presentation and recruiter draft editor. It is not a substitute for real sessions, file storage or database-backed browser acceptance. No real-data browser pass is claimed.

During implementation, type checking caught an incorrect generic use of the existing response helper; this was corrected. The new dialog test required a JSDOM `showModal` shim; real dialog behavior was also tested in Chromium. Missing third-party Python type declarations are narrowly annotated at ONNX/tokenizer imports; the worker otherwise passes strict checking. Work's packaged browser initially failed font initialization/execute permissions; the test runner was repaired without changing application security.

### Evaluation interpretation

Frozen fixture SHA-256: `e98ba287c697a4e21a54703a9329b22502a7341ee22e681d6d490bb67d5c12bf`.

| Held-out synthetic algorithm | Precision@5 | nDCG@10 |
|---|---:|---:|
| Normalized skills | 0.9000 | 0.9289 |
| M8 structured | 1.0000 | 0.9913 |
| Semantic only (evaluation comparator, not production ranking) | 1.0000 | 1.0000 |
| M9 hybrid | 1.0000 | 1.0000 |

Gap correctness: **3000/3000**. Evidence consistency: **3000/3000**. Exact/paraphrase/alias/unrelated/sparse model scenarios were executed; state/version/retry cases are in the SQL and test suites. Runtime measurements and per-role metrics are in the JSON report. These labels are assistant-authored synthetic expectations, with **zero independent human labels**. Weights were not tuned against these labels. This is a regression gate, not “100% recommendation accuracy,” production latency or hiring-quality validation.

## 6. Safe Windows upgrade from your current M8 installation

Use PowerShell. Stop at the first failure. Keep the complete M8 folder and backup. **Copy the existing `.env` from your verified M8 installation—not an older M6/M7 `.env` and not `.env.example`.**

### A. Back up before upgrade

```powershell
Set-Location D:\Projects\Job-Portal-M8\job-portal
$Backup = 'D:\Projects\Job-Portal-M8-Backup-Before-M9'
New-Item -ItemType Directory -Force $Backup | Out-Null
Copy-Item .env "$Backup\.env"
# Stop writers while preserving DB and both volumes.
docker compose -p job-portal stop api worker
# Create binary dump inside DB container, then copy it; avoid PowerShell binary redirection.
docker compose -p job-portal exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/pre-m9.dump'
$DbId = docker compose -p job-portal ps -q db
docker cp "${DbId}:/tmp/pre-m9.dump" "$Backup\database.dump"
# Read the existing resume volume using the existing worker image; no new model build here.
docker compose -p job-portal run --rm --no-deps --user root --entrypoint sh -v "${Backup}:/backup" worker -c 'tar -C /private/resumes -czf /backup/resume-data.tar.gz .'
Get-Item "$Backup\database.dump", "$Backup\resume-data.tar.gz", "$Backup\.env"
docker compose -p job-portal stop
```

If a previous shell/environment used a different Compose project override, inspect `docker volume ls` before proceeding. Your verified volumes are named `job-portal_postgres-data` and `job-portal_resume-data`. Do not create a second project name or delete these volumes.

### B. Extract separately and preserve configuration

Extract `Job-Portal-Milestone-9.zip` into `D:\Projects\Job-Portal-M9`. It contains the `job-portal` folder.

```powershell
Copy-Item D:\Projects\Job-Portal-M8\job-portal\.env D:\Projects\Job-Portal-M9\job-portal\.env
Set-Location D:\Projects\Job-Portal-M9\job-portal
py scripts/setup-env.py
npm ci
npm run check
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --download
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --check
py -m uv run --project services/ai-worker pytest services/ai-worker/tests -q
py -m uv run --project services/ai-worker ruff check services/ai-worker scripts/evaluate-m9.py
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
npx prisma validate --schema apps/api/prisma/schema.prisma
npm run evaluate:m8
npm run evaluate:m9
npm audit
```

Expected non-DB unit totals: **284 Node tests and 60 Python tests**, with no Python model tests skipped after downloading the model. Setup preserves existing credentials. The host model download serves host tests; Docker builds its own pinned copy.

### C. Build, apply only the new migration and start

```powershell
docker compose -p job-portal config --quiet
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose -p job-portal up --build --wait --wait-timeout 180
docker compose -p job-portal ps -a
docker compose -p job-portal logs --tail 80 migrate
docker compose -p job-portal logs --tail 80 worker
npm run db:seed
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
docker compose -p job-portal exec -T worker python -m job_portal_worker.semantic --check
```

The first image build can take longer because it downloads model weights; the Compose wait timeout concerns service readiness after build. Existing migrations should be recognized as applied; **only 009** is new. The migration container should exit 0. Integration target: **7/7 files, 155/155 native PostgreSQL tests**, including the actual Python embedding worker test. This is a target for you to verify, not a Work pass claim.

The fixed Compose name causes the newly extracted project to attach to the same named volumes. Rebuilding images/replacing containers does not erase those volumes. Existing accounts, profiles, companies, jobs, bookmarks, applications, status history, resume records/files and migration history remain in place. Do not run `docker compose down -v`, `docker volume rm`, or `prisma migrate reset` against the application database.

### D. Wait for semantic tasks

After startup, the worker automatically queues current profiles and open jobs. Allow several polling cycles, then refresh Recommended Jobs. Initially seeing `structured_only` is expected while embeddings are queued. Logs should show `embedding_task` events with `committed: true` and no error code for successful work.

For a small number of profiles/jobs, this normally takes a few polls; no time guarantee is made on your hardware. Each worker processes one semantic task per loop in addition to resume work. No resume deletion or re-upload is needed. If a task is interrupted, restart the worker and allow its two-minute lease to expire.

## 7. Browser acceptance checklist

Use `http://localhost:3000` with the existing candidate and recruiter accounts. Repeat responsive checks at 1440, 1280, 1024, 768 and 390 px using browser device tools.

### Signed out and navigation

- Open `/jobs`; confirm top-right Sign in and Create account are visible and remain accessible while scrolling.
- Search a real title; apply/reset location/work mode/type/skills filters; verify applied-filter chips and cursor Next/First page behavior using enough real jobs.
- Open a job: dedicated detail page, correct company/requirements, no search form shown; Back to discover jobs works.
- Sign in from that detail and verify the safe return destination. Recruiters must not see candidate recommendation navigation.
- On mobile open/close Menu, press Escape, and verify focus returns to the toggle. Check keyboard focus and the matching-info dialog/Escape/Close behavior.

### Candidate matching and data preservation

- Confirm the existing profile, education, skills and preferences survived. Edit/save/reload normally.
- Once worker tasks finish, open Recommended Jobs; verify `Hybrid match`, 75/25 explanation, structured evidence and honest missing-required-skills labels.
- Compare an exact-skills job, a paraphrased role, an unrelated role and a similar role missing several required skills. Similar text must not fabricate required evidence.
- Change and save the profile. Immediately refresh: stale/pending evidence must cause structured fallback until processed. Repeat after a recruiter edits an open job.
- Confirm filters still exclude jobs before ranking and empty/loading/network-error states are understandable.
- Do not interpret a high score as probability of interview/hire or proof of qualification.

### Resume and application regression

- Existing `synthetic.pdf`, `synthetic.docx`, other real resumes and the historical M6 fixture should remain present.
- The historical metadata-only M6 fixture must still have no downloadable file.
- Upload a supported real document; verify uploaded → processing → review state; review/correct/confirm; no silent profile overwrite before confirmation.
- Download an authorized safe private file and confirm it opens. Confirm processing/failed/retry/retained-by-application messages remain accurate.
- Save/unsave a job and check Saved jobs; a closed saved job should remain clearly non-applicable.
- Select a ready real resume, review the profile/contact disclosure, submit once and verify the success notification/application row.
- A duplicate attempt remains denied. Closing a job still denies new applications.
- Open an old M6/M7/M8 application. Its submitted profile/job/resume snapshot and history must be unchanged after current profile/job edits and embedding generation.
- Withdraw a permitted application; confirm terminal state and reapplication prohibition remain intact.

### Recruiter

- Verify company data and editable fields survived, including the previously saved city.
- Open Manage jobs & applicants; check real status badges/version/requirements, filters, empty states and New draft.
- Create/edit/save/publish/close a job. Check reload persistence and stale-tab conflicts. New/edited open jobs should eventually get fresh embeddings without affecting applications' frozen evidence.
- Open owned-job applicants; filters use submitted skills, not current candidate profiles. Review the snapshot/resume, update only permitted statuses, and verify the event timeline.
- Candidate sees the new status. Terminal-state controls remain restricted.
- Another recruiter cannot read/change this job's applicants or download arbitrary candidate resumes. Candidates cannot access recruiter recommendation/applicant operations. Existing CSRF failures remain denied.

### Restart, concurrency and failure

- Run the native integration suite: it exercises duplicate queue creation, simultaneous claims, expired leases, stale attempts/source revisions, bounded retry and vector permissions.
- Stop the worker, save a profile/job revision, then restart the worker. Verify durable queued work completes; no DB reset.
- If interrupted while processing, wait for lease expiry and ensure only a current attempt commits.
- On a disposable local test environment, temporarily point `EMBEDDING_MODEL_ROOT` at an absent directory: worker model initialization must fail safely and existing recommendations must fall back. Restore the valid model path and restart. Do not delete your resume volume to test failure.
- For exhausted tasks, fix the cause and save a new affected profile/job revision. Confirm fresh processing; no infinite retries.

## 8. Rollback and limitations

If acceptance fails, stop the new API/worker and retain logs plus the error. Do not delete volumes or edit applied migration 009. M9's added tables/functions/index do not invalidate M8's schema; the preserved M8 images/source can run with the additive schema, leaving unused semantic data. Switching back requires rebuilding/starting the old M8 folder with the same `.env` and `-p job-portal`; do not run a destructive down migration. Restore backups only as a deliberate recovery operation into a separate recovery environment first—never casually overwrite new user data.

Known boundaries:

- Native PostgreSQL 17/pgvector 0.8.1, Docker runtime/model build, persisted Windows data and real browser workflows still require your verification.
- Ranking quality has synthetic evidence only; independent labels and production performance/load evaluation remain future work.
- Exact ranking loads eligible job metadata in a batched query and computes cosine in PostgreSQL; very large catalogs need measured query/ranking optimization later. It does not load all vector arrays into Node.
- No candidate/recruiter analytics dashboard was added because broad dashboard aggregates were outside existing contracts. No fake data was substituted.
- Existing browser confirmations remain in sensitive historical flows; the new matching-info dialog is native and accessible. A universal dialog rewrite was not used to risk auth/withdrawal regressions.
- No M10 recruiter AI ranking, advanced explainability expansion, or later production deployment work was started.

**Definition of done:** M9 code, cumulative packaging, Work unit/model/evaluation/presentation checks and additive migration diagnostics are complete. The entire end-to-end M9 acceptance gate is **not yet satisfied** until you verify native integration, Docker, preserved data and the checklist above. Remote CI/staging remain pending.

M10 will extend explainable recommendations according to the original roadmap, after M9 local acceptance. It has not been started.

## 9. Release contents

The exact changed/added file list is in `docs/milestone-9-files.txt`. Machine-readable verification is in `docs/milestone-9-verification.json`. The cumulative archive contains source, dependency locks, fixtures and all migrations; it excludes `.env`, dependencies, private uploads and model binaries. `RELEASE.json` at the archive root identifies the source commit. The download guide records the archive SHA-256.
