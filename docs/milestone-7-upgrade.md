> Corrected M7 release: see [the correction handover](milestone-7-correction.md). All seven applied migrations remain unchanged. M7 local verification is still pending after the user-reported integration failures.

# Milestone 7 — private resume pipeline

Release date: 2026-11-02. Baseline: corrected M6 commit `07762fb`, migrations through `202611020006_resume_lock`.

The user verified corrected M6 on Windows: 91/91 PostgreSQL tests, healthy Docker services, successful applications, status history, withdrawal and duplicate prevention. That baseline is complete. This M7 release is implemented and has passed the non-database checks listed below. **M7 is not yet locally accepted: native PostgreSQL/Docker and browser verification remain pending.** Remote GitHub CI and staging remain pending. M8 has not started.

## What is implemented

- Actual private PDF/DOCX upload, maximum 5 MiB per file and 6 MiB multipart request. One file per request. Authenticated candidate only, Origin/CSRF checks, database-backed upload throttle (default 10 attempts/hour/user).
- Extension, declared media type, signature, empty/oversized-file and filename checks at upload. Structural parsing occurs asynchronously; HTTP 202 means stored/queued, **not validated or ready**.
- UUID object keys, exclusive private writes, SHA-256 integrity verification, no public storage route, no filesystem paths in API responses, authenticated attachment downloads with `no-store` and `nosniff`.
- Durable PostgreSQL parsing and cleanup tasks; atomic claims, leases, heartbeats, bounded attempts and stale-attempt fencing. No in-memory queue is authoritative.
- Real text extraction with pinned pypdf 6.21.4 and bounded DOCX ZIP/XML parsing with defusedxml 0.7.1. PDF limit: 30 pages. DOCX: 200 entries, 20 MiB expanded total, 8 MiB per entry, ratio ceiling 200. Unsupported compression, duplicate archive names, traversal members, encrypted documents, active content and external DOCX relationships are rejected.
- Disposable parser process, 30-second wall deadline, Linux 25-second CPU and 512 MiB address-space caps. Docker worker uses an internal network with database access and no ordinary Internet egress. The parser receives no database URL and never fetches external resources. Host development is not equivalent to this container network isolation.
- Review/correction UI reuses the existing strongly typed profile editor. Candidate explicitly confirms before profile changes and resume readiness. Stale profile/resume revisions produce conflicts and roll back the transaction.
- Candidate-owned status/extraction/retry/removal; owner downloads; recruiter downloads only when an application for a job owned by that recruiter references the resume. Withdrawn applications remain retained evidence.
- Real ready resumes integrate with the M6 selector and application review. New snapshots include selected resume metadata/hash/revision and skill provenance references. Existing M6 snapshots, application histories and fixtures are not rewritten.

This is a controlled-demo parser, not malware scanning, OCR, an LLM parser, or a claim of perfect extraction. Malware scanning and unrestricted public-launch hardening remain later gates. Use the included synthetic fixtures initially.

## Extraction, correction and provenance

Automatic extraction retains normalized text, simple heading-grouped section evidence and catalog skill matches with exact quotes/offsets. It deliberately does not guess employers, dates, degrees or contact information. All existing profile fields—name, summary, target role, education, experience, projects, certifications, skills and preferences—are editable during review. Contact email remains the authenticated account's email.

The UI starts from the saved profile. “Add suggested skills” explicitly merges catalog suggestions into that review draft. Other section text remains available as source evidence for candidate entry/correction. Confirming replaces editable profile sections using the existing M4 validation and expected profile version; it never silently imports data during upload or processing.

The resume retains the original automatic skill proposal, accepted evidence snippets, the candidate-confirmed profile, parser version and confirmation time. Accepted automatic skill IDs receive `source=resume` and the resume evidence reference; other confirmed skills remain manual. The proposal and confirmed profile can be compared to distinguish corrections. Raw full text is not copied into application snapshots or retained review provenance.

Default raw extraction draft retention is 30 days from processing, renewed to 30 days after confirmation. Expired drafts are removed; the candidate may still manually review a structurally safe document. Failed uploads and unreferenced orphan files expire after 24 hours. Reviewed evidence and application-attached files are retained. `RESUME_DRAFT_DAYS` (1–365), `RESUME_FAILED_HOURS` and `RESUME_ORPHAN_HOURS` (1–168) configure these defaults; the UI states the defaults and that operators may configure them.

No embedding task or matching work is enqueued in M7: that part of the eventual confirmation architecture waits for the approved later matching milestones.

