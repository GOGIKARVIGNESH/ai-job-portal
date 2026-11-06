# M12 architecture and feature traceability

This cumulative release starts from the exact delivered Chapter Premium UI. Historical milestone documents remain in `docs/`; this M12 guide governs the current release. Code paths below are repository-relative. Implementation is not a claim of native database or public deployment verification.

## System boundaries

```mermaid
flowchart TD
  Browser[Browser] --> Edge[HTTPS Caddy]
  Edge --> API[React assets and Express API]
  API --> DB[PostgreSQL and pgvector]
  API --> Files[Private resume volume]
  API --> Scanner[Private ClamAV]
  API --> Mail[Account email provider]
  Worker[Python worker] --> DB
  Worker --> Files
```

React is built by Vite and served from the API image. It uses the same origin and session-bound CSRF tokens; there is no separate publicly exposed API host. API/worker use separate restricted database roles; owner credentials belong only to migration/backup/operator tasks. The worker has no production outbound network: its pinned ONNX model is built into the image. Caddy and the mail/scanner services require controlled outbound connectivity. The database and storage have no public URLs.

PostgreSQL is both transactional storage and durable task authority. Claim/lease/attempt fencing is unchanged. Private uploads use generated UUID keys, synced files and transactional metadata/task creation; orphan reconciliation handles ambiguous commits. Candidate review confirms corrected data explicitly; upload itself does not replace a profile. Application snapshots and status history remain immutable evidence. Live recommendation vectors never rewrite historical applications.

## Complete feature inventory and M1 traceability

| Contract | Implemented modules | Evidence / remaining acceptance |
|---|---|---|
| AUTH-01 registration/login | `api/src/auth`, `web/src/AuthPanel.tsx` | Existing auth unit/native suites retained; Argon2id, normalized email, fixed roles. Native M12 rerun pending |
| AUTH-02 session/logout | Same, `auth/security.ts` | Rotation, hashed session IDs, idle/absolute expiry, CSRF, secure cookies; unit regressions pass |
| AUTH-03 recovery/verification | NEW `api/src/accounts`, `web/src/accounts`, additive 012 migration | HTTP/React tests plus 11 native cases. Live sender/receipt and native cases pending |
| PROF-01 profile sections/skills/preferences | `api/src/profiles`, `web/src/profiles`, contracts | Atomic versioned edits, aliases/catalog IDs, dates/lengths, dirty navigation and conflict comparison retained |
| COMP-01 company ownership | Profile routers/store, `CompanyEditor` | Immutable recruiter owner and one company; native ownership regressions retained |
| JOB-01 draft/edit/publish/close/reopen/archive | `api/src/jobs`, `web/src/jobs` | State validation, company requirement, expectedVersion, ownership retained |
| SEARCH-01 discovery | Jobs SQL, `JobSearch`, `discovery-state` | Open-only filtering, GIN full text, salary/location/mode/experience/skills, signed cursor binding; public real API adapter retained |
| SAVE-01 bookmarks | Application store/routes, `BookmarkButton`, candidate applications | Idempotent save/remove, owner isolation and closed labels retained |
| APPLY-01 submission | `api/src/applications`, `JobActions` | Owned ready resume, confirmed profile, review-before-submit, transactional snapshots, duplicate/race constraints retained |
| APPLY-02 candidate tracking | Candidate applications/detail components | Status/history, withdrawal and terminal states retained |
| APPLY-03 recruiter review | Recruiter applicants/detail, `HiringInbox` | Owned job only, atomic event/status changes, expectedVersion conflicts retained |
| FILE-01 upload/version/status | `api/src/resumes`, Python pipeline/storage/parser | Private PDF/DOCX, 5 MiB limit, bounded extraction and durable retry retained; optional M12 antivirus transport added |
| PARSE-01 review/correction | Resume review, profile editors, SQL confirmation | Automatic/corrected/confirmed provenance, no silent overwrite, stale confirmation fencing retained |
| FILE-02 authorized downloads | Resume router and ownership queries | Candidate owner or submitted-job recruiter only; original hash-checked bytes; M12 rescan when configured |
| MATCH-01 evidence | `api/src/matching`, recommendation/evidence UI | Canonical confirmed skills, missing evidence, structured scoring and disclosure retained |
| MATCH-02 semantic/hybrid | Python semantic/embedding pipeline and SQL migration 009 | Pinned local 384D model, versions/input hashes, stale fallback, 75/25 hybrid unchanged |
| MATCH-03 submitted-applicant ranking | `applications/ranking`, applicant ranking UI | Structured immutable submission evidence retained; current embeddings do not represent historical submissions |
| OPS-01 restart/concurrency | Worker entry point, SQL task functions | Heartbeat, storage readiness, safe diagnostics, leases, bounded retries, stale-result fencing retained; Python tests pass |
| OPS-02 production | NEW production Compose/Caddy, backup/restore/status tools | Configuration supplied; actual build, restore, HTTPS, restart and live acceptance pending |
| Dashboard/analytics | `api/src/insights`, `web/src/dashboard` | Company/candidate scoped real counts/recent lists, readiness, saved jobs/recommendations; no invented metrics |
| Shared UI/accessibility | Shell, navigation, dialogs, feedback, CSS | Geist, compact headings, responsive shared tokens, keyboard palette, reduced motion, light/dark; mocked browser evidence separate from real acceptance |
| Public privacy/support | `/api/v1/site`, `/privacy`, account settings | Explicit operator identity/contact, sharing/retention explanation; operator-specific policy and request handling required before launch |

