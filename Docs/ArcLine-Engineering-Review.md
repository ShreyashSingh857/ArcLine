# ArcLine engineering and product review

## Verdict

**ArcLine is a credible local alpha. Its strongest parts are the visual editor, the data designer, the module registry, and the build infrastructure. Its main weakness is the handoff between them.** A developer can inspect packages, define data, and draw a graph, yet still has to reconcile a separate composition document to understand what ArcEngine can build. The next release should prove one complete user-authored application through the normal UI.

Review base is `develop` at `acffb70`, with the same committed file tree as the checked-out explorer branch at `062ba5e`. Scope includes requirements, UI flow, APIs, persistence, build execution, storage, local operations, and CI. The [requirements](Requirement%20Analysis/ArcLineRequirement.md), [HLD](ArcLine-HLD.md), and [roadmap](roadmaps/delivery-roadmap.md) describe both implemented and proposed capabilities.

- **Verified in this review.** 32 dashboard tests, 92 ArcLine backend tests, 18 ModuleHub backend tests, two log collector tests, and all three application builds passed. The local ModuleHub page returned HTTP 200 and unauthenticated source browsing returned HTTP 401. Compose showed the application services running.
- **Confirmed by code inspection.** Findings with direct control-flow or data-model evidence are marked below. Some require a browser or a real build to measure their user impact.
- **Still to verify.** Browser control failed to start on this host. This review did not create a fresh app through the GUI, run a new full generated deployment, certify hostile-code isolation, measure capacity, or inspect live GitHub workflow results.

## What the system does today

```mermaid
flowchart LR
    Hub["ModuleHub catalog and uploaded ZIPs"] --> Canvas["Blueprint saves nodes and topology"]
    Canvas --> Lab["Composition Lab resolves profiles and port bindings"]
    Lab --> Plan["ArcLine API resolves packages and queues a build"]
    Model["Data Designer saves the current model revision"] --> Plan
    Plan --> Worker["Host ArcEngine worker generates and checks an export"]
    Worker --> Export["User downloads files and runs the generated app"]
    Model --> Generator["Separate generated CRUD preview and build"]
```

This is a meaningful implementation, with a separate ModuleHub backend and a dedicated catalog route in the shared Next.js frontend. PostgreSQL stores platform records and build payloads. ModuleHub source ZIPs live in object storage. ArcEngine is a separate process from the API. The current output is source and deployment files for local execution.

| Requirement area | Current state | Assessment |
| --- | --- | --- |
| FR-01 and FR-06, identity and projects | Personal accounts, refresh sessions, profiles and owner-scoped project operations | Keep. Long editor sessions and multi-tab refresh need attention. |
| FR-02, FR-07, FR-08 and FR-14, modules and registry | Authenticated ZIP upload, public/private visibility, manifest validation, code browsing and version pins. Git import, publisher-managed version lifecycle and upgrade tools remain gaps. | Keep the catalog and source inspector. Separate publisher and application-builder workflows. |
| FR-03 to FR-05 and FR-09, contracts, editor and configuration | Directed canvas, categories, declared ports, Lab validation and type-specific settings. The main canvas stores node edges and the Lab stores port bindings. | This is the highest-value simplification. Put connection decisions and readiness in Blueprint. |
| Data modeling and generated APIs | Graphical entities, fields, enums, relationships and per-operation access. Separate Node/Prisma generator. A concrete module build uses the model for initial SQL when selected. | Keep Data Designer independent. Make the build destination and access policy explicit. |
| FR-10 to FR-12, builds and exports | Local job persistence, worker, file export, job status by ID. Several build entry points. | Add a user-facing build history and separate the checks-passed state from successful application startup. |
| FR-13, templates | Lab samples, demo listings and ecommerce references. A supported template can be hard to tell apart from metadata or an internal fixture. | Promote one runnable starter and label educational examples. |
| FR-15, admin | No dedicated administration path was found in the reviewed application. | Defer analytics and admin UI. Operational controls can come first if the service is exposed. |
| FR-16, FR-18 and FR-19, AI | Bounded adapter generation and repair inside the concrete build flow. Same-contract, same-version, same-binding transformations. Blueprint suggestions and an explicit adapter review step are still gaps. | Keep AI opt-in and edge-specific. Establish the direct path first. |
| FR-17 and business workflows | Personal ownership only. The requirements describe collaboration and typed workflows, with no equivalent authoring or execution surface found. | Defer both until ownership and the direct build flow are stable. |
| Operations and release | Structured logging, health endpoints, CI, migration and restore checks, local Compose | Foundations are useful. The acceptance suite still needs a fresh-workspace user build. |

## Prioritized findings

