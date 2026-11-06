# Job Portal Milestone 11 — handover and safe Windows upgrade

4 November 2026. Cumulative M1–M11 release, based on the exact delivered M10 ZIP (SHA-256 `9b000817926c409f25611fa5efe9d11acacf8913e6082badf1c5818c3151c4e1`, recorded M10 source commit `061f68f34ed4543f015da0b718535728323dbf28`). The supplied M11 instruction and product-redesign documents govern this release. Historical milestone descriptions in earlier guides are retained as history; M12 now covers final production readiness, deployment, performance and security auditing.

**M11 is implemented and packaged for local acceptance. Full acceptance remains pending your native PostgreSQL/Docker and real-data browser verification. M12 has not begun.**

## What changed

### PDF compatibility: exact cause and correction

The actual original `PEG-11414@075709_resume.pdf` was available and tested privately. M10 rejected it because the parser rejected any dictionary containing `/OpenAction`. This file's catalog action was `/S /GoTo` with `/D [page-reference /Fit]`: ordinary internal page navigation. Its explicit hyperlink schemes were HTTPS, mailto and tel. Ordinary hyperlinks were not the trigger. The original contains one page and produces 2,310 normalized characters. No resume text/contact data is printed in diagnostics or included in this release.

M11 replaces the blanket rule with `pdf_policy.py`, a bounded inspection policy:

| Feature | Decision |
|---|---|
| Internal GoTo action, explicit opening destination, named local destination | Allowed only with an actual document page, supported destination form/arity and finite coordinates |
| User-activated HTTP(S), mailto and tel links | Allowed with explicit supported scheme, nonempty destination, bounded length and no control/whitespace characters, backslash or web credentials; nothing is fetched |
| Automatic opening action | Local navigation only; automatic URL opening is rejected |
| JavaScript, Launch, remote/embedded GoTo, submission/import/reset form actions, unknown action types | Rejected |
| Additional actions, embedded files, attachment annotations, RichMedia, XFA, movie/sound/screen/3D features | Rejected |
| Chained actions | Every action checked; recursive/cyclic chains bounded and rejected when unsafe |
| Invalid destination or malformed structure | Rejected; no success is fabricated |

Existing file signatures, MIME/extension checks, 5 MiB upload limit, encryption rejection, 30-page limit, graph depth/object limits, 100,000-character limit, subprocess memory/CPU/time limits, private storage, hash checks and ownership rules remain. DOCX safety policy is unchanged. Files are inspected, never silently rewritten/sanitized. This is a conservative application feature policy, not a claim of comprehensive antivirus coverage.

The original PDF now passes direct extraction **and the actual isolated parser subprocess**, yielding `success`, `safe: true`, `REVIEW_REQUIRED`. Database upload → task → review of that original still needs your Docker/browser verification. `resume_clean.pdf` was not available and was not retested.

New extraction evidence records `validationPolicy: pdf-actions-v2` for PDF or `docx-v1` for DOCX. The review UI shows this policy separately from the existing parser/task schema version. Historic extraction records have no new field and are labeled legacy policy; none are rewritten. No task identity, processing-version SQL or migration change is required for this compatibility correction.

**Already failed original:** a terminal ACTIVE_CONTENT failure is not silently reopened. Upload the original again to create a fresh independent resume version and durable task under the corrected policy. This does not require deleting old resumes, resetting the database or changing historical applications. Existing queued tasks process with the updated worker after restart. Ordinary transient retries retain the existing bounded rules. Retention/cleanup rules are unchanged.

### Matching recalculation and provenance audit

The matching implementation and formula are unchanged. The audit followed profile persistence, confirmed skill relations, repeatable-read matching reads, worker task inputs, semantic enqueue/claim/finish fencing, vector source versions and recruiter snapshot ranking.

- Required/preferred skill evidence uses **confirmed canonical catalog skill IDs in the current profile**. Alias search resolves to those IDs; text similarity never establishes a required skill.
- Resume extraction proposes skills. Explicit candidate confirmation applies the chosen corrected profile. Raw text in a historical or unconfirmed resume is not a second live source that silently restores a removed catalog skill.
- Permitted confirmed profile text (summary, role, employment/project sections) can still mention a removed skill and affect semantic relevance. That must not turn the missing required skill back into confirmed evidence.
- Profile mutations increment the profile version. Structured evidence is read immediately from current saved data. Old candidate/job vectors are classified stale, not reused as current.
- Durable semantic processing produces vectors for the new source version. Leases, attempts and completion fencing reject stale attempts. Preferences can reuse identical text content through the existing hash mechanism, while source-version checks still apply.
- A recommendation cohort uses hybrid scores only when every eligible job/candidate vector is current; otherwise it uses a consistent structured baseline. A detail endpoint evaluates its own job. Filters exclude jobs; preferences influence order.
- Formula remains 75% structured + 25% clamped cosine relevance. Stable tie-breaking and structured component weights are unchanged. Synthetic model evaluation is regression evidence, not independent hiring-quality validation.
- Recruiter ranking remains based on immutable submitted profile/job/confirmed-skill snapshots and submission month. It stays structured-only; today's embeddings cannot represent historical submissions. Current profile/job edits do not rewrite those snapshots.

