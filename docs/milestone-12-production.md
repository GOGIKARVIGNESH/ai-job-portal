# M12 production, operations and recovery runbook

**Not deployed or production verified.** Work has no Docker daemon/native PostgreSQL, cloud host access, domain ownership or configured mail sender. These artifacts are reviewable implementation, not evidence of a running public site. Do not expose real user data until the local/native and live checklist passes.

## Hosting choice and prerequisites

Recommended starting topology: one x86-64 Linux VM with 16 GiB RAM recommended (8 GiB requires measured memory tuning), 4 shared vCPU and durable SSD, running the standalone production Compose stack. Budget extra storage for images, model, PostgreSQL, resumes and backups; 80 GiB is a starting sizing assumption, not measured capacity. ClamAV and worker share significant memory; 4 GiB is too tight for the configured service limits. Build images before accepting traffic. Measure peak memory and queue lag before claiming capacity.

A small VM is operationally simpler than separate frontend/PaaS/managed PostgreSQL/worker/object-storage services, and supports the existing private filesystem adapter. It is a single point of failure. Managed PostgreSQL/object storage plus a separate worker improves isolation and recovery but costs more and needs an explicitly implemented storage adapter; a static site host alone cannot run this product. Sleeping free tiers are unsuitable for a continuously polling worker and durable local volumes.

Price reference checked 5 November 2026: Hetzner's official June adjustment table lists CX33 in Germany/Finland at €8.49/month excluding VAT and IPv4. This is **not an all-in quote**; check the live order page for actual capacity/region/availability. Add IPv4, tax, domain, off-host backup and email costs as applicable. No server/domain was purchased. Source: https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/

Provide through an appropriate secure connection: an approved host and monthly spending limit, SSH access, a domain/subdomain with DNS control, a verified Resend sender and API key, an operator/support identity, backup destination and operational owner. Never paste secrets into chat or commit populated environment files. Prefer a deployment account with least privilege and protected SSH keys.

## Standalone production configuration

Use `compose.production.yaml` **alone**, not merged with local `compose.yaml`. Compose project remains `job-portal`. PostgreSQL and resume volume keys remain `postgres-data` and `resume-data`. Existing host data is reused only on the same Docker host; deploying elsewhere needs a tested backup restore, not an assumption that local volumes transfer.

Only Caddy publishes 80/443. API and DB have no published ports. Worker is on an internal network with no internet access. API and scanner have outbound connectivity for mail and virus signatures. API trusts only Caddy's fixed `172.29.88.2/32` proxy address. If the chosen subnet conflicts with host networking, update subnet/static address/TRUST_PROXY together. Do not trust all forwarded headers. Do not add a CDN/proxy until its trust boundaries are configured and spoofed-header tests pass.

Caddy obtains/renews certificates for PUBLIC_HOST and routes same-origin traffic to API. API keeps secure cookies and origin/CSRF controls. Production requires verified email for business mutations and ClamAV scanning. Scanner is fail-closed: unavailable → 503, found → 422, clean → continue. New uploads scan before any file/task creation; authorized historical downloads scan too. Python still applies the existing conservative format/parser policy. Antivirus does not prove a document harmless. Scanner signature freshness must be monitored.

Images: application dependencies remain locked; production proxy/scanner use explicit release tags. Caddy 2.11.9 and ClamAV 1.4.6 were selected from current official release information. Actual pulls/builds/image vulnerability scanning and digest pinning remain deployment gates; do not claim image scanning from npm audit.

Official references: https://github.com/caddyserver/caddy/releases/tag/v2.11.9 ; https://blog.clamav.net/2026/08/clamav-154-and-146-security-patch.html ; https://docs.clamav.net/manual/Installing/Docker.html ; https://caddyserver.com/docs/caddyfile/directives/reverse_proxy ; https://resend.com/docs/api-reference/emails/send-email .

## Initial host preparation

1. Provision the approved VM; install maintained Docker Engine/Compose through the provider/official instructions. Restrict SSH to authorized operators. Open inbound 80/443; keep 5432/3000/3310 closed.
2. Set DNS A/AAAA to the host only after confirming the corresponding IP family is reachable. Do not publish an unusable AAAA record.
3. Copy the release into a versioned directory. Copy `infra/production/environment.example` to `.env.production`. For an existing deployment preserve all existing database passwords/rate secret. For a fresh host generate independent 64-hex secrets; do not use example placeholders.
4. Set PUBLIC_HOST without scheme/path, certificate contact, verified mail sender, operator name and monitored support email. Protect the file with owner-only permissions. The template is not a complete legal privacy notice; publish your actual operator policy before unrestricted launch.
5. Configure SPF/DKIM and provider sender verification using the email provider. Exercise delivery with controlled accounts; no live email was sent in Work.
6. Run from project root:

```bash
python3 scripts/check-production.py --env-file .env.production
docker compose --env-file .env.production -f compose.production.yaml -p job-portal config --quiet
docker compose --env-file .env.production -f compose.production.yaml -p job-portal build
docker compose --env-file .env.production -f compose.production.yaml -p job-portal pull db scanner edge
docker compose --env-file .env.production -f compose.production.yaml -p job-portal run --rm --no-deps edge caddy validate --config /etc/caddy/Caddyfile
docker compose --env-file .env.production -f compose.production.yaml -p job-portal up -d --wait --wait-timeout 600
docker compose --env-file .env.production -f compose.production.yaml -p job-portal ps -a
```

First scanner signature download/model image build can take time. Inspect safe logs on failure; do not disable scanning or verification to make the health check green. `migrate` must exit zero. Confirm externally that only intended ports are reachable and HTTPS has a valid certificate. Run controlled full journey acceptance before admitting real users.

