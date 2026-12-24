# Modules and contracts in ArcLine

Historical reference. The current module and contract workflow is described in [Composable modules](../roadmaps/composable-modules.md).

## Where each thing comes from

| Concept | Source | What the app builder sees |
| --- | --- | --- |
| Module type | The module author declares it in the manifest. ArcLine's taxonomy describes expected capabilities. | Category in the catalog and declared type in the module inspector. |
| ModuleHub upload | A publisher uploads a ZIP. ModuleHub checks the archive structure and manifest. | Publisher, visibility, pinned module version and declared ports. |
| Design example | ArcLine adds metadata to the ModuleHub catalog. | An example for arranging nodes. It has no executable package. |
| Module profile | Composition Lab stores the metadata for a project. A profile can be authored there or imported from a Hub manifest. | Use a profile when checking which ports can connect in the lab. |
| Blueprint node | The project stores a role and its settings. When the builder chooses an implementation, the project pins that ModuleHub version. A version can also be added directly. | The node's name, its selected implementation and settings. |
| Port | The author declares what a module provides or requires. Each port names a contract, contract version, binding and features. | The module inspector groups provided and required ports. |
| Contract definition | Composition Lab checks declared port metadata against its versioned project definitions. | The lab's Contracts tab shows definitions. The module inspector shows the declaration from the upload. |
| Driver | A project driver profile can describe the supported consumer runtime and binding. | Driver selection and diagnostics in the lab when the chosen contract requires a driver. |
| Adapter | ArcEngine can generate one during a build when the supported edge and build settings allow it. | A build option for a specific edge. |

## Connection direction

```mermaid
flowchart LR
    DB["PostgreSQL module"] -->|"provides database access"| CAT["Catalog module"]
    CAT -->|"provides product listing"| WEB["Storefront module"]
```

Blueprint arrows point from a provider to a consumer. For the example above the Storefront calls Catalog, and Catalog uses PostgreSQL. Calls and returns have their own runtime direction.

## Examples in the current implementation

| Scenario | Contract and version | Binding | What to check |
| --- | --- | --- | --- |
| Built-in Lab example | `sql.postgres` v1.0.0 | `postgres-wire` | The example requires a matching driver profile. |
| Local Commerce PostgreSQL upload and Catalog upload | `sql.postgres` v1.0.0 | `postgres-pool` | The local upload exposes a pool to Node code. A project definition containing only `postgres-wire` needs review before this metadata can be imported. |
| Local Commerce Catalog and Storefront uploads | `commerce.catalog` v1.0.0 | `in-process` | The catalog offers `shape = rows-v1`. The storefront requests `shape = array-v1`. The contract ID and version match while the declared shapes differ. |

The module version applies to the package. The contract version applies to a specific port. Matching the contract ID alone gives the builder a candidate connection. Validation also checks the version, binding, required features and applicable driver rules. ModuleHub upload checks establish archive and manifest validity. Runtime behavior is checked at later build stages.

The [taxonomy and registry proposal](README.md) contains candidate module types and contracts for review. The examples in this guide refer to existing metadata and local reference uploads.

## Review in the dashboard

1. Open ModuleHub. Use Source to switch between ModuleHub uploads and Design examples. Open a listing to see its source and, for an upload, its declared port contracts.
2. Create or open a project. In Blueprint, use **Node types** to add a role, then choose an implementation from the node's settings. The **ModuleHub** tab also supports direct insertion. Give repeated nodes descriptive names such as Inventory database and Order API.
3. Drag from the provider's right handle to the consumer's left handle. Select the arrow to inspect the dependency. Save and reload to check the direction stays visible.
4. Select **Check connections**. Composition Lab opens the saved canvas and uses the Blueprint's node names in the diagram, profile mapping, connection checks and build setup. Import the selected ModuleHub profiles, review the port mappings, then validate. Technical details contain the underlying identifiers.

### Settings by node type

Every catalog category uses the same role and version selection. A node can be placed before an implementation is available. An unresolved role can use a profile for design checks and needs a published package before an executable build.

- **Dashboard.** Choose an available ModuleHub dashboard, such as the commerce storefront when it is published and visible. Unavailable starter choices and the custom dashboard creator have planned status. **Upload dashboard ZIP** uses normal ModuleHub validation and publication.
- **PostgreSQL database.** Choose a database implementation and its connection mode. Select the saved Data Designer revision to generate an initial schema for the build. The project currently exposes one saved model, so select the new revision on the node if the model changes. A custom SQL attachment is editable draft configuration for review. A build requires a saved model selection or no schema. The pooled local deployment uses the configured database name in the generated Compose file.
- **PostgreSQL connector.** Place the node between the database provider and the backend service. Select an uploaded connector that declares a required and a provided PostgreSQL port. Pool and timeout preferences are available to the selected package under its node configuration. The package implements those settings.

When a module profile already defines the same contract with another binding, Composition Lab asks for a review. For example, the built-in `postgres-wire` example and the uploaded `postgres-pool` package have different bindings. A shared contract ID alone cannot establish a connection.
