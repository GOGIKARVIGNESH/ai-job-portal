# Job Portal M12 — cumulative release candidate and Windows handover

5 November 2026. Built from the exact Chapter Premium UI archive, SHA256 `a4db3a1c29ddfe042cb35faaceb32cde98d3d01bf21ed0980f8f3e33d44e405a`. Historical M7/M9 stop instructions are obsolete. M1–M11 features and Chapter navigation are retained.

**This is an M12 release candidate, not a verified public launch.** Local/native acceptance and external operational gates remain. Do not describe the project as deployed based on this ZIP.

## What changed

- Modern locally hosted Geist typography, restrained heading scales, compact shared form/card/list styling, cleaner public hero and workflow guidance, denser candidate/recruiter workspace surfaces, preserved light/dark and reduced-motion behavior.
- Real recovery and verification routes, account-security settings, token actions and privacy/support screen. Tokens are hashed, single-use and expire after 30 minutes. Password reset revokes sessions. Login/reset concurrency is fenced.
- Private ClamAV transport and upload/download integration. It stays optional for your existing local setup; the new production stack makes it mandatory and fails closed on scanner problems.
- Standalone production Compose: HTTPS proxy, no exposed DB/API/scanner ports, precise proxy trust, internal worker network, resource/restart/log policies and explicit mail/verification requirements.
- Consistent database/private-file backup, checksum verification, isolated restore guards/integrity checks, aggregate operational diagnostics and detailed production/recovery/security runbooks.
- New automated account, scanner, frontend and operational safeguards tests. Existing tests are preserved.

Detailed feature inventory/API/architecture: `docs/milestone-12-architecture.md`. Production, hosting, costs, backup, restore, rollback, support and incident procedures: `docs/milestone-12-production.md`. Security review: `docs/milestone-12-security.md`. Exact verification: `docs/milestone-12-verification.json`. Full changed-file list and migration hashes: `docs/milestone-12-preservation.json` and `docs/milestone-12-files.txt`.

## Data and migration preservation

Only new migration: **`202611050012_account_security/migration.sql`**. It adds functions over existing M1 token fields; it does not drop/replace tables or rewrite applications. All eight earlier migration files must remain byte-for-byte identical to Chapter; the included preservation report verifies that comparison. Prisma schema and Python pipeline/matching source remain unchanged. Role grants only add API execution of the two account functions. M6 scoped resume locking remains intact.

The release contains no live `.env`, accounts, resumes, PostgreSQL volume, database dump or private PDF. Your data stays on your machine. Existing controlled M6 metadata-only resumes remain valid historical evidence and non-downloadable. New uploads do not replace submitted snapshots.

## Safe Windows upgrade from your current Chapter installation

Use PowerShell/VS Code. Stop at any failed command. Keep your old project folder and backup. **Copy the `.env` from the currently verified Chapter installation**, not an older M6/M8 folder and not `.env.example`. Keep owner/API/worker passwords and AUTH_RATE_SECRET unchanged.

### 1. Extract separately and back up the currently running stack

Extract the cumulative ZIP into `D:\Projects\Job-Portal-M12` (project root is `job-portal`). Do not overwrite the old folder. Start Docker Desktop; if your stack is stopped, start the old database first. From the **old Chapter project root**, use the new backup script while retaining the old Compose configuration/current working directory:

```powershell
docker compose -p job-portal start db
docker volume inspect job-portal_postgres-data job-portal_resume-data
py D:\Projects\Job-Portal-M12\job-portal\scripts\backup.py --output D:\Backups\JobPortal-Before-M12
```

Choose a fresh backup directory if that path already exists. Verify `database.dump`, `resumes.tar` and `manifest.json` exist and the command completed. Protect/encrypt the backup as described in the runbook. Save your existing environment separately:

```powershell
Copy-Item .env D:\Projects\Job-Portal-M12\job-portal\.env
docker compose -p job-portal stop
```

The backup script briefly stops/restarts running API/worker writers; the final `stop` prevents old/new services competing. It does not stop/delete the database volume. Do not run `down -v`, volume pruning, `prisma migrate reset` on the app database or recreate accounts.

### 2. Install and verify from the NEW project root

```powershell
Set-Location D:\Projects\Job-Portal-M12\job-portal
py scripts/setup-env.py
npm ci
npm run check
py -m pip install uv==0.13.4
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy services/ai-worker/src
py -m uv run --project services/ai-worker pytest services/ai-worker/tests
py -m unittest discover -s scripts/tests -v
docker compose -p job-portal config --quiet
docker compose -p job-portal up --build --wait --wait-timeout 180
npm run db:seed
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
docker compose -p job-portal ps -a
```

Normal upgrade uses local `compose.yaml`, not production Compose. It preserves project identity `job-portal`, `job-portal_postgres-data`, `job-portal_resume-data` and `/private/resumes` in both services. No restore/copy into the live volumes is needed. Existing pending tasks remain queued for the updated worker. If you previously used custom Compose overrides/project identity, preserve those exactly; do not silently switch volume identity.

Expected local targets (not Work-verified native results): Node 356 tests; PostgreSQL **9 files / 184 tests / zero failures or skips**; migration exits zero; API/DB/worker healthy; database/vector pass; smoke ready200. Python normally has the private-original-PDF regression skipped unless `M11_PRIVATE_PDF` points to that privately retained file; do not count it as passed when absent. Other model tests require the existing pinned model cache/download as documented in the M9 guide. Work used its cached model and available private original and ran 87 tests. Do not copy private test documents into the release archive.

