# Job Portal with AI-Based Job Matching

## Milestone 1 — Requirements and implementation contracts

Version: 1.0 • Date: 2026-11-01 • Owner: Vignesh

Status: design baseline; application implementation has not started. The scope and architecture were approved in conversation. This document resolves implementation details within that scope. Targets below are acceptance criteria, not achieved measurements.

## 1. Product boundary

Build a deployed English-language portal for software internships and early-career roles. Candidates manage reviewed profiles, discover jobs, understand matches, submit applications, and track outcomes. Recruiters publish requirements and manage their own applicants. Matching combines structured evidence with pretrained semantic representations; it does not estimate hiring probability or automatically reject candidates.

Core delivery includes authentication, profiles, companies, jobs, filtering, bookmarks, application history, private resume upload, reviewable extraction, baseline and semantic matching, recruiter ranking, tests, deployment, documentation, and reproducible evaluation.

Deferred: OCR, LLM extraction, cross-encoder reranking, global candidate discovery, social login, chat, billing, external job ingestion, mobile apps, collaborative filtering, model training, and a full admin dashboard. A controlled demo is the initial release audience. Unrestricted public launch additionally requires email verification/recovery and abuse handling; this is not silently implied by deployment.

### Roles and ownership

- Candidate: one profile, many profile sections, resumes, applications, and bookmarks.
- Recruiter: one company, many jobs. Initial invariant: one recruiter owner per company; no invitation or team permissions yet.
- Visitor: may view published open jobs and public company information; cannot access candidate data.
- No self-service admin role. Role is chosen at registration and cannot be changed by a profile update.
- UUIDs identify resources but never substitute for authorization.
- All recruiter access to applicant data requires a job ownership check, including download and ranking endpoints.

### Concrete success demonstration

1. A candidate signs up, uploads a synthetic resume, corrects extraction, and saves the profile.
2. A recruiter creates a company and publishes a junior job with required/preferred skills.
3. Recommendations recognize paraphrased project descriptions and distinguish unconfirmed requirements.
4. The candidate applies once, using a selected resume and profile snapshot.
5. The recruiter views the submitted snapshot and advances the application.
6. The candidate sees the status history. A different recruiter cannot read the application or file.
7. All flows work over HTTPS in production and survive application/worker restarts.

## 2. User stories and testable acceptance criteria

Each ID names a future test group. M means implementation milestone, not completion status.

| ID | Story and successful result | Failure/edge criteria | Owner / milestone |
|---|---|---|---|
| AUTH-01 | Register with email, password and candidate/recruiter role; sign in and receive a session | Case-insensitive duplicate email cannot create two users; invalid role rejected; no password/hash in responses | API / M3 |
| AUTH-02 | Sign out invalidates session; reload returns anonymous state | Expired/revoked session fails; session identifier rotates on login; CSRF-protected writes | API / M3 |
| AUTH-03 | Request password reset and verify email before public launch | Generic recovery response; hashed single-use expiring tokens; reset revokes sessions; demo never pretends to send mail | API / M11 public gate |
| PROF-01 | Candidate saves education, experience, projects, certifications and canonical skills | Reject invalid dates, duplicates, oversized fields and cross-account access; overlapping employment not double counted | API/web / M4 |
| COMP-01 | Recruiter creates and edits own company | Candidate forbidden; second company forbidden; other recruiter cannot edit | API/web / M4 |
| JOB-01 | Recruiter saves a draft, publishes valid requirements, edits, closes and archives | Company required; no duplicate required/preferred skill; stale edits return conflict; others cannot mutate | API/web / M5 |
| SEARCH-01 | Visitor searches title, description, company or canonical skill and filters by location, mode, job type, experience and salary | Only open listings in discovery; invalid sort rejected; blank query is supported; stable pagination | API/web / M5 |
| SAVE-01 | Candidate saves and removes a job | Repeated PUT/DELETE is idempotent; saved closed job is labeled closed | API/web / M6 |
| APPLY-01 | Candidate submits to an open job with a ready owned resume and confirmed profile | Duplicate and concurrent duplicate submissions create one record; closed job rejected; different person's resume rejected | API/web / M6 |
| APPLY-02 | Candidate views own history and withdraws a nonterminal application | Other candidate cannot read; terminal status cannot be overwritten | API/web / M6 |
| APPLY-03 | Owner recruiter reviews applicants and changes allowed status | Other recruiter denied; stale expectedVersion conflicts; status and history written atomically | API/web / M6 |
| FILE-01 | Candidate uploads PDF/DOCX, sees processing state, and downloads own file | Wrong type, oversized, encrypted, malformed, decompression-heavy or timed-out file yields safe error; no public URL | API/worker / M7 |
| PARSE-01 | Candidate reviews extraction suggestions and confirms a corrected profile | Existing profile is not overwritten automatically; stale confirmation rejected; scanned/unreadable file supports manual entry | API/worker/web / M7 |
| FILE-02 | Recruiter downloads only a resume submitted to their job | Guessed object keys and unrelated resume IDs denied; removing the candidate's active resume does not mutate old submissions | API / M7 |
| MATCH-01 | Show required/preferred supported skills, unconfirmed requirements, and evidence | Aliases normalize; related tools are not automatically equivalent; no invented requirements | API / M8–10 |
| MATCH-02 | Rank relevant paraphrased jobs above irrelevant jobs in benchmark cases | Unknown experience is explicit; no hiring probability; unavailable model produces labeled fallback | API/worker / M9–10 |
| MATCH-03 | Owner recruiter ranks submitted applicants against current job requirements | Uses immutable submitted candidate snapshot; notes job revision; never exposes unrelated candidates | API/worker / M9–10 |
| OPS-01 | Restart worker and recover tasks; update profile/job and refresh derived data | Retry is bounded; stale task cannot overwrite current embedding; failed AI does not block search/applications | Worker/API / M7–11 |
| OPS-02 | Deploy and complete candidate/recruiter flows in production | HTTPS, secrets, private storage, health checks, tested restore, redacted logs and rollback instructions required | Infra / M11 |

