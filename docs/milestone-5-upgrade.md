# Safe Windows upgrade: verified Milestone 4 → Milestone 5

Keep your existing accounts and database. **Copy your existing M4 `.env` into the new project's `job-portal` folder.** Do not substitute `.env.example` or generate new database passwords. The ZIP deliberately excludes `.env`, installed dependencies and builds.

## 1. Preserve M4 and the database

Start Docker Desktop. In PowerShell in your **current M4 `job-portal` folder**, stop writers and take a backup while the database is running:

```powershell
docker compose stop api worker
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/m4-before-m5.dump'
docker compose cp db:/tmp/m4-before-m5.dump ./m4-before-m5.dump
docker compose stop
```

Run each command separately and stop if it fails. The dump is written inside the container and copied as a file, avoiding binary redirection problems in older Windows PowerShell. Keep the dump, old source folder and `.env` privately. Backup restore has not been tested here.

Extract `Job-Portal-Milestone-5.zip` into a **separate directory**. Copy the old `.env` into its new `job-portal` folder, alongside `compose.yaml` and `package.json`. Do not copy `node_modules`, build output or the old `.git` directory over the new project.

The Compose file retains **`name: job-portal`** and the same **`postgres-data`** volume key. With the default project name, the existing volume is `job-portal_postgres-data`. Changing the source directory does not change this explicit project name. If you used `-p`, `COMPOSE_PROJECT_NAME` or custom Compose overrides for M4, use that exact same project name and volume configuration for every M5 command. Do not start a second differently named database stack. An unexpectedly empty account list is a reason to check the selected project/volume, not recreate accounts.

**Never run `docker compose down -v`, `docker volume prune`, `prisma migrate reset`, or remove the PostgreSQL volume during this upgrade.** No account recreation is required. Stopping containers preserves their named volume.

## 2. Install and upgrade

Open PowerShell in the **new `job-portal` folder**. Run these commands individually, stopping at the first failure:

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

`setup-env.py` preserves the copied credentials and secrets. No new environment keys are required. The one-time migration service runs `prisma migrate deploy`, applies **`202611010004_jobs_search`**, then grants the restricted API role job insert/update and job-skill association access. Previously applied migrations must not be edited or re-run through a reset.

Expected results **for you to verify locally**, not claims of execution here:

- `npm run check`: **123 tests in 8 files**, lint, type checks and production builds pass.
- Migration container exits with code 0; API, PostgreSQL/pgvector and worker are healthy. Readiness checks the new search-document column.
- Reference-skill seeding is idempotent and creates no accounts.
- Integration suite: **60 tests in 3 files** — 24 M3, 20 M4, 16 M5. It creates and drops uniquely named `jp_test_*` databases, never resets your application database. The owner credentials need permission to create these isolated test databases; use your local development server.
- Database/vector check, all four standard smoke checks and worker check pass.

For a failure, retain command output and inspect `docker compose logs migrate api db worker`. Do not delete data or clear migration history as a repair. Do not assume a successful application build proves migration or SQL behavior. Keep your M4 backup until M5 is verified.

## 3. Recruiter checklist

Open **http://localhost:3000** (or your unchanged `APP_ORIGIN`).

