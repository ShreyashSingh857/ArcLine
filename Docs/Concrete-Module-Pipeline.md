# Concrete module pipeline

Historical reference. See [Composable modules](roadmaps/composable-modules.md) for the current Blueprint workflow.

## Local commerce example

The example uses five independently uploaded Node modules. Each ZIP contains a root
`arc-module.json` and a `src/index.mjs` entrypoint exporting `createModule`.
The local source directories are under `.local-modules/ecommerce-v2/`.

| Module | Responsibility | Required ports |
| --- | --- | --- |
| Commerce PostgreSQL | Apply the generated initial schema and provide a PostgreSQL pool | None |
| Commerce catalog | Seed and list products | Database |
| Commerce simulated payments | Simulate payment authorization | None |
| Commerce orders | Reserve stock, authorize checkout and record idempotent orders | Database, payments |
| Commerce storefront | Serve the storefront and HTTP routes | Catalog, orders |

The catalog provides a port whose `list()` returns `{ rows }`. The storefront
expects `list()` to return the array. The selected AI adapter wraps the port
method and converts its result. The generated adapter belongs to the build.

## Build flow

1. Upload a ZIP in ModuleHub. The Hub checks the manifest, entrypoint and archive limits.
2. In Composition Lab, select and import Hub metadata, create a blueprint and connect ports.
3. Save the data model and composition. Select the corresponding Hub uploads in the build panel.
4. Enable AI adaptation for the intended connection and provide an allowed API base URL, model and key.
5. The API checks ownership and Hub visibility, verifies archive digests and validates the graph.
6. The worker generates the schema, adapter and application files. Isolated Docker checks
   verify syntax, adapter exports and optional consumer contract checks.
7. Failed checks can trigger up to four AI repairs, for at most five build attempts.
8. Download the build files as JSON and write them to their listed paths, or use
   the seed script to export them automatically. Start the generated Compose application.

The example is saved as **Commerce pipeline** with the **Commerce storefront**
Blueprint. Open its Composition Lab to inspect the mapped ports and build controls.

Modules export `createModule({ config, dependencies, http })` and return
`{ ports, close? }`. Required ports are provided under their declared IDs.
Consumers can add `src/contract-check.mjs` exporting
`checkAdapter({ adapt, sourcePort, targetPort })` to run behavioral checks
against test doubles inside the isolated checker. AI adapters export
`async adapt(providerPort, context)` and return the consumer port.
Modules can include `src/adapter-guide.md` to describe method signatures and
example input and output for the adapter generator.

## Local setup

Set a base64-encoded 32-byte `ARCLINE_AI_ENCRYPTION_KEY` in
`infrastructure/.env`. The API and worker must use the same key. Allowed
AI base URLs can be configured with `ARCLINE_AI_ALLOWED_URLS`. The default
includes the local llama-server endpoint at `http://127.0.0.1:8083/v1`.
The worker runs on the host to access that endpoint and Docker.

```powershell
docker compose -f infrastructure/compose.yaml --profile apps up -d --build
Set-Location backend
npm ci
npm run prisma:generate
npm run build
Set-Location ..
./scripts/start-local-build-worker.ps1 -Restart
node scripts/seed-commerce-pipeline.mjs
```

The seed script creates a local test account and project, uploads the modules
through the authenticated Hub API and saves the model and composition through
the platform API. Re-running it replaces the example canvas and composition.
It exports the completed build under
`.local-modules/ecommerce-v2/builds/<build-id>`. The local receipt contains
the project and build IDs. Set `ARCLINE_RESUME_BUILD` to resume exporting
an existing build for that project.

For the existing local deployment, open **http://127.0.0.1:4001**.
The deployment uses Compose project `arcline-commerce-v2` and a separate
PostgreSQL volume. Its environment file is
`.local-modules/ecommerce-v2/deployment.env`.

```powershell
$receipt = Get-Content .local-modules/ecommerce-v2/pipeline-receipt.json | ConvertFrom-Json
$build = ".local-modules/ecommerce-v2/builds/$($receipt.buildId)"
docker compose -p arcline-commerce-v2 --env-file .local-modules/ecommerce-v2/deployment.env -f "$build/compose.yaml" up -d --build
$env:COMMERCE_URL = 'http://127.0.0.1:4001'
node scripts/smoke-ecommerce.mjs
node scripts/smoke-ai-repair.mjs
```

Source archives and credentials are kept under the gitignored
`.local-modules` directory. Back up module source separately. Losing Docker
volumes alone does not remove these files.

## Limits

The first implementation supports Node modules, text files and in-process
shape adapters within the same contract, version and binding. Driver-based
connections and arbitrary protocol conversion are not supported by this path.
The generated PostgreSQL setup is for local development. Schema generation
creates an initial migration only. Payment authorization is simulated and
collects no card details. Real payments, production identity, deployment
hardening and reviewed schema migrations remain future work.

The checker isolates execution and disables install scripts. Passing tests
cannot establish correctness or safety of arbitrary uploaded or AI-generated
code. Review generated code before deploying outside local development.
