# Safe Windows upgrade: verified Milestone 3 → Milestone 4

This upgrade preserves the existing `.env`, Docker Compose project name (`job-portal`) and named PostgreSQL volume. It applies one additive migration. It does not reset the application database or recreate accounts.

## 1. Preserve the current project

Start Docker Desktop and wait for its engine to be running. In a terminal inside the current **M3 `job-portal` folder**, run:

```powershell
docker compose stop
```

Keep that folder. Extract `Job-Portal-Milestone-4.zip` into a **separate folder**. Copy the existing M3 `.env` file into the new archive's `job-portal` folder. Do not replace it with `.env.example`. Do not delete the Docker PostgreSQL volume. If you previously used a custom Compose project name, keep that same project name when running these commands; otherwise the included `name: job-portal` automatically reuses the existing volume.

## 2. Install and start M4

Open PowerShell/VS Code Terminal in the **NEW `job-portal` folder** containing `package.json` and `compose.yaml`:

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

Stop at any failed command and retain the error output. Do not attempt to fix a migration failure by deleting the database volume or using a database reset.

Expected results, **to be verified on your machine**:

- Environment updater preserves the existing owner/API/worker credentials and authentication rate-limit secret.
- `npm run check`: 76 JavaScript tests pass, with lint/type checks and production builds.
- Migration container exits 0 after applying `202611010003_profiles_companies` (or reports no pending migrations on later starts).
- API, database and worker are healthy. Readiness now verifies the M4 education-position column as well as the existing dependencies.
- Reference-skill seed remains idempotent, creates no accounts and preserves existing skill IDs.
- `npm run test:integration`: **2 files, 44 tests** (24 M3 + 20 M4) pass. Tests create and delete only uniquely named `jp_test_*` databases; the app database is never reset.
- `test:db`, `smoke` and worker checks pass. The one-time migration service being `Exited (0)` is expected.

Use the local owner credentials already generated for integration testing; they need permission to create the temporary test databases. Do not point the integration suite at a production database server.

## 3. Verify the candidate workflow

Open **http://localhost:3000** (use `localhost` to match `APP_ORIGIN`).

1. Sign in with your existing M3 Candidate account. If its session is still valid, it may already be signed in; no new account is required.
2. The candidate profile editor should appear. An account without a saved profile starts with empty optional sections and the existing display name.
3. Edit the display name, summary, target role and location.
4. Add education, employment/internship experience, a project and a certification. Optional dates may be left blank. Marking an entry ongoing clears its end date.
5. Select skills from the catalog; try `React.js` to find canonical `React`. You may select only existing catalog skills. The initial seed contains seven technical skills; profile summary/project descriptions can contain other descriptive information.
6. Set preferred work mode, job types and role categories (one per line).
7. Save and refresh. Confirm the values, section order, selected skills and preferences survive reload. Sign out/in again and check them once more.
8. Remove an entry and a skill, save, refresh, and confirm the removal persisted.
9. Try reversed dates or duplicate role preferences. The form must show validation errors and keep the draft.
10. Make an unsaved edit, then refresh or sign out. Confirm the unsaved-change warning.

## 4. Verify recruiter/company functionality

1. Sign out. Register a **Recruiter** account if you do not have one, then sign in. Candidate accounts cannot change role.
2. Create your company with a name and optional description, website, city and country.
3. Save, refresh and sign in again. Confirm the company data persists.
4. Edit the company, save and refresh. Confirm the changes persist.
5. Open the public-information preview. Only name, description, website and location should appear; no sign-in email or internal ownership/version fields are public.
6. With a second recruiter account, confirm it has its own company editor and cannot edit the first recruiter's company. Automated integration tests also check direct API attempts to inject another owner or address another company's ID.

## 5. Verify conflict and authentication regression behavior

- Open the same candidate account in two tabs, load the profile in each, and save a change in tab A. Attempt to save tab B's older draft. Expect a conflict, preserved local draft, and side-by-side comparison. Explicitly load the saved version before saving again. Repeat for a company.
- The sign-out button remains available. Sign out, refresh, confirm you remain signed out, and sign back in using the same credentials.
- API/database indicators should report Connected/Ready.

## Scope and pending checks

These are M4 profile/company checks only. No job posting/search, application handling, resume parsing or AI matching functionality was added. Remote GitHub CI and staging remain pending. Do not proceed to M5 until the local M4 checks pass and you choose to continue.
