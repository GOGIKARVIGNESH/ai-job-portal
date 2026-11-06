> Superseding local status: the user verified this corrected M6 release on Windows Docker/PostgreSQL (91/91 integration tests) and in the browser. M6 is locally complete; remote CI/staging remain pending. The original report below records the implementation environment at delivery.

# Milestone 6 corrected release — 2026-11-02

This is a cumulative M6 repair, not Milestone 7. The original Windows result is recorded as **user-verified: 71 passed / 18 failed, 3 suites passed / 1 failed, 89 total tests**. The M3–M5 suites passed; the M6 application suite failed. The database/environment itself was working. M6 must not be marked locally complete until the corrected suite passes.

## Two independent implementation defects

1. **Fixture relation name.** `scripts/m6-resume-fixture.mjs` selected `User.candidateProfile`, but the Prisma schema defines `User.candidate`. Both the selection and existence check now use `candidate`. `db.candidateProfile` elsewhere is the correct Prisma **model delegate**, not a User relation; those calls were deliberately retained. The fixture never creates accounts or uploads a real file.
2. **Submission 500 before insertion.** The application transaction executed `SELECT … FROM resumes … FOR SHARE`. The restricted API role had SELECT but no UPDATE privilege on resumes. PostgreSQL requires UPDATE privilege on at least one column for a locking SELECT. That query fails with SQLSTATE **42501**, which the existing generic error handler returns as HTTP 500, before `application.create` is reached. The standalone fixture typo cannot itself explain all application-route failures: normal application submission never invokes that script.

The permission failure was reproduced against **PostgreSQL 18.6 embedded in PGlite 0.5.14 (WASM)** with a minimal resumes table and the original role grants. This is focused diagnostic evidence, **not** a passing native PostgreSQL 17/pgvector integration suite or browser workflow. See PostgreSQL's [SELECT privilege documentation](https://www.postgresql.org/docs/14/sql-select.html).

## Underlying fix and security

New additive migration: **`202611020006_resume_lock`**. It creates `public.lock_application_resume(uuid,uuid)`, a SECURITY DEFINER function that only locks an owned, ready, nondeleted resume and returns a boolean. It performs no writes. It has a fixed `pg_catalog, pg_temp` search path, a schema-qualified table reference and no dynamic SQL. PUBLIC execution is revoked; provisioning grants execution only to `jp_api`, not the worker.

Application submission calls this narrow function inside its existing transaction, preserving the resume row lock until transaction end. It still validates the resume and preserves the job/profile locks, immutable snapshots, initial history, duplicate constraint, role/ownership checks, CSRF, closed-job handling and status-version rules. Direct API resume INSERT/UPDATE/DELETE permissions remain absent. Readiness now checks that the function exists and the API can execute it, using null IDs that lock no row.

**All five previously delivered migrations, including M6 migration 005, remain unchanged byte-for-byte against commit `47d80e5`.** No schema file relation was renamed, no data reset is needed, and no existing row is altered by migration 006.

## Prevention and audit

- Added `// @ts-check` to the fixture and `npm run check:scripts` to the standard `npm run check` chain. It checks this JavaScript script against the generated Prisma types.
- Negative regression experiment: temporarily restoring the original invalid relation caused the new type check to fail as expected; the temporary file was removed.
- Searched scripts, API source and contracts for stale candidate/recruiter relation names and reviewed application/resume selects, includes and delegates against the schema/generated types. No other incorrect relation names were found in these paths. Type checking covers the API TypeScript and the fixture JavaScript.
- Existing integration expectations were not weakened, removed or changed. Two PostgreSQL regression cases were added: owned resume locking with direct UPDATE still denied; API-only function execution with worker/PUBLIC denied. Suite total is now **91 tests in 4 files**, including **31 M6 tests**.

## Actual verification of this repair

