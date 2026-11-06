# Milestone 8 — Matching baseline and UI Phase 1

Release date: 3 November 2026. Baseline: the locally verified M7 runtime repair, commit `b8854db`. Your successful M7 Windows/PostgreSQL/browser results are accepted as the baseline. This release evolves that project; it does not replace the application or reset data. M9 has not started.

## Delivered behavior

- Candidate recommendations use confirmed catalog skills, confirmed structured experience and explicit role/job-type/work-mode preferences.
- Required and preferred skill matches/gaps remain separate. A missing skill means **not evidenced in your confirmed profile**, not proof that you cannot use it.
- Current profile/job versions, scoring version, as-of month, component weights, reason codes, warnings and skill evidence are returned. Draft resume extractions are never read by the matching service.
- Open, published jobs only; explicit filters run in SQL before ranking. The whole eligible set is ranked, not a recent-job sample. Top 20 maximum, with total count; ordinary search remains available for all jobs.
- Candidate identity comes from the authenticated session. Recruiters receive 403. Identity query parameters are rejected. Both new endpoints use the existing database-backed rate limiter: 30 requests/minute/candidate, shared across both endpoints; 429 includes Retry-After.
- No personalized score for an unconfirmed/empty skill profile: browsing results and a profile-completion prompt are shown instead.
- Sticky global header, top-right Sign in/Create account or identity/Sign out, role-specific navigation, mobile Menu and keyboard Escape behavior. Existing cookie/session/CSRF auth client is reused; there is no second authentication system. Login restores only allowlisted, role-appropriate same-origin return paths; external redirects are rejected.
- The existing API/database status check remains available in the footer’s Connection status disclosure.
- Separate Profile, Resumes, Applications & saved, Recommended jobs and recruiter workspaces. Header navigation uses real same-origin links, with normal browser navigation and existing before-unload protections for dirty editors.
- Reusable PageHeader, Badge, EmptyState, Alert and loading-card primitives; consistent cards, inputs, focus styles, restrained transitions and reduced-motion support.
- Recommendation View job and Apply link to the existing job detail/application flow. Resume cards and application timelines receive presentation-only improvements. Their state transitions, downloads, confirmation, retention, snapshots and permissions are unchanged.

## Exact scoring model

The implementation follows the M1 structured fallback, `structured-v1`. It does not use embeddings, vector similarity, TF-IDF or unconfirmed text in live ranking.

Let required coverage `r = supported required IDs / required IDs`, and preferred coverage `p = supported preferred IDs / preferred IDs`.

- `K = 0.8r + 0.2p` when preferred skills exist; otherwise `K = r`.
- `E = 1` when minimum experience is zero; otherwise `min(confirmed months / minimum months, 1)`.
- `P = compatible expressed preferences / applicable expressed preferences`, across role category, work mode and job type. Case/whitespace normalization is used for role category. Canonical IDs determine skill matches; Java is never treated as JavaScript.
- Available weights: skills **0.45**, experience **0.10**, preferences **0.10**. These preserve the approved M1 weights; semantic weight 0.35 is absent in M8. Unknown/inapplicable dimensions are omitted and remaining weights renormalized.
- `baselineScore = round(100 × sum(weight × component) / sum(available weights), 2)`.

This is a bounded 0–100 structured ranking score, **not a percentage qualified or hiring probability**. It is available in expanded explanations, not promoted as an AI confidence label. `alignment` and `modelRevision` remain null. No alignment thresholds were invented.

Experience uses the union of confirmed employment/internship intervals at calendar-month granularity: `[start month, end month)`. Ongoing work ends at the disclosed current UTC month. Overlaps count once. Projects do not count. Missing dates or future start dates make experience unknown; unknown is not silently zero. A confirmed profile with no employment entries has 0 recorded months, with an explicit warning. Experience above the job maximum generates a warning, not a score penalty. Month-boundary approximation is documented, not represented as exact days worked.

Location is an explicit filter only, per M1; no geographic-distance inference. Education is a separate conservative exact level/field check with unknown/mismatch warnings; it is not scored. Institution/name/contact information is not a scoring input. Preference alignment is separate from qualification evidence.

