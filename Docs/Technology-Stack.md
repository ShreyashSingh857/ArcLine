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

The user approved the Node.js/TypeScript direction. Use NestJS for both APIs, Next.js and React Flow for the dashboard, and TypeScript for ArcEngine. Choose compatible supported versions and pin lockfiles during setup. Node.js 24 LTS is the initial compatibility target, subject to dependency checks. Prisma is the proposed ORM. BullMQ/Redis is a queue candidate pending approval. Prometheus and Grafana integration is deferred. AI provider and MinIO image selection require review.

## Dependency references

- [NestJS prerequisites](https://docs.nestjs.com/first-steps)
- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- [Prisma supported versions](https://www.prisma.io/docs/orm/supported-versions)