Added two native PostgreSQL tests cover removal → stale fallback → embedding refresh → re-addition, and preference recalculation while retaining skill evidence. Existing native snapshot-immutability, stale-task, duplicate-claim, retry, ownership and tie-order tests remain. These new native cases were collected but **could not execute in Work**. The unchanged formulas, synthetic evaluations and unit regressions did execute.

Recommendations now expose the profile revision/evidence month, provide a real **Refresh alignment** action and reload after browser-window focus. Navigating back from a saved profile loads fresh API results without a whole-page reload. There is no claim of instantaneous background worker completion; refresh after processing to see current hybrid results.

## Page-by-page redesign

| Area | Before → M11 |
|---|---|
| Shared identity | Accumulated M9/M10 indigo overrides → one rewritten, readable token-based design system, restrained green accent, neutral surfaces, consistent light/dark controls and 180 ms interactions |
| Shell | Full-document link navigation → same-origin client navigation for workspace routes; native external/download/new-tab links preserved; grouped sidebar, compact opaque header, mobile menu, keyboard palette and active state |
| Profile | Long expanded form with repeated headers → identity/headline/location rail, factual eight-area completion, section summaries and independent inline editors, sticky atomic Save action |
| Dashboard | Equal-height oversized cards → compact segmented metrics, content-sized panels, denser pipelines/recent lists and contextual actions; profile completion uses the same eight-area definition as Profile |
| Resume | Long policy paragraph and large generic upload box → document library, collapsible policy, concise private-upload zone, selected filename/size, genuine lifecycle, human-readable failures and revision/download/review/retry controls |
| Resume review | Existing explicit confirmation/provenance retained in modular section editors; new validation-policy provenance is visible; current profile is not overwritten before explicit confirmation |
| Job discovery | Denser search/filter toolbar, compact company/role cards, readable metadata, skill indicators and primary actions; real M5 filters, signed pagination and session restoration retained |
| Recommendations | Large side-by-side cards → stacked comparison layout with dedicated score column, required-skill coverage/gaps, semantic contribution and expandable evidence; responsive single-column presentation |
| Applications | Compact saved/application lists, readable status indicators, submission details and timeline; withdrawal, duplicate prevention and terminal-state rules unchanged |
| Recruiter operations | Dense management lists, compact pipeline/role panels, consistent editor/filter/action hierarchy; owned applicant list/ranking and saved snapshot details retained |
| Company/settings | Shared form surfaces, clear hierarchy and responsive layouts; existing real persistence and appearance controls retained |

Profile completeness is **information presence**, not a qualification/eligibility score: summary, target role, location, skills, education, experience, projects and preferences. Certifications remain editable but are not part of this eight-area count. Empty sections are optional except existing display-name and added-entry validation requirements.

All section edits still save together through the existing atomic profile API. Drafts, validation, server errors, stale-version conflict comparison and explicit discard protection remain. A rejected navigation keeps the draft. Internal navigation does not refetch the session on every click or reload the document. Browser back is handled; file downloads retain normal browser behavior.

New modules: `useNavigation`, `ProfileSection`, shared profile `readiness`, and `ResumeStatus`. Existing components remain strongly typed. The stylesheet is organized by tokens, primitives, navigation, profile, documents, discovery/evidence, dashboards/operations, dialogs and responsive rules; it replaces old cascading milestone overrides.

No mock production data, simulated upload percentages, fabricated conversion trends, notifications backend, unrestricted candidate search or unsupported account-management API was added. Real API behavior is unchanged. Loading/empty/error states, modal confirmation, skeletons, focus indicators, reduced-motion rules and keyboard navigation remain supported.

## Data and schema preservation

**Migrations added: none. All eight previously delivered SQL migrations are byte-for-byte unchanged.** This includes corrected resume locking, resume pipeline and semantic matching:

1. `202611010001_initial`
2. `202611010002_integrity`
3. `202611010003_profiles_companies`
4. `202611010004_jobs_search`
5. `202611020005_applications_bookmarks`
6. `202611020006_resume_lock`
7. `202611020007_resume_pipeline`
8. `202611030009_semantic_matching`