| Check | Result |
|---|---|
| `npm run check` | PASS: generation, lint, workspace types, new fixture JavaScript type check, **166/166 tests in 10 files**, production builds |
| Negative fixture type-check experiment | PASS: original `candidateProfile` relation rejected |
| Prisma schema validation | PASS |
| npm audit | PASS: **0 vulnerabilities** |
| Worker Ruff / mypy | PASS; mypy checked 3 source files |
| Worker pytest | PASS: **6/6**, 0.21 seconds |
| Previous migration integrity | PASS: all 5 prior files unchanged byte-for-byte |
| Focused PGlite PostgreSQL diagnostic | Reproduced old query error 42501; executed exact new migration SQL; eligible owner returned true, foreign/nonready returned false; API UPDATE and worker EXECUTE remained denied |
| `npm run test:integration` | **FAILED setup:** ECONNREFUSED 127.0.0.1:5432; **4 failed suites, 91 skipped tests**. None passed here |
| Compiled outage smoke | PASS: live 200, ready 503 (expected outage), unknown API 404, root 200, JS/CSS served, worker/API startup/shutdown |
| `npm run test:db` | FAILED: database/vector connection unavailable |
| Native Docker/PostgreSQL 17/pgvector and live browser | Unavailable/pending local verification |
| Remote GitHub CI and staging | **Pending; not executed** |

The first outage-smoke attempt passed HTTP/static checks but failed the worker launcher exit-code assertion despite a worker-stopped log. An unchanged rerun passed the entire smoke/shutdown check. This transient harness result is recorded rather than hidden; no worker code or assertion was weakened.

PGlite was installed only in a temporary diagnostic directory. It is not a project dependency, runtime component, substitute database or change to the approved architecture. Full native integration success and browser application submission remain unverified here.

## Safe repair from your existing M6 installation

Use the **corrected ZIP**, extracted into a separate folder. Keep the old folder and your existing Docker volume. **Copy the existing M6 `.env` into the new `job-portal` folder.** Do not substitute `.env.example` or generate new credentials.

Start Docker Desktop. Keep the separate Windows PostgreSQL service stopped if it would occupy port 5432. In the old project directory, with its database running:

```powershell
docker compose stop api worker
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m6-before-fix.dump'
docker compose cp db:/tmp/m6-before-fix.dump ./m6-before-fix.dump
docker compose stop
```

Keep the dump privately. In the **new corrected `job-portal` folder**, after copying `.env`, run individually and stop at any failure:

```powershell
py scripts/setup-env.py
npm ci
npm run check
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
npm run db:seed
npm run test:integration
npm run test:db
npm run smoke
docker compose exec -T worker python -m job_portal_worker --check
docker compose ps -a
```

Expected local results to verify: migration 006 applied, migration container exit 0, API/DB/worker healthy, **91/91 PostgreSQL tests in 4 files**, database/vector and standard smoke passed. If migration 005 was already applied, leave it applied; do not edit, resolve away or re-run it through a reset. `migrate deploy` applies only migration 006 and restores the scoped grants. For a fresh upgrade from M5, both 005 and 006 apply in order.

The Compose project name remains `job-portal` and volume remains `job-portal_postgres-data` by default. If you used a custom project/volume name, retain it exactly. **Do not use `down -v`, volume prune/delete or `prisma migrate reset`.** Existing users, sessions, profiles, companies, jobs, bookmarks and any prior successful applications remain in the same volume.

## Retest the reported failures

1. Save an existing candidate profile with name, target role and at least one catalog skill.
2. Run the corrected fixture command with that candidate's actual email:

   ```powershell
   npm run m6:resume-fixture -- candidate@example.com
   ```

   Run it again and confirm the same fixture ID is returned. It must not create accounts. Existing fixtures are reused.
3. Open an eligible open job, refresh its resume selector, choose the controlled fixture, review and confirm. Expect **201** and one application, not 500.
4. Refresh the application list/detail. Confirm stored profile/job snapshots and the initial Submitted event remain.
5. Repeat the submission: expect **409**, no duplicate. Run the integration suite for the coordinated duplicate/closing races.
6. As the owning recruiter, review the application, advance to Reviewing, and refresh. As candidate, confirm history; withdraw a separate eligible application if needed. Reapplication after withdrawal remains denied.
7. Verify a second candidate/recruiter cannot read or modify this application. Verify profile/job edits do not rewrite its submitted snapshots. Check saved-job add/remove and closed-job labeling.
8. Continue the full M6 browser checklist in `docs/milestone-6-upgrade.md` for status terminals, stale tabs, pagination and M3–M5 regressions.

If a request still returns 500, retain its request ID and the new integration output. Do not delete accounts/applications or reset the database. **The repair's full definition of done remains pending your native PostgreSQL/browser rerun. M7 has not started.**
