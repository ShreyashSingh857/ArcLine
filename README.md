# ArcLine

ArcLine is a visual software composition platform for building applications from reusable modules.

## Documentation

- [High-level design](Docs/ArcLine-HLD.md)
- [Technology stack](Docs/Technology-Stack.md)
- [Implementation boundaries](Docs/implementation-boundaries.md)
- [Requirements](Docs/Requirement%20Analysis/ArcLineRequirement.md)
- [Delivery roadmap](Docs/roadmaps/delivery-roadmap.md)

## Local development

Use Node.js 24 LTS, npm and Docker Compose. Each application has its own lockfile.

1. Copy `infrastructure/.env.example` to `infrastructure/.env` and replace sample passwords with unique local secrets. From `infrastructure/`, run `docker compose up -d postgres`.
2. Copy `backend/.env.example` to `backend/.env`. Set the database URL to use the `arcline_app` role and its password from infrastructure. Set a random JWT secret of at least 32 characters. Keep `DASHBOARD_ORIGIN=http://localhost:3000` for local development.
3. From `backend/`, run `npm ci`, `npm run prisma:generate`, `npx prisma migrate deploy`, then `npm run dev`.
4. From `dashboard/`, run `npm ci` and `npm run dev`. Open http://localhost:3000.

ModuleHub is not implemented yet. For local editor exploration only, set `NEXT_PUBLIC_USE_CATALOG_FIXTURE=true` in `dashboard/.env.local` before starting the dashboard. These development entries are not verified modules. See [infrastructure setup](infrastructure/README.md) for the optional MinIO profile and image review.

## Verification

Run `npm test` and `npm run build` in both application directories. Run `npm run typecheck` in `dashboard/`. Database-backed integration and full end-to-end tests require a running PostgreSQL instance and remain to be completed.

## Current scope

The initial slice covers personal projects, authentication and blueprint editing. Team workflows, ModuleHub backend, ArcEngine builds, AI features and production deployment remain planned.
