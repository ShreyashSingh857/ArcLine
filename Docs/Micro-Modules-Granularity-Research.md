# Reusable components in ArcLine

## Recommendation

Introduce smaller, configurable **modules** that each implement a coherent capability. Use “micro-module” as a working description while evaluating the design. Keep the existing module package and port model as the starting point. A module can be a library in the generated application, a managed resource, or an independently deployed service when its lifecycle requires it. A small module does not automatically need a container.

Start with authorization, PostgreSQL connection management, HTTP route enforcement, and a small resource API. Prove that the same authorization implementation works for two unrelated domains with different policies. Keep tiny implementation details such as string trimming inside modules unless they need a separately versioned, independently configured interface.

Microsoft's domain analysis guidance emphasizes cohesive boundaries and warns about hidden dependencies. Its DDD guidance also notes that increasing decomposition raises communication overhead. These ideas inform the recommendation here without prescribing an ArcLine package size. [Domain analysis](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis) · [DDD-oriented design](https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/ddd-oriented-microservice)

## What exists today

- A Hub upload contains an `arc-module.json`, a Node entrypoint, and provided and required ports. The upload validator checks archive and manifest structure. It does not prove every declared behavior.
- Blueprint stores specific provided and required port pairs. Compatibility checks compare contract ID, version, binding and declared features. ArcEngine validates the selected plan and resolves concrete source.
- The current Node assembly calls `createModule({ config, dependencies, http })` and reads returned ports. It composes modules into an application process. The current contract types do not fully describe operation schemas, lifecycle, policy enforcement placement or transaction semantics.
- The contract design document proposes richer schemas and evidence. Treat that as a design proposal until corresponding enforcement and tests exist.

Sources in the repository include `moduleHUB/backend/src/concrete-manifest.ts`, `backend/src/composition/types.ts`, `backend/src/composition/contracts.ts`, `backend/src/build-worker/module-assembly.ts` and `Docs/Module-Contracts/contract-design.md`.

## Where to draw the boundary

| Scale | Example | Recommended treatment |
| --- | --- | --- |
| Function | Trim a string, compare two dates | Internal code or a normal library. Expose as a workflow action only when users need to compose it. |
| Capability | Evaluate an authorization policy, manage a PostgreSQL pool | Reusable module with typed ports, configuration, lifecycle and tests. |
| Resource or service | PostgreSQL server, object storage, payment provider | Resource module representing provisioning or an existing endpoint. Separate clients can consume it. |
| Domain component | Order lifecycle, appointment scheduling | Keep rules and invariants together. Expose operations and events through contracts. |
| Application | Storefront with catalog, orders and identity | Compose modules into one or more deployable units. |

Split when a capability has a stable interface, independent configuration, meaningful tests, multiple realistic consumers, or a different owner or lifecycle. Keep pieces together when they share a transaction, must change together, or would require chatty calls to maintain an invariant. Treat these as review criteria. Reuse alone does not justify a split.

Three packaging choices can coexist. In-process components have direct calls and share a process failure boundary. External services allow independent deployment and require network, authentication and failure handling. Composite templates group modules into a convenient preset that users can expand. A template can reuse capabilities without making each one a service.

## Candidate catalog

This is a starting inventory for discovery, with proposed names and boundaries. Each row represents a capability family that may need multiple implementations. The table does not imply that every row needs a separate package immediately.

| Family | Candidate components | Main inputs and outputs |
| --- | --- | --- |
| Identity | JWT verification, session verification, identity provider integration | Request credentials → verified principal |
| Authorization | Policy evaluation, route enforcement, resource ownership checks | Principal, action, resource and context → decision |
| HTTP | Router, request validation, response serialization, error mapping | Request or result → validated input or response |
| Database | PostgreSQL resource, PostgreSQL pool client, query executor, transaction scope | Connection configuration → managed client; query → result |
| Data access | Repository for a modeled entity, generated CRUD handler, pagination and filtering | Typed input and data model → records or API response |
| Storage | S3 client, object upload, signed URL generation, metadata lookup | Scoped bucket and object reference → object operation |
| Messaging | Queue publisher, consumer, retry policy, dead-letter handling, outbox relay | Typed message → delivery or acknowledgement |
| Resilience | Rate limiting, timeout, retry, circuit breaker | Operation and policy → bounded execution |
| Observability | Structured logging, request correlation, metrics exporter, trace propagation | Context and event → telemetry |
| Integration | HTTP client, webhook verification, webhook delivery | Typed request or signed event → result |
| UI | Route registration, table view, form, navigation item, dashboard widget | View schema or API response → rendered UI |
| Domain | Product catalog, inventory reservation, order state transition, appointment booking | Domain command → validated result and events |
| Workflow | Condition, approval task, timer, compensation handler | Typed input and state → next outcome |

For retries, rate limits, logging and timeouts, prefer middleware or decorators when the runtime can apply them consistently. Define composition order and avoid double retries or duplicate logging. A payment action needs explicit idempotency and failure behavior before retrying.

## Authorization example

Separate identity verification, policy evaluation and enforcement. A verified principal contains trusted identity and attributes. A policy evaluator decides whether the principal can perform an action on a resource. An HTTP enforcement point applies that decision before invoking the handler. Background jobs and internal service calls need their own enforcement points where they access protected resources.

```mermaid
flowchart LR
  V[JWT verifier] -->|verified principal| E[Route enforcement]
  P[Policy evaluator] -->|decision capability| E
  E -->|allowed request| H[Order handler]
  R[Resource lookup] -->|trusted ownership facts| E
```

Example configuration for a proposed policy, shown as design data:

