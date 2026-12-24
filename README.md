# ArcLine

ArcLine is a visual software composition platform for building applications from reusable modules.

## Documentation

- [High-level design](Docs/ArcLine-HLD.md)
- [Technology stack](Docs/Technology-Stack.md)
- [Implementation boundaries](Docs/implementation-boundaries.md)
- [Requirements](Docs/Requirement%20Analysis/ArcLineRequirement.md)
- [Delivery roadmap](Docs/roadmaps/delivery-roadmap.md)
- [Data designer readiness review](Docs/Data-Designer-Readiness.md)
- [Data and workflow design](Docs/Data-and-Workflow-Design.md)
- [ModuleHub phase 1](Docs/ModuleHub-Phase1.md)
- [Alpha release readiness and CI](Docs/Release-Readiness.md)

## Local development

Use Node.js 24 LTS, npm and Docker Compose. Each application has its own lockfile.

Copy `infrastructure/.env.example` to `infrastructure/.env` and replace sample secrets.
Follow [infrastructure setup](infrastructure/README.md) for the local-only MinIO image
and database migrations. Start the applications from the repository root with
`docker compose -f infrastructure/compose.yaml --profile apps up -d --build`.
Open http://localhost:14300. ModuleHub uses its own database and private storage bucket.

## Verification

Run `npm test` in `backend/`, `moduleHUB/backend/` and `dashboard/`. Run builds
in each directory and `npm run typecheck` in `dashboard/`. The ModuleHub smoke
script creates accounts and uploads, so run it against an isolated deployment.

## Current scope

The current slice covers personal projects, authentication, blueprint editing
and ModuleHub catalog, uploads and discussions. Data modeling, generated APIs,
team workflows, ArcEngine builds, AI assistance and production deployment remain planned.
