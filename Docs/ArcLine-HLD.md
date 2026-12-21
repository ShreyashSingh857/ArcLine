# ArcLine high-level design

## Scope and decisions

ArcLine lets individual users create personal or team-owned projects, compose blueprints, validate them and export runnable applications. ModuleHub is a separate backend under `moduleHUB/`. ArcEngine executes builds in isolated environments. AI provides advisory blueprint suggestions and generates candidate adapters during builds. Generated adapters belong to the user's project and are retained with its build outputs. Exported applications run without an ArcLine or AI connection.

PostgreSQL is shared infrastructure with separate ArcLine and ModuleHub databases and credentials. MinIO is shared infrastructure with separate buckets and scoped credentials, accessed via the AWS S3 SDK with a configurable endpoint. Review the provenance and maintenance of the available MinIO image before deployment. Use structured centralized logs initially and leave integration points for Prometheus and Grafana later.

## Logical architecture

```mermaid
flowchart TB
    U["Users and team members"] --> UI["Web dashboard and blueprint editor"]
    UI --> API["ArcLine backend"]
    UI --> HUB["ModuleHub backend"]
    API --> AUTH["Identity and project/team authorization"]
    API --> VAL["Blueprint validation"]
    API --> AI["AI suggestion service"]
    AI --> VAL
    VAL --> HUB
    API --> PG[("PostgreSQL: ArcLine DB")]
    HUB --> HPG[("PostgreSQL: ModuleHub DB")]
    HUB --> HB[("MinIO: module bucket")]
    API --> BM["Build manager and durable job dispatch"]
    BM --> Q["Build queue — technology pending"]
    Q --> AE["ArcEngine worker"]
    AE --> HUB
    AE --> AD["Build-local adapter generation"]
    AD --> TEST["Isolated validation and user review"]
    TEST --> AE
    AE --> BOX["Isolated build and integration checks"]
    AE --> AB[("MinIO: project build artifacts and adapter source")]
    AE --> STATUS["Authorized build status interface"]
    STATUS --> PG
    API -.-> LOG["Centralized structured logs"]
    HUB -.-> LOG
    AE -.-> LOG
```

The diagram shows logical responsibilities. The authorization component may initially be inside the ArcLine backend. ModuleHub owns module metadata and source archives; other components use its API and authorized object access. ArcEngine reports state through an authorized interface. Queue technology, AI provider and exact approval workflow remain open. No global generated-adapter registry is required.

## Data and ownership

ArcLine owns users, sessions, teams, memberships, projects, blueprint revisions, build records and artifact references. A project belongs to a user or a team. Enforce membership and role authorization on every protected resource. ModuleHub owns modules, versions, manifests, submissions and source references. Store immutable source identifiers and checksums with each version. PostgreSQL JSONB can hold validated blueprint graphs and flexible configuration. Keep secrets out of public snapshots and exports.

Use separate buckets for module sources and build outputs. Store object keys and checksums in the owning database. Handle partial uploads and orphan cleanup. Separate databases on one server still share failure and resource limits.

## Project data and generated applications

The Data Designer lets users define entities, fields and relationships visually.
An optional AI assistant may propose editable definitions for review. The
definition is database-independent, with PostgreSQL as the first supported
generator. ArcLine stores the versioned project definition in PostgreSQL JSONB
with stable IDs and optimistic revisions. Existing Blueprints must remain readable.
Actual application records live in the generated application's database.

Generate CRUD operations for each entity by default. Users can disable individual
operations and configure access policies. ArcEngine consumes the validated
definition to produce schema, migrations, data access, API handlers, request
validation and tests. Authorization must be explicit before endpoints are exposed.
Review destructive migrations and preserve entity identity across renames.

### Generation boundaries

The Next.js dashboard edits definitions and displays build status. ArcLine
authorizes and snapshots requests. ArcEngine consumes a versioned definition
and a target selection in an isolated build environment. The initial target
generates Node.js, NestJS, Prisma and PostgreSQL. Future generators can use a
SQL-oriented ORM or direct SQL, and can target other languages.

Build tools and generated runtimes are selected per target. Keep platform
credentials outside build sandboxes. Bound AI repair attempts and validate
each candidate in isolation. See [Generator strategy](Generator-Strategy.md)
for the proposed build flow and performance checks.

## Business workflows and module integration

The proposed Workflow Designer uses typed nodes with execution and data
connections. Begin with generated entity operations and simple conditions.
Later, add explicit transaction boundaries, failure handling and events.
Complex behavior can be implemented as a typed custom function or ModuleHub
module. ArcEngine generates code from supported, validated graphs.