### Invariants

- Candidate registration does not establish verified qualifications. "Confirmed" means user-reviewed, not independently verified.
- Applying requires name, target role, at least one confirmed skill, and a ready resume; every profile section need not be filled.
- A candidate can apply to a job once. Withdrawal is terminal; reapplication is deferred.
- Missing requirements do not block applying. Closed jobs do.
- Candidate profile edits affect future recommendations, not earlier submissions.
- Recruiter ranking uses the submitted candidate snapshot against the current job revision, with the revision disclosed. This permits changed requirements without silently rewriting candidate evidence.
- Closing a job stops new applications, not management of existing applicants.
- Live matching is advisory. No automated application rejection or status transition.

## 3. State models and concurrency

### Job transitions

Draft → Open → Closed → Archived. Draft may also be archived. Open may be edited, incrementing version. Closed may be reopened after validation and increments version. Archived is terminal. No hard-delete route in core scope. Drafts/archived listings are owner-only; application snapshots remain visible to parties to an application.

Publication requires title, description, role category, location/work mode, job type, experience policy and at least one required skill. Salary is optional but must include currency and period when supplied. Education is an optional structured requirement, not university prestige.

### Application transitions

| Current | Recruiter allowed next states | Candidate allowed next states |
|---|---|---|
| Submitted | Reviewing, Rejected | Withdrawn |
| Reviewing | Shortlisted, Rejected | Withdrawn |
| Shortlisted | Interviewing, Rejected | Withdrawn |
| Interviewing | Offered, Rejected | Withdrawn |
| Offered | Hired, Rejected | Withdrawn |
| Hired, Rejected, Withdrawn | None | None |

Use expectedVersion for status changes. Write current status and append-only status event in one transaction. Wrong/stale transitions return 409. First event is null → Submitted. Retain actor/time; no private recruiter notes in candidate-visible events.

Applying and closing must coordinate on the job row inside transactions. If close commits first, application fails; if apply commits first, it remains valid. UNIQUE(candidate_id, job_id) protects concurrent duplicate submissions independently of UI checks.

### Resume and task states

Resume states: uploaded → processing → needs_review → ready; failure states include failed and manual_review. Manual review lets the owner enter and confirm data when text extraction is unusable, but download is enabled only for validated safe file types. Extraction failure is not permission to serve a file rejected by validation.

Tasks: queued → processing → succeeded; on retryable error → queued with backoff, finally failed. Claim atomically with a lease. Initial policy: three attempts, retry delays 30s/120s/300s as applicable, lease heartbeat, reclaim expired leases. Parser timeout 30s and embedding timeout 60s are provisional operational budgets; tune by measured fixtures before release. Unique task key includes task type, target, source version and processing version. Worker uses bounded batches and one model process initially.

## 4. Architecture decisions

| Decision | Rationale | Tradeoff and revisit condition |
|---|---|---|
| React/TypeScript + Vite | Good fit for authenticated dashboards; shared typed contracts | No SSR initially; public SEO is not the project objective |
| Express/TypeScript modular API | Small explicit business modules; familiar runtime | Establish validation/error conventions ourselves |
| PostgreSQL + pgvector | Transactions, full-text and semantic search in one datastore | Verify extension/version support on actual host |
| Prisma plus parameterized specialized SQL | CRUD/migrations with explicit vector queries | Version support and vector migration tested in M2/M3 |
| Python background worker | Parsing/embedding work is asynchronous | Queue leases, retries and schema ownership must be defined |
| PostgreSQL task table | Durable work without Redis | Suitable for bounded student workload; reconsider under measured contention |
| PostgreSQL-backed sessions | Revocation and straightforward browser auth | Requires CSRF controls and session cleanup |
| Same-origin frontend/API | Simpler secure cookies and deployment | Separate CDN hosting can come later |
| Private object storage | Resume files survive container replacement | Coordinate retention, orphan cleanup and download authorization |
| Deterministic explanations | Tied to stored requirements and evidence | Cannot narrate the embedding model's complete internal reasoning |

```mermaid
flowchart TD
    Browser["React browser"] --> API["Express API"]
    API --> DB["PostgreSQL and pgvector"]
    API --> Storage["Private object storage"]
    Worker["Python worker"] --> DB
    Worker --> Storage
    API --> Logs["Redacted operational logs"]
    Worker --> Logs
```

