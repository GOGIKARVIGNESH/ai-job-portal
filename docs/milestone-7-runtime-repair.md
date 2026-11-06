# Milestone 7 Docker worker storage repair

This cumulative release repairs the runtime failure after the previous corrected M7 passed your Windows **5/5 PostgreSQL suites, 120/120 tests**. M7 browser acceptance is still pending. M8 has not started.

## Root cause and correction

`pipeline.py` computed `Path(__file__).resolve().parents[4]` before using the absolute storage override. Docker installs it at `/app/src/job_portal_worker/pipeline.py`, which has no parent index 4. Both task processing and maintenance had this defect. The exception occurred before the database claim, so this failure itself did not consume an attempt or change the queued resume.

API and worker now share these rules:

- Absolute `RESUME_STORAGE_ROOT`: use directly, independent of source/install location. Compose still sets **`/private/resumes` for both services**, on the same existing volume.
- Relative setting or default `.private/resumes`: walk upward from the working directory to a project root containing `package.json` with name `job-portal` and `compose.yaml`. This supports repository-root, npm workspace and Python worker-directory commands on Windows and Linux.
- Outside a checkout, require an absolute setting. Empty settings are rejected. There is no fallback that silently creates a second storage location in an installed package.

UUID object keys, private permissions, file hashing, ownership checks, non-public storage, task leases, retries and application snapshots are unchanged. No uploaded file is moved. The `.health-*` storage probe writes/reads/deletes only its own temporary file; it never reads an existing resume or consumes a task.

Health previously meant database availability plus loop liveness, even when the pipeline failed. Now `--check` requires database access, a successful storage probe, and a recent successful pipeline iteration. A caught pipeline exception removes that heartbeat immediately; successful later iterations restore it. `--check-db` deliberately remains database-only. A malformed individual document can still fail normally without making the whole worker unhealthy.

Unexpected failures log `pipeline_unavailable` with stage, exception type, module/function and line. No exception message, SQL, credentials, filesystem path or resume text is logged. Dependency logs distinguish database state from pipeline readiness.

Source-depth audit: removed all worker runtime `parents[n]` and API storage module-depth assumptions. The remaining `parents[1]` references are repository-only setup/smoke scripts; the parser test uses its repository fixture layout. API web assets use the intentionally mirrored `apps/api` / `apps/web/dist` build layout in the Dockerfile, covered by the built-artifact smoke check. These are not installed-worker storage assumptions.

## Changes from the previous corrected M7 release

Baseline commit: `071a010e63ee429c8c98f8aa6f2708f28b1526ca`.

1. `.env.example` — document storage path semantics; no change to your environment file.
2. `apps/api/src/resumes/storage.ts` — portable storage root resolver.
3. `apps/api/tests/storage-root.test.ts` — six API resolution regressions.
4. `services/ai-worker/src/job_portal_worker/storage.py` — shared worker resolver and private storage probe.
5. `services/ai-worker/src/job_portal_worker/pipeline.py` — use resolver for processing and maintenance.
6. `services/ai-worker/src/job_portal_worker/__main__.py` — pipeline readiness and safe diagnostics.
7. `services/ai-worker/tests/test_storage.py` — fifteen worker storage, shallow-layout, health, failure and recovery regressions.
8. `services/ai-worker/README.md` — runtime configuration and health semantics.
9. `docs/milestone-7-runtime-repair.md` — this guide.
10. `README.md` — link to current repair guide.

**No migration was added or changed.** All seven migration SQL files, including `202611020007_resume_pipeline`, were compared byte-for-byte with the previous corrected release. The Prisma schema, Compose configuration and both volume definitions are unchanged. Existing M6 lock permissions and all 120 integration assertions remain intact.

## Checks actually executed here

