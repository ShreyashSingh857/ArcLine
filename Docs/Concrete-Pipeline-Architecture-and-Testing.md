# Concrete pipeline architecture and testing

Historical reference. The Composition Lab and old local modules have been retired. See [Composable modules](roadmaps/composable-modules.md) for the current workflow.

Service ports in the diagram are internal to Docker. The local host publishes the dashboard on 14300, ArcLine on 14301, ModuleHub on 14302, PostgreSQL on 15432, and MinIO on 19000 and 19001.

## What runs where

```mermaid
flowchart TD
  U[Browser] --> D[Dashboard :3000]
  D -->|/api| A[ArcLine API :3001]
  D -->|/hub-api| H[ModuleHub API :3002]
  H -->|Verify access token| A
  A --> P[(Platform PostgreSQL / arcline)]
  H --> HP[(ModuleHub PostgreSQL / modulehub)]
  P --- PG[Shared PostgreSQL :15432 on this machine]
  HP --- PG
  H --> S[(MinIO / modulehub-modules)]
  A -->|Authorized source download| H
  A -->|Queue build snapshot| P
  W[Host build worker] -->|Claim and save build| P
  W --> M[Local model :8083/v1]
  W --> C[Docker isolated checks and migration runner]
  W --> F[Generated files in build result]
  F --> E[Export build to local folder]
  E --> G[Generated storefront :4001]
  G --> CP[(Separate commerce PostgreSQL)]
  A --> L[Structured log collector]
  H --> L
```

The two platform databases share one PostgreSQL instance. The generated
commerce application uses a separate Compose project and database volume.
The worker runs on Windows and needs Docker access and access to the model.

| Location | Contents |
| --- | --- |
| `dashboard/` | Blueprint, Data Designer, Composition Lab and Hub UI |
| `backend/src/composition/` | Contracts, port compatibility and graph validation |
| `backend/src/registry/` | Authorized Hub downloads, digest checks and concrete planning |
| `moduleHUB/backend/` | Upload validation, visibility, metadata and object storage |
| `backend/src/build-worker/` | Assembly, migration runner integration and worker |
| `backend/src/generation/` | Data model to Prisma schema and API source generation |
| `backend/src/ai/` | AI requests, encrypted credentials, isolated checks and repair loop |
| `infrastructure/` | Platform Compose, environment, storage and logging |
| `.local-modules/ecommerce-v2/` | Local source, ZIP archives, project credentials, receipt and builds |
| `builds/<build-id>/adapters/` within that folder | AI-generated adapters |
| `builds/<build-id>/modules/` within that folder | Independent uploaded module source |
| `builds/<build-id>/schema.sql` within that folder | Initial generated database schema |

## Build and runtime

```mermaid
sequenceDiagram
  participant B as Dashboard
  participant A as ArcLine API
  participant H as ModuleHub
  participant D as Platform database
  participant W as Host worker
  participant M as Local AI
  participant C as Docker checker
  B->>A: Saved blueprint, model and selected versions
  A->>H: Authorized source downloads
  A->>A: Validate contracts and queue snapshot
  A->>D: Queue snapshot
  W->>D: Claim job
  W->>W: Generate schema and assemble modules
  W->>M: Request adapter for selected mismatch
  W->>C: Build and run isolated checks
  C-->>W: Diagnostics or success
  W->>M: Repair adapter when checks fail
  Note over W,C: Up to five build attempts
  W->>D: Save build result
  A->>D: Read build result
  B->>A: Read generated files
  Note over B,C: Export and start Compose locally
```

The commerce modules implement their own HTTP routes and database queries.
The saved data model supplies the initial SQL schema. Generated CRUD source
is a separate generator capability and is not the storefront's checkout API.
The deployed app uses the generated adapter without calling AI at runtime.

## Restart the existing deployment

Run from the ArcLine repository root in PowerShell. Docker Desktop and the
local llama-server should be running. The existing `infrastructure/.env` and
`.local-modules/ecommerce-v2/deployment.env` are required. Keep their secrets private.

```powershell
Invoke-RestMethod http://127.0.0.1:8083/v1/models
docker compose -f infrastructure/compose.yaml --profile apps up -d --build
docker compose -f infrastructure/compose.yaml --profile apps ps -a
```

On an existing initialized database, apply pending platform migrations after
backing up and reviewing them. For a fresh database, start PostgreSQL and apply
the migrations before relying on the API.

