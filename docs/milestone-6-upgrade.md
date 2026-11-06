> For repair of an already-installed M6 release, start with `docs/milestone-6-correction.md`. This checklist also covers a fresh M5-to-corrected-M6 upgrade.

# Safe Windows upgrade: verified Milestone 5 → Milestone 6

**Copy your existing M5 `.env` into the new M6 `job-portal` folder.** Keep the existing Docker Compose project name and PostgreSQL volume. No new environment keys, account recreation or database reset are required.

## Preserve the current installation

Start Docker Desktop. In the **old M5 `job-portal` directory**, run these individually, stopping if a command fails:

```powershell
docker compose stop api worker
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m5-before-m6.dump'
docker compose cp db:/tmp/m5-before-m6.dump ./m5-before-m6.dump
docker compose stop
```

Keep the dump, old folder and credentials privately. The dump is copied as a binary file rather than redirected through older PowerShell. Backup restoration has not been executed in this environment.

Extract `Job-Portal-Milestone-6-Corrected.zip` into a separate folder. Copy the old `.env` into the new `job-portal` folder, next to `package.json` and `compose.yaml`. Do not overwrite it with `.env.example`. Do not copy old `node_modules`, builds or `.git` over the new source.

The Compose file still declares `name: job-portal` and volume key `postgres-data`; the default named volume is **`job-portal_postgres-data`**. This explicit name reuses the database even when the source directory changes. If M5 used a custom `-p` project name, `COMPOSE_PROJECT_NAME`, or volume override, keep that exact name/configuration for M6.

Do not run `docker compose down -v`, delete/prune the PostgreSQL volume, or run `prisma migrate reset` on the application database. If accounts appear absent, stop and inspect the selected project/volume; do not recreate accounts as a workaround.

You resolved a port-5432 collision during M5 by stopping the separate Windows PostgreSQL service. Keep that service stopped while using this Docker database. Do not change the preserved credentials to troubleshoot a port collision.

## Install and start M6

In PowerShell inside the **new `job-portal` folder**, run each command separately:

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

Stop at the first failure. Keep the output and inspect `docker compose logs migrate api db worker`; do not clear migration history or delete the volume.

Expected results **to verify on your machine**:

- Source checks: **166 JavaScript tests across 10 files**, lint, type checks and production builds.
- From M5, additive migrations **`202611020005_applications_bookmarks`** and **`202611020006_resume_lock`** apply. From the original M6 release, only 006 is new. All five prior migration files remain unchanged. Migration exits 0.
- Database, API and worker healthy; API readiness also checks M6 history sequencing.
- Seed remains idempotent and creates no accounts.
- PostgreSQL suite: **91 tests across 4 files** — 24 authentication, 20 profiles/companies, 16 jobs/search, 31 applications/bookmarks.
- Database/vector check, standard smoke and worker check pass.

The integration suite creates and drops only uniquely named `jp_test_*` databases on the local server. It needs the existing owner credentials and CREATE DATABASE permission. It does not reset your application database. Use the local development server, not a production server.

## Prepare the permitted M6 resume fixture

M1 explicitly permits a controlled ready-resume fixture until M7. **M6 does not upload, parse, store or download a real resume file.** The fixture is metadata only and is labeled in the UI.

1. Sign in as your existing candidate at `http://localhost:3000`.
2. Save the candidate profile with a display name, target role and at least one catalog skill. Other sections are optional.
3. In the new project terminal, replace the example email with that exact candidate account's email:

```powershell
npm run m6:resume-fixture -- candidate@example.com
```

The command uses the local migration-owner connection, verifies an existing candidate with a saved profile, and creates one ready metadata fixture. Running it twice is idempotent. It never creates an account or changes the profile. It rejects remote database hosts and `NODE_ENV=production`, and is never run by startup or reference seeding. Your normal local `.env` uses `NODE_ENV=development`.

Refresh the job detail or reopen it to reload the resume choices. Select the clearly labeled fixture. Do not put a real resume's private text in this fixture; M7 will provide actual upload and extraction.

## Candidate browser checklist

Use existing accounts and one of your existing open jobs (reopen your closed M5 job as its recruiter if needed).

