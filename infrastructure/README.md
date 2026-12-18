# Local infrastructure

Copy `.env.example` to `.env` and replace every sample password with a unique local secret. Keep `.env` out of Git.

From this directory, run `docker compose config --quiet`, then `docker compose up -d postgres`. PostgreSQL creates separate ArcLine and ModuleHub databases and login roles on first initialization. The roles own their respective databases for local migrations. The database port binds to loopback. Use the appropriate application role in each service's connection URL.

MinIO is opt-in while its image is reviewed. Set `MINIO_IMAGE` to a verified, pinned image reference and `MINIO_ROOT_PASSWORD` to a unique secret. Then run `docker compose --profile storage up -d minio`. Inspect locally available images with `docker image ls` and verify their origin, digest and maintenance status before selecting one. The storage profile has no trusted default image.

Create separate private buckets for module sources and project build artifacts using an authorized S3 client. Provision distinct scoped service credentials for each backend. The root credentials are for local provisioning only. Configure the AWS S3 SDK with the local endpoint, region and path-style addressing if required.

Services should emit JSON logs to stdout with request and build IDs and redact secrets. Docker log rotation is configured here. A centralized collector is still required when application containers are integrated. Prometheus and Grafana are deferred.

The initialization script does not rerun on existing volumes. Back up data and review migrations before changing an existing installation. Do not delete volumes to apply changes.