Ordering: rounded score descending; publication timestamp descending; UUID ascending. For insufficient profiles, publication timestamp/UUID determine browsing order. For identical inputs and the same as-of month, ordering and scoring are deterministic. Current versions are read in a repeatable-read transaction so profile sections and job data are consistent within a response. Subsequent edits are reflected on the next request; there is no recommendation cache to invalidate.

Reason codes:

| Code | Meaning |
| --- | --- |
| PREFERENCE_MATCH / PREFERENCE_MISMATCH | Expressed preference compared with job field |
| PREFERENCE_UNKNOWN | A preference exists but the corresponding job value is unavailable |
| PREFERENCE_NOT_APPLICABLE | No preference expressed; omitted from scoring |
| EXPERIENCE_MINIMUM_MET / EXPERIENCE_BELOW_MINIMUM | Recorded interval coverage compared with stated minimum |
| EXPERIENCE_UNKNOWN | Missing/unusable dates; experience component omitted |
| EDUCATION_EXPLICIT_CHECK | Separate exact level/field check; state is match, mismatch, unknown or not_applicable |

## API additions

| Endpoint | Contract |
| --- | --- |
| `GET /api/v1/recommendations/me` | Candidate only. Optional limit 1–20 (default 20), workMode, jobType, city, country, roleCategory, comma-separated canonical skillIds (max 30). Unknown parameters rejected. Returns `{data:[{job,match}],meta:{total,limit,mode,profileVersion,scoringVersion,asOfMonth}}`. |
| `GET /api/v1/jobs/:id/match` | Candidate only; valid UUID; no query parameters. Open published job required, otherwise 404. Returns `{data:MatchExplanation}`. |

Both return no-store responses, structured errors and the existing request IDs. Responses expose public job/company projections and only the authenticated candidate's matching evidence. Existing endpoints were not changed. These read-only endpoints do not require CSRF tokens; state-changing auth/profile/job/application/resume operations retain their original CSRF requirements.

## Database, files and worker

**New migrations: none.** All seven existing migrations are byte-for-byte unchanged, including `202611020006_resume_lock` and `202611020007_resume_pipeline`. Prisma schema, Compose configuration, worker source/tests and resume/application backend implementations are unchanged. No new privileges or broad resume UPDATE permission were introduced.

There are no persisted recommendation tables, vectors or scores. Existing jobs, indexes, profiles, skill relations and rate-limit storage are reused. Batched relation queries avoid per-job query loops. Sorting remains O(n log n) with linear memory in eligible jobs; it is intended for thousands, not millions. Live API/database load performance still needs local measurement. Future scaling should measure SQL preselection or version-keyed caching before adding complexity.

Private storage remains the preserved `job-portal_resume-data` volume mounted at `/private/resumes` in API and worker. No files move. Existing queued tasks, resume bytes, reviewed evidence and application references are preserved. The M7 storage-root fix and readiness behavior remain intact.

Exact changed files are listed in `docs/milestone-8-files.txt`.

## Evaluation and M1 scenarios

`npm run evaluate:m8` evaluates the frozen `fixtures/matching/baseline-v1.json` and writes `docs/milestone-8-evaluation.json`.

The fixture contains 30 synthetic candidates (20 development / 10 held-out), 100 synthetic jobs and 3,000 complete graded pairs across frontend, backend, full-stack, data, QA and cloud. Held-out lexical skill-combination families are separate from development. A fixture integrity test prevents identical lexical candidate inputs crossing the split. Initial fixture inspection found overlapping lexical families; those were corrected before the final frozen corpus. Weights were not tuned against the labels.

**Label limitation:** these are assistant-authored deterministic synthetic expectations, not independent human judgments or hiring outcomes. There are zero independent human labels. This is a reproducible engineering baseline, not evidence of real-world recommendation quality or a blind evaluation. A human/second-reviewer relevance pass remains an evaluation follow-up before any real-quality claim. Skill-extraction precision/recall is not measured here because M8 consumes already-confirmed catalog data; it needs separate labeled extraction data.