**P1** blocks or substantially weakens the supported alpha workflow. **P2** matters as that workflow stabilizes. Public hosting has a separate release gate below.

### P1. A fresh project can reject a supported PostgreSQL upload

**Confirmed by code.** The default Lab sample defines `sql.postgres@1.0.0` with `postgres-wire` and a driver requirement. The concrete reference uses `postgres-pool` and defines a different project contract for the same ID. The import rejects a binding absent from the current project contract. The generalized planner also rejects driver-selected edges, so a Lab driver match can still fail at the build boundary. The reference seeding script supplies a project-specific composition that avoids the default conflict. This explains why a seeded success is weaker evidence than a first-time UI build. [Default composition](../backend/src/composition/seed.ts#L7), [metadata import](../dashboard/components/ModuleBuildPanel.tsx#L15), [module planner](../backend/src/registry/module-plan.ts#L11), [reference seed](../scripts/seed-commerce-pipeline.mjs#L126).

**Fix.** Define the supported runtime contract before publishing the starter packages. Give wire connections and an in-process pool distinct interface identities where their calling conventions differ. Register supported contract versions centrally and reference them from manifests. Keep examples separate from project build defaults. Preserve a migration path for existing documents and report unresolved legacy definitions explicitly.

### P1. One app is edited in two graph representations

**Confirmed by code.** Blueprint saves node IDs and edge endpoints. Composition Lab overlays the saved topology with its own profiles and source/target port bindings. The editor also permits only one edge for a given ordered node pair, even when the consumer has two distinct required ports from the same provider. Label improvements help people read the graph, while the underlying split still forces a second save and can lose binding intent when a module changes. [Canvas edge types](../dashboard/lib/api.ts#L5), [graph validation](../backend/src/projects/blueprint.ts), [canvas projection](../dashboard/lib/canvas-composition.ts).

**Fix.** Make immutable module-version references and concrete source/target port IDs first-class in a versioned Blueprint. Validate choices at the server boundary and return structured reasons the editor can show on the edge. Use the same resolved plan to validate and enqueue. Keep the Lab as an advanced inspection surface. On legacy edges, suggest a binding when unique and ask the user when ambiguous. Preserve separate dependency arrows and runtime call direction.

### P1. Three build paths make the result difficult to predict

**Confirmed by code.** Separate endpoints build a generated CRUD service, a fixed ecommerce reference, or a general ModuleHub assembly. The general worker extracts a Prisma schema to generate initial SQL, while the CRUD generator separately emits the guarded backend. The module checks cover syntax and optional contract tests. Application startup, PostgreSQL connectivity, and serving the expected endpoint need separate verification. Generic canvas configuration is saved. The general build consumes the selected PostgreSQL settings and resolves package source. Other saved settings may have no effect on the export. [Build endpoints](../backend/src/builds/builds.controller.ts), [general assembly build](../backend/src/build-worker/module-build.ts#L19), [canvas build settings](../backend/src/builds/canvas-build-settings.ts).

**Fix.** In the normal builder flow, identify one build action and explicitly show the selected artifact and inputs. Keep the generator preview in Data Designer and move the fixed ecommerce build into an example. Report stages such as validation, assembly, isolated checks, export ready, and startup verified. Surface only the configuration fields each supported module actually consumes.

### P1. Save and session transitions can strand work

**Code-supported risk.** Blueprint marks the draft clean when a save response returns. Edits introduced during the request can remain unsaved while the UI reports a clean revision. The dashboard refreshes its access token when the page mounts, while ordinary API calls use the existing token and surface HTTP errors. With a 15-minute token, a long editing session has a concrete expiry boundary. The refresh endpoint conditionally rotates tokens, so a future client refresh solution needs to account for concurrent requests and tabs. [Blueprint save](../dashboard/components/BlueprintEditor.tsx#L211), [API client](../dashboard/lib/api.ts#L17), [dashboard session](../dashboard/components/Dashboard.tsx), [token lifetime](../backend/src/auth/auth.module.ts#L12).

**Fix.** Track the edit generation captured by each save, preserve newer edits and show conflict recovery. Add one coordinated session refresh flow that preserves editor state. Verify edits during save, reload after a revision conflict, and expiry while a Blueprint or Data Designer draft is open.

### P1. Jobs survive in PostgreSQL, but users cannot reliably follow them

**Confirmed by code.** The worker claims jobs conditionally, heartbeats, and marks interrupted jobs failed after the next worker runs. That is useful for an alpha. The server exposes status by ID and embeds completed files in the status response. UI panels track a submitted job in component state. There is no project job list for finding a build after a refresh, and the Compose profile can look healthy while the host worker is stopped. [Worker](../backend/src/build-worker/main.ts#L22), [build status](../backend/src/builds/builds.service.ts#L24), [module build panel](../dashboard/components/ModuleBuildPanel.tsx#L48), [Compose services](../infrastructure/compose.yaml).

**Fix.** Add recent builds and resumable links. Report worker availability and queue age. Give failures stage, actionable reason, and correlation ID. Separate status metadata from exports. Set retention and job limits before adding parallel workers. Keep the database-backed queue while it supports the workload and operational requirements.

### P2. Upload validation and package versioning solve different problems

**Confirmed by code.** The Hub validates archive structure, manifest fields and entrypoint existence. ArcEngine later checks that the selected package agrees with the profile and verifies the stored source. A structurally valid upload can still fail contract checks or runtime startup. The listing uses durable per-upload IDs, while a project profile is keyed by manifest ID, limiting side-by-side versions and creating ambiguity when two publishers choose the same manifest ID. Catalog candidates are metadata matches. They do not account for project-wide requirements, drivers, or application startup. Code browsing reloads and expands the archive for both listing and file preview. [Upload and preview service](../moduleHUB/backend/src/modules.service.ts#L27), [Hub schema](../moduleHUB/backend/prisma/schema.prisma#L7), [build registry client](../backend/src/registry/hub-client.ts), [candidate matcher](../dashboard/lib/module-compatibility.ts).

**Fix.** Define publisher namespace, logical module identity and immutable version separately. Store diagnostics for package, contract, and supported runtime checks. Preview upgrades with the affected nodes and edges. Add pagination and archive preview limits or indexing when measurements justify it. Keep private visibility enforced on list, details, preview, download, and build resolution. Document source retention and restore object-store data alongside its database metadata. [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

### P2. Data revisions and generated authorization can be misunderstood

**Confirmed by code.** The project stores the latest data-model document and increments a revision. A PostgreSQL node can pin that revision, and the build asks the user to select the new one after an edit. There is no list of old model revisions. Migration generation is initial-only. Generated CRUD defaults to denied operations and allows explicit public or authenticated access. Authenticated operations by default apply to any accepted identity for the selected operation, without per-record ownership. The generated README also explains that the current verifier expects HS256, which is narrower than supporting arbitrary JWT identity issuers. [Project persistence](../backend/src/projects/projects.service.ts#L35), [schema build settings](../backend/src/builds/canvas-build-settings.ts#L43), [generated CRUD policy and README](../backend/src/generation/node-prisma.generator.ts#L110).

**Fix.** Label latest revision versus historical snapshot, initial migration versus reviewed upgrade, and authenticated versus owner-scoped access. Implement a narrow owner-scoped policy before recommending generated CRUD for user-private data. Start with explicit application authorization and two-user tests. Consider PostgreSQL row security as a complementary control when roles, ownership and connection context are designed for it. [PostgreSQL row security documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

### P2. Independent modules share the same runtime namespace

**Confirmed and scoped.** Assembly explicitly rejects incompatible dependency versions. Its generated runtime collects HTTP routes and matches them by request. It has no design-time route ownership check. Adding multiple modules with overlapping routes can make behavior depend on registration order. Runtime shutdown, database readiness and actual package initialization also need a generated-app smoke test. [Assembly runtime](../backend/src/build-worker/module-assembly.ts).

**Fix.** Namespace or reserve HTTP routes per module and reject accidental collisions during planning. Explain dependency conflicts at selection time with the two module names. Require lifecycle and health conventions for the first supported runtime instead of generalizing immediately.

### P2. Contract rules are implemented in multiple places

**Confirmed by code.** ModuleHub parses the manifest, the catalog matches declarations, the dashboard projects imported profiles, and ArcLine validates the build graph. Their responsibilities differ, but shared concepts such as identities, port versions, bindings, and feature values recur in independent types and checks. The dashboard can therefore present a candidate whose package or driver state is outside the supported executable path. [Hub manifest parser](../moduleHUB/backend/src/concrete-manifest.ts), [dashboard candidate rules](../dashboard/lib/module-compatibility.ts), [ArcLine validator](../backend/src/composition/validate.ts).

**Fix.** Share versioned data contracts and conformance fixtures at service boundaries. Keep ArcLine’s application validation authoritative and expose its results through a narrow API. Add fixtures for separate versions of the same module, mismatched bindings, unsupported features and the difference between design compatibility and runtime readiness. Preserve service ownership without sharing database access.

## Public release and security boundary

Treat current builds as **trusted local development**. The checker already disables package install scripts, restricts the runtime network and drops capabilities. Those measures are useful. Accepting public uploads and executing their dependencies, checks or generated adapters on shared workers creates a different operating boundary. Separate the worker from application credentials and infrastructure control, limit network and resources by phase, define quotas and abuse controls, and require evidence of isolation and recovery before exposing execution. Use maintained hosted object storage for production. The current local-only MinIO choice is documented and can remain for development. [Checker](../backend/src/ai/build-check.ts#L80), [local infrastructure](../infrastructure/README.md), [Docker Engine security](https://docs.docker.com/engine/security/).

The AI loop needs its own boundaries. Module source can reach the configured AI endpoint as adapter context. Make that scope visible when the user authorizes an adapter. Persist reviewed adapter files with the build, record which inputs were used and treat build output and AI-generated code as reviewable artifacts. Lockfiles and stored source already help. A provenance record should also capture the builder revision, package digests, model and graph revision, base image identity, and exported artifact digest. Establish this before claiming repeatability across machines or across rebuilds. [Adapter plan](../backend/src/registry/module-plan.ts#L35), [worker output](../backend/src/build-worker/module-build.ts#L59), [SLSA build provenance](https://slsa.dev/spec/v1.2/build-provenance).

## Keep, simplify, and defer

| Decision | Items | Reason |
| --- | --- | --- |
| Keep as core | ModuleHub source and port inspector, category-first Blueprint, Data Designer, guarded project storage, saved module-version pins, ArcEngine export | Together these implement the product’s central workflow. |
| Keep as infrastructure | Separate registry backend and storage ownership, scoped PostgreSQL databases, structured logs, CI and isolated build checks | They support clear boundaries and local reproducibility. The shared frontend is sufficient at this stage. |
| Move out of the normal flow | Editable contract JSON, drivers, profile imports, experimental Lab draft graphs, fixed ecommerce build, unavailable starter implementations | Keep advanced tools and examples accessible. The primary flow should expose choices that can be completed. |
| Simplify, then measure | ModuleHub discussions, profile polish, split-screen controls, registry metadata breadth | Preserve shipped behavior where inexpensive. These enhancements do less for application completion than clear compatibility and build feedback. |
| Defer | Universal visual business logic, cross-language generation, new ORM variants, automatic schema upgrades, large module catalog, dedicated admin UI, marketplace execution and distributed queue | Each introduces another operational or semantic boundary. Prove one runtime and one export path first. |
| Schedule after the vertical slice | Teams and roles, AI Blueprint suggestions, reviewed adapters, hosted artifact delivery, metrics and tracing dashboards | These remain valid roadmap items and need a stable project/build model to attach to. |

## Recommended next milestone

**A developer builds and runs a small product catalog from a fresh ArcLine project using the ordinary UI.** Start with PostgreSQL, a product API, and a product list UI. Use published, documented module versions whose ports connect directly. Include the source ZIP fixtures in a versioned, secret-free test fixture location, or publish approved starter packages. A fixture may provision the catalog for CI. The test should still create the project, model, and graph using the same interface as a user.

| Order | Work | Exit condition |
| --- | --- | --- |
| 1 | Establish the baseline and record the real blockers | A manual clean-project walkthrough and one isolated end-to-end test document the normal path. The starter packages and contract versions can be restored from a clean checkout or fixture registry. |
| 2 | Resolve the contract and graph handoff | Blueprint owns the saved port binding. Invalid directions, versions and bindings have specific messages. Two distinct ports can connect across one node pair. Existing graphs open without losing topology. |
| 3 | Make build and export recoverable | The user can see what revision will build, save once, find the build after refresh, download an export, start it, and verify a PostgreSQL-backed product request. |
| 4 | Test failure and recovery | A bad edge, a revoked/private module, session expiry, a conflicting save and an unavailable worker each produce a useful next action. Record startup evidence separately from app compilation. |
| 5 | Extend the same path | Add a reviewed adapter fixture, then extend to orders and simulated payments. Reuse the same graph, build history and test harness. |

The CI suite already checks components, migrations, database restore, image builds and an isolated migration runner. Add the normal user journey as a separate integration gate, with fixture data and tests using visible controls. Include keyboard-only connection selection, focus behavior and readable status messages. Track completion time and where users need help before broadening the catalog. [CI workflow](../.github/workflows/ci.yml), [Playwright user-visible testing guidance](https://playwright.dev/docs/best-practices).

## Documentation to reconcile

The root README still lists data modeling, generated APIs, ArcEngine builds and AI assistance broadly as planned. The roadmap still calls Data Designer the current priority. Update those scope statements to reflect the implemented but limited alpha. Clearly separate platform database migrations from migrations inside exports, a local reference seed from a normal user workflow, and a source preview from validated executable content. Use one reference startup guide with the worker, ModuleHub, credentials configuration and export format. [README](../README.md), [roadmap](roadmaps/delivery-roadmap.md), [concrete pipeline guide](Concrete-Module-Pipeline.md).