The API owns all migrations and business mutations. Worker permissions are limited to task, extraction, and embedding operations plus necessary input reads. Object storage credentials are scoped. No browser access to database/worker credentials. Model download occurs during controlled build/setup, not from a user-provided URL. Pin the model revision and library versions at implementation.

### Logical repository layout (created in Milestone 2)

- apps/web/src/features/{auth,profile,jobs,applications,recruiter,resumes,matches}
- apps/api/src/modules/{auth,profiles,companies,jobs,applications,resumes,matches,tasks}
- apps/api/prisma/{schema,migrations,seed}
- packages/contracts: request/response schemas, with no database secrets or server logic
- services/ai-worker/{parsing,embeddings,tasks,tests}
- evaluation/{fixtures,labels,reports}: synthetic data only
- tests/e2e; infra; docs; .github/workflows

## 5. Relational model

All timestamps use timestamptz in UTC; render user-local time. IDs are UUID unless noted. All FKs are indexed where accessed. Profiles use user_id as PK/FK. Normalized email and canonical/alias skill keys have unique constraints. Dates use date, money uses numeric, experience uses integer months; never floating-point currency or inferred age.

| Table | Core fields, keys and constraints |
|---|---|
| users | id PK, email, email_normalized UNIQUE, password_hash, role CHECK(candidate,recruiter), state, email_verified_at, created_at, updated_at |
| sessions | id PK (opaque random identifier), user_id FK, expires_at, data; index expires_at and user_id; never expose store contents |
| auth_tokens | id PK, user_id FK, token_hash UNIQUE, purpose, expires_at, used_at; public-release verification/recovery |
| candidate_profiles | user_id PK/FK, display_name, summary, target_role, location_city, location_country, remote_preference, preferred_job_types, preferred_role_categories, version, confirmed_at |
| candidate_education | id PK, candidate_id FK, qualification_level, field, institution, start_date, end_date, ongoing; end >= start when present |
| candidate_experience | id PK, candidate_id FK, title, organization, kind(employment,internship), start_date, end_date, ongoing, description |
| candidate_projects | id PK, candidate_id FK, title, description, url; projects never automatically count as employment months |
| candidate_certifications | id PK, candidate_id FK, name, issuer, issued_date, url |
| companies | id PK, owner_user_id FK UNIQUE, name, description, website, city, country, version; owner must be recruiter in application logic |
| recruiter_profiles | user_id PK/FK, display_name, title; company derived through companies.owner_user_id, not duplicated |
| skills | id PK, canonical_name, normalized_name UNIQUE, category |
| skill_aliases | normalized_alias PK, skill_id FK; alias collision with canonical key prevented by the skill service and migration checks |
| candidate_skills | candidate_id + skill_id composite PK/FKs, source(manual,resume), confirmed_at, evidence_ref nullable |
| jobs | id PK, company_id FK, title, description, role_category, city, country, work_mode, job_type, min_experience_months, max_experience_months nullable, experience_required boolean, education_level nullable, education_field nullable, salary_min/max nullable, currency/period nullable, status, version, published_at, created_at, updated_at |
| job_skills | job_id + skill_id composite PK/FKs, importance(required,preferred); one skill cannot occupy both buckets |
| resumes | id PK, candidate_id FK, object_key UNIQUE, original_filename, media_type, byte_size, sha256, status, deleted_at nullable, created_at; file bytes never stored in DB |
| resume_extractions | id PK, resume_id FK, parser_version, proposed_profile JSONB, evidence JSONB, warnings JSONB, expires_at; drafts only |
| applications | id PK, candidate_id FK, job_id FK, resume_id FK, status, version, submitted_profile JSONB, submitted_job JSONB, submitted_at; UNIQUE(candidate_id,job_id) |
| application_status_events | id PK, application_id FK, actor_user_id FK, from_status nullable, to_status, created_at; immutable through API |
| saved_jobs | candidate_id + job_id composite PK/FKs, created_at |
| candidate_embeddings | candidate_id PK/FK, source_version, model_revision, input_hash, embedding vector(384), created_at |
| job_embeddings | job_id PK/FK, source_version, model_revision, input_hash, embedding vector(384), created_at |
| application_embeddings | application_id PK/FK, snapshot_hash, model_revision, embedding vector(384), created_at; supports immutable applicant ranking |
| processing_tasks | id PK, kind, target_id, source_version, processing_version, state, attempt_count, run_after, lease_until, dedupe_key UNIQUE, safe_error_code, created_at |

Task target_id is polymorphic: its integrity is checked by the task handler rather than a fictitious FK spanning tables. Job owner is derived from company owner. This avoids inconsistent duplicated recruiter/company links.

Snapshots are intentional denormalization: an application captures user-reviewed profile fields, confirmed skills, evidence, job requirements/version and schema_version at submission. Do not copy password, session, unrelated resumes, or raw extraction text. Freeze snapshots transactionally; owner name and contact needed for recruitment are included but excluded from embedding input. Explain current ranking separately from submission history.

### Main relationships