Comparators: binary keyword overlap, normalized required-skill coverage, binary-TF/IDF cosine lexical similarity, and the live structured-v1 model. TF-IDF uses unique Unicode-normalized tokens, `idf=ln((N+1)/(df+1))+1` and cosine normalization. Repeating a term does not add weight. It is an offline comparator only; lexical overlap never becomes skill evidence.

Final frozen held-out synthetic results:

| Model | Precision@5 | nDCG@10 |
| --- | ---: | ---: |
| Keyword | 0.98 | 0.9855 |
| Normalized skills | 0.90 | 0.9289 |
| TF-IDF | 0.90 | 0.9420 |
| Structured-v1 | 1.00 | 0.9913 |

Gap correctness and skill-evidence consistency: 3,000/3,000 synthetic pairs each. Per-role/development results are retained in the JSON report, including lower-performing comparisons; no semantic/hybrid release gate is claimed. The separate scoring-only benchmark used 5,000 jobs, one candidate and ten warm runs: p95 **60.10 ms**, process RSS **295,927,808 bytes**, Node 24.22.1 on Linux / AMD EPYC 9V74. This excludes SQL, HTTP, concurrent clients and parsing; it is not the M1 production endpoint performance target.

| M1 scenarios | M8 coverage / boundary |
| --- | --- |
| AI-01 | Canonical-ID matching; real-database alias lookup assertion added (native run pending here) |
| AI-02 | Exact/lexical baseline only; semantic paraphrase capability deferred to M9 |
| AI-03–06 | Distinct skills and actual required/preferred gaps covered |
| AI-07–09 | Projects excluded, interval union, unknown dates covered |
| AI-10–11 | Keyword repetition and identity changes do not inflate structured score |
| AI-12 | Gaps remain visible regardless of preference alignment; semantic side deferred |
| AI-13 | Explicit remote filter before ranking; SQL integration assertion added |
| AI-14 | Current profile version and structured-only mode; embedding invalidation deferred |
| AI-15 | Live profile edits and immutable existing application assertion added; recruiter matching deferred |
| AI-16 | Empty profile receives browsing/profile prompt and null score |
| AI-17 | Token-bounded semantic chunking deferred to M9 |
| AI-18 | No preferred-skill division-by-zero/penalty |
| AI-19 | Current edited job version and new gap assertion added; applicant ranking deferred |
| AI-20 | M7 resume fencing preserved; embedding completion fencing deferred to M9 |

## Verification actually executed in Work

| Check | Actual result |
| --- | --- |
| `npm ci` | PASS; 360 packages added |
| `npm run check` | PASS: **19 test files, 263/263 tests**; Prisma generation, contract build, ESLint, TypeScript checks, existing script check, API/frontend production builds |
| Python Ruff | PASS |
| Python mypy | PASS, 6 source files |
| Python pytest | **47/47 passed**; existing pypdf `add_js` deprecation warning |
| Prisma schema validation | PASS |
| `npm audit --json` | PASS, 0 vulnerabilities |
| `npm run evaluate:m8` | PASS, report generated from frozen fixtures |
| Native PostgreSQL integration | Attempted: **6 suite setup failures, 136 skipped**, connection refused at 127.0.0.1:5432. Zero native test passes claimed here |
| `npm run test:db` | Attempted; PostgreSQL unavailable |
| Docker Compose config | Attempted; Docker binary unavailable. Separate YAML parsing and project/service/volume invariants passed, not equivalent to native Compose validation |
| Built runtime smoke | PASS: live 200; deliberately unavailable DB readiness 503; unknown API 404; root 200; JS/CSS served; API and worker shutdown cleanly |
| Built frontend Chromium checks | PASS at **1440, 1280, 768, 390 px**, using mocked HTTP responses: card evidence, overflow, sticky header, long profile, mobile menu/Escape, logout UI, signed-out protected route, role navigation. No real database/session authorization claim |
| Migration/schema/worker/backend preservation | Byte comparison passed against verified M7 |
| ZIP integrity/private-file exclusions | Verified during packaging |
| Remote GitHub CI / staging | Pending, not connected or executed |