- [ ] Sign in with your existing recruiter credentials. Confirm the M4 company and its saved city are still present. No replacement company should be needed.
- [ ] Under **Your jobs**, choose **New draft**. Enter a title and save. Refresh; open the draft from your owned list and confirm the title persisted. Drafts may remain incomplete.
- [ ] Try publishing this incomplete draft. Expect field-specific publication errors, not a published listing.
- [ ] Fill description, role category, work mode, job type and experience policy. For hybrid/onsite, supply city and country. Select at least one **Required skill** and optionally distinct **Preferred skills**. The combined limit is 30.
- [ ] Optionally fill minimum/maximum salary, uppercase currency code and period together. Try a reversed range or only one salary field; expect validation errors and no persisted invalid edit. Clear all salary fields if undisclosed.
- [ ] Save, refresh, reopen the draft and check all requirements, skills and salary values. Then **Publish job**. Confirm status `open` and increased revision.
- [ ] Edit an open job, save and refresh. Confirm its new values persist. Removing its last required skill or blanking its title must fail validation while it remains open.
- [ ] Rename your company, save it, then search for the new company name. Confirm the job is discoverable by the new name.
- [ ] Open the same job in two tabs. Save in tab A, then save an older edited draft in tab B. Expect a conflict, preservation of tab B's draft and comparison with the saved version. Load the saved version explicitly before editing again.
- [ ] Make an unsaved job edit and try refreshing or signing out. Expect the unsaved-change warning. Status actions remain disabled until edits are saved.
- [ ] Create at least six open jobs with distinguishable titles for the candidate pagination check below. To exercise recruiter pagination, create more than 20 jobs and use **Next page of your jobs** / **First page of your jobs**. Filter the owned list by draft/open/closed/archived.
- [ ] **Close job**. Refresh; confirm closed state persists and it disappears from public discovery. Its direct public detail remains visible and explicitly says it is closed.
- [ ] **Reopen job** and verify it returns to discovery after a new search. Close it again and **Archive job**; verify archival is terminal and the public detail is unavailable. A draft can also be archived.
- [ ] With a second recruiter account, verify the owned list contains only that recruiter's jobs. Direct edit/status requests for the first recruiter's job must return 404; automated integration tests cover those attempts and forged ownership fields.

The management URLs `/recruiter/jobs`, `/recruiter/jobs/new` and `/recruiter/jobs/<id>/edit` use the existing authenticated workspace. Create your company before creating jobs.

## 4. Candidate and public checklist

- [ ] Sign out and open `/jobs`. Public visitors can browse open jobs without an account. Drafts, closed jobs and archived jobs must not appear in discovery.
- [ ] Search by title, description and company name. Try canonical `Node.js` and its seeded alias `nodejs` when those skills are attached to a job. Blank search lists open opportunities.
- [ ] Apply city/country, work mode, job type and experience-month filters separately and together. Location matching ignores case. Experience must fall within the listing's minimum and optional maximum.
- [ ] Select catalog skills. Every selected skill must occur in the job's required or preferred skills.
- [ ] Filter salary using an amount, currency and period together. Only disclosed ranges whose **maximum** reaches the amount in that same currency and period should match. No currency conversion occurs. Clear the filter and confirm undisclosed-salary jobs can reappear.
- [ ] Choose **5 jobs per page** with at least six matching open jobs. Use **Next page**, then **First page**. Confirm no duplicate IDs across unchanged pages; test both newest and oldest sorts. Change filters and search again; pagination starts over.
- [ ] Search for an unmatched term and check the empty state; use **Clear filters**. Invalid numeric or incomplete salary filters should show validation errors.
- [ ] Open a job detail. Check title, company, description, location/mode/type, required/preferred skills, education, experience and salary. Open **Link to this job** or refresh `/jobs/<id>` and confirm persisted details load again.
- [ ] After the recruiter edits/publishes/closes a job, press **Search** again or refresh. Results are fetched on request; there is no live push subscription. A direct link to a closed job must label it closed; draft/archive direct links must return unavailable to visitors and other accounts.
- [ ] Sign in with your existing candidate account. Confirm discovery/detail still work, profile data remains intact, and no recruiter management controls appear. Candidate job-write API calls must return 403 (covered by automated tests).
- [ ] Check profile/skills/preferences saving and reload, sign-out then refresh, and sign-in again. Confirm the connection indicators report Connected/Ready.

Saving/bookmarking, applying, resume upload and matching are intentionally absent. Those belong to later approved milestones.

## Completion decision

M5 source and available source-level checks are complete. **The M5 definition of done is not yet fully verified:** PostgreSQL-backed draft/publication/closure/filter/pagination tests and the live browser workflow must pass locally. Remote GitHub CI and staging remain **pending**. Report these results before authorizing M6.