## Storage and lifecycle

Docker mounts a new named volume, normally `job-portal_resume-data`, at `/private/resumes` in API and worker. Both run as UID 1000. PostgreSQL stays in the **existing** `job-portal_postgres-data` volume. Neither volume is a static web directory. Upload filenames are display metadata; UUIDs are the storage paths. The local development default resolves to the project-root `.private/resumes` directory in both services; an absolute `RESUME_STORAGE_ROOT` may override it. The private directory is excluded from Git and Docker build context.

Bytes are written and synced before the database function atomically creates metadata and a task. If the database fails or commit acknowledgement is ambiguous, bytes are left for reconciliation rather than risking deletion of a committed object. The worker removes UUID-named objects older than the orphan grace period only after a successful database check confirms no reference. If storage is missing or hash verification fails, the system returns an explicit error; it does not silently fabricate data.

Deletion locks the resume, rejects application-attached files with `409 RESUME_RETAINED`, marks other records deleted and cancels active parsing before queuing cleanup. The cleanup worker removes bytes and then metadata. Repeated cleanup is safe. A crash between these steps leaves a recoverable task. If three cleanup attempts are exhausted, operator attention is required; retain the metadata and repair storage before requeuing the failed cleanup task. Do not delete retained application evidence.

An object-storage migration can retain opaque keys, ownership metadata, hash checks and task transactions, replacing the filesystem adapter and worker fetch/cleanup operations. No object-storage provider or staging deployment is claimed here. Back up the database **and** resume volume together after M7; a database-only backup cannot restore uploaded file bytes.

## States, concurrency and retries

Normal path: `uploaded → processing → needs_review → ready`. A valid but text-empty/scanned document becomes `manual_review`; explicit candidate entry and confirmation are required. A malformed, encrypted, active-content, oversized-expanded, timed-out or otherwise rejected document becomes `failed` and cannot be downloaded or confirmed. Correct the document and upload a new version.

A storage access failure queues a bounded retry: at most three total attempts, with 30s and 120s delays before attempts two and three. “Retry now” only accelerates an already queued retry; it cannot reset attempts or interfere with an active attempt. Parser timeout/structural failure is terminal because retrying identical hostile bytes is not useful. A worker crash leaves a 60-second lease; after expiry, another claim increments the attempt token. Heartbeats run during long parsing. A stale attempt cannot publish results. A worker may physically overlap an expired process briefly after a fault, but only the current leased attempt can commit.

Claims lock tasks and use `FOR UPDATE SKIP LOCKED`; resume locks are acquired without waiting under a task lock to avoid lock-order inversion with deletion. Profile confirmation uses profile-before-resume locking, consistent with application submission. Task dedupe keys and extraction uniqueness prevent duplicate rows. Each upload—including identical bytes—creates a distinct immutable resume ID/version, with one task for that upload. The displayed revision changes with processing/review state; upload identity and timestamp distinguish separate uploaded versions.

## New migration and preserved history

Only **`202611020007_resume_pipeline/migration.sql`** is added.

It adds resume revision, safe-file/error and reviewed-provenance fields; immutable resume identity checks; an owner/date index; extraction/parser uniqueness; scoped API and worker functions; and cleanup/retention handling. It also replaces the existing role guard's function body with the same checks using `public.users`, because the new functions' restricted search path cannot resolve its former unqualified table reference. This is in the new migration, not an edit to old migration files.

The owner migration runner grants EXECUTE on only the required functions. API and worker still cannot directly INSERT/UPDATE/DELETE resume records or directly modify task/extraction rows. The M6 `lock_application_resume` function and `User.candidate` correction remain intact.

All six old migration files were compared byte-for-byte with corrected M6 commit `07762fb` and are unchanged:

| Migration | SHA-256 |
|---|---|
| `202611010001_initial` | `f49127280463b588444792adb1d26a4b9367466d7955a099e9ff3779737fd9fc` |
| `202611010002_integrity` | `0e8e9fc0819e18158b509eb7add6ddc85198fd6c72de6fa6b0d7e37a338a4f8f` |
| `202611010003_profiles_companies` | `5f8c85e7bd7afae58aeb2b92a5d4f70af88b9b28df9f28e9b57f3e7af75467c7` |
| `202611010004_jobs_search` | `97245785f4d0b82ee51c47854963e077660bd4fb3d6c1c4ee3dc3856b30c4271` |
| `202611020005_applications_bookmarks` | `c1ec312a01c94df059fb5986ed6b0675430c14b2c474f1c3137da06827f05889` |
| `202611020006_resume_lock` | `e268e7544e4d2856f0cac77d07b8b074087fd46baada571646c096b326f7af86` |

