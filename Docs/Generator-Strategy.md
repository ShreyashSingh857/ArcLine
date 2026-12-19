# Generator strategy and build performance

## Approved direction

Start with Node.js, NestJS, Prisma and PostgreSQL. Keep the project data model
versioned and independent of the ORM, generated language and database dialect.
The user requested three generation paths over time

1. Prisma-based generation for the first target.
2. A SQL-oriented ORM or query builder, such as Drizzle or Kysely.
3. Direct parameterized SQL with no ORM, giving the generated application
   explicit control over queries and migrations.

The latter two are expansion scope. Select their concrete tools when those
targets are designed. Each generator must declare supported features and
reject unsupported definitions. Future language targets may include Python,
Go and Rust. Their runtimes and dependencies belong to their respective outputs.

## Platform and generated applications

Next.js remains the ArcLine dashboard, with React Flow for visual editing.
The editor sends structured definitions to the ArcLine API. ArcEngine reads a
versioned snapshot and generates the selected application in a separate build
environment. A generated Node application uses its selected Node stack. A
future Go application uses its Go toolchain and has no Next.js dependency.

Next.js can serve a dashboard through a Node server and prerender suitable
pages. Static export is also possible for compatible pages, but Next.js
rewrites and other server features need a server or replacement infrastructure.
The current dashboard uses rewrites to reach platform APIs. See the
[Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting)
and [static export limitations](https://nextjs.org/docs/app/guides/static-exports).

## Proposed build flow

```mermaid
flowchart TD
    UI[Next.js dashboard] --> API[ArcLine API]
    API --> SNAP[Authorized immutable snapshot]
    SNAP --> JOB[Build coordinator]
    JOB --> WORK[Isolated target worker]
    WORK --> GEN[Target generator]
    GEN --> CHECK[Compile and test]
    CHECK -->|Pass| ART[Source and artifact]
    CHECK -->|Supported failure| REPAIR[Bounded AI repair]
    REPAIR --> CHECK
    CHECK -->|Unresolved| FAIL[Report failure for review]
    ART --> API
```

1. Authorize the request and snapshot the validated definition, target,
   generator version and dependency lock information.
2. Dispatch the build outside the dashboard request. A local worker can prove
   the first slice. Choose a durable queue when concurrency and recovery
   requirements are agreed.
3. Generate from deterministic templates. Pin toolchains and dependencies.
   Reuse approved base images and cache dependencies by target and lockfile.
4. Compile, lint and test in an isolated environment with resource limits,
   controlled network access and no platform credentials.
5. For eligible failures, give AI a redacted diagnostic and relevant source.
   Validate the candidate again. Limit attempts, elapsed time and cost, and
   stop with actionable diagnostics when the budget is exhausted. Require
   approval for generated adapter code and ambiguous changes.
6. Export the source, migrations, tests, lock data and target container files.
   Keep the build status and artifact access scoped to the project.

Treat generated and uploaded code as untrusted. Do not run it in the dashboard
or API process. Cache only artifacts with appropriate provenance and access
controls. Avoid cross-project sharing of private source or secrets.

## Performance checks

Measure queue time, generation time, dependency installation, compilation,
tests, AI attempts, total duration and cost. Track cold and warm builds
separately, with median and high-percentile latency and success rate. Compare
the same sample application across targets before setting latency budgets.

Optimize deterministic generation and dependency caching before adding
additional AI retries. Track failure reasons so repeated repairs can be
replaced with generator fixes and regression tests.

## Decisions still open

Queue technology, sandbox implementation, concurrency limits, cache storage,
AI provider and repair budgets need review before implementation. The first
vertical slice should generate and test a small Node.js/PostgreSQL application.