There is no migration 008. `docs/milestone-11-preservation.json` records hashes for 59 unchanged protected files: schema/migrations, all production API code, contracts, infrastructure, Compose, lockfiles, migration runner, worker storage/task and semantic implementations. No API endpoints or request/response contracts changed. The correct `User.candidate` relation, scoped resume locking, restricted privileges, CSRF/session/role/ownership rules, immutable application submissions and private download paths remain intact.

Compose project name is still `job-portal`. Both services use the same private mounted root `/private/resumes`. Local development retains the portable existing storage resolver. This release does not rewrite user/profile/company/job/application/bookmark/task/embedding records, move stored resumes or reset any database. Work has not connected to your Windows data; actual preservation must be confirmed locally.

## Verification actually executed in Work

See `docs/milestone-11-verification.json` for the machine-readable report.

| Check | Result |
|---|---|
| `npm run check` | **25 files, 327 tests passed, 0 failed/skipped**; Prisma generation, lint, TypeScript/script checks and production builds passed |
| `npm audit --json` | **0 vulnerabilities** |
| Prisma schema validation | Passed |
| Frozen uv dependency sync | Passed; unchanged lockfile |
| Python tests, pinned model and original private PDF available | **87 passed, 0 failed/skipped**; one existing pypdf test-fixture deprecation warning |
| Ruff | Passed |
| Strict mypy | Passed, 9 worker source files |
| M8 synthetic evaluation | Executed; recorded separately in `milestone-11-m8-evaluation.json` |
| M9 real pinned-model synthetic evaluation | Executed; 30 candidates × 100 jobs, 3,000 pairs; synthetic regression gate passed; `milestone-11-m9-evaluation.json` |
| Native PostgreSQL integration | Attempted: **8 suite setup failures, 173 skipped, 0 passed**, connection refused at 127.0.0.1:5432 |
| `npm run test:db` | Attempted; failed because database unavailable |
| Docker Compose validation | Attempted; Docker executable unavailable |
| Built API outage smoke | Live 200, ready **503 expected**, unknown API 404, root 200; compiled assets served |
| API/worker process shutdown | Passed with pinned model configured; worker reports DB unavailable, not healthy processing |
| Browser automation | Built frontend with **synthetic mocked API**, five widths (1440/1280/1024/768/390), two themes, both roles; 20 dashboard/header combinations + 90 additional route-layout checks, no horizontal overflow or JS errors |
| Browser interactions | Client navigation/document preservation, dirty cancellation/discard, Back, keyboard command navigation, theme persistence, evidence/fallback, bookmark, discovery restoration, mock upload transport, document states, explicit corrected review payload/provenance, recruiter ranking, company/draft views and logout passed |
| Remote GitHub CI / staging | **Pending**, not executed |

The original private PDF test is intentionally skipped on machines without `M11_PRIVATE_PDF`: normal local result is **86 passed, 1 skipped**. Set the variable to your own original PDF to execute all 87. The PDF and screenshots are not bundled. The browser script validates frontend behavior with mocked API responses; it does not prove real uploads, DB persistence, real authentication or worker processing. All native tests still require your PostgreSQL environment.

Development failures resolved before delivery: the initial page-identity comparison in the stricter PDF policy incorrectly compared wrapper object identity rather than the actual PDF page reference; fixed and covered by direct/indirect/named navigation fixtures. Type errors in the test event target and policy rejection return type were fixed. The existing profile-heading assertion was updated to its new visible name; payload, validation, dirty and conflict assertions remain. Initial evaluation/outage runs lacked the Work model-root setting; reruns with the pinned cache passed. Work's transient Python environment lost its interpreter link during continuation and was recreated with frozen sync; final tests ran again. A browser run collided with a concurrent rebuild; the final run against stable built assets passed. No native setup failure is counted as passed.

## Exact safe Windows upgrade from verified M10

Use PowerShell and Docker Desktop Linux containers. Keep the existing M10 folder. Stop if a command fails. Substitute your actual verified M10 path if different.

### 1. Back up the current environment and both stores

```powershell
Set-Location D:\Projects\Job-Portal-M10\job-portal
$Backup = 'D:\Projects\Job-Portal-M10-Backup-Before-M11'
New-Item -ItemType Directory -Force $Backup | Out-Null
Copy-Item .env "$Backup\.env"
docker compose -p job-portal up -d db
docker compose -p job-portal stop api worker
docker compose -p job-portal exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/pre-m11.dump'
$DbId = docker compose -p job-portal ps -q db
docker cp "${DbId}:/tmp/pre-m11.dump" "$Backup\database.dump"
docker compose -p job-portal run --rm --no-deps --user root --entrypoint sh -v "${Backup}:/backup" worker -c 'tar -C /private/resumes -czf /backup/resume-data.tar.gz .'
Get-Item "$Backup\database.dump", "$Backup\resume-data.tar.gz", "$Backup\.env"
docker compose -p job-portal stop
```

