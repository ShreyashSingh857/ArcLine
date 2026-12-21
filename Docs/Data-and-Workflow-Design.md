# Data and workflow design

## Agreed direction

Users define application entities, fields, constraints and relationships in a
visual Data Designer. Optional AI suggestions produce editable proposals.
ArcLine stores the approved definition in versioned JSONB with stable IDs and
optimistic revisions. Generated applications own their actual data.

The definition is database-independent. PostgreSQL is the first supported
generator. ArcEngine translates validated definitions into schema, migrations,
data access, API handlers, input validation and tests. It must report unsupported
features and review destructive migrations.

Generate CRUD operations for each entity by default. Users can disable individual
operations. Define authorization for each exposed operation and enforce it in
generated code. Exact policy syntax and defaults need review before generation.

## Example

An e-commerce project defines Product, Category and Order. Product has a name,
price and a reference to Category. ArcEngine can generate list, read, create,
update and delete operations for Product. A user may disable delete.
Renaming Product preserves its ID so migration planning can recognize a rename.

CRUD alone cannot determine how an order reserves stock or handles payment.
Those rules require explicit business behavior.

## Proposed workflow designer

Start with typed nodes for generated entity operations, comparisons and branches.
Execution connections specify order and data connections carry typed values.
Validate inputs, outputs and reachable paths before generating code.

For example, a Place Order workflow can validate a cart, check stock, reserve
inventory and create an order. A stock check alone cannot prevent concurrent
reservations. The generated implementation needs an atomic reservation and
an appropriate database transaction. External payments require explicit failure
and recovery handling because database rollback cannot undo an external action.

Add transactions, bounded iteration, events and failure handling in later stages.
Specialized behavior can use a typed custom function or ModuleHub module.
Define versioning, permissions and execution semantics before supporting it.
Workflow graph details and custom code execution boundaries remain open.

## Module integration

Modules declare required and provided operations with typed inputs, outputs,
behavior and permissions. Projects bind operations to generated services or APIs.
Use typed service interfaces within one backend and HTTP contracts across
services. Check semantics and authorization as well as types.

Where a supported mapping is needed, generate and test a build-time adapter.
AI can suggest mappings or candidate code for review. Pin approved adapters
with the project build artifacts. Ambiguous behavior requires user input.

## Delivery order

1. Versioned Blueprint storage and backward-compatible reading are implemented.
2. Local structured request log collection and backend health checks are implemented.
3. Specify data types, identity, relationships, naming and API authorization.
4. Implement the visual designer and deterministic server validation.
5. Generate and test PostgreSQL schema, migrations and CRUD APIs in isolation.
6. Define module contracts and bindings for supported operations.
7. Introduce a limited workflow designer, followed by more advanced operations.
8. Add reviewed AI suggestions for models, workflows and compatibility.

The workflow stages are proposals for later design and approval. The first
vertical slice should prove a small data model and generated API end to end.

The approved first generator uses Prisma with Node.js and PostgreSQL. Future
SQL-oriented and direct SQL generation paths are in scope for expansion.
See [Generator strategy](Generator-Strategy.md).

The proposed module vocabulary, typed ports and compatibility rules are
documented in the [module contract research](Module-Contracts/README.md).
The proposal requires review before implementation.
