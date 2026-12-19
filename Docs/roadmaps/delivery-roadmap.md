# ArcLine delivery roadmap

## Delivery approach

Deliver a tested vertical slice first, then expand the catalog and collaboration features. Each phase includes unit tests, documentation and review. The first supported composition should be selected with the user before implementation. No dates are committed.

## Current priority — Data designer foundation

After ModuleHub Phase 1, finish versioned Blueprint storage, centralized logging
and collection, and service health checks. Then deliver a database-independent
data definition with PostgreSQL generation and CRUD APIs enabled by default,
with per-operation disabling. Validate permissions and test generated applications
in isolation. See [Data and workflow design](../Data-and-Workflow-Design.md).

Plan typed module bindings and a limited visual workflow designer after the
first generated API works. Advanced workflow semantics, custom execution and
AI assistance require further design and approval.

## Phase 0 — Architecture and contracts

**Depends on** no implementation.

- Confirm the initial supported stack and module combination, queue technology, AI provider and approval policy.
- Define module manifest, capability and connection semantics, configuration schema, version ranges and validation states.
- Define API boundaries between ArcLine, ModuleHub and ArcEngine. Specify personal and team ownership, roles, source references and artifact access.
- Model build state transitions, immutable input snapshots, idempotency keys and failure recovery.
- Review dependency compatibility, threat model, MinIO image provenance and deployment constraints.

**Gate** approve the design decisions and example manifest, blueprint and build lock data. Review contract examples and failure cases.

## Phase 1 — Development foundation

**Depends on** Phase 0.

- Establish dashboard, backend, moduleHUB and ArcEngine boundaries with reproducible local setup.
- Configure shared PostgreSQL with separate databases and credentials, migrations, and separate MinIO buckets with scoped access.
- Establish CI, unit test runners, formatting, API documentation and integration test infrastructure.
- Add structured log schema, centralized collection, request/build correlation and health checks. Leave hooks for later Prometheus/Grafana integration.

**Gate** a clean environment starts successfully, migrations run independently, bucket access is tested and CI runs tests. Verify logs redact credentials.

## Phase 2 — Identity and projects

**Depends on** Phase 1.

- Implement registration, login, refresh, logout and protected routes.
- Implement personal projects, teams, invitations, membership roles and ownership checks.
- Implement project CRUD and blueprint revisions with optimistic concurrency.
- Build dashboard views for projects and team membership.

**Gate** test authentication lifecycle, cross-user and cross-team denial, revoked membership and concurrent saves.

## Phase 3 — ModuleHub and contract validation

**Depends on** Phase 1 and approved contracts from Phase 0.

- Implement module metadata, immutable versions, source upload and checksum verification.
- Add manifest validation, safe archive inspection and publication review. Default uploads to public visibility, with a private option for personal or team ownership.
- Expose search, filters, version details and authorized source retrieval through ModuleHub APIs.
- Seed the first official modules with documentation and executable integration fixtures.

**Gate** reject malformed manifests, unsafe archives and unauthorized access. Verify a published version resolves to the expected source digest.

## Phase 4 — Visual blueprint editor

**Depends on** Phases 2 and 3.

- Add module sidebar, canvas placement, connections, configuration forms, zoom/pan and undo/redo.
- Validate connections, versions, capabilities, runtime constraints and port conflicts.
- Persist and restore graph revisions. Provide keyboard alternatives and accessible errors.
- Keep backend validation authoritative and distinguish unverified integrations.

**Gate** end-to-end tests cover save/reopen, invalid connections, configuration errors, keyboard workflows and revision conflicts.

## Phase 5 — ArcEngine and exports

**Depends on** Phase 4 and approved queue choice.

- Persist build requests and immutable snapshots; dispatch reliably with an outbox when crossing the database/broker boundary.
- Run workers independently, deduplicate requests, implement bounded retries and cancellation.
- Resolve versions, assemble source and configuration, generate container files and run isolated integration checks.
- Upload archives to the artifact bucket; report status and logs through authorized endpoints.
- Include lock data, environment examples and startup instructions.

**Gate** a supported blueprint exports a runnable application. Test worker crashes, duplicate delivery, failure cleanup, quotas, private downloads and repeat builds.

## Phase 6 — Build-time adapters

**Depends on** Phase 5 and approved AI policy.

- Define adapter interfaces and build-local metadata. Prefer supported direct integrations; no shared adapter registry is required.
- Generate candidate source and tests for supported gaps using redacted interface descriptions.
- Run static, contract and integration checks in isolation. Present code and results for approval; bound retries and reject ambiguous mappings.
- Pin approved source hashes and include adapter source in the export and owning project's retained build artifacts. Record provenance without secrets and enforce project access and retention.

**Gate** approved adapters pass real integration tests, failed or unapproved candidates cannot ship, and exports run offline from AI.

## Phase 7 — AI blueprint assistance

**Depends on** Phase 4 and approved AI policy; can proceed alongside Phase 5 after review.

- Explain validator findings and suggest module, connection and configuration changes.
- Display proposed diffs with rationale; require explicit approval and revalidate before saving.
- Redact inputs, cap request cost and latency, and handle provider outages.

**Gate** test acceptance, rejection, invalid suggestions, secret redaction and provider failure. Suggestions cannot bypass validation.

## Phase 8 — Collaboration and registry hardening

**Depends on** Phases 3–5.

- Complete module import from public repositories, author updates, reports, deprecation and administrative review.
- Add build history, retry, blueprint templates and team permission regression tests.
- Expand official modules and integration combinations incrementally. Add private repository support only after authorization design review.

**Gate** publication and team workflows pass end-to-end tests; suspended or unauthorized versions cannot be newly selected.

## Phase 9 — Release readiness

**Depends on** previous gates for the agreed release scope.

- Test backup and restoration, dependency scanning, load targets, resource limits and recovery procedures.
- Verify accessible UI, supported browsers and independent exported application startup.
- Document installation, module authoring, troubleshooting, supported versions and operations.
- Integrate Prometheus/Grafana when approved. Define dashboards, retention, alerts and access controls. Evaluate tracing separately.

**Gate** complete the requirements acceptance checklist, security review and release sign-off. Record remaining limitations.

## Cross-cutting checks

- Apply SOLID, low coupling and high cohesion. Review dependency direction and cycles before coding.
- Run unit tests throughout and integration tests at service boundaries. Use end-to-end tests for user workflows.
- Consult the user on critical architecture, security, dependency and cost decisions. Record approvals in `.codex/DECISIONS.md` and plans in `.codex/CONTEXT.md`.
- Document meaningful changes and use descriptive commits without AI co-author trailers.

## Open risks

| Risk | Mitigation |
|---|---|
| Contracts miss behavioral incompatibility | Use executable integration checks and limit supported combinations. |
| AI produces unsafe or incorrect code | Isolate execution, require review and pin approved outputs. |
| Database and broker diverge | Use transactional outbox where needed and idempotent consumers. |
| Shared infrastructure fails | Test backups, resource limits and restoration; evaluate separation when justified. |
| Object image is stale | Verify provenance and maintenance before selection. |