## Backup: consistent database plus files

Use a maintenance window. The new script stops only running API/worker writers, dumps PostgreSQL, archives private files, hashes both and restarts those writers in `finally`. Binary file handles avoid PowerShell encoding corruption. A missing manifest means an incomplete backup; never restore it. No volume is deleted. The target directory must not already exist.

```powershell
py scripts/backup.py --output D:\Backups\JobPortal-20261105
```

Production:

```bash
python3 scripts/backup.py --compose compose.production.yaml --env-file .env.production --output /secure-backups/job-portal-20261105
```

The backup contains sensitive information and is not encrypted by this script. Restrict OS access, encrypt before off-host transfer, and store encryption keys separately. Save environment secrets separately in a password manager/secret store, not inside the application ZIP. On Windows use appropriate NTFS permissions; chmod alone does not replace ACL administration. Recommended operating policy to approve: daily backups, seven daily/four weekly copies, off-host encrypted copy, monthly restore drill, and alert on no successful backup in 26 hours. These retention/restore objectives are proposed operating targets, not achieved service guarantees. Never automatically prune a last known good backup.

## Isolated restore drill

Create `.env.restore` with independent test owner/API/worker credentials and DB name; no live database URL. Do not point restore tooling at production. The script only accepts a new `jp-restore-` project with 8–32 lowercase letters/digits after the prefix, refuses existing project volumes/containers and publishes no ports.

```powershell
py scripts/restore-check.py --backup D:\Backups\JobPortal-20261105 --project jp-restore-20261105 --env-file .env.restore
```

It verifies hashes, creates separate volumes, restores the DB and files, reapplies idempotent role grants/migrations and checks pgvector plus original file hashes for active/nonfailed resumes, including queued uploads. Legacy metadata-only M6 fixtures are counted separately. Deleted/terminal-failed files can have been cleaned by policy. No live volume is overwritten. Restore volumes remain for inspection. This guard/hash test passed in Work; the actual Docker restore did **not** execute.

A full drill also checks counts against recorded pre-backup counts, existing login, historical application snapshots, authorized download, queued task recovery and a browser journey in a separately configured test instance. Do not call integrity-only output full acceptance. A restore may upgrade the isolated copy to this release; it does not downgrade migrations.

## Upgrades and rollback

Keep current release, environment, image digests and a tested consistent backup. Stop writers before migration and backup, build the new release, run migration, start and smoke-test. All old migrations remain unchanged. Do not reset Prisma, drop tables, prune volumes or regenerate existing credentials.

If application startup fails, retain logs and stop the new API/worker. The new account-token functions are additive; the previous Chapter application can run without them. Restart the previous release against the same volumes only after verifying compatibility. A database rollback is **not** deleting migration history: restore a known backup into a fresh isolated project, verify it, then explicitly plan a controlled cutover. Never restore over the only live database. Password changes made during M12 stay changed if reverting application code.

## Monitoring and incident response

- API `/health/live` is process liveness; `/health/ready` checks database/schema and scanner when enabled. Neither proves mail delivery or complete hiring acceptance.
- Worker `python -m job_portal_worker --check` validates recent heartbeat, DB privileges and storage; model is checked during iterations. Docker health alone does not automatically restart an unhealthy-but-running process. Alert and investigate before manual restart.
- `node --env-file=.env scripts/operations-status.mjs` uses API credentials and emits only aggregate queue state/age, expired leases and free storage. Exit 2 flags overdue leases, >15-minute oldest queued work or <1 GiB free. Tune thresholds after real workload measurement; exit 1 means diagnostics failed. Host path must match RESUME_STORAGE_ROOT.
- Poll external HTTPS readiness every minute with a chosen monitor; configure notifications to the actual operator. No monitor/account was silently provisioned.
- Review scanner signature updates, disk/memory, repeated `pipeline_unavailable` safe codes, failed tasks, API errors and backup age daily. Container logs rotate at 10 MiB × 3. Do not enable request/body/resume logging.
- For a stuck task, inspect state/lease and worker safe diagnostics, repair missing dependency/storage, restart worker, and allow lease recovery. Do not force a ready flag, clear attempt counters or overwrite snapshots.
- For a compromise, restrict traffic, suspend affected accounts and revoke sessions through a reviewed owner-run transaction, rotate exposed secrets, preserve evidence, inspect access and restore only after root cause remediation. Keep incident records outside public logs.

## Support, abuse and privacy operations

Publish the configured support address and name on `/privacy`; missing details are visibly disclosed. Maintain a restricted ticket log with request ID, owner, date, identity verification, decision and completion. Never ask for passwords/action tokens/resume contents over ordinary support email.

For abusive jobs: an authorized operator may use a reviewed owner transaction to close and archive a specific job using its expected version (open → closed → archived); this hides it from public detail/search while retaining applications. For abusive accounts: suspend the specific user and delete their sessions transactionally; separately review their published jobs. Do not grant users an admin role or give runtime services owner credentials. Record IDs/reason/approver in the incident record and verify effects. There is no self-service admin dashboard.

For data-access/deletion requests: verify requester identity, inventory owned profile/resume/application records and backups, assess retained application evidence, remove unused resumes through the existing cleanup workflow, suspend access if requested, and communicate precisely what is retained and until when. Do not falsely promise immediate total erasure of immutable recruiter evidence or backups. Unrestricted launch is blocked until the operator has approved an applicable retention/deletion procedure and tested it; automatic account erasure is not implemented.
