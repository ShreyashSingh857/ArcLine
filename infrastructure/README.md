# Local infrastructure

Copy `.env.example` to `.env` and replace every sample password with a unique local secret. Keep `.env` out of Git.

From this directory, run `docker compose config --quiet`, then `docker compose up -d postgres`. PostgreSQL creates separate ArcLine and ModuleHub databases and login roles on first initialization. The roles own their respective databases for local migrations. The database port binds to loopback. Use the appropriate application role in each service's connection URL.

## Local MinIO storage

The local profile uses the already installed third-party alpine/minio image by digest
`sha256:cf23643a6cf9ce159c57643ceb88279e431262282428c9e0bf3a7ef1a97e84b4`.
Its OCI source label points to alpine-docker/minio, not the official MinIO project.
This is approved for local testing only. The upstream community repository is archived
and receives no ongoing security fixes. Do not use this image for production.

The storage profile requires the image to be present locally and never pulls it.
Verify it with `docker image inspect alpine/minio@sha256:cf23643a6cf9ce159c57643ceb88279e431262282428c9e0bf3a7ef1a97e84b4`.
The image runs as UID 100 / GID 101; a one-shot volume initializer sets the
volume root ownership. An alternate MINIO_IMAGE must be reviewed and compatible
with this UID/GID. Existing volume contents are not recursively changed.

Set unique local secrets for MINIO_ROOT_PASSWORD, MODULEHUB_S3_SECRET and
ARCLINE_S3_SECRET in .env. Run `docker compose --profile storage up -d --build minio`,
then `docker compose --profile storage run --rm --build minio-init`.
The bootstrap creates private modulehub-modules and arcline-artifacts buckets and
separate scoped users modulehub-app and arcline-artifacts-app. Re-running it
updates those users' passwords to the configured values. Root credentials are
only for bootstrap and must not be used by application services.

ModuleHub settings use S3_ENDPOINT=http://minio:9000, S3_REGION=us-east-1,
S3_BUCKET=modulehub-modules, S3_ACCESS_KEY=modulehub-app and
S3_SECRET_KEY from MODULEHUB_S3_SECRET. Use path-style addressing with the AWS
S3 SDK. The artifact user is scoped to arcline-artifacts.

The bootstrap client is built from official minio/mc source at commit
`7394ce0dd2a80935aded936b09fa12cbb3cb8096` (release
`RELEASE.2025-08-13T08-35-41Z`). The Docker build verifies the commit.
See https://github.com/minio/mc and https://github.com/minio/minio for upstream
source and licensing. The client is also unmaintained upstream; review storage
technology before production deployment.
Services should emit JSON logs to stdout with request and build IDs and redact secrets. Docker log rotation is configured here. A centralized collector is still required when application containers are integrated. Prometheus and Grafana are deferred.

## Application containers

### Local log collection

Set LOG_COLLECTOR_TOKEN in infrastructure/.env to a unique random value of at
least 32 characters before starting the apps profile. The internal collector
accepts authenticated structured request events from the two backends. It has
no published port or Docker socket access. Request logs contain route templates,
status, duration and request IDs. Headers, query strings, bodies and concrete
resource identifiers are excluded. The collector validates the event fields.

View collected events with
`docker compose -f infrastructure/compose.yaml --profile apps logs -f log-collector`
from the repository root. Docker rotates collector logs at 10 MB with three
files. This is local, best-effort collection. Each backend also logs to stdout
if the collector is unavailable. Events may be dropped on overload or timeout.
The collector does not aggregate PostgreSQL, MinIO, dashboard or framework
startup logs. Production collection, storage, access controls and retention
require a separate deployment design.

Run collector tests with
`node --test infrastructure/log-collector/collector.test.mjs`.

### Health checks

The ArcLine backend on host port 14301 and ModuleHub on host port 14302 expose
`/api/health/live` and `/api/health/ready`. Liveness checks the process.
Readiness checks PostgreSQL and, for ModuleHub, its storage bucket.
Readiness returns 503 when a dependency fails or the probe times out.
The routes return only status and require no credentials. Compose uses readiness
for the two backend health checks. Business endpoints remain authenticated.

From the repository root, configure infrastructure/.env using .env.example.
Set unique URL-safe local secrets, then run:

```powershell
docker compose -f infrastructure/compose.yaml --profile apps up -d --build
docker compose -f infrastructure/compose.yaml --profile apps ps -a
```

Open http://localhost:14300 and select ModuleHub after signing in.

Published loopback ports are 14300 for the dashboard, 14301 for the ArcLine API,
14302 for ModuleHub, 15432 for PostgreSQL by default, 19000 for MinIO S3,
and 19001 for the MinIO console. Set POSTGRES_HOST_PORT in .env to change the
PostgreSQL host port. Container-to-container connections use their internal ports.
Compose applies ModuleHub migrations automatically. Apply main backend migrations
with docker compose -f infrastructure/compose.yaml --profile apps run --rm backend npx prisma migrate deploy
when required, before starting the application against an existing database.

Set ENABLE_DEMO_CREDENTIALS=true to include the credential-fill buttons in the
dashboard build and DEMO_SEED_ENABLED=true for labeled example listings.
These options are for local testing only. Rebuild the dashboard after changing
the credential flag. Register the demo account once before signing in.

The dashboard proxies /api to ArcLine and /hub-api to ModuleHub. ModuleHub
validates ArcLine access tokens and stores private archives through scoped S3
credentials. Use a maintained storage service such as AWS S3 for production.
The containers are for local development; production needs TLS, secret
management and a deployment review.

Initialization scripts only run on new PostgreSQL volumes. Back up and review
migrations before changing an existing installation. Do not delete volumes to
apply changes.

## Verification

Run `node scripts/smoke-modulehub.mjs` against an isolated deployment, setting
ARCLINE_TEST_URL if needed. The script creates accounts and uploads public and
private test modules. It checks authorization, source downloads and discussions.
