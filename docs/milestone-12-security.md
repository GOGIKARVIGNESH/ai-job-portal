# M12 security review and release risks

## Preserved controls

The review followed auth middleware, Prisma stores, SQL migrations, upload/storage/worker boundaries, matching snapshot reads, frontend mutation adapters and deployment files. Existing auth/profile/company/job/application/resume/matching tests remain in place. Passing unit/synthetic tests do not establish real PostgreSQL, container or public security acceptance.

| Area | Implementation and limits |
|---|---|
| Passwords/sessions | Argon2id, random hashed session IDs, secure HttpOnly SameSite cookies, rotation, idle/absolute expiry, server-side logout; M12 reset revokes authenticated sessions and login rechecks password under lock |
| Recovery/verification | SHA256 token digests only, 30-minute expiry, one-use transactional consume, reissue invalidation, purpose isolation, no tokens in public API response; sender disabled honestly when unconfigured |
| Enumeration/abuse | Generic recovery response, per-IP and per-account throttling, fixed 8.5s response floor covering the bounded provider request. Database/system latency is not claimed perfectly constant-time; existing explicit registration duplicate response remains M1 behavior |
| CSRF/origin | Existing exact configured origin and session-bound CSRF retained for new writes; no GET action consumes tokens; no permissive CORS |
| Role/ownership | Candidate/recruiter role fixed; cross-account resources scoped on server; public IDs do not grant access; no new global recruiter candidate search |
| SQL/transactions | Parameterized Prisma/raw SQL; expectedVersion and application uniqueness retained; account functions have fixed search_path and restricted execution |
| Least privilege | API/worker separate roles, migrations owner only; no new broad resume UPDATE grants; worker cannot access auth token functions; no DB/scan ports in production |
| XSS/content | React text escaping, existing URL/length validation and Helmet headers; no raw resume HTML or content logs; account links built from configured origin |
| Uploads | Existing 5 MiB/signature/MIME/extension checks and bounded format policies retained; private original bytes; M12 configured ClamAV gate before persistence and before authorized downloads |
| Filesystem | Generated UUID keys, root confinement, no-follow read, exclusive create, SHA256 checks, no public static storage; production shared private volume unchanged |
| Parser/AI privacy | Local Python/ONNX, no third-party resume/AI provider, bounded extraction, worker internal network, no speculative qualification claims; existing PDF GoTo compatibility retained |
| Logging | Request IDs and route templates; no request bodies, tokens, credentials, paths or resume contents. Mail/provider failures use fixed codes; Caddy access log intentionally disabled |
| Secrets | Local environment preserved, populated files excluded from archive/Git/Docker build; production credentials only in protected host configuration, not frontend bundles |
| HTTPS/proxy | Caddy-only public entry; API trusts exact proxy address; secure production cookies; actual certificate/forwarded-header verification pending |
| Backups | Quiesced database/files snapshot, checksums, fresh isolated restore guard; encryption/off-host destination and actual restore still operational gates |
| Dependencies | npm audit result reported separately; it is not a container/OS/Python comprehensive audit. Explicit Caddy/ClamAV patch versions selected from official release advisories; pull and image scan pending |

## Genuine corrections in this release

1. M1 account recovery/verification gate was unimplemented: new API/UI/token functions added.
2. Reset/login race could let a pre-reset password create a later session: login now locks/rechecks active state and hash before rotation.
3. Browser token capture must survive StrictMode: capture is pure, URL clearing runs in an effect.
4. Reset field label initially included help text: explicit label and `aria-describedby` now separate the accessible name.
5. Public malware gate was absent: private optional scanner adapter added, mandatory in the production stack, fail-closed.
6. Production/backup operation depended on manual assumptions: isolated network, proxy trust, resource/restart/log policies, backup/restore tools and operational runbooks added.

## Required live tests and unresolved launch gates

- Native PostgreSQL token locking/session revocation and all prior 173 database tests have not executed in Work. They are release blockers until 184/184 pass locally.
- Real Docker images, production Compose model, Caddy config validation, scanner behavior/signature updates, private network reachability and resource pressure remain unverified. YAML parsing is not Docker validation.
- Mail delivery needs an actual verified sender/domain/key. Test reset/verification links, expired/replayed links, two-browser session revocation and verified-write policy with controlled accounts. Work sent no real mail.
- Run real scanner clean PDF/DOCX, EICAR detection in an isolated test, scanner-down denial, and authorized/unauthorized download checks. Do not upload real malware to the public application.
- Backup hashes/guard tests passed, but actual restore and restart acceptance have not run. Encrypt backups and verify off-host recovery.
- Publish operator-specific privacy/retention/support details and implement the documented human request/abuse process. Automated account erasure is deliberately not claimed; immutable applications require an explicit retention decision. Until that process is approved and exercised, use only synthetic controlled demo data.
- Hosting, DNS, TLS, public full-journey acceptance, monitoring alerts and operator launch approval are pending.

No penetration-test certification, complete vulnerability absence, independent AI quality validation or production SLA is claimed. Native/runtime checks must resolve before assessing launch readiness.
