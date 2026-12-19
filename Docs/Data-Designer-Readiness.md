# Data designer readiness review

## Goal

Prepare for a visual project data designer and deterministic CRUD generation.
Users define entities, fields and relationships. AI may later propose edits for
review. This is a planning document. The decisions below require approval before
implementing the dependent architecture.

## Current foundation

Personal projects and authenticated access are implemented. Blueprints store
nodes, edges and arbitrary node configuration as JSON with an optimistic revision.
ModuleHub has authenticated listings, uploads and discussions. PostgreSQL uses
separate databases and local object storage uses scoped credentials.

The current Blueprint has no explicit document schema version or data model.
ModuleHub demo entries contain metadata only. ArcEngine, generated CRUD and
build-time adapters are not implemented. Team access is not implemented.

## Before the designer

1. **Document and compatibility.** Agree on a versioned project definition with
   stable IDs for entities, fields, relationships and API operations. Keep canvas
   positions separate from semantic definitions. Define how old Blueprint JSON
   is read and migrated without losing existing edits. Keep revision checks
   on saves and validate on the server. Specify size limits and error paths.
2. **Naming and types.** Choose display names separately from generated
   identifiers. Recommend explicit stable IDs, deterministic SQL snake_case
   names and TypeScript camelCase fields, with collision and reserved-word checks.
   Define initial types, nullability, defaults, keys, uniqueness, decimal
   precision, timestamps and relationship cardinalities. Decide how renames
   preserve identity and how delete rules work. Rows are runtime data, outside
   the first designer scope.
3. **API policy.** Decide which CRUD operations to expose per entity, including
   parent-scoped routes, pagination, filters, validation and response shapes.
   Define authorization per operation and row ownership before generating
   endpoints. CRUD alone does not define business rules or grant access.
4. **Generation and migrations.** Select a small supported stack and pin
   generator versions. Generate into an isolated project workspace. Plan how
   schema diffs become reviewed migrations, especially destructive changes,
   renames and existing data. Never automatically apply destructive changes to
   a live database. Separate the ArcLine metadata database from generated
   application databases.
5. **Boundaries.** Keep the model and deterministic validation independent of
   React, HTTP and Prisma. Define an explicit API between the editor, project
   backend and future ArcEngine. Decide whether generated APIs expose stable
   operation identifiers for module bindings. Do not infer compatibility from
   HTTP verbs alone.

## Operational cleanup

| Area | Current state | Next action |
|---|---|---|
| Logging | Both backends emit JSON request logs with request IDs. Docker rotates logs on configured services. | Add a shared field convention, propagate validated correlation IDs, configure centralized collection and test redaction. Include build IDs when builds exist. |
| Health | PostgreSQL has a health check. App containers can start without an application readiness check. | Add liveness/readiness endpoints and Compose checks, including database/storage dependency failure tests. |
| Storage | Local MinIO image is approved for local use only. Buckets are private and scoped. | Plan maintained S3 for production, backups and restore tests. Define retention for generated artifacts before builds. |
| Security | Auth and ownership checks exist; demo credentials are local only. | Add rate limits for authentication and uploads, request size limits, pagination and dependency scanning. Review archive handling before executing uploaded code. |
| Reliability | Blueprint saves use optimistic revisions. | Test old document migration, concurrent edits, backup/restore and failure recovery. |
| Delivery | Unit tests and a manual isolated HTTP smoke script exist. | Establish CI for tests, builds, migration checks and isolated integration tests. Avoid running destructive tests on the local user database. |
| Metrics | Prometheus and Grafana are deferred by agreement. | Keep instrumentation boundaries available; integrate when operational needs justify it. |

## First vertical slice

After approval, implement one project-owned relational model with a small set
of types and foreign keys. Provide a GUI and deterministic server validation.
Generate PostgreSQL schema and a narrowly scoped NestJS CRUD API for a sample
application. Verify generated migrations, permissions, CRUD and invalid inputs
in an isolated container. Add AI suggestions after manual editing and
validation work reliably.

## Decisions to approve

- Definition versioning, stable IDs and backward compatibility strategy.
- Supported types, naming rules, relationship and deletion semantics.
- Initial generated stack, API authorization defaults and migration policy.
- Whether to integrate central log collection and CI in the first slice or
  immediately after it. Queue and outbox decisions can wait until asynchronous
  builds are scoped.

## Acceptance

An existing Blueprint remains readable. A user can create related entities,
save and reopen them, and receive useful validation errors. Repeated generation
from the same definition produces equivalent output. An isolated generated
application passes migration, authorization and CRUD tests. The project never
silently applies destructive database changes.