The DB dump is written inside the container and copied, avoiding Windows PowerShell binary-redirection corruption. Keep these backups private. Stopping services preserves volumes. Do not delete volumes, prune volumes, reset Prisma or recreate accounts.

### 2. Extract separately and retain your current `.env`

Extract `Job-Portal-Milestone-11.zip` into `D:\Projects\Job-Portal-M11`; it contains `job-portal`.

**Yes: copy the `.env` from your currently verified M10 installation, including existing credentials. Do not use an old M6/M7 environment or replace it with `.env.example`.**

```powershell
Copy-Item D:\Projects\Job-Portal-M10\job-portal\.env D:\Projects\Job-Portal-M11\job-portal\.env
Set-Location D:\Projects\Job-Portal-M11\job-portal
py scripts/setup-env.py
npm ci
npm run check
npm audit
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --download
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --check
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
py -m uv run --project services/ai-worker pytest services/ai-worker/tests -ra
npx prisma validate --schema apps/api/prisma/schema.prisma
```

Model and dependencies are unchanged; the model download command reuses/verifies the existing host cache. Retain custom `EMBEDDING_MODEL_ROOT` if configured. Docker uses its own pinned model image. To run the private-original regression too:

```powershell
$env:M11_PRIVATE_PDF = 'D:\Path\To\PEG-11414@075709_resume.pdf'
py -m uv run --project services/ai-worker pytest services/ai-worker/tests -ra
Remove-Item Env:M11_PRIVATE_PDF
```

### 3. Start with the same project name and existing volumes

```powershell
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose -p job-portal config --quiet
docker compose -p job-portal up --build --wait --wait-timeout 180
docker compose -p job-portal ps -a
docker compose -p job-portal logs --tail 80 migrate worker
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
docker compose -p job-portal exec -T worker python -m job_portal_worker.semantic --check
```

**Local targets:** 8/8 native integration files, **173/173 tests**, no failures/skips; pgvector 0.8.1 connection/cosine checks; live/ready/root 200, unknown API 404; API/DB/worker healthy, migrate exited 0. These are acceptance targets, not results claimed from Work.

The fixed Compose name plus `-p job-portal` reuses **`job-portal_postgres-data` and `job-portal_resume-data`** regardless of the new extracted folder. The unchanged migration runner checks the already-applied chain; there are no new M11 migrations. Existing accounts, profiles, companies, jobs, applications, snapshots/history, queued tasks, files and embeddings remain in the same volumes. Seeding is unnecessary for M10 → M11. If the separate Windows PostgreSQL service occupies port 5432, stop that conflicting service as before; do not replace the Docker database.

Open your retained APP_ORIGIN (normally `http://localhost:3000`). Hard refresh once to load the new assets, then sign in with existing accounts. Optional local synthetic evaluations: `npm run evaluate:m8` and `npm run evaluate:m9` (they write their historical evaluation output files locally).

## Browser acceptance checklist

### Existing records and authentication

- Before upgrading, note one existing candidate, company, job, old M6 application and real M7/M10 resume. After upgrading, confirm the same identities and records exist.
- Sign in, refresh, sign out and refresh. Confirm session persistence/logout behavior. Check direct protected URLs after logout and the opposite role's URLs.
- Confirm historical fixture resumes remain non-downloadable and historical application profile/job/resume snapshots and status history are unchanged.

### PDF/resume workflow

1. Upload the original previously rejected PDF as a new version. Verify selected filename/size, explicit upload, stored/queued → processing → review; no unexplained ACTIVE_CONTENT failure.
2. Review extracted text privately; confirm the expected content is present. Inspect validation policy `pdf-actions-v2`. Nothing should silently overwrite the saved profile before confirmation.
3. Apply suggested skills only when wanted; correct sections; confirm. Verify ready status, new profile version, persisted fields and application resume selector.
4. Download the authorized original bytes and compare with your local file hash if desired (`Get-FileHash`). Review/version/download must still work after refresh.
5. Upload a normal DOCX; repeat review/confirmation. Upload corrupt/empty/unsupported/disguised/oversized documents and inspect meaningful rejection/failure states. Encrypted PDFs must remain blocked. Use existing automated hostile fixtures for scripts/launch/attachments; do not download unknown malicious documents.
6. Check transient retry when offered; no invented retry control for a terminal ACTIVE_CONTENT failure. Cancel deletion/review discard and confirm data remains. Existing queued work must survive a worker restart.
7. Candidate B must not read Candidate A's status/extraction/download; an unrelated recruiter must not gain direct resume access. Owning recruiter access remains only through authorized applications.