```mermaid
erDiagram
    USERS ||--o| CANDIDATE_PROFILES : has
    USERS ||--o| COMPANIES : owns
    COMPANIES ||--o{ JOBS : publishes
    CANDIDATE_PROFILES ||--o{ APPLICATIONS : submits
    JOBS ||--o{ APPLICATIONS : receives
    CANDIDATE_PROFILES ||--o{ RESUMES : uploads
    RESUMES ||--o{ APPLICATIONS : attached_to
    APPLICATIONS ||--o{ APPLICATION_STATUS_EVENTS : records
```

```mermaid
erDiagram
    CANDIDATE_PROFILES ||--o{ CANDIDATE_SKILLS : declares
    SKILLS ||--o{ CANDIDATE_SKILLS : identifies
    SKILLS ||--o{ SKILL_ALIASES : normalizes
    JOBS ||--o{ JOB_SKILLS : requires
    SKILLS ||--o{ JOB_SKILLS : identifies
```

### Indexes and data lifecycle

- Applications: candidate_id/submitted_at/id; job_id/status/submitted_at/id; duplicate unique key.
- Jobs: company_id/created_at/id; partial open-job index by published_at/id; filter indexes chosen after query plans, not one index for every field.
- Search: GIN over derived weighted job search document. Company-name changes refresh related search documents; canonical skills handled via join/search keys. Do not assume PostgreSQL full-text tokenization preserves C++, C#, or Node.js as skill identity.
- Tasks: state/run_after and lease_until; sessions expiry; FK join indexes.
- Exact vector comparisons first. No HNSW until representative load measurements justify it.
- Restrict deletion of resume records referenced by applications. Removing an unused resume deletes its object and metadata via a retryable cleanup task. For a submitted resume, the API explains retention instead of claiming deletion.
- Raw extraction text and drafts expire 30 days after confirmation by default; retain reviewed evidence snippets only. Failed/orphan uploads expire after 24 hours. Retention numbers are product defaults, configurable and visible in the privacy notice.
- Account deletion/retention workflow must be resolved before collecting unrestricted public data; controlled demos use fictional data. Do not claim that profile deletion purges backups instantly.

## 6. REST contract baseline

Prefix: /api/v1. JSON keys use camelCase; timestamps are ISO 8601; IDs are UUID strings. Dates are YYYY-MM-DD. Reject unknown write fields. Never accept userId/company ownership from the client where it can be derived from session. Default JSON body limit: 256 KiB; strings have field-specific limits.

Success: {"data": ...}. Lists: {"data": [...], "pageInfo": {"nextCursor": null, "hasMore": false}}. Errors: {"error": {"code": "...", "message": "...", "fieldErrors": {}, "requestId": "..."}}. Do not include stack traces or query text in responses.

Common statuses: 400 malformed request, 401 missing/invalid session, 403 wrong role or CSRF, 404 missing or nonowned sensitive resource, 409 duplicate/state/version conflict, 413 upload/body too large, 415 unsupported media, 422 valid syntax with invalid fields, 429 rate limited, 503 dependency unavailable. Retry-After on throttling. Dates, budgets and formats validated consistently at boundary.

Cursor lists default 20, maximum 50. Cursor binds to filter/sort; append id as tie breaker. No stable ranking snapshot is promised across concurrent data changes. Recommendation page one returns at most 20, refresh recomputes; ranked applicant lists initially capped at 100 with a clear UI count and filters. Ordinary applicant lists remain paginated.

### Endpoints and payloads

