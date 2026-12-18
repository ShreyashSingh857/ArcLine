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

Set a unique `JWT_SECRET` of at least 32 characters in `.env`. Use URL-safe random database passwords for the Compose connection URL. Then run `docker compose --profile apps build` and `docker compose up -d postgres`. Apply committed migrations with `docker compose --profile apps run --rm backend npx prisma migrate deploy`, then start the application using `docker compose --profile apps up -d`. Open http://localhost:3000.

The dashboard proxies `/api` to the backend over the Compose network. Its rewrite target is set at image build time. The backend uses the ArcLine database role and accepts the dashboard origin. These containers are for local development; production needs TLS, secret management, hardened images and an appropriate deployment review.

The initialization script does not rerun on existing volumes. Back up data and review migrations before changing an existing installation. Do not delete volumes to apply changes.
