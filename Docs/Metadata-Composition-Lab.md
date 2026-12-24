# Metadata Composition Lab

Retired. Composition now happens in [Blueprint](roadmaps/composable-modules.md).

The Composition Lab lets a project author contracts, driver profiles and
abstract modules, then connect module instances in multiple Blueprint drafts.
The Blueprint editor owns one named canvas per project. Save the canvas and
choose Validate to open its latest saved revision in the lab. Older unnamed
canvases appear as Main blueprint. The lab also keeps independent test drafts.
Data builds remain independent of the lab.

Choose abstract profiles for catalog versions without built-in mappings.
Connections run from provider to consumer. A unique pair of ports sharing a
contract is suggested automatically. Review the bindings and choose Save
composition to retain them. The saved editor graph controls topology, even
when a previous mapping exists. Node configuration is excluded from validation.
The lab performs metadata validation and produces an engine handoff preview.
It does not install packages, execute module code or generate an application.

## Concepts

* A contract names a versioned interface, supported bindings and typed features.
* A module provides or requires named ports referencing a contract. Its display
  name and type are descriptive. Compatibility uses the port metadata.
* A driver profile identifies the contract version, binding, runtime and
  optional data-access layer it supports.
* A Blueprint contains module instances and edges from provided ports to
  required ports. Each required port accepts one connection.

Scalar feature requirements must equal the offered value. A string-list
requirement matches when the offer contains every requested value. Contract
versions and bindings currently require exact matches. A provider must
declare every feature defined by its contract.

For a contract requiring a driver, the resolver selects the sole matching
profile. Multiple matches require an explicit driver selection. A selected
driver must match the consumer runtime, data-access layer, contract version
and binding. Contracts without a driver requirement connect directly unless
an explicit driver is selected.

## Try the examples

Open a project and select Composition Lab. A new project shows editable
abstract examples. Select the storefront or identity draft and validate it.
Change a required feature, remove the driver or connect the wrong ports to
see the diagnostics. Save changes to retain them for the project.

Successful validation returns a metadata preview with the selected driver
IDs, provider-first node order, a snapshot of the referenced definitions and
a SHA-256 digest. The preview can use unsaved edits. A future build service
must authorize the request and revalidate a saved snapshot before executing
anything. Cyclic build dependencies are currently rejected.

## API and persistence

All routes require a bearer access token and project ownership.

* `GET /api/projects/:id/composition` returns the project document.
* `PUT /api/projects/:id/composition` saves a structurally valid draft with
  an optimistic revision. Incomplete drafts may be saved.
* `POST /api/projects/:id/composition/validate` accepts
  `{ "blueprintId": "...", "document": { ... } }` and returns diagnostics
  and, when valid, the metadata preview.

The additive PostgreSQL migration `20261219030000_composition` adds the
document and revision columns. Apply migrations before starting the updated
backend against an existing database. Back up the database first.

## Boundaries

The initial feature rules use scalar equality and string-list inclusion.
The lab models driver selection only. Package versions, driver code,
adapters, security policy enforcement, real protocol conformance and
deployment require subsequent design and implementation. Metadata declarations
alone cannot establish production compatibility.