70 new non-PostgreSQL tests and 16 new PostgreSQL integration tests were added. Existing M1–M7 tests were not removed or weakened. Native tests provision uniquely named isolated databases using the complete migration runner; they do not reset your application database.

The final return-path helper and footer status disclosure are additionally covered by the final lint/type/build suite and authentication/navigation tests; the viewport run exercised the shell and recommendations before these two small additions.

The browser run caught and fixed mobile Escape handling while focus stayed on the Menu button. The standard browser download was unavailable in Work; a temporary serverless Chromium binary was used for the successful checks. No browser dependency was added to the production application or project lockfile. `scripts/check-m8-ui.mjs` is included for optional reruns with a separately installed Playwright module and browser; its mock fixtures are test-only and are not bundled into the app.

## Safe Windows upgrade from your VERIFIED M7

Use PowerShell. Keep your verified M7 folder. Stop on any failed command. Do not run `down -v`, prune volumes, reset Prisma, or recreate users/resumes/jobs/applications.

### 1. Back up the current populated database and private files

From your current verified M7 project root:

```powershell
docker compose stop api worker
docker volume inspect job-portal_postgres-data job-portal_resume-data
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/job-portal-before-m8.dump'
docker compose cp db:/tmp/job-portal-before-m8.dump .\job-portal-before-m8.dump
docker compose cp worker:/private/resumes .\resume-files-before-m8
docker compose stop
```

Confirm backups exist and retain them outside the new extraction folder. If you have already stopped the whole stack, start only the old `db` service before `pg_dump`: `docker compose start db`. The stopped worker container can still be copied with `docker compose cp`.

### 2. Extract M8 separately and copy the correct environment

Extract the cumulative ZIP to a NEW folder, for example `D:\Projects\Job-Portal-M8`. The project root is its `job-portal` subfolder.

**Copy `.env` from your currently verified M7 runtime-fixed project into the NEW M8 `job-portal` root.** Do not replace it with `.env.example`, generate new passwords or copy an older milestone's environment. Preserve any local Compose override/project-name configuration.

The unchanged Compose name is `job-portal`; the same volume names select the existing data. M8 must use **`job-portal_postgres-data` and `job-portal_resume-data`**. No volume creation, data restore or file copying into the live volume is part of the normal upgrade. Compose continues to override the host storage setting with `/private/resumes` in both services.

### 3. Verify the archive and install/build from the NEW root

The standalone release information includes the archive SHA-256. Compare it before extraction if desired:

```powershell
Get-FileHash .\Job-Portal-Milestone-8.zip -Algorithm SHA256
```

From the new `job-portal` root, run one command at a time:

```powershell
npm ci
npm run check
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker ruff check services/ai-worker
py -m uv run --project services/ai-worker mypy --config-file services/ai-worker/pyproject.toml services/ai-worker/src
py -m uv run --project services/ai-worker pytest services/ai-worker/tests
npx prisma validate --schema apps/api/prisma/schema.prisma
npm run evaluate:m8
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
npm run db:seed
npm run test:integration
npm run test:db
npm run smoke
docker compose exec -T worker python -m job_portal_worker --check
docker compose ps -a
```

No new migration should apply; the migration container verifies the existing seven and exits 0. Seeding remains idempotent and creates no accounts. Local targets: **263 Node tests, 47 Python tests, 6/6 integration suites and 136/136 PostgreSQL tests**, normal readiness 200, healthy API/DB/worker. Do not count skipped tests as passing.

### 4. Browser acceptance

**Global shell and authentication**

1. Signed out: open `/jobs`; Sign in and Create account must be visible top-right without scrolling. No private navigation should appear.
2. Sign in with the existing candidate; verify identity and candidate links. Open a long profile/resume page and scroll: Sign out must remain visible.
3. Make an unsaved profile change; attempt sign out and cancel. The draft and session must remain. Save or discard intentionally, then sign out; reload a private route and confirm it requires sign-in.
4. Sign in as the existing recruiter; confirm Company and Manage jobs & applicants links, no Recommended jobs link, and top-right Sign out.
5. At approximately 1440, 1280, 768 and 390 px, check no horizontal overflow or hidden actions. On mobile open Menu, navigate with keyboard, press Escape and verify focus returns to Menu. Test browser back/reload and long-page behavior.

