# Proposed contract design

## Model

Each module has one primary type for discovery and any number of named ports.
A type defines the permitted port roles and a configuration schema. A module
declares the subset it actually implements. A database can expose several
ports, and a service can require ports from several families.

Each catalog type also defines a minimum provided-port group and any required
consumer groups. Each group requires at least one listed port. Conditional
requirements are resolved from the selected configuration before validation.
For example, HTTP and GraphQL backend profiles require a JWT verifier when
authentication is enabled, which is the default. Disabling it removes that
requirement and requires an explicit project security choice. The manifest
contains the resolved requirements for the selected configuration.

A logical port identifies an operation contract such as `sql.postgres`,
`object.s3` or `http.openapi`. Its binding describes the transport or
implementation mechanism. A TCP port, hostname, connection string and
deployment identity are environment settings. Two services listening on the
same TCP port have no implied compatibility.

A provider offers a port. A consumer requires a port. The proposed graph
stores a connection from the consumer requirement to the provider offer,
including the selected port names and exact module versions. The canvas can
draw the arrow in either direction if its meaning is labeled.

For example, a PostgreSQL server provides a PostgreSQL connection. A NestJS
template using Prisma with the PostgreSQL adapter requires that connection.
The project data model determines its tables and generated CRUD operations.
MySQL is relational too, but a MySQL connection cannot satisfy the PostgreSQL
requirement. A frontend consumes a specific HTTP API contract, not a database
connection.

## Contract layers

| Layer | Responsibility |
| --- | --- |
| Type | Discovery family, allowed port roles, configuration shape |
| Port contract | Stable ID, version, operations, schemas and semantic rules |
| Binding | Wire protocol, SDK or in-process interface and its constraints |
| Module manifest | Immutable version, source digest, implemented ports, requirements, runtime targets and permissions |
| Project binding | Selected instances, selected ports, data-model references and deployment configuration |
| Evidence | Conformance tests, supported version ranges, reviewed adapter hashes and build results |

The port registry uses JSON Schema 2020-12 fragments resolved against its
local `$defs`. The operation envelopes describe proposed logical requests and
responses. Binary bodies and streams use scoped references in the control
plane. Each concrete transport needs its own binding specification. HTTP
operations additionally reference a pinned OpenAPI document, RPC methods a
protobuf descriptor, and message channels an AsyncAPI description where
applicable. Event envelopes use a restricted CloudEvents-shaped representation.
The registry alone does not describe all protocol behavior.
Pin `interfaceRef` to the digest of the operation or message definition for
HTTP, RPC, GraphQL, messaging and external actions. The first validator requires
an exact digest match. More flexible compatibility needs reviewed evidence.

The [feature rules](feature-rules.json) specify the feature names, types and
comparisons for each port. Published offers must resolve every listed field.
Catalog `proposedPortFeatures` values are unverified and `null` means unknown.
They cannot be used as published offers.

For a required field, `eq` compares exact values, `contains` checks that a
provided set includes every required member, and `atLeast` compares numeric
capacity. For boolean `contains`, the values must match. Reject missing,
unknown or incorrectly typed fields. Require security-critical constraints
explicitly on the consumer, including issuer and audience for identity,
authentication for APIs and TLS where the deployment policy requires it.
Trusted issuer and permission checks must use platform policy and verified
evidence. A module's declaration cannot establish trust.

For example, a consumer requiring `isolation: ["read-committed"]` can match
an offer listing that level and others. A consumer requiring
`dialect: "postgresql"` cannot match an offer declaring `"cockroachdb"`
without a separately reviewed compatibility profile. An operation or schema
digest is matched separately from these feature comparisons.

Port operations return a success shape. Every binding must also define
timeouts, error codes, retries and cancellation. The shared failure categories
are invalid input, unauthenticated, forbidden, not found, conflict, unavailable,
timeout and internal failure. A failure must never silently become success.

## Matching

1. Resolve authorized immutable module versions and source digests. Validate
   manifests and check the type permits each declared port role.
2. Resolve required ports to explicitly selected offers. Check cardinality,
   duplicate bindings and missing requirements. Optional requirements activate
   only when the corresponding feature is enabled.
3. Match port ID and supported contract version. For the first implementation,
   require an exact registered version and binding. A future version-range
   policy needs conformance evidence for each accepted combination.
4. Check declared semantic features against the requirement using rules
   defined for that port. Check operation IDs and pinned interface digests for
   HTTP and RPC. Equal schemas alone do not prove authorization, transaction,
   delivery, ordering or failure semantics.
5. Check runtime and generator support, trust and permission scopes. Reject
   unsupported features and ambiguous matches. Record the selected versions,
   digests and configuration in the build snapshot.
6. If direct matching fails, look for an explicitly approved adapter whose
   input and output contracts match each side. Verify its tests and security
   properties. Otherwise report the reason and block the build.
7. Check dependency cycles according to the edge kind. Reject cycles in build
   dependencies. Runtime service cycles require an explicit supported policy
   and startup strategy. Do not reject every bidirectional data flow.

Diagnostics should identify the module instance, port, missing capability,
expected and observed values, and possible remedies. The backend is
authoritative. The editor can preview the same decision.

## Compatibility examples

| Connection | Decision | Reason |
| --- | --- | --- |
| PostgreSQL to PostgreSQL client | Direct after checks | Wire, dialect, server features and access must match |
| MySQL to PostgreSQL client | Reject | Different wire and SQL dialect |
| S3 to S3 client | Conditional direct | Verify operation subset, signing, addressing and permissions |
| RabbitMQ to Kafka consumer | Reject by default | Different acknowledgment, ordering and retention semantics |
| HTTP API to web client | Conditional direct | Match the pinned operation contracts and auth requirements |
| HTTP response with renamed field | Adapter candidate | Only with a reviewed lossless mapping and tests |
| Identity issuer to verifier | Conditional direct | Verify issuer, audience, keys, token purpose and rotation |

## Adapters

Prefer a direct binding. An adapter declares its source and destination
contracts, transformation, error behavior, security implications and target
runtime. It cannot invent required information or guarantee stronger delivery
or transaction semantics than its dependencies provide.

Generate supported adapters at build time. Test normal, boundary and failure
cases in an isolated worker. Require review for AI-generated code or ambiguous
mappings. Retain approved source and hashes with the owning project and build
artifacts. Bound repair attempts and keep platform credentials outside the
worker. No shared adapter registry is required.

## Security and lifecycle

Manifests, uploaded archives, schemas and remote APIs are untrusted. Validate
archive paths and sizes, bound schema complexity, disable uncontrolled remote
references, and restrict outbound URLs and redirects. Store secret references
only. Enforce authorization independently of a module's claims. Pin source
digests and dependencies, verify provenance where available, scan outputs and
record test evidence. Do not grant a module access merely because its
contract matches.

Publish immutable module versions. Keep manifest version, port version,
module version and project revision separate. Breaking changes need a new
contract major version. Semantic version labels alone do not prove behavior.
Deprecation blocks new selections according to an explicit policy while
existing pinned builds retain their historical references.

## Decisions for review

- Approve or revise the proposed type and port vocabulary.
- Choose the initial supported profiles and whether the first validator uses
  exact versions only. The recommendation is exact versions and explicit
  conformance fixtures.
- Agree per-port feature matching rules, including transaction isolation,
  delivery guarantees, authentication and resource limits.
- Agree publication and trust policy before executing third-party code.
- Decide how projects reference data-model entities and pinned HTTP contracts.

The proposed implementation starts with the Node.js/PostgreSQL slice.
Additional ports require binding specifications and conformance tests before
they can be marked supported.