| Method and route | Input / output contract | Authorization and special cases |
|---|---|---|
| GET /auth/csrf | Returns CSRF token bound to pre-auth or authenticated session | Same origin; no cache |
| POST /auth/register | email, password, role, displayName → 201 public user; sign-in follows separately | Visitor; rate limited; password 12–128 chars, permit paste and spaces |
| POST /auth/login | email, password → 200 public user + Set-Cookie | Generic invalid-credential error; rotate session; never return cookie token in JSON |
| GET /auth/me | → 200 {id,email,role,displayName} | Session required |
| POST /auth/logout | empty → 204 | CSRF; revoke current session and clear cookie |
| POST /auth/password-reset-requests | email → 202 generic acknowledgement | Public-release gate; email integration required |
| POST /auth/password-resets | token, newPassword → 204 | Single-use token; revoke user sessions |
| POST /auth/email-verification-requests | empty → 202 | Logged in; throttle |
| POST /auth/email-verifications | token → 204 | Token purpose/expiry checked |
| GET /skills | q, cursor, limit → canonical skill list | Public; no automatic creation from arbitrary skill input |
| GET /candidates/me | → full editable profile with sections, skills and version | Candidate only |
| PUT /candidates/me | expectedVersion, complete profile sections and skillIds → saved profile/version | Candidate; transactional replacement of bounded owned sections; stale 409 |
| GET /companies/me | → company or 404 | Recruiter |
| POST /companies | name, description, website, city, country → 201 company | Recruiter without company |
| PATCH /companies/me | expectedVersion + editable fields → company | Recruiter owner |
| GET /companies/:id | → public name, description, website, location | No owner email/internal flags |
| GET /jobs | q, skillIds, city, country, workMode, jobType, experienceMonths, salaryMin, currency, salaryPeriod, sort, cursor, limit → open jobs | salaryMin requires currency+period; no currency conversion; unknown salary excluded only when salary filter applied |
| POST /jobs | JobWrite → 201 draft | Recruiter company owner |
| GET /jobs/:id | → job + required/preferred skills | Draft/archive owner-only; parties can use application snapshot for history |
| PATCH /jobs/:id | expectedVersion + JobWrite fields → updated job | Owner; status changes use dedicated route |
| PATCH /jobs/:id/status | expectedVersion, status → job | Owner; transition/publication validation |
| GET /recruiter/jobs | status, cursor, limit → owned jobs | Recruiter; drafts included |
| PUT /saved-jobs/:jobId | empty → 204 | Candidate; valid visible job |
| DELETE /saved-jobs/:jobId | empty → 204 | Candidate; idempotent |
| GET /saved-jobs | cursor, limit → saved job summaries/status | Candidate |
| POST /jobs/:id/applications | resumeId → 201 application | Candidate; snapshots generated server-side; unique submission; owned ready resume |
| GET /applications/me | status, cursor, limit → application summaries | Candidate |
| GET /applications/:id | → snapshots, status, version, history, resume metadata | Candidate owner or owning recruiter only |
| PATCH /applications/:id/status | expectedVersion, status → updated application | Actor-specific transitions |
| GET /jobs/:id/applications | status, skillIds, sort, cursor, limit → applicant summaries | Owning recruiter; default date sort |
| GET /jobs/:id/applicant-matches | status, skillIds, limit<=100 → ranked submitted applicants | Owning recruiter; current job version and snapshot versions disclosed |
| POST /resumes | multipart file → 202 {id,status,statusUrl} | Candidate; 5 MiB file maximum; transport overhead separately bounded |
| GET /resumes | → own nondeleted resume metadata | Candidate |
| GET /resumes/:id/status | → status, safeErrorCode, warnings | Candidate owner; no raw logs |
| GET /resumes/:id/extraction | → proposedProfile, evidence, parserVersion | Candidate owner |
| POST /resumes/:id/confirm | expectedProfileVersion, correctedProfile → profile/version and ready resume | Owner; uses same profile schema; atomic; enqueue embedding |
| GET /resumes/:id/download | → private file stream with attachment/no-store headers | Owner candidate or recruiter with application referencing this resume |
| DELETE /resumes/:id | → 202 cleanup accepted | Owner; 409 if attached to retained application |
| GET /recommendations/me | limit<=20, optional explicit job filters → ranked matches | Candidate; fresh profile vector or labeled structured fallback |
| GET /jobs/:id/match | → MatchExplanation | Candidate; current profile/job versions |
| GET /health/live | → 200 process liveness | No sensitive details |
| GET /health/ready | → 200 or 503 based on critical DB dependency | Worker degradation reported separately; do not take down ordinary search for model failure |

JobWrite: title(1–160), description(1–12000), roleCategory, workMode(remote,hybrid,onsite), jobType(internship,full_time,part_time,contract), city/country (required for nonremote), minExperienceMonths>=0, optional maxExperienceMonths>=min, experienceRequired, optional education requirement, salary fields, requiredSkillIds and preferredSkillIds (distinct, <=30 total). Draft may omit publication-required fields. Website/project URLs accept https/http only, never javascript/data schemes. Profiles: summary <=3000; each description <=5000; <=20 entries per repeated section; <=50 skills.

MatchExplanation: mode(hybrid,structured_only,insufficient_profile,processing), alignment nullable, components[], supportedRequiredSkills[], supportedPreferredSkills[], notEvidencedRequiredSkills[], notEvidencedPreferredSkills[], evidence[], warnings[], profileVersion or snapshotHash, jobVersion, modelRevision nullable, scoringVersion. Each evidence item identifies a reviewed source field/entry and excerpt. "Unknown" is not silently serialized as zero qualification.

Example candidate response (illustrative, not a measured model result):

```json
{
  "data": {
    "mode": "structured_only",
    "alignment": null,
    "supportedRequiredSkills": ["React", "Node.js"],
    "supportedPreferredSkills": [],
    "notEvidencedRequiredSkills": ["Docker"],
    "notEvidencedPreferredSkills": [],
    "components": [{"name":"requiredSkills","supported":2,"total":3}],
    "evidence": [{"source":"projects.crm.description","excerpt":"Built React screens and Node.js APIs."}],
    "warnings": ["Semantic matching is processing; experience is unconfirmed."],
    "profileVersion": 3,
    "jobVersion": 1,
    "modelRevision": null,
    "scoringVersion": "hybrid-v1-draft"
  }
}
```

## 7. Security and privacy contracts

Session cookie: Secure in production, HttpOnly, SameSite=Lax, Path=/, no broad Domain, session identifier regenerated on login. Initial idle timeout 2 hours, absolute lifetime 7 days, both server enforced. CSRF token plus Origin validation on state changes, including login. No bearer credentials in localStorage. Password hashing uses Argon2id with parameters measured and documented during implementation. Production HTTPS is mandatory.

Initial configurable throttles: login 5/minute per IP+account key plus an IP ceiling; registration 5/hour/IP; uploads 10/hour/user; recommendations 30/minute/user. Avoid permanent account lockout and raw email in throttle logs. Set trusted proxy configuration explicitly. Rate-limit implementation must match deployment instance count; do not claim multi-instance enforcement from process-local counters.