**Baseline contains eight SQL migrations and eight native integration files**; M12 adds one SQL migration and one native file. Test counts and byte comparisons in the verification/preservation reports are authoritative; no previous test has been removed to fit a target count.

## Frontend responsibilities

`AuthPanel` coordinates identity and route guards. `AppShell` owns navigation/theme/account dropdown; `useNavigation` preserves client navigation, back behavior and discard prompts. Profiles, jobs, recommendations, resumes, applications and dashboard remain separate modules. M12 adds modular account settings/action/privacy components. Production components fetch real APIs. Synthetic data exists only in tests/browser fixtures.

Geist variable WOFF2 and its SIL license are included under `apps/web/public/fonts`. No third-party font requests or animation framework. Main body/headings use sans-serif, reduced editorial sizing, practical cards/list rows, 180 ms feedback, focus visibility and reduced-motion support. Hero decoration is replaced with concise workflow guidance; latest jobs still come from `listJobs`, not static samples.

## API additions (prefix `/api/v1`)

| Method/path | Input | Result and controls |
|---|---|---|
| POST `/auth/password-reset-requests` | `{email}` | Generic 202, even for unknown accounts; configured sender required (503 otherwise), Origin/CSRF, IP/account limits, response timing floor |
| POST `/auth/password-resets` | `{token,newPassword}` | 204; 12–128 chars, Argon2id, token SHA256 lookup, single-use/30min expiry, all authenticated sessions revoked, current cookie cleared |
| POST `/auth/email-verification-requests` | `{}` | Authenticated, CSRF, generic 202, bounded mail requests |
| POST `/auth/email-verifications` | `{token}` | CSRF, one-use unexpired token, 204; no password/session mutation |
| GET `/auth/account-status` | none | Own `{emailVerified,emailAvailable}`; no-store |
| GET `/site` | none | Only configured public operator name/support address; no environment dump |

Existing API contracts and response error shape stay intact. Mail action tokens use URL fragments and are cleared after the component captures them, keeping them out of HTTP URL logs/referrers. No automatic GET consumes a token. Sender links use configured APP_ORIGIN, not attacker-controlled Host headers. Local email requirement defaults off to preserve existing accounts; production requires verification before business mutations, while allowing login, account verification and reads.

## Database change

Only `202611050012_account_security/migration.sql` is added. It defines scoped SECURITY DEFINER issue/consume functions using existing M1 `auth_tokens` and `users.email_verified_at`; it does not replace tables or rewrite historic rows. Search path is fixed, PUBLIC execution revoked, API execution explicitly granted by the migration runner. Worker receives neither token table access nor token function execution. Resume UPDATE permissions remain restricted. No Prisma schema fields or old migrations change.

Issuance and consumption lock the user in the same order. Consumption locks/rechecks the token; racing consumes have one winner. Reset invalidates remaining same-purpose tokens and deletes sessions. Login now locks/rechecks the verified password hash before session rotation, preventing a login using a pre-reset hash from committing after reset.