### 3. Local email/security acceptance

Your copied `.env` can omit new settings; mail remains visibly unavailable and verified-email enforcement remains off for compatibility. Existing login/profile/job/application flows must continue unchanged. To test real mail, configure RESEND_API_KEY and MAIL_FROM with a sender/domain you control. Keep APP_ORIGIN exactly your browser origin. Recreate API after environment changes. Never fabricate sender success; provider delivery must be checked separately.

Once mail works, set REQUIRE_VERIFIED_EMAIL=true in a controlled test: existing unverified users can sign in and visit settings but business writes require verification. Send a verification link and confirm it; refresh settings and retry a write. Do not enable the requirement on a public deployment before sender delivery is proven.

Production scanning is supplied in `compose.production.yaml`; local defaults do not launch ClamAV. Test that separate stack on an isolated host/domain, or explicitly configure a private scanner reachable by the API. Do not point real users at an unverified scanner/production setup.

## Browser acceptance checklist

Use controlled candidate A/B and recruiter A/B accounts. Test desktop, laptop/tablet and 390px mobile, light/dark and keyboard/reduced-motion. No need to recreate your existing accounts.

### Public and accounts

- Open home: Geist loads locally, search navigates with encoded role/city, latest jobs are real, empty/error/retry states are honest. Both journey buttons lead to the correct registration role.
- Register each role; validate passwords/unknown fields, login, refresh persistence, logout and refresh. Command palette, sidebar/mobile menu, theme persistence and browser back work.
- With real mail configured, request recovery for known and nonexistent email: same response. Follow fragment link, choose new password, confirm all old sessions in other browsers are revoked. Old password fails; new password works. Reuse/expire link: rejected. Request another link: prior same-purpose link rejected.
- Verify email through settings, confirm once, reject replay. With enforcement enabled, unverified writes fail while login/settings remain usable. No token appears in API logs or URL after page load.
- Privacy/support shows your configured operator/contact. Links and error/loading states work. Missing sender/contact is disclosed.

### Candidate

- Confirm existing profile sections, skills/preferences survive. Edit/save/reload; exercise two-tab conflict and discard/cancel navigation without losing drafts.
- Upload a real supported PDF/DOCX. Observe queued/processing/review; review/correct/confirm with provenance, download original bytes, and verify ready selector. Invalid/oversized/disguised/unsafe/corrupt files fail safely. Historical M6 fixture stays non-downloadable.
- Upload a new resume: separate identity/history. Remove only unused resumes. Verify retained submitted resume refusal. Stop/restart worker with pending work and verify lease recovery; do not re-upload simply to clear a queue.
- Recommendations show real required-skill gaps/semantic evidence. Remove a confirmed skill, save, refresh: gap appears immediately and stale semantic data falls back. After worker processing, hybrid updates without inventing the missing qualification. Re-add and inspect evidence.
- Search/filter/sort and paginate actual jobs; save/remove; a closed saved job is labeled. Apply to an open job with a reviewed resume; inspect review snapshot before confirmation. Duplicate and racing attempts create one application; closed job refuses new submission.
- Candidate status/history updates after recruiter actions; withdrawal and terminal-state constraints remain. Current profile/resume/job edits do not alter old submitted snapshots.

### Recruiter

- Existing company survives; create/edit company, save/reload. Create/edit/publish/close/reopen/archive jobs with expected-version conflicts. Discovery reflects publication state.
- Owned applicant listing/filter/cursor pagination and alignment ranking work. Ranking remains structured snapshot evidence, not a hiring probability or unrestricted candidate search.
- Review submitted application and authorized resume download. Advance only permitted states; stale two-tab update conflicts. Candidate sees recorded status/history. Historical ranking/snapshots remain unchanged after current edits.
- Dashboard/analytics counts are company-scoped and match actual data; empty/error states are accurate.

### Security, operations and privacy

- Candidate A cannot read B's resume/applications; recruiter B cannot access A's company/job applicants/download/ranking. Candidate cannot use recruiter routes. Forged IDs, missing CSRF and wrong Origin are denied by direct requests.
- With scanner enabled, clean originals download; isolated EICAR test is blocked; scanner outage blocks uploads/downloads and readiness. Existing parsing/file validation is not bypassed.
- Verify old account/profile/company/job/bookmark/application/history/embedding counts and original file hashes against backup. Run the new isolated restore drill and inspect restored data in a controlled test instance.
- Test API/worker restart and normal queued work. Confirm logs contain only safe metadata. Verify production firewall/TLS/backup monitoring before launch.

## Release state

| Stage | Status |
|---|---|
| Development | M12 implementation packaged for acceptance; available automated checks reported exactly, native/operational gaps remain |
| Locally verified | **Pending for M12**; earlier user-verified Chapter results are baseline evidence only |
| Deployed | **Not deployed**; host/domain/sender access absent |
| Production verified | **Pending** |
| Final launch approved | **No**; native tests, Docker, real browser/email/scanner/restore, operator privacy process and live acceptance must pass |

A public HTTPS URL cannot be supplied until a host and domain are actually configured. No purchase or domain registration was made. Provide the host/secure access, domain DNS control, approved budget, sender configuration, backup destination and operational owner when ready. Remote GitHub CI and staging remain pending; the workflow file is not a passed CI run.
