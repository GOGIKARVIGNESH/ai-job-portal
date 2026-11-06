# Corrected Milestone 7 — integration setup and binary download checks

Date: 2026-11-02. Original M7 source: `e4156e6552f4e2f1fcbd9263c714c32c95acf907`.

M7 remains **not locally verified**. The user reported 88 passed, 1 failed and 31 skipped tests across five suites (three passed, two failed). Docker startup, all seven migrations, preserved PostgreSQL storage, the new resume volume, Node checks and 32 Python tests had passed locally. The two reported failures are addressed here; native PostgreSQL and browser acceptance still require rerunning locally. No M8 work is included.

## Root causes and corrections

### Historical integration fixture versus current Prisma model

The M6 application suite intentionally builds an M5 database with migrations 001–004, inserts old users/profile/company/job/resume/application/history/session data, and then invokes the normal migration runner twice. This is a real data-preserving upgrade test, not a failure of your persistent database's migration container.

The fixture used the **current generated Prisma Resume model** to create a resume while that isolated database still had the **historical M5 schema**. Current model operations can reference new scalar/default/return fields such as `version`; that column does not exist until 007. Setup therefore failed before reaching its existing full-chain migration calls.

The historical fixture now uses parameterized SQL naming only M5 columns and returning only `id`, in `tests/support/historical-fixtures.ts`. The same candidate, object key, filename, media type, size, hash and ready status are inserted before the upgrade. The existing runner then applies 005, 006 and 007, preserving the actual historical-upgrade coverage. Applying M7 before inserting the legacy fixture would make that upgrade test less meaningful, so that was not used.

**Scope of the M6 suite-file edit:** one helper import and one call in `beforeAll` provisioning replace the incompatible fixture creation. None of its test cases, assertions, concurrency checks, fixture values, migration order, or test count changed. The entire `describe(...)` test body was compared with the original M7 release and remains identical. This is a setup/infrastructure correction; the suite file itself is not claimed byte-for-byte unchanged.

All five provisioning paths were reviewed:

| Suite | Provisioning path |
|---|---|
| Authentication | Full migration runner, isolated reset test, full runner again |
| Profiles | M3 fixture schema, then full runner before tests |
| Jobs | M4 fixture schema, then full runner before tests |
| Applications | M5 fixture schema, historical SQL fixture, then full runner before tests |
| Resumes | Full runner before tests |

All ordinary test operations therefore run after the complete migration chain. Earlier fixture stages deliberately use earlier schemas. The other historical setup operations were inspected for M7-column assumptions; only the resume-model fixture was affected. No production migration is needed.

### DOCX response parsing

The endpoint already authorizes the request, verifies the stored file's SHA-256 and sends its actual Buffer with the DOCX media type, attachment disposition, `no-store` and `nosniff` headers. Candidate and authorized-recruiter requests converge on this same byte-delivery path.

A local HTTP reproduction returned status 200 and content length 647 for the 647-byte synthetic DOCX, while Supertest/Superagent's automatic parsing produced an empty `body` object and a decoded text field. `{}` was the test client's parsed representation, not evidence that Express sent JSON `{}`. The installed client has an explicit PDF binary parser but no corresponding DOCX parser.

The integration download requests now use `.buffer(true).parse(binaryResponse)`. The parser collects Buffer chunks without UTF-8 decoding. The original equality-to-DOCX assertion remains and is strengthened with Buffer, media type and length checks. The existing PDF extraction test now also verifies downloaded PDF bytes. The authorized-recruiter integration path now compares the DOCX bytes, not only HTTP status. Unauthorized paths remain asserted.

Four additional non-database HTTP tests exercise the **actual production resume route and private filesystem** for candidate/recruiter × PDF/DOCX. They verify exact bytes with both the explicit Supertest parser and an independent native `fetch(...).arrayBuffer()` client. Their metadata/auth lookup uses test adapters; these tests establish HTTP/file behavior, **not real PostgreSQL ownership enforcement**. The real-role integration tests remain required and are not replaced.

## Migration/data status

**Migration 007 is byte-for-byte unchanged.** All six M1–M6 migrations are also unchanged. There is no 008 migration, schema change, production route change, storage change, new permission grant, or dependency change in this correction.

Keep the already-applied `202611020007_resume_pipeline` entry. Do not edit its checksum, delete migration records, reset PostgreSQL, recreate accounts or replace either volume. Existing M6 applications and M7 uploaded files remain the data to preserve.

## Every changed source file from original M7

| File | Change |
|---|---|
| `apps/api/tests/applications.integration.test.ts` | Historical `beforeAll` fixture import/call only; all test bodies unchanged |
| `apps/api/tests/support/historical-fixtures.ts` | New parameterized historical-schema fixture helper |
| `apps/api/tests/resumes.integration.test.ts` | Explicit binary response parsing; stronger DOCX/PDF/recruiter byte assertions; still 29 tests |
| `apps/api/tests/support/binary-response.ts` | New binary-only HTTP response collector |
| `apps/api/tests/resume-download.test.ts` | Four HTTP/file regression tests with independent fetch verification |
| `README.md` | Corrected-release notice/link |
| `docs/milestone-7-upgrade.md` | Notice identifying the correction guide as current for this upgrade |
| `docs/milestone-7-correction.md` | This diagnosis, verification report and repair handover |

The cumulative ZIP also contains all unchanged M1–M7 source and Git history. It excludes `.env`, installed dependencies, private resume files and database volumes. The standalone corrected guide is a delivery copy of this report plus the original M7 guide.