Upload validation checks extension, MIME/signature, size, format parsing and DOCX expanded-size limits (20 MiB initial). PDF page cap 30; no password-protected documents, active-content execution, external resource fetching, or archive extraction to arbitrary paths. Generate storage keys, stream downloads as attachments, and isolate parsing with bounded resources and restricted network. Malware scanning is a public-launch hardening gate; until then use synthetic demo files and do not describe MIME checks as malware protection.

Logs contain request/task ID, route, status, duration, safe error code and opaque entity ID only when necessary. Do not log resume text, passwords, cookies, email tokens, file contents or signed URLs. User-supplied content is escaped; rich HTML is out of scope. SQL is parameterized and sorts are allowlisted. Secrets are environment-injected; .env.example contains placeholders only.

Public-launch checklist also includes email verification/recovery, privacy/retention and deletion workflows, abuse reporting and operator removal, malware strategy, dependency review, and operational ownership. These requirements do not block a controlled deployed portfolio demo with synthetic data.

## 8. Matching contract and evaluation plan

### Inputs and scoring

Use only user-confirmed profile data and explicit job requirements. Canonical aliases are curated: React.js→React, NodeJS→Node.js, RESTful APIs→REST APIs. Do not alias Java/JavaScript, SQL/NoSQL, or MySQL/PostgreSQL. Cross-skill parent relationships are deferred; a relational-database phrase can influence semantic relevance without becoming a verified named-skill match.

Provisional score: R = .45K + .35S + .10E + .10P. K=.8(required supported/required total)+.2(preferred supported/preferred total); if preferred list is empty K equals required coverage. Confirmed profile absence means not evidenced, not proof of inability. No points for keyword repetition. Jobs require at least one required skill to publish.

S=max(0,min(1,cosine(candidate_vector,job_vector))). This bounded value is a ranking feature, not a calibrated probability. Build token-bounded chunks by section using the pinned model tokenizer. Initial representation: mean of normalized chunk vectors within each section, then mean of available section vectors with equal section weights, then normalize again. Deduplicate repeated chunks and cap input per section consistently so longer resumes do not win simply through repetition. Report truncation warnings; compare this aggregation with a summary representation on development cases.

Model candidate: all-MiniLM-L6-v2, vector dimension 384; pin revision in M9. Candidate embedding excludes names, contacts, school names and protected characteristics. Retain education level/field only as explicit checks. Job embedding excludes company name/marketing. These steps reduce obvious leakage; they do not establish universal fairness.

E: union of confirmed employment/internship month intervals, excluding projects and avoiding double counting. If a job's minimum is zero, E=1; otherwise E=min(confirmed_months/minimum,1). Unknown dates produce unknown E rather than invented dates. Above maximum experience is a warning, not a negative score. No experience inference from graduation date.

P: fraction of explicitly expressed compatible preferences (role category, work mode, job type). Unspecified preference is inapplicable. Hard user-selected filters apply before scoring. Salary comparisons require matching currency and period and are filters only in v1. Location city/country is filterable; no untested geographic-distance inference.

When E or P is inapplicable/unknown, omit that component and renormalize the available weights; disclose evidence coverage. If semantic vectors are unavailable/stale use mode=structured_only, distinct from hybrid; do not compare a mixture of modes as if all scores were equivalent. Job-specific match is pending/fallback until fresh inputs exist. An incomplete profile receives mode=insufficient_profile and browsing options, not fabricated personalization. Alignment labels remain disabled until thresholds are established on development data. Raw R need not be exposed in normal UI.

Required education mismatch and required skill gaps remain visible beside any overall alignment label. Semantic similarity cannot turn an unsupported skill into supported. Deterministic explanations cite confirmed profile fields and actual job requirements. Missing evidence prioritizes required over preferred; no invented course or learning order beyond requirement priority.

### Benchmark and leakage controls

Target corpus: 30 synthetic candidates, 100 synthetic jobs spanning frontend, backend, full-stack, data, QA and cloud junior roles. No scraped or private resumes. Begin with explicit regression scenarios below; expand in M8. Human relevance judgments use 0=irrelevant, 1=weak/major mismatch, 2=plausible with gaps, 3=strong alignment. Document rationale, who labeled, and uncertain cases. These are judgments, not observed hiring outcomes.

Split by candidate/scenario family: 20 development candidates, 10 held out, with no paraphrase siblings across splits. Freeze held-out labels before tuning; do not claim an independent blind test because the design cases are visible. Aim to label all 100 jobs per held-out candidate for complete top-k evaluation; if only pooled labels are available, report coverage and avoid unsupported full-corpus recall claims. Seek a second reviewer for ambiguous labels when possible.

Report Precision@5 (relevance>=2), nDCG@10 (graded relevance), per-role scores, skill extraction precision/recall, gap correctness, evidence consistency, latency and memory. Compare keyword, normalized skills, TF-IDF, semantic-only and hybrid. Tune weights on development only; preserve held-out failures and report sample size/uncertainty. Initial hybrid release gate: mean held-out nDCG@10 exceeds normalized-skills baseline, with no lower overall Precision@5; investigate per-role regressions. If gate fails, retain baseline and iterate rather than claim success.