- [ ] Sign in as candidate. Confirm M4 profile data and skills still exist and save/refresh still works.
- [ ] Open an open job detail from search. Choose **Save job**, then repeat it. Expect a success message and only one entry in **Saved jobs** under your account.
- [ ] Refresh and confirm the bookmark persists. Remove it with **Remove bookmark** or from the saved list, refresh, and confirm removal. Repeating removal is harmless.
- [ ] Save it again. Have its owning recruiter close it. Refresh the saved list: the job remains with status `closed` and a no-longer-accepting-applications message. It remains removable. New application controls are unavailable; the API must also reject a closing race.
- [ ] Reopen the job as recruiter, then return to the candidate. Select the controlled ready-resume fixture, click **Review application**, and inspect the saved profile/contact disclosure.
- [ ] Click **Confirm and submit application** once. Expect submission success. Open **Your applications**, select the application, and check submitted profile, contact, job snapshot, selected fixture metadata, `submitted` status and initial history event.
- [ ] Refresh and reopen the application; all submission information and history must persist.
- [ ] Reopen the same job and attempt another submission. Expect an already-applied error and one application row. No second initial history event should exist.
- [ ] Edit and save your live profile name, summary, projects or skills. Reopen the earlier application: it must retain the originally submitted profile and confirmed skills.
- [ ] After the recruiter changes the job title/company, confirm the application still displays the original job/company snapshot.
- [ ] For a nonterminal application choose `withdrawn`, update, and confirm the withdrawal. Refresh: the terminal status and history remain. Reapplication to the same job remains forbidden.
- [ ] Try an account with no target role/confirmed skill or a nonready/unavailable resume. Submission must show an eligibility error; no partial application should appear. Missing job qualifications alone do not block a submission.
- [ ] Sign in as a second candidate. Its saved jobs and applications must be separate. Direct requests for another candidate's application detail/status must return 404 (automated integration coverage included).
- [ ] Check loading/empty/error states and **Refresh your list** / **Reload application**. With more than 20 entries, test **Next page of your list**, **First page**, and status-filter changes resetting pagination.

Candidates cannot promote applications or access recruiter applicant lists. Public visitors can still search/view jobs, but must sign in as a candidate to bookmark/apply.

## Recruiter browser checklist

- [ ] Sign in as the existing owning recruiter. Confirm company and M5 jobs still exist and retain their values.
- [ ] Under **Your jobs**, open the relevant job. **Applicants for this job** appears below its editor. Select the candidate application.
- [ ] Review the submitted profile/contact, confirmed skills, selected fixture metadata, job snapshot and history. No resume download is offered for the fixture.
- [ ] Advance a separate test application through `submitted → reviewing → shortlisted → interviewing → offered → hired`. Save each transition and refresh. Every step should increment version and append an event.
- [ ] Use another candidate/job combination to test rejection. `rejected`, `hired` and `withdrawn` must be terminal.
- [ ] Confirm that the select control offers only valid next states. Direct attempts to skip states or withdraw as recruiter must return 409 (automated tests included).
- [ ] Filter applicants by status and submitted catalog skills. If the candidate later removes a live-profile skill, their earlier application should still match the submitted skill filter.
- [ ] Test newest/oldest ordering and pagination with enough applications. Applicant summaries reveal only the selected job's submissions.
- [ ] Open the same application in two recruiter tabs. Update in tab A, then try updating tab B's stale version. Expect 409, an instruction to reload and disabled stale actions. Reload and verify the latest state/history before changing it again.
- [ ] Close the job. Existing applicants remain reviewable/manageable; new applications are rejected. Archived jobs also retain their existing application history for authorized parties.
- [ ] Sign in as a different recruiter. They must not see this job's applicant list or application details, and direct status changes must return 404 (automated tests included).
- [ ] Verify login, session persistence, logout/refresh, profile/company editing, job editing and public search remain functional.

## Duplicate and race verification

The PostgreSQL suite is the primary reproducible concurrency check. It includes concurrent duplicate submissions (one 201, remaining 409), concurrent bookmark saves (204, one row), competing status updates (one winner, one 409, one added event), and both apply/close ordering cases using row-lock coordination.

For a browser duplicate check, open the same candidate/job in two tabs and prepare the review in both. Submit both quickly. Confirm only one application exists. Exact racing order is not guaranteed by manual clicking; rely on the integration tests for coordinated cases. A candidate cannot resubmit after withdrawal; use a different candidate or job for repeated scenarios rather than deleting application data.

For extensive pagination tests, create more than 20 bookmarks/applications or applicants. Automated pagination coverage is provided; mark manual pagination pending if you do not create enough browser data.

## Stop point

Report your M6 local results before continuing. **M6 real PostgreSQL and browser verification is pending until these checks pass on your machine.** Remote GitHub CI and staging remain pending. Do not start M7 automatically.

M7 will implement actual private resume upload, extraction, review/confirmation, attachment, retries and parser failure handling. The controlled M6 fixture is not evidence that any of those features work.