```powershell
docker compose -f infrastructure/compose.yaml --profile apps run --rm --no-deps backend npx prisma migrate deploy
docker build -t arcline-migration-runner:local backend/build-worker-image
Set-Location backend
npm ci
npm run prisma:generate
npm run build
Set-Location ..
./scripts/start-local-build-worker.ps1 -Restart
```

Start the existing generated build.

```powershell
$receipt = Get-Content .local-modules/ecommerce-v2/pipeline-receipt.json | ConvertFrom-Json
$build = ".local-modules/ecommerce-v2/builds/$($receipt.buildId)"
docker compose -p arcline-commerce-v2 --env-file .local-modules/ecommerce-v2/deployment.env -f "$build/compose.yaml" up -d --build
docker compose -p arcline-commerce-v2 --env-file .local-modules/ecommerce-v2/deployment.env -f "$build/compose.yaml" ps
```

Open http://localhost:14300 for ArcLine. The generated store uses its configured host port.
The example account credentials are in
`.local-modules/ecommerce-v2/project-access.json`. Sign in and open
**Commerce pipeline**. Its Blueprint is **Commerce storefront**.

## Rebuild through the dashboard

1. Open Commerce pipeline and inspect the five nodes in Blueprint.
2. Open Data designer to inspect Product, CommerceOrder and CommerceOrderItem.
3. Open Composition Lab. The saved canvas contains the port mappings.
4. In ModuleHub build, use the selected versions. Enable the adapter on
   `catalog:catalog → storefront:catalog`.
5. Use base URL `http://127.0.0.1:8083/v1`, model
   `gemma-4-E4B-it-Q4_K_M.gguf` and key `local` for this local llama-server.
   Choose **Build from ModuleHub** and wait for completion. Record the build ID.
6. Download build files. Export the JSON into a new directory and start its
   Compose application using the commands below. Replace the JSON path with
   the actual downloaded file path.

```powershell
node scripts/export-build-files.mjs "$HOME/Downloads/arcline-build-<build-id>.json" ".local-modules/manual-build-1"
$env:APP_HOST_PORT = '4002'
docker compose -p arcline-commerce-manual --env-file .local-modules/ecommerce-v2/deployment.env -f .local-modules/manual-build-1/compose.yaml up -d --build
Remove-Item Env:APP_HOST_PORT
```

The existing deployment uses port 4001. The example uses port 4002 for the
manual deployment.
Use a different Compose project name for each independent database.

For the example account and project, you can also export by build ID.

```powershell
$env:ARCLINE_RESUME_BUILD = '<build-id>'
node scripts/seed-commerce-pipeline.mjs
Remove-Item Env:ARCLINE_RESUME_BUILD
```

The export command uses the example account and project receipt. It updates the
receipt to the exported build. The worker may take several minutes for AI calls
and Docker checks. The API key is encrypted in the queued snapshot and removed
after completion or failure.

## Recreate the example automatically

```powershell
node scripts/seed-commerce-pipeline.mjs
```

This uploads or reuses the local module ZIPs, replaces the example canvas and
composition, and builds with the local model. It uses the saved model if one
already exists. Start the exported build using the deployment command above.
The source and archives must already exist in the gitignored folder.

For a fresh local setup, copy `infrastructure/.env.example` to
`infrastructure/.env` and set unique URL-safe passwords and tokens. Set
`ARCLINE_AI_ENCRYPTION_KEY` to a base64-encoded 32-byte random value in that file.
The worker script and API must share it. Use a random URL-safe hex password
for `APP_DB_PASSWORD` and set `APP_HOST_PORT=4001` in
`.local-modules/ecommerce-v2/deployment.env` if that file is missing.
The local MinIO image configured in Compose must already exist on the host.

Generate a key for a fresh environment with
`node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"`.
Store it privately in the environment file. Keep the same key across restarts.

## Verify

```powershell
$env:COMMERCE_URL = 'http://127.0.0.1:4001'
node scripts/smoke-ecommerce.mjs
node scripts/smoke-ai-repair.mjs
docker compose -f infrastructure/compose.yaml --profile apps ps
```

The commerce smoke test places a simulated order and changes stock. The AI
repair smoke test deliberately starts with a broken adapter and calls the model.
The checkout collects no payment details and moves no money. Review generated
code and migrations before any production use. Initial migrations only are
supported, and the adapter path currently supports in-process shape changes
within the same contract, version and binding.