## API and components

All routes retain `/api/v1`, existing error envelopes, session cookies and CSRF/Origin rules.

| Route | Behavior |
|---|---|
| `POST /resumes` | Candidate multipart `file`; 202 `{id,status,statusUrl}` inside `data` |
| `GET /resumes` | Existing M6 candidate-only nondeleted metadata listing, now includes real uploads |
| `GET /resumes/:id/status` | Owner status/revision, safe error, warnings, retry availability |
| `GET /resumes/:id/extraction` | Owner draft proposal/evidence/parser; expired/unavailable draft returns 404 |
| `POST /resumes/:id/confirm` | `expectedProfileVersion`, `expectedResumeVersion`, `correctedProfile`; atomic profile save and ready state |
| `POST /resumes/:id/retry` | M7 supporting operation: `expectedResumeVersion`; accelerate queued retry only |
| `GET /resumes/:id/download` | Owner or authorized job recruiter; safe validated bytes as attachment |
| `DELETE /resumes/:id` | Owner; 202 queued cleanup or 409 retained evidence |

The explicit resume revision is an additive concurrency field on the M1 confirmation contract. Correction uses the same M4 profile schema. No applications, jobs or matching API contracts are removed.

New modules: `apps/api/src/resumes/{routes,storage}.ts`, `apps/web/src/resumes/{api,ResumeManager,ResumeReview}.tsx/ts`, `packages/contracts/src/resumes.ts`, Python `parser.py` and `pipeline.py`. The existing profile editor accepts typed load/save hooks; the candidate account contains the resume manager; application detail exposes authorized real-resume download. There is no major design overhaul.

## Checks actually executed

| Check | Actual result |
|---|---|
| `npm run check` | PASS: generation, contracts build, ESLint, API/web/contracts type checks, M6 fixture script check, **183/183 tests in 11 files**, all production builds |
| `uv run ruff check .` | PASS |
| `uv run mypy src` | PASS, 5 source files |
| `uv run pytest` | PASS, **32/32 tests**, including real PDF/DOCX parser subprocesses; one deprecation warning in the hostile-PDF test fixture (`add_js`) |
| `npx prisma validate --schema apps/api/prisma/schema.prisma` | PASS |
| `npm audit --json` | PASS, 0 vulnerabilities |
| `npm run test:integration` | Attempted; database setup failed with `ECONNREFUSED 127.0.0.1:5432`; **5 suites failed setup, 120 tests skipped, zero PostgreSQL test passes claimed** |
| `npm run test:db` | Attempted; failed because PostgreSQL was unavailable |
| `EXPECT_READY_STATUS=503 python3 scripts/check-runtime.py` | PASS: live 200, ready 503 as expected without DB, unknown API 404, root 200, compiled assets served, API/worker startup/shutdown |
| `docker compose config --quiet` | Unavailable: `docker: command not found`; no image build/start or Docker health pass claimed |
| Focused embedded PostgreSQL diagnostic | PASS for upload, narrow grants, task claims, expired-lease recovery, stale-result fencing, review conflict/confirmation, M6 lock, cleanup. This used PGlite with unused embedding columns represented as text; **not** native PostgreSQL/pgvector, multi-session concurrency, or the integration suite |
| Compose YAML structure assertions | PASS for YAML shape, unchanged PostgreSQL mount, internal worker network declaration; not Docker validation |
| `git diff --check` | PASS |
| Existing migrations and old test files | Six migrations unchanged; original M3–M6 integration tests not weakened or replaced |
| Browser, remote CI, staging | Not executed here; pending |

During implementation, a lint failure, a test Buffer type mismatch and the trigger/search-path interaction were found and fixed. Review also caught repeated removal cancelling its own cleanup task; cancellation is now restricted to parsing tasks, with repeat-removal coverage. A runtime smoke attempt also exposed the existing harness signaling both uv and its Python child: the worker logged clean shutdown but the launcher exit code failed the assertion. The harness now signals the worker process directly and retains both the zero-exit and shutdown-event assertions. The corrected smoke check passed. Final listed code checks passed. `npm ci` is part of your upgrade procedure below; it was not re-executed in this M7 session. Docker/native PostgreSQL were absent; an attempted package-manager install also failed in this environment. That does not indicate a problem with your verified Windows environment.

