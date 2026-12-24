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
- [Composable modules and Blueprint workflow](Docs/roadmaps/composable-modules.md)

## Local development

Use Node.js 24 LTS, npm and Docker Compose. Each application has its own lockfile.

Copy `infrastructure/.env.example` to `infrastructure/.env` and replace sample secrets.
Follow [infrastructure setup](infrastructure/README.md) for the local-only MinIO image
and database migrations. Start the applications from the repository root with
`docker compose -f infrastructure/compose.yaml --profile apps up -d --build`.
Open http://localhost:14300. ModuleHub uses its own database and private storage bucket.
For Blueprint builds, build the backend and start the local worker with
`cd backend; npm ci; npm run prisma:generate; npm run build; cd ..; ./scripts/start-local-build-worker.ps1`.

## Verification

Run `npm test` in `backend/`, `moduleHUB/backend/` and `dashboard/`. Run builds
in each directory and `npm run typecheck` in `dashboard/`. The ModuleHub smoke
script creates accounts and uploads, so run it against an isolated deployment.

## Current scope

The current slice covers personal projects, authentication, Blueprint composition,
Data Designer, ModuleHub uploads and discussions, and local Node builds. Production
deployment and team workflows remain outside this slice.