### Regression fixtures to implement in M8/M9

| ID | Candidate evidence | Job/pair | Expected assertion |
|---|---|---|---|
| AI-01 | React.js, NodeJS, RESTful APIs | React, Node.js, REST APIs required | Canonical aliases support all three |
| AI-02 | React UI, server-side JavaScript, relational data APIs | Full-stack web role vs unrelated accountant role | Web role ranks above accountant; exact unsupported tools stay unconfirmed |
| AI-03 | Java and Spring | JavaScript frontend role | Java is not JavaScript evidence |
| AI-04 | MySQL | PostgreSQL explicitly required | PostgreSQL not evidenced; semantic relationship may exist |
| AI-05 | SQL | MongoDB/NoSQL required | NoSQL not automatically supported |
| AI-06 | Java, SQL, REST APIs | Required Spring Boot/Docker; preferred AWS | Exact gaps reflect only those declared requirements; required first |
| AI-07 | Student web projects, no employment | Minimum 24 months professional experience | Project time not counted as employment; experience gap visible |
| AI-08 | Employment with overlapping dates | One minimum-experience job | Union months, no overlap double counting |
| AI-09 | Skills only; employment dates unknown | Experience-required role | Unknown displayed; dates not fabricated |
| AI-10 | Same resume repeated keywords 30 times | Same job | Structured score unchanged; dedup prevents semantic inflation from exact repeats |
| AI-11 | Same reviewed content with changed name/email | Same job | Matching inputs and score unchanged |
| AI-12 | Good semantic similarity but missing required Docker | Docker-required role | Gap persists regardless of similarity |
| AI-13 | Candidate remote-only explicit filter | Remote and onsite jobs | Onsite job excluded before ranking |
| AI-14 | Profile v2 embedding, edited profile v3 | Any recommendation | v2 not presented as current hybrid match |
| AI-15 | Applied with snapshot v2 then edited profile v3 | Recruiter applicant rank | Uses v2 snapshot; candidate live recommendations use v3 |
| AI-16 | Empty profile | Any open jobs | No personalized score; browse/profile prompt |
| AI-17 | Candidate content beyond model token limit | Relevant project near end | Chunking includes later valid section or explicitly warns of truncation |
| AI-18 | Job has no preferred skills | Supported required skills | No division by zero or artificial preferred penalty |
| AI-19 | Job edited to add AWS requirement | Existing applicant match | Current job version disclosed; AWS gap appears if unsupported |
| AI-20 | Stale worker completes after newer task | Candidate/job embedding | Conditional write prevents older version replacing new |

## 9. Screen layouts and interaction contracts

These are low-fidelity layout specifications, not implemented UI. Desktop uses a narrow role-specific navigation column and main content area. Mobile collapses navigation into a labeled menu; filters use an accessible drawer. No information depends solely on color. Form errors appear beside fields with summary/focus management. Tables become readable cards on narrow screens.

| Screen / route | Top → main → secondary layout | Primary action and states |
|---|---|---|
| /register, /login | Product identity → labeled fields → recovery/login links | Submit; disable duplicate submission; generic authentication failures |
| /candidate | Welcome/completeness → application counts → recommendation preview | Complete profile or browse jobs; counts from real APIs |
| /candidate/profile | Profile heading/save status → section editor → reviewed skills | Save with version; dirty-form guard; stale conflict reload/compare |
| /candidate/resumes | Upload card → resume list/status → extraction review panel | Confirm corrections; processing poll with backoff; manual entry on extraction failure |
| /jobs | Search bar → filters beside result cards → next-page control | Open detail/save; no-results reset; closed listings absent |
| /jobs/:id | Title/company → responsibilities and requirements → match panel → apply | Select resume and confirm submitted data; duplicate/closed state disables apply |
| /candidate/recommendations | Evidence coverage notice → ranked cards → explanation expansion | Inspect match; clear fallback or profile-incomplete message |
| /candidate/applications | Status filter → application cards → event timeline in detail | Withdraw eligible submission; terminal outcomes read-only |
| /candidate/saved | Saved cards with current listing state | Remove save; closed label preserved |
| /recruiter | Company/job summary → active jobs → recent applications | Create company or post job |
| /recruiter/company | Company fields → public-preview summary | Save; ownership enforced by API |
| /recruiter/jobs/new or /:id/edit | Basics → description → required/preferred skills → conditions | Save draft/publish; validation separates draft from publication |
| /recruiter/jobs | Status filters → owned job table/cards | Edit, close, reopen, archive with explicit state feedback |
| /recruiter/jobs/:id/applicants | Job revision → status/skill filters → applicant rows → ranking toggle | View submission; ranking mode/evidence warnings visible |
| /recruiter/applications/:id | Submitted profile/resume → match against current job → history | Allowed status actions only; conflicts refresh state |

Keyboard-only operation, meaningful labels, visible focus, accessible dialogs, text contrast checks, loading/empty/error states and responsive checks at 360/768/1280px are release criteria. Screenshots and visual QA occur with real screens in later milestones; none exist yet.

## 10. Test, performance and deployment gates

Unit: validation, aliases, scoring, state transitions, experience unions, text segmentation and deterministic explanations.

