# Composable modules in Blueprint

## Goal

Use Blueprint as the single composition workspace. Functions, micro-modules and larger modules expose named inputs and outputs through versioned contracts. A composite can reference other published versions and expose selected child ports. A configured instance has its own settings and connections. Users can inspect the underlying graph and build from their saved Blueprint.

## Implementation sequence

1. Define optional package kinds and composite manifests. Validate published manifests, explicit port mappings and child references. Remove the old demonstration catalog and permanently remove existing local ModuleHub uploads and their source archives as approved. Preserve project records and unrelated storage.
2. Resolve the saved Blueprint directly in ArcEngine. Expand composites with bounded recursion, validate connections and required inputs, reject dependency cycles, and initialize Node modules in dependency order. Preserve existing build history.
3. Replace Composition Lab navigation with Blueprint controls for selecting implementations, editing instance settings and port bindings, reviewing validation and starting builds. Support authoring reusable composite packages from selected nodes.
4. Publish and exercise new small Node components across two domains. Test direct wiring, repeated instances, nested composites, invalid mappings and access control. Verify through the normal UI and build path.

## Working in Blueprint

1. Open **Modules** and search the ModuleHub catalog. Each node pins a published version. The kind filter separates functions, micro-modules, modules and composites.
2. Drag a provider's right handle to a consumer's left handle. Select an edge to inspect and bind the named ports. Save, then select **Validate Blueprint**.
3. Select a node to edit its instance settings. PostgreSQL providers expose the saved Data Designer schema and connection settings when they declare `sql.postgres`.
4. Select **Build application**, then **Build Blueprint**. Review the build status and download the generated files. The worker must be running locally.
5. To reuse a graph, open **Publish composite**, expose its required inputs and desired outputs, and publish to ModuleHub. Its child versions remain pinned. Settings are excluded unless explicitly included.

## Module interface

Executable packages contain `arc-module.json` and an entrypoint exporting `createModule({ config, dependencies, http })`. The factory returns `{ ports }`. Required ports are supplied in `dependencies` by their declared IDs. The runtime initializes providers before consumers. A module can call a dependency as a function or use its agreed interface.

For the optional `function.transform` contract with binding `function-pipeline-v1`, a step with exactly one required and one provided transform receives the preceding callable. The runtime composes the step as `input => transform(await previous(input))`. Other contracts use their own explicit interfaces and module code.

Composite manifests contain child version IDs, internal edges and mappings for exposed ports. Expansion checks mappings, authorization, recursion and size limits. Public composites referencing private children require the caller to have access to those children.

## Local examples

The ignored `.local-modules/micro-components` directory contains source and ZIPs for the JWT verifier, policy evaluator, route guard, resource route, trim, uppercase and transform route. They were published privately through the authenticated Hub upload endpoint. The policy example is exercised with both order and appointment resources. Run `node --test .local-modules/micro-components/components.test.mjs` for its checks. Use `pack.ps1` to recreate the archives and `publish.mjs` with the local test account environment variables to publish them.

The browser check in that directory uses Chrome and Playwright Core, creates test projects and a private composite, builds through the UI, and starts a disposable Docker Compose application. Set `ARCLINE_UI_TEST_EMAIL`, `ARCLINE_UI_TEST_PASSWORD`, `ARCLINE_PLAYWRIGHT_CORE` and `ARCLINE_CHROME_EXECUTABLE` before running `node .local-modules/micro-components/browser-check.cjs`. It leaves the test projects and composite in the local account for inspection.

## Boundaries

The current Node runtime uses `createModule({ config, dependencies, http })`. Functions can be exposed as callable ports within the same process. A module's kind describes discovery and composition scale. It does not imply a separate container. Remote bindings require explicit transport support. Contract equality and feature checks provide metadata evidence, while runtime tests verify behavior.

The approved cleanup permanently removed old local Hub uploads and their archives. Projects pinned to those versions cannot resolve them. Existing project records and completed build artifacts remain available. Recreate affected nodes using the new catalog. The retired hardcoded commerce build path no longer runs.

The old Composition Lab database columns remain in the Prisma schema to preserve
historical project data. The application no longer reads or writes them. Removing
those columns requires a separately reviewed data-retention migration.

## Verification

Run backend, ModuleHub and dashboard tests and builds. Verify a fresh Blueprint with reusable authorization and data access, composite expansion, failure diagnostics and a real local build. Record remaining limitations and any checks that could not run.