The 120 PostgreSQL tests comprise the unchanged 91-test baseline plus 29 M7 tests. M7 tests use real database roles, isolated disposable databases and the actual Python worker; they do not replace queue/persistence with mocks. They cover upload/limits/CSRF/roles, owner isolation, private downloads, tasks/claims/leases, parsing, failed states, retry recovery, corrections/provenance, stale and concurrent confirmation, cleanup, immutable metadata, application integration and history preservation. Existing M6 suites continue covering legacy fixtures, race submission prevention and application history.

## Safe Windows upgrade from corrected M6

Use PowerShell. Run each command separately and stop on failure. Keep the old folder and backup until M7 is verified.

1. In your **currently verified corrected M6 folder**, with Docker Desktop running, record the existing volume name and back up PostgreSQL while application writers are stopped:

```powershell
docker compose stop api worker
$dbContainer = docker compose ps -q db
docker inspect $dbContainer --format '{{range .Mounts}}{{println .Name " -> " .Destination}}{{end}}'
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m6-before-m7.dump'
docker compose cp db:/tmp/m6-before-m7.dump .\m6-before-m7.dump
docker compose stop
```

Verify that the copied dump exists and is nonempty. Keep it outside the new extracted project. Do not use PowerShell text redirection for the binary dump.

2. Extract `Job-Portal-Milestone-7.zip` into a separate folder. **Copy the `.env` from the corrected M6 installation you just verified**, into the extracted `job-portal` project root. Do not substitute `.env.example`, create fresh credentials, or copy from an older unrelated release.

3. Keep the same Compose project identity. This project's `name: job-portal` normally reuses `job-portal_postgres-data` even when extracted to a new directory. If you used `COMPOSE_PROJECT_NAME` or `-p` previously, retain that exact override on every command. Confirm the existing volume before starting; do not run old and new project writers concurrently.

4. From the new project root, run:

```powershell
py scripts/setup-env.py
npm ci
npm run check
py -m pip install uv==0.13.4
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
py -m uv run --project services/ai-worker pytest services/ai-worker/tests
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
npm run db:seed
npm run test:integration
npm run test:db
npm run smoke
docker compose exec -T worker python -m job_portal_worker --check
docker compose ps -a
```

The Python setup is now needed on the host for M7 integration tests: those tests launch the real worker against their isolated PostgreSQL test databases. On Windows they invoke `py -m uv`; Docker's worker still uses its own installed environment. `uv` installs the required Python version if needed. Existing Node/npm version requirements are unchanged. No fixture command is needed to apply with a real M7 resume.

Expected local outcomes—not claimed here: 120/120 integration tests across five files; DB/pgvector check passes; smoke readiness 200; healthy API/DB/worker; successful migration container. The migration runner applies only 007 on your corrected M6 database and reinstates narrow grants. Seeding creates reference skills, not accounts.

5. Confirm the database volume is still the recorded original. M7 additionally creates `job-portal_resume-data`. Existing users, sessions, profiles, companies, jobs, bookmarks, applications and status history should remain. Verify the old M6 application in the checklist below.

**Never run `docker compose down -v`, volume pruning, `prisma migrate reset`, database recreation, or account recreation as this upgrade.** If migration/startup fails, stop and keep the volumes/backup intact. Do not edit applied migration files or mark a failed migration successful without diagnosing it. For port 5432 conflicts, stop the separate Windows PostgreSQL service as you did for M5; do not delete Docker data.

After M7, take coordinated backups by stopping API/worker writers, taking the database dump as above, and copying `/private/resumes` from the worker container with `docker compose cp worker:/private/resumes .\resume-files-backup`. Restart with `docker compose start api worker`. Keep backups private. Restore procedures and staging must be verified separately.

## Browser/manual checklist

Use synthetic fixtures from `fixtures/resumes` first. Use separate browser profiles for candidate A, candidate B, owning recruiter R and unrelated recruiter S.

### Candidate upload and review