| Check | Result |
| --- | --- |
| `npm run check` | PASS: 13 files, 193/193 tests; Prisma generation, lint, typechecks, script check and production builds passed |
| Python Ruff | PASS |
| Python mypy | PASS, 6 source files |
| Python pytest | PASS, 47/47 tests; existing pypdf `add_js` deprecation warning |
| Prisma schema validation | PASS |
| `npm audit --json` | PASS: 0 vulnerabilities |
| `npm run test:integration` | Attempted: 5 suite setup failures, 120 skipped; connection refused at 127.0.0.1:5432. Zero native PostgreSQL passes here |
| `npm run test:db` | Attempted; database unavailable |
| Built runtime smoke with `EXPECT_READY_STATUS=503` | PASS: live 200, deliberate DB-outage readiness 503, unknown route 404, root 200, JS/CSS delivery and API/worker shutdown |
| Migration comparison / `git diff --check` / ZIP integrity | PASS |
| Docker, real queue recovery, browser acceptance | Not executed here: Docker/PostgreSQL binaries unavailable |
| Remote GitHub CI / staging | Pending, not executed |

The earlier **120/120 native PostgreSQL passes are your verification of the previous corrected release**, not a claim that this repair ran against PostgreSQL here. Regression tests exercise container-style storage configuration and shallow module paths, but do not replace actual Docker acceptance. M7 is not yet fully accepted.

## Safe Windows repair from your CURRENT corrected-M7 state

Keep the old project folder until acceptance. Do not reset, delete volumes, prune volumes, run `down -v`, delete the stuck resume, or re-upload it as a normal repair step.

### 1. Stop writers and back up the current data

In PowerShell at your CURRENT corrected-M7 project root:

```powershell
docker compose stop api worker
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m7-before-storage-repair.dump'
docker compose cp db:/tmp/m7-before-storage-repair.dump .\m7-before-storage-repair.dump
docker compose cp worker:/private/resumes .\m7-resume-files-before-storage-repair
docker compose stop
```

Confirm each command succeeded. Keep those backups outside the new extraction directory. The backup is precautionary; normal upgrade does not restore or replace either volume.

### 2. Extract and preserve configuration

Extract `Job-Portal-Milestone-7-Runtime-Fix.zip` separately. **Copy the existing `.env` from your CURRENT corrected-M7 project into the new project root.** Do not substitute `.env.example` or an older M6 environment file. Preserve any existing Compose overrides/project-name settings too.

The unchanged Compose project name is `job-portal`; it reconnects `job-portal_postgres-data` and `job-portal_resume-data`. A different project name would select different volumes, so do not change it. Compose explicitly mounts the private volume at `/private/resumes` for both API and worker. Do not copy backup files over the live volume.

### 3. Verify and restart from the NEW root

Run each command in order and stop on a failure:

```powershell
npm ci
npm run check
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
py -m uv run --project services/ai-worker pytest services/ai-worker/tests
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
docker compose ps -a
docker compose exec -T worker python -m job_portal_worker --check
docker compose logs --tail 80 worker
npm run test:integration
npm run test:db
npm run smoke
```

No new migration should apply; the migration runner verifies the existing seven. Reference reseeding is not required for this repair. Automated targets: **193 Node tests, 47 Python tests, 5/5 PostgreSQL suites and 120/120 integration tests**. Do not count skipped tests as passes.

### 4. Resume browser acceptance using the already queued upload

1. Sign in as the existing candidate and open resume management. Do not delete or recreate `synthetic.docx`.
2. After worker startup, refresh/poll its status. It should leave `uploaded` and reach its extracted review state. The processing state may be brief.
3. Check worker logs for a committed `resume_task` event and `pipeline: ready`; there should be no repeating `pipeline_unavailable`.
4. Review actual extracted content, correct/confirm it, and verify readiness persists after reload.
5. Download the authorized DOCX and compare it to the original; also verify a real PDF upload/extraction/download.
6. Submit an application with the real confirmed resume. Verify the owning recruiter can review the permitted snapshot/download and historical M6 application evidence remains unchanged.
7. Check another candidate and unrelated recruiter still cannot access the resume. The metadata-only M6 fixture must remain non-downloadable.
8. Continue the earlier M7 browser checklist, including parse failure/retry, immutable application history and review conflicts.

The durable queued task/file are preserved and should be processed after restarting the fixed worker. If it does not progress, capture the new sanitized event (stage/type/location/line), `ps -a`, and status. Do not reset the database or delete the upload. Queue recovery in your actual Docker environment remains the final verification gate.

M8 remains out of scope and has not begun.