### Profile and navigation

- Inspect identity, headline/location, eight-area completeness and summaries. Open each section, add/remove education/experience/projects/certifications, add/remove canonical skills and update preferences. Save once, refresh and verify.
- Edit without saving, click another route and cancel; confirm the draft remains. Accept discard and verify route changes without document reload. Repeat with browser Back and refresh warning.
- Use two tabs to create a stale version: save tab A, then save tab B. Verify the draft remains with conflict comparison; loading the saved version is explicit.
- Compare dashboard/profile completeness for the same saved data. Optional empty sections must not imply disqualification.
- Test sidebar collapse, visible labels/tooltips, mobile menu, active route, Ctrl/Cmd+K search/arrows/Enter/Escape, light/dark/system persistence and keyboard focus.

### Matching recalculation with controlled evidence

1. Choose an open job requiring a skill currently confirmed in the candidate catalog selection. Record profile revision, matched/gap lists, structured score, semantic status and hybrid score.
2. Keep another confirmed skill so the profile remains eligible for personalized ranking. Remove the target catalog skill and save. If desired, deliberately leave its word in a summary/project to test the distinction between text similarity and confirmed skill evidence.
3. Navigate to Recommendations and press Refresh alignment. The removed skill must move to the missing-required list. Structured components must reflect the current profile revision. A stale vector must not be used as current.
4. Allow the worker to finish and refresh. Hybrid may return; the missing required skill must remain missing even if semantic relevance is high. Do not insist that every overall score falls: other evidence, weights, cohort readiness and semantic text can differ. Compare like-for-like structured components.
5. Re-add the canonical skill, save, wait/refresh, and verify restored confirmed evidence. Repeat with work-mode/job-type preferences, observing preference evidence rather than pretending filters are preferences.
6. Review an old applicant ranking as recruiter before and after those edits. Its submitted skill evidence, submission-month experience and score must remain unchanged. Editing the current job likewise must not rewrite its submitted job snapshot.

### Jobs, applications and recruiter workflows

- Search with combined location/work-mode/type/skill filters, sorting, page size and pagination; open detail and return; verify filter restoration. Save/unsave and check the saved collection.
- Apply using a real reviewed resume; inspect review, submitted evidence, duplicate denial and persistent history. Withdraw where permitted; terminal states must remain terminal and reapplication forbidden.
- Recruiter: edit company; create/edit/publish/close/reopen an owned job; verify discovery state; test stale edits. Select owned applicants, filters/pagination, snapshot ranking and detailed evidence.
- Transition an application through permitted statuses and inspect history from both roles. Deny invalid/stale updates. A second recruiter must receive denial for another owner's jobs/applications/ranking/downloads.
- At desktop/tablet/mobile sizes and both themes, check headers, forms, dialogs, timelines, cards, hover/focus, reduced motion, error/loading/empty states and no unwanted horizontal scrolling. Verify the ready-resume workflow with real data; synthetic browser results are not a substitute.

## Acceptance and scope boundary

| M11 requirement | Current evidence |
|---|---|
| Original PDF investigated and compatibility corrected | Verified in Work, exact private original + synthetic security cases |
| Dangerous PDF actions remain rejected | Automated policy/parser tests passed; broader production security audit remains M12 |
| Matching evidence/formula preservation | Source audit, unit/model regressions passed; two new native lifecycle cases pending local DB |
| Substantial candidate/recruiter redesign | Implemented; synthetic browser interactions/layouts passed; your real-data acceptance pending |
| Existing workflows/data | Protected source/migration hashes unchanged; unit regressions passed; actual Windows records/native regressions pending |
| Packaging and safe upgrade | Cumulative ZIP and this guide provided |
| Entire M11 definition of done | **Not yet fully verified; local acceptance is required** |
| GitHub CI / staging | Pending |

Known limits: conservative PDF policy may reject unusual legitimate actions outside its allowlist; terminal old failures require a new upload; exact clean reprinted PDF was unavailable; no native PostgreSQL/Docker execution in Work; browser automation uses synthetic responses; model evaluations use synthetic labels, not independent real-world relevance judgments. No production-scale performance or complete security audit is claimed.

M12 will address final production readiness, deployment configuration, performance/load validation, security auditing and final release verification under your next instructions. **M12 has not started. Stop here until you verify M11 locally.**
