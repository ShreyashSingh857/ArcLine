# Ecommerce reference application

Historical reference. The hardcoded commerce build path has been retired. See [Composable modules](roadmaps/composable-modules.md).

The reference uses a saved ArcLine Composition Lab profile with PostgreSQL,
catalog, orders and storefront nodes. The concrete build endpoint validates
the saved graph and definitions. The local worker verifies SHA-256 hashes and
exports the reviewed bundle. Docker runs the exported source with its own
PostgreSQL volume.

## Local source and output

The reusable source lives in `.local-modules/ecommerce/`. Build exports are
under `.local-modules/ecommerce/builds/<build-id>/`. The entire `.local-modules`
directory is ignored by Git. Preserve a separate backup of the source and
its lockfile, manifest and assets. A fresh clone needs the exact pinned source
restored at that path before a concrete build can succeed. Back up local
environment files separately and keep their credentials private.

The reference uses one reviewed bundle and a fixed graph. Changes to source
require review and an update to `backend/src/build-worker/ecommerce-file-hashes.ts`.
The worker rejects changed or missing files. General module installation,
arbitrary graph assembly, version resolution and runtime adapters remain future
work. The source includes a guest checkout with simulated confirmation, without
payment processing or customer accounts. Production use needs authentication,
order ownership, payment integration, privacy controls and deployment review.

## Build in ArcLine

1. Start the ArcLine stack and apply pending backend migrations as described in
   `infrastructure/README.md`.
2. Run the local build worker against the same platform PostgreSQL database.
   Set `DATABASE_URL` in the worker environment and run `npm run build` followed
   by `npm run worker` from `backend/`. The worker needs the repository on disk.
3. Open a project, select Composition Lab, and choose **Load ecommerce template**.
   This replaces the current draft after confirmation. Save composition, validate
   the blueprint, and choose **Build ecommerce app**.
4. Download the completed build files as JSON or run
   `node scripts/build-ecommerce-reference.mjs` to create a reference project
   and export its files to the local build directory. The script creates a
   local account by default and saves its credentials in a `project-<id>.json`
   file under `.local-modules/ecommerce/`. Set `ARCLINE_EMAIL` and
   `ARCLINE_PASSWORD` to use an existing account. Set `ARCLINE_API_URL` and
   `ARCLINE_ORIGIN` if the local API and dashboard use different addresses.

## Run an export

Set a unique URL-safe `COMMERCE_DB_PASSWORD` in an environment file outside the
build directory. From the repository root, substitute the exported build ID and
environment file path in these PowerShell commands.

```powershell
$build = '.local-modules/ecommerce/builds/<build-id>'
$envFile = '.local-modules/ecommerce/commerce-reference.env'
docker compose -p arcline-commerce-reference --env-file $envFile -f "$build/compose.yaml" up -d --build
docker compose -p arcline-commerce-reference --env-file $envFile -f "$build/compose.yaml" ps
```

Open [the storefront](http://localhost:4000). Stop it with the same command
using `down` in place of `up -d --build`. The database volume remains intact.
The initialized database retains its original password across restarts.

For a disposable deployment, `node scripts/smoke-ecommerce.mjs` checks catalog,
checkout, stock, idempotency and invalid requests. It creates an order and
consumes stock. Set `COMMERCE_URL` to test another local address.

## Verification and gaps

The reference was built through the ArcLine API and worker, deployed in Docker,
and tested with PostgreSQL. A browser also verified shopping and checkout.
The current build worker runs on the host and depends on local source files.
Build artifacts are returned as file contents. Durable artifact storage,
generalized assembly and production deployment remain open.