1. Sign in with your existing M6 candidate. Confirm the existing profile/applications remain.
2. Open **Your private resumes**. Upload `synthetic.docx`; expect a queued message, then `processing`, then `needs_review`. A fast worker may move through intermediate states between polls.
3. Refresh the browser; the upload and state must persist. Verify the candidate profile has not changed merely from uploading.
4. Download the private validated file as candidate A; confirm it matches the uploaded document and has no public URL.
5. Open **Review and correct**. Expand source text, inspect parser warnings and evidence. Add suggested skills if desired. Check/edit name, summary, role, education, experience, projects and certifications. Set at least one catalog skill and target role for applying.
6. Confirm the corrected profile and resume. Expect `ready`, a saved profile and success feedback. Refresh; both must persist.
7. Repeat with `synthetic.pdf` to verify actual PDF extraction. Upload a second document and confirm it appears as a separate upload; the older one must remain.
8. Open the same review in two tabs before confirmation. Confirm once, then save the stale tab. Expect 409 conflict and no silent overwrite. Reload/close that review before continuing.
9. Delete an unsubmitted resume; expect cleanup acceptance, disappearance from active list, then eventual private object/metadata cleanup.

### Real application and historical M6 regression

1. Recruiter R publishes an open job if necessary; candidate A selects a **real ready M7 resume**, not the controlled fixture.
2. Review and submit; expect 201, `submitted`, application version 1 and one initial history event.
3. R opens the applicant, checks the submitted profile and downloads the submitted real resume.
4. Attempt to delete that resume as A: expect `409 RESUME_RETAINED` and an explanation.
5. Edit the current profile and upload/confirm another resume. Reopen the old application: submitted profile/job/resume snapshot and history must remain unchanged.
6. Verify the already-existing M6 controlled-fixture application still opens with its previous snapshot/history/terminal state. Its fixture remains metadata-only; a download is not fabricated.
7. Recheck duplicate prevention, recruiter reviewing/shortlisting, candidate status visibility and withdrawal/terminal-state rules. Use a fresh job when testing a new application; withdrawal does not permit reapplication.

### Failures, restart and retry

1. Upload `disguised.pdf`: immediate validation error, no successful resume.
2. Upload `corrupt.docx`: may return 202 because the ZIP signature matches, then must become `failed`; no download/confirmation.
3. Upload `encrypted.pdf`: queued validation then failed with `ENCRYPTED_PDF`.
4. Upload `blank.docx`: `manual_review`; no fabricated extracted text. Enter supported fields and explicitly confirm if the document is appropriate.
5. Try an empty or >5 MiB file: rejected. After ten upload attempts in an hour, the default per-user throttle returns 429; use another synthetic test account or wait for expiry rather than disabling controls.
6. Stop the worker, upload a valid synthetic document, then start it:

```powershell
docker compose stop worker
# Upload the file in the browser while the API and DB remain running.
docker compose start worker
```

The queued task must survive and finish. To test multiple consumers on disposable synthetic uploads, run `docker compose up -d --scale worker=2`, then restore `--scale worker=1`. Verify no duplicate extraction records and no conflicting results. These commands preserve volumes.

7. The integration test “persists storage failure, accelerates a bounded retry, and succeeds after restoration” temporarily hides **only its isolated temporary fixture**, restores it, and runs the real worker. Use its passing result for failure → retry → success verification. Do not rename or corrupt live application evidence to simulate failures. Deterministically corrupt documents do not expose a retry-reset loop; upload a corrected version.

### Direct authorization/security checks

1. While signed out, request `/api/v1/resumes/<A-resume-id>/download`: expect 401.
2. As candidate B, request A's status/extraction/download URL: expect 404. Try B's direct confirmation/deletion requests with A's ID: denied, no change.
3. Recruiter S must receive 404 for A's download. Recruiters cannot upload or access candidate extraction/status management. R may download only after an application for R's owned job references the resume.
4. Repeat state-changing requests without the CSRF header or with a different Origin: expect 403. Do not use an admin database connection to simulate an authenticated browser user.
5. Forged/malformed IDs, filename paths, invalid MIME/extension combinations and valid extensions on invalid content must be rejected or normalized safely; no storage path must be returned. Check API/worker logs contain task/error identifiers, not resume text or credentials.
6. Verify login/logout/session persistence, profiles, companies, jobs/search, bookmarks and application workflows still operate. The 91 unchanged baseline tests are part of the 120-test suite.

## Definition of done and next milestone

M7's code, validation, storage, tasks, parser, review UI, application integration and automated test coverage are implemented. Non-database tests and builds passed. **The complete M7 definition of done is not yet demonstrated:** native PostgreSQL multi-connection behavior, Docker volume/network/permission behavior, and end-to-end browser acceptance must pass locally. Report any failing command and its safe error output before proceeding.

M8 will implement the approved matching baseline (structured evidence and TF-IDF baseline work/evaluation as specified in M1). It has not been implemented. No recommendations, embeddings, semantic ranking, hybrid scoring or major UI redesign are included in M7. Stop here until local M7 verification is complete.