**Recommendations**

6. Save a candidate profile with known catalog skills and explicit preferences. Open Recommended jobs and refresh twice: identical inputs should keep the same order.
7. Use existing open jobs or create controlled test roles with exact, partial and no required-skill overlap. Check matched required skills and missing skills against the actual job requirements. Expand Why this job and compare preferred skills, preference reasons, experience and versions.
8. Unknown dates must show unknown rather than fabricated experience; projects must not add employment months. Required gaps must remain visible even when preferences align.
9. Apply explicit mode/type/city filters; jobs outside those filters must disappear. Unspecified preferences must not be described as mismatches.
10. View job must load actual job detail. Apply must open the existing resume selection/review/submission workflow; there is no automatic submission or alternative application system.
11. Close a test job and verify it disappears from recommendations. Draft/archive jobs must never appear. Edit a requirement, refresh and check the new job version/gap.
12. Edit your confirmed skills and refresh recommendations: results should update while older application snapshots remain unchanged. An unconfirmed extraction suggestion must not become a matched skill before confirmation.
13. Test a candidate with no confirmed skill profile: browsing/profile guidance and no personalized score. Test empty filters/no jobs and a recoverable API error.

**M1–M7 regressions/security**

14. Verify existing candidate/recruiter login, profile/company data, job drafts/publishing/search/filtering and bookmarks.
15. Open historical M6 applications and status history; verify the same snapshot/contact/job evidence. Metadata-only M6 resumes remain non-downloadable.
16. Open an existing M7 ready resume and download its private PDF/DOCX. Upload a synthetic document, wait for review, correct and confirm, and use it in a real application. Confirm duplicate prevention, status updates and withdrawal terminal behavior.
17. Verify retained application resumes cannot be deleted; an unattached resume can be removed. Stop the worker, upload, restart and verify durable processing still works.
18. Signed-out/other-candidate private downloads must fail. Unrelated recruiters cannot access applicants/resumes. Candidate-only recommendation endpoints reject recruiter sessions; adding another candidate ID to the query must not grant access.
19. Inspect API/DB/worker health and logs after these flows. Confirm both named volumes and existing data are still present.

### Rollback

M8 adds no schema or stored-data shape changes. Stop M8 services with `docker compose stop`, return to the retained verified M7 folder with the same `.env`/project name/volumes, and run `docker compose up --build --wait --wait-timeout 180`. This rolls back code while retaining data created through compatible M8 workflows. Do not automatically restore the pre-M8 backup: that would discard later valid data. Database/file backup restoration is a separate recovery operation, not the normal rollback.

## Completion status and limitations

Implemented and automatically tested here: deterministic structured scoring, explicit evidence/gaps, unknown handling, candidate API boundary, reusable UI shell, top-right auth controls, recommendation UI and component/browser presentation regressions. All previously existing non-PostgreSQL tests remain passing.

**The full M8 definition of done is not yet locally accepted.** Native PostgreSQL integration, actual Docker upgrade/health, real-data preservation, real session/browser acceptance and endpoint load measurement require your Windows verification. Frontend browser mocks do not prove those behaviors. Human relevance judgments and extraction precision/recall are also not claimed by the synthetic evaluation. Remote CI and staging remain pending.

Other intentional limits: top-20 recommendation view (ordinary search remains paginated); calendar-month experience approximation; exact education/role normalization; no semantic paraphrases; no LLM extraction; no employer AI ranking; no calibrated hiring or qualification probability; native confirmation dialogs retained where replacing verified workflows would add risk. This is Phase 1, not the post-M10 full redesign.

## M9 handoff — not started

After your M8 acceptance, M9 can add pinned real sentence-transformer embeddings through the durable Python worker and pgvector, with source-version invalidation, conditional writes, bounded chunking, privacy-safe input construction and measured semantic/hybrid comparisons. Keep semantic relevance separate from supported catalog skills and preserve gaps. Scoring components, version metadata and structured explanations are already separate. Recruiter ranking, richer explanation UX and the complete visual redesign remain in their approved later scopes.