## Verification actually executed for the correction

| Check | Result |
|---|---|
| `npm run check` | PASS: generation, lint, all type/script checks, **187/187 tests across 12 files**, production builds |
| Four new HTTP tests | PASS for candidate/recruiter PDF/DOCX exact byte equality through production route + independent fetch |
| Plain Supertest DOCX reproduction | Reproduced `{}` parsed body with 200 and correct 647-byte Content-Length |
| `uv run ruff check .` | PASS |
| `uv run mypy src` | PASS, 5 source files |
| `uv run pytest` | **32/32 passed**; existing `add_js` test-fixture deprecation warning |
| Prisma schema validation | PASS |
| npm audit | 0 vulnerabilities |
| Embedded SQL upgrade diagnostic | PASS: missing pre-M7 column reproduced, exact historical-helper INSERT succeeds on M5 schema, seven migrations preserve fixture and add M7 defaults |
| Existing M7 SQL diagnostic | PASS: scoped grants, claims/leases, stale fencing, confirmation, immutable review, retention, M6 lock and cleanup |
| `npm run test:integration` | Attempted: **5 setup failures, 120 skipped**, `ECONNREFUSED 127.0.0.1:5432`; no native PostgreSQL passes claimed |
| `npm run test:db` | Attempted; database unavailable |
| Outage runtime smoke | PASS: live 200, expected readiness 503, unknown API 404, root/assets 200, worker and API graceful shutdown |
| Migration comparison | All seven SQL migration files unchanged |
| M6 test-body comparison / diff check | PASS |
| Docker / browser / remote GitHub CI / staging | Not executed here; pending |

The embedded diagnostics use PGlite and represent unused vector columns as text in a temporary bootstrap. They are not native PostgreSQL/pgvector tests or proof of concurrent multi-session behavior. No delivered migration was altered for those diagnostics. An initial TypeScript mismatch in the new response-parser callback was fixed before the successful checks. `npm ci` was not rerun here; it is included in your upgrade commands.

## Safe Windows repair from your current M7 state

Run commands individually in PowerShell and stop on any failure. Keep the old folder and backups until corrected M7 passes.

### 1. Back up the current M7 database and private files

From your current M7 project root, with Docker Desktop running:

```powershell
docker compose stop api worker
$dbContainer = docker compose ps -q db
docker inspect $dbContainer --format '{{range .Mounts}}{{println .Name " -> " .Destination}}{{end}}'
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m7-before-correction.dump'
docker compose cp db:/tmp/m7-before-correction.dump .\m7-before-correction.dump
docker compose cp worker:/private/resumes .\m7-resume-files-backup
docker compose stop
```

Verify the database dump is nonempty. Verify the file backup contains your existing uploaded objects if you have uploaded files. Keep both backups and your current `.env` private. Copying from a stopped worker container is supported; its container and volume must still exist.

The names above match your stated default volumes. If you originally used another Compose project override, retain that exact name and inspect its corresponding volumes instead. Do not change `COMPOSE_PROJECT_NAME` or `-p` between releases.

### 2. Extract and preserve configuration

Extract **`Job-Portal-Milestone-7-Corrected.zip`** separately. Copy the `.env` from your **current M7 installation** into the extracted `job-portal` root. Use that current configuration, including any M7 storage/retention settings; do not generate replacement database credentials or substitute `.env.example`.

The unchanged Compose name `job-portal` reuses both `job-portal_postgres-data` and `job-portal_resume-data`. You do not copy Docker volume contents into the project folder. The backups are recovery copies; no restore is part of the normal repair.

### 3. Verify and rebuild

From the corrected project root:

```powershell
py scripts/setup-env.py
npm ci
npm run check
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

Your already-installed uv 0.13.4 is sufficient. The migration container should find the same seven migrations already applied and reapply existing runtime grants; there is no new schema migration. Seeding remains idempotent and creates no accounts.

Expected local target, **not claimed as passed here**: **5/5 PostgreSQL test files, 120/120 tests, zero failures**. Node's ordinary check now has 187 tests; Python remains 32. The integration runner creates/drops uniquely named test databases; it does not reset your application database. Historical tests deliberately exercise old schemas before applying the complete chain.

Never run `docker compose down -v`, volume pruning, `prisma migrate reset` against your application DB, migration-history edits, or account recreation. If a command fails, retain both volumes and send the error; do not delete data to clear the failure.

## Focused browser acceptance

1. Sign in as the existing candidate. Confirm old profiles, jobs, bookmarks and M6 applications/history remain present.
2. Upload or reuse a validated real DOCX. Download it as its owner. Compare the original and downloaded bytes with PowerShell `Get-FileHash -Algorithm SHA256`; the hashes must match.
3. Repeat with a real PDF. Check that the browser offers an attachment with the correct filename and that the file opens.
4. Review/confirm a real resume and submit an application to an owned recruiter job. The owning recruiter downloads the submitted DOCX/PDF; compare its hash with the uploaded original.
5. A different candidate and unrelated recruiter must not download that resume by ID. Signed-out access must fail. Metadata-only M6 fixtures must not become fabricated file downloads.
6. Verify the existing M6 application snapshots/history remain unchanged after the new upload and profile changes. Attached resumes must remain protected from deletion.
7. Complete the remaining original M7 checklist in `docs/milestone-7-upgrade.md`, including failure/retry, stale review, restart and retention behavior.

M7 remains pending local acceptance until the corrected integration suite and browser checks pass. Remote CI and staging remain pending. **Do not start M8.**
