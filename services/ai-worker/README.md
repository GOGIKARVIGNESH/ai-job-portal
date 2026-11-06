# Resume worker (M7)

The worker claims durable PostgreSQL tasks and processes private PDF/DOCX documents in bounded subprocesses. Docker is the normal environment; its internal network restricts Internet egress. See `docs/milestone-7-upgrade.md` for state, retry, retention, permissions and upgrade details.

`--once` claims/processes one task for integration testing. `--check-db` verifies PostgreSQL/vector and pipeline function access. `--check` also requires a fresh heartbeat from the running worker. Use one worker process per container; multiple containers coordinate through database leases.

For host development, set DATABASE_URL to the restricted **jp_worker** URL, not the API/owner URL. API and worker must use the same RESUME_STORAGE_ROOT; relative paths resolve from the repository root. Docker sets this explicitly. Host parsing does not provide Docker's network isolation.


Storage portability (M7 runtime repair): absolute `RESUME_STORAGE_ROOT` is used directly,
without consulting the installed module location. A relative value (default
`.private/resumes`) is resolved from the nearest working-directory ancestor with
`package.json` naming `job-portal` and `compose.yaml`. Start local commands from the
repository or its workspaces. Outside a source checkout, configure an absolute path
in both API and worker. Docker explicitly uses `/private/resumes` for both services.
Do not change that mount when upgrading an existing installation.

`--check-db` checks database/vector/task-claim permissions only. `--check` additionally
requires a recent successful pipeline-loop heartbeat and a storage read/write/delete
probe. The probe uses an exclusive temporary `.health-*` file, never a resume or queue
row. Unexpected pipeline failures remove the readiness heartbeat; successful subsequent
iterations restore it. Structured errors expose only stage, exception class, module,
function and line number, never exception messages, credentials or document contents.
This is configuration/loop readiness, not a guarantee that every uploaded file is valid.