```json
{
  "default": "deny",
  "rules": [
    {
      "effect": "allow",
      "actions": ["orders.read"],
      "roles": ["support"],
      "resource": "order"
    },
    {
      "effect": "allow",
      "actions": ["orders.read"],
      "roles": ["customer"],
      "condition": "resource.ownerId == principal.id"
    }
  ],
  "enforcement": [
    { "method": "GET", "path": "/orders/:id", "action": "orders.read" }
  ]
}
```

The route resolves the order and ownership facts from trusted server-side data. The evaluator returns allow or deny with a policy version and a reason code. The enforcement point rejects denied requests before returning data. Define unauthenticated and forbidden responses, policy evaluation errors, tenant isolation and audit redaction. Role checks alone cannot establish ownership of a particular record. Test cross-user and cross-tenant access, missing claims, expired tokens and evaluator failure.

OWASP recommends deny by default and permission checks on every request. Open Policy Agent documents policy evaluation and distributed enforcement patterns. A local evaluator or an OPA integration are possible implementations of the same proposed decision contract. Relationship-based authorization can be added for sharing and nested teams when needed. [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [OPA architecture](https://www.openpolicyagent.org/docs/management-introduction) · [OpenFGA concepts](https://openfga.dev/docs/concepts)

## PostgreSQL example

Model the database resource, pool lifecycle and query or transaction execution separately when users need to replace or configure them. A pool client consumes a database connection configuration and provides a query capability. Transaction execution must retain the same checked-out connection through commit or rollback and release it afterward. Pool configuration includes maximum connections, timeouts and shutdown. Store secret references in the project and resolve them in the deployment environment.

Share a pool per appropriate database and process scope. Account for replicas and total database connection limits. Keep schema migration and data model ownership explicit. A generic pool cannot infer the user's schema or business rules. Pool size is configuration and affects resource capacity, while transaction isolation has behavioral consequences. [node-postgres pooling](https://node-postgres.com/features/pooling) · [node-postgres transactions](https://node-postgres.com/features/transactions) · [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/sql-set-transaction.html)

## Contracts and compatibility

Use stable capability IDs independent of package names, display names and languages. A Node authorization implementation and a future Go implementation can expose equivalent semantics through different bindings. A Node in-process function and a remote HTTP endpoint require an explicit supported bridge when their bindings differ.

For each capability define the following.

1. Operations, input and output schemas, errors, timeout and cancellation behavior.
2. Binding details, supported runtime, version and semantic guarantees. An identical JSON shape alone cannot establish equivalent security or transaction behavior.
3. Configuration schema, defaults, secret references, permissions and conditional requirements.
4. Lifecycle and scope, including initialization, shutdown, per-request state and shared resources.
5. Conformance tests, negative cases and provenance for the exact published implementation.

HTTP operations can reference a pinned OpenAPI description. Other capabilities need binding-specific specifications. Use exact supported versions initially and add version ranges only with evidence. Keep package identity separate from contract identity and user-configured instance identity. [OpenAPI specification](https://spec.openapis.org/oas/v3.1.1.html)

## Graph and execution

Show provided and required capabilities on nodes, with explicit labels for the meaning of each edge. A provider-to-consumer arrow describes dependency provision. HTTP requests may travel in the opposite direction at runtime. Show request flow separately when useful. Distinguish initialization dependencies, request paths and event subscriptions. Reject cycles in initialization dependencies. Runtime callbacks and event loops need their own bounded behavior and should be analyzed separately.

For example, an order route needs a principal verifier, a policy decision capability and an order repository. A clinic route can reuse the verifier and policy evaluator with different policy and resource bindings. One policy evaluator implementation may have multiple configured instances. The UI should show the selected policy, affected routes, and enforcement placement.

ArcEngine should compile a single dependency plan, validate configuration and permissions, initialize shared resources once per scope, and wire enforcement before accepting traffic. Generated adapters need explicit semantic constraints and tests. Never use AI to invent authorization grants or silently bypass a failed check.

## Product and engineering implications

| Area | Work to evaluate |
| --- | --- |
| ModuleHub | Add capability discovery, configuration schemas, runtime and lifecycle metadata, conformance evidence, and versioned composite templates. Preserve existing package uploads. |
| Blueprint | Add typed configuration forms, scoped shared instances, visible enforcement attachment and expandable templates. Keep detailed settings on the selected node. |
| Validator | Resolve conditional ports, check cardinality and semantic rules, distinguish dependency edges from runtime flows, and report missing security enforcement. |
| ArcEngine | Support lifecycle and scoped dependency injection, deterministic configuration generation, secret references and shutdown. Verify transaction and middleware ordering. |
| Testing | Publish conformance fixtures and run integration tests against actual implementations. Check reuse across domains and compare generated behavior with the declared contract. |

The current Node package model is a useful starting point. A separate micro-module package format would introduce migration and compatibility work. Evaluate it only if the existing manifest cannot express the proven use cases. Runtime support beyond Node requires separate binding and generator work.

## Proposed experiment

1. Specify a principal, policy decision and enforcement contract. Define a PostgreSQL resource and pool contract alongside it.
2. Implement the Node versions with explicit configuration and lifecycle. Attach authorization to one order route and one appointment route.
3. Run positive and negative tests for both domains, including ownership, tenant isolation, evaluator failure, pool exhaustion and transaction rollback.
4. Compose both examples through the normal Blueprint and ArcEngine path. Measure node count, configuration effort, startup time and runtime overhead against the current larger modules.
5. Review whether the split improved control and reuse. Add composite templates and additional capabilities only after the experiment identifies clear boundaries.

The experiment is proposed for review. No implementation or migration has been performed as part of this report.