Modules declare required and provided operations with inputs, outputs, behavior
and permissions. Projects map their generated operations to these contracts.
Use typed service interfaces for modules in the same backend and explicit HTTP
contracts for independent services. Build-time adapters can map supported
differences and must be tested and approved when generated by AI. External side
effects require explicit retry and recovery policies.

See [Data and workflow design](Data-and-Workflow-Design.md) for examples and
the proposed delivery order. Workflow implementation details remain open.

## Custom modules and visibility

Users can upload a module archive or import a repository. The default visibility is public; users can select private before submitting. Show the visibility and publication implications in the upload form. Validate manifests and inspect archives safely before publishing. Public visibility does not bypass publication review or licensing requirements.

Private modules are accessible to their owner or authorized members of the owning team. Public modules are discoverable and usable by platform users under their license. Enforce access checks on search, details, source retrieval and build resolution. Keep buckets private and issue short-lived authorized downloads where appropriate. ModuleHub owns immutable versions, source digests and publication status.

```mermaid
sequenceDiagram
    actor User
    participant Hub as ModuleHub
    participant Store as MinIO module bucket
    User->>Hub: Submit module with visibility (public by default)
    Hub->>Hub: Authorize owner and inspect archive and manifest
    Hub->>Store: Store validated source
    Hub->>Hub: Record digest, version and review status
    Hub-->>User: Return validation and publication status
    Note over Hub: Public discovery follows required review
```

## Blueprint suggestions

The AI suggestion service receives a minimized, redacted blueprint and relevant contract metadata. It may suggest module alternatives, configuration changes or connection fixes and explain its reasoning. Suggestions remain advisory. The user reviews a proposed change and approves it before application. The deterministic validator rechecks the result. AI output cannot override authorization or validation.

## Build-time adapters

1. Snapshot the blueprint and resolve exact module versions and source hashes.
2. Validate contracts and identify integration gaps. Use supported direct integrations where possible.
3. For supported gaps, generate candidate adapter source and tests using redacted interface descriptions. Ask for clarification where semantics are unclear.
4. Run static checks, contract tests and integration checks in a restricted environment. Require review and approval before accepting generated code. Bound retries and record failures.
5. Retain approved adapter source with the user's project build artifact. Record its hash, validation results and versions in build lock data. Include source in the export and run final integration checks.
6. Execute the exported application with its pinned adapter. Any replacement goes through another build and approval.

AI generation is not proof of compatibility. Sensitive or unverified integrations must remain blocked. Build workers and generated code must not receive platform credentials. Use scoped artifact transfer outside the sandbox, resource limits and controlled network access.

Generated adapters are scoped to the project and build. Apply project authorization to their retrieval and retention. Retaining the exact source supports rebuilding without asking the model to regenerate it. Expiring build artifacts also removes the ability to recover that source from ArcLine. A shared adapter registry is outside the initial design.

```mermaid
sequenceDiagram
    actor User
    participant API as ArcLine backend
    participant Engine as ArcEngine
    participant Store as MinIO project artifact bucket
    User->>API: Request build for blueprint revision
    API->>API: Authorize and snapshot inputs
    API-->>User: Build ID
    API->>Engine: Dispatch authorized build
    Engine->>Engine: Resolve modules and generate adapter if needed
    Engine->>Engine: Validate in isolation
    Engine-->>API: Candidate and validation results for review
    API-->>User: Request approval if generated code is needed
    User->>API: Approve exact candidate digest
    API->>Engine: Resume with approved candidate
    Engine->>Store: Upload export with adapter source and lock data
    Engine->>API: Report artifact reference and final status
    User->>API: Request authorized download
```

Persist candidate source securely while awaiting approval so the approved digest identifies the code actually used. Expire rejected and abandoned candidates according to a retention policy. Project deletion and membership changes must be reflected in artifact access. Exact retention periods remain open.

## Build lifecycle

The backend records a build request and reliably dispatches a job. Workers claim jobs idempotently, update status through an authenticated interface, and upload artifacts. Use a transactional outbox if dispatch crosses a database and broker boundary. A polling relay is a candidate; Debezium and event streaming require a separate decision. Centralized logs correlate request, project and build IDs with secrets redacted.

## Open decisions

- Queue and event delivery technology, retry and cancellation semantics.
- AI provider, data retention policy, approval scope and budget.
- Initial supported stack and module combinations, including adapter test fixtures.
- MinIO image provenance, maintenance and deployment version.
