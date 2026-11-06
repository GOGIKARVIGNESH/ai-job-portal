# Database ownership

Prisma 6.19.3 manages relational CRUD and client types. Custom SQL adds constraints and triggers absent from Prisma's schema language. `Unsupported("vector(384)")` preserves vector columns; future vector access uses parameterized SQL.

- `202611010001_initial`: pgvector extension, enums, 25 domain/infrastructure tables, foreign keys and indexes.
- `202611010002_integrity`: role, date/range/file constraints, immutable snapshots/history, open-job index.
- `scripts/migrate.mjs`: applies migrations and grants scoped runtime access. Owner URL is never supplied to runtime services.
- `scripts/seed.mjs`: seven reference skills and reviewed aliases, idempotent; no users or default credentials.

Future modules add their own runtime grants with their migrations. Do not grant blanket ownership or schema CREATE to the API/worker. M3 fresh setup/repeated deploy/reset and authentication were verified by the user on Windows. M4 local Windows verification was subsequently completed by the user. M5 Windows database/browser verification was completed by the user. M6 real-database verification remains pending (see the M6 report).

- `202611010003_profiles_companies`: additive ordered-section columns/indexes, preference/length checks that preserve existing rows, immutable company ownership.
- M4 adds runtime profile/section/skill-association CRUD, company/recruiter-profile insert/update, and catalog SELECT grants in `scripts/migrate.mjs`. Worker grants stay unchanged.

- `202611010004_jobs_search`: additive tsvector/search refresh, immutable job company, partial GIN/location indexes and bounded writes. M5 API grants add job insert/update and job-skill association CRUD (no association UPDATE needed). Jobs cannot be hard-deleted by the runtime role. No M1–M4 migration is modified.

- `202611020005_applications_bookmarks`: additive history sequence backfill/uniqueness, bookmark pagination index, and application state/version transition guard. Existing application/saved-job tables and immutable evidence/history constraints are retained. API receives application insert/update, history select/insert, and bookmark select/insert/delete; no resume creation or file access is introduced.

- `202611020006_resume_lock`: restricted read/lock function for application resume validation. API gets function EXECUTE only; no direct resume write grant. All previous migrations unchanged.


M7 adds only `202611020007_resume_pipeline`. The six previous migration files remain unchanged. Runtime roles use scoped resume/task functions; direct resume writes remain forbidden. See `docs/milestone-7-upgrade.md` for the migration's trigger qualification change, retention, role grants and safe upgrade.
