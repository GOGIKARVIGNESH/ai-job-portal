# Staging path and boundaries

## Target

Use a container-capable host for the Node web/API and Python worker, with managed PostgreSQL supporting pgvector. Serve React and /api under one HTTPS origin. Do not port this architecture to a static host or an edge runtime that cannot run the Python worker or required database connections.

## Prepared artifacts

- infra/api.Dockerfile: multi-stage build, locked npm install, non-root runtime, static React served by Node.
- infra/worker.Dockerfile: frozen uv install, non-root Python runtime.
- compose.yaml: local integration stack with dependency ordering and health checks.
- /api/v1/health/live: process liveness.
- /api/v1/health/ready: PostgreSQL + vector dependency readiness.
- Worker --check: heartbeat freshness and real database probe.

## Deployment sequence once a host is available

1. Confirm provider, spending limit, region, persistent PostgreSQL/pgvector support, and container resource limits.
2. Build both Docker images and record immutable image digests; image tags here specify releases but are not content-addressed pins.
3. Provision PostgreSQL and enable vector using an authorized owner. M3 will introduce migration-managed schema and least-privilege application/worker roles.
4. Inject DATABASE_URL and other per-service environment variables using the host secret manager. Never upload the local .env.
5. Run API and worker. Terminate HTTPS at ingress; configure probe URLs and shutdown grace periods.
6. Verify HTTPS frontend, health/readiness, worker probe, restart behavior and safe errors. Record the actual URL and evidence.

## Not yet verified

No provider/account or spending limit has been selected. No staging service has been provisioned. There is no deployed URL, no remote CI run and no Docker build result from this environment. The local Compose stack is a development setup, not a hardened production deployment.

The user should not need to approve architecture again. Account access and a spending limit are operational inputs required before paid provisioning. M2's hosted staging-health gate remains open until a real staging service has been tested.