Integration against real PostgreSQL/pgvector: ownership, unique races, transactions, full-text search, vector dimensions, stale updates, task leasing and migrations. Do not use an in-memory fake to claim PostgreSQL/vector correctness.

Parser tests: digital PDF, DOCX, empty/scanned/encrypted/malformed files, disguised extension, huge expansion, invalid dates and duplicates. Synthetic fixtures only. Confirmed extraction cannot replace a newer profile without conflict.

End-to-end: candidate register/profile/upload/review/search/apply/withdraw; recruiter company/job/applicant/status; unauthorized resource attempts; upload failure and worker outage recovery. Browser automation must exercise real API/DB rather than only mocked pages.

Initial performance targets (not measurements): with 5,000 jobs, 200 candidates, 1,000 applications and 10 concurrent active clients, warmed p95 job search <500ms, precomputed recommendation endpoint <1s, application submission <1s excluding file upload; resume processing <30s for supported small fixture set. Record host specs, cold/warm state and dataset. Revise targets explicitly if infeasible; never claim production-scale performance from these tests.

Production verification: HTTPS; same-origin session/CSRF; database migrations with rollback strategy; private object downloads; real task completion; refreshed recommendations after edit; smoke tests for both roles; no secrets in bundles/logs; backup restore into a clean database; object retention behavior; restart recovery. Health probes must not expose credentials. Budget/provider/account selection occurs before provisioning paid resources; no cloud account is assumed.

GitHub release: logical commits, .gitignore, placeholder .env.example, setup/readme, API docs, architecture/ERD, model/scoring/version notes, evaluation report with actual values, security/retention notes, screenshots, CI checks, deployment runbook and demo script. Resume bullets and interview claims derive only from verified implementation.

## 11. Milestone sequence and completion gates

| Milestone | Artifact / feature | Completion gate |
|---|---|---|
| M1 | This requirements/contracts/evaluation baseline | IDs and routes consistent; core stories cover failure cases; no implementation claims |
| M2 | Repository, dependency pins, Compose, React/API/worker skeleton, CI and staging path | Clean setup builds; health checks; actual environment and deployment constraints recorded |
| M3 | Database and authentication | Migration/reset verified; real DB auth/session/authorization tests pass |
| M4 | Candidate sections and company | CRUD ownership, validation, refresh persistence verified |
| M5 | Jobs and search | Draft/publication/closure/filter/pagination tests pass |
| M6 | Applications and bookmarks | Transaction/race/history/ownership workflows pass; upload selection may use controlled fixture until M7 |
| M7 | Real upload and extraction pipeline | End-to-end private upload/review/application attachment, retries and parser failures verified |
| M8 | Structured/TF-IDF baseline | Frozen fixture/label protocol and actual baseline report |
| M9 | Semantic matching | Embeddings, stale invalidation, held-out comparison, performance measurements |
| M10 | Explanations and recommendations | Candidate/recruiter UI evidence agrees with scoring and job requirements |
| M11 | Hardening and deployment | Production flows, accessibility, backup/restore, failures and security gates verified |
| M12 | Documentation and portfolio | Clean clone reproducible; actual screenshots/results; accurate interview material |

For each implementation milestone: explain intent → implement → run relevant tests → integrate with earlier milestones → fix failures → record evidence and limits. Do not mark later milestones complete because their design appears here. Optional advanced features remain deferred.

## 12. Milestone 1 review record

Design review findings resolved in this baseline:

1. Applicant ranking needs immutable profile snapshots, not only a resume FK: added submitted_profile/submitted_job and application_embeddings.
2. Company/recruiter ownership was redundant: company owner is authoritative; recruiter profile does not duplicate company ownership.
3. Public file links conflict with recruiter privacy: stream files through authorized endpoints; no permanent public objects.
4. Profile updates can race extraction confirmation: use expectedProfileVersion and transactional replacement.
5. Job closure can race application submission: coordinate through job-row transaction and unique application constraint.
6. Models and scoring cannot share stale cache indiscriminately: version/hash every derived input and condition writes.
7. Milestone 6 precedes upload parsing: use a controlled ready-resume fixture for its tests; real upload is explicitly incomplete until M7.
8. Deployment is distinct from unrestricted public launch: maintain explicit extra launch gates and synthetic demo data.
9. Match percentages imply calibration: keep alignment disabled until development thresholds, expose evidence and mode instead.
10. Search punctuation can corrupt technical skill identity: use canonical skill IDs alongside full-text search.

Verification scope: document consistency and design review only. No application, security, parsing, AI quality, browser, performance or production test has run in M1. No external repository, hosting account, or deployed site has been created.

The next milestone is repository/environment setup. Open operational inputs are deployment spending limit and later GitHub/hosting account access; neither blocks M1. Technology versions and live provider capabilities will be checked at setup, not guessed here.

### Automated document checks

Passed on 2026-11-01: 19 unique acceptance-story IDs; 20 unique AI regression IDs; 42 distinct method/route pairs; 12 milestone gates; balanced fenced blocks; parseable JSON example; no unresolved placeholder markers; explicit unimplemented status. These checks validate document structure, not runtime behavior. Mermaid relationships were reviewed textually; diagrams have not been browser-rendered.
