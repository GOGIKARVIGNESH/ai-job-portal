# Chapter — AI-Powered Job Portal

**A full-stack recruitment platform with explainable, hybrid AI job matching, private resume processing, and dedicated candidate and recruiter workspaces.**

> **Release status:** Milestone 12 release candidate. The application has been developed for local use and acceptance testing; it is **not** a production-verified or publicly deployed service. See [M12 handover](docs/milestone-12-handover.md) for outstanding operational checks.

## Overview

Chapter helps candidates discover relevant opportunities and manage applications while giving recruiters tools to publish jobs and review applicants. Its matching system combines structured qualification evidence with semantic relevance; a similarity score does **not** replace required skills or indicate hiring probability.

## Features

### For candidates

- Account registration, login, profile and preference management
- Job discovery with search, filters, sorting, and bookmarks
- Private PDF/DOCX resume upload, background extraction, review, corrections, and version history
- Explainable recommendations with skill-gap and semantic matching evidence
- Application submission, immutable submission snapshots, status history, and withdrawal
- Account security settings; email verification and password recovery when mail is configured

### For recruiters

- Company profiles and job creation, editing, publishing, closing, reopening, and archiving
- Applicant review, filtering, status management, and scoped ranking evidence
- Authorized access to applicant resumes through protected workflows
- Company-scoped dashboard and analytics

### Platform and security

- Session-based authentication, CSRF/Origin checks, role-based access, and ownership-scoped data access
- PostgreSQL with pgvector for structured and semantic retrieval
- Python background worker with durable resume-processing tasks
- Private resume storage rather than public file URLs
- Optional local malware scanning; mandatory fail-closed scanner in the separate production configuration
- Light/dark themes, responsive layouts, keyboard navigation, and reduced-motion support

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend API | Node.js, Express, TypeScript |
| Database | PostgreSQL, Prisma, pgvector |
| AI and processing | Python worker, resume text extraction, embeddings, hybrid ranking |
| Infrastructure | Docker Compose; separate production Compose and Caddy HTTPS proxy |
| Testing | Vitest, Python pytest, integration and operational checks |

## Architecture

```text
Candidate / Recruiter Browser
             |
       React + Vite
             |
       Node / Express API
         /       \
 PostgreSQL       Private resume storage
 + pgvector              |
         \               /
          Python AI worker
       (parsing and embeddings)
```

The API enforces user roles and ownership. Background processing handles resume extraction and semantic work; recommendations expose structured evidence and do not treat semantic similarity as proof of qualifications.

For deeper technical details, see [M12 architecture](docs/milestone-12-architecture.md).

## Screenshots

*Screenshots of the actual candidate and recruiter interfaces will be added after capture and review for personal data.*

## Run locally

### Prerequisites

- Node.js **24.22.x** and npm **11.x**
- Python **3.12** and `uv` **0.13.4**
- Docker Desktop with Linux containers and Docker Compose v2
- Internet access for initial dependencies and the pinned embedding-model download

### Setup

```powershell
npm ci
py -m pip install uv==0.13.4
py -m uv sync --project services/ai-worker --frozen
py -m uv run --project services/ai-worker python -m job_portal_worker.semantic --download
```

Configure the local environment using the project setup script and documented example settings. **Do not commit `.env`, real credentials, uploaded resumes, or database backups.**

```powershell
py scripts/setup-env.py
docker compose -p job-portal config --quiet
docker compose -p job-portal up --build --wait --wait-timeout 180
npm run db:seed
```

Then open **http://localhost:3000** when the local web service is available.

> **Existing installations:** Do not replace a working `.env` or reset the database. Preserve Compose project name `job-portal` and the existing `job-portal_postgres-data` and `job-portal_resume-data` volumes. Follow the [safe M12 upgrade guide](docs/milestone-12-handover.md) before upgrading. Never use `docker compose down -v` or `prisma migrate reset` against existing project data.

### Checks

```powershell
npm run check
py -m uv run --project services/ai-worker pytest services/ai-worker/tests
py -m unittest discover -s scripts/tests -v
npm run test:integration
npm run test:db
npm run smoke
docker compose -p job-portal exec -T worker python -m job_portal_worker --check
```

Integration and smoke checks require the appropriate local services. The handover records expected verification targets and outstanding acceptance work; do not interpret those targets as independently verified CI results.

To stop the local services without deleting volumes:

```powershell
docker compose -p job-portal stop
```

## Deployment and operational status

This repository includes a separate production-oriented Compose configuration, HTTPS proxy, private scanner integration, backup/restore tooling, and operational guidance. **Their presence does not mean a public deployment is complete.** Production readiness requires actual host, TLS, mail, malware-scanning, backup/restore, security, and browser acceptance testing.

- [Production and operations guide](docs/milestone-12-production.md)
- [Security review](docs/milestone-12-security.md)
- [M12 verification report](docs/milestone-12-verification.json)
- [M12 handover and release limitations](docs/milestone-12-handover.md)

## Project history

Chapter was developed iteratively through milestones M1–M12. Historical handovers, evaluation reports, and migration-preservation evidence are retained in [`docs/`](docs/).

## Notes

This is a portfolio/development release candidate. AI-generated relevance signals are decision-support evidence, not automated hiring decisions. Do not upload real personal documents to an unverified public deployment.

## Application Screenshots

### Landing Page
![Landing Page](docs/screenshots/landing-page.png)

### Candidate Dashboard
![Candidate Dashboard](docs/screenshots/candidate-dashboard.png)

### Job Search
![Job Search](docs/screenshots/Job%20search.png)

### AI Job Recommendations
![AI Job Recommendations](docs/screenshots/ai-recommendations-v2.png)

### Explainable AI Matching
![AI Matching Evidence](docs/screenshots/AI%20recommendations%20and%20matching%20evidence.png)

### Resume Management
![Resume Management](docs/screenshots/resume-management-v2.png)

### Candidate Application Tracking
![My Applications](docs/screenshots/my-applications.png)

### Recruiter Dashboard
![Recruiter Dashboard](docs/screenshots/Recruiter%20dashboard.png)

### Applicant Management
![Applicant Management](docs/screenshots/applicant-management.png)

### Application Status History
![Application Status History](docs/screenshots/application-status-history.png)
