# ArcLine technology stack

## Approved platform direction

| Component | Technology |
|---|---|
| Dashboard | Next.js, React, TypeScript |
| Blueprint editor | React Flow |
| ArcLine and ModuleHub APIs | NestJS, Node.js, TypeScript |
| ArcEngine orchestration | TypeScript worker, isolated build containers |
| Data | PostgreSQL, separate databases on one instance |
| Object storage | MinIO, separate buckets, AWS S3 SDK |
| Contracts | JSON Schema and Ajv |
| Authentication | JWT access and refresh sessions, Argon2 password hashing |
| Logging | Structured logs with centralized collection |
| Local infrastructure | Docker Compose |
| Tests | Unit tests and Playwright end-to-end tests |

The user approved Node.js/TypeScript for the platform and Prisma for the first
generated Node.js/PostgreSQL application. Use NestJS for both platform APIs,
Next.js and React Flow for the dashboard, and TypeScript for ArcEngine.
Pin compatible toolchains and lockfiles. BullMQ/Redis remains a queue candidate
pending approval. Prometheus and Grafana integration is deferred. The local
MinIO image is approved only for local testing.

## Generator expansion scope

The first generated backend targets Node.js with NestJS, Prisma and PostgreSQL.
The user approved planning additional generation paths

- A SQL-oriented ORM or query builder, such as Drizzle or Kysely.
- Direct parameterized SQL with the PostgreSQL driver and no ORM.

These are future targets. Keep the versioned data definition independent of the
ORM and language. Add Python, Go or Rust targets through separate generators
when supported. Each target needs its own type mapping, migrations, tests and
capability checks. See [Generator strategy](Generator-Strategy.md).

Next.js is the platform dashboard. ArcEngine runs separately from the web
request path and generated applications have no Next.js dependency unless a
future target explicitly selects it.

## Dependency references

- [NestJS prerequisites](https://docs.nestjs.com/first-steps)
- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- [Prisma supported versions](https://www.prisma.io/docs/orm/supported-versions)
