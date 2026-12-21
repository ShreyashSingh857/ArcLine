# Local migration worker

Build the trusted runner once from the repository root:

```sh
docker build -t arcline-migration-runner:local backend/build-worker-image
```

Then start PostgreSQL and apply the backend migrations. From `backend/`,
install dependencies, generate Prisma Client and build. Set the same
`DATABASE_URL` used by the API in the worker environment and run
`npm run worker`. The worker requires access to the local Docker daemon.
Run it on the host as a separate process. The API container never receives
the Docker socket or daemon credentials.

The API saves an authorized immutable model snapshot as a pending build.
The worker atomically claims it, validates the model, generates source and
uses the local runner to produce the initial Prisma migration. It saves
files to the build result. This phase creates source and SQL only. It does
not apply migrations to a user's database or run generated application code.
Review the SQL before deployment. Subsequent schema migrations and durable
distributed messaging are future work.

The runner uses a fixed command and locally built image, with networking
disabled, a read-only root filesystem, a bounded temporary filesystem,
dropped capabilities, no new privileges, a non-root UID, CPU, memory and
process limits, and a timeout. No host mounts or platform secrets are passed
to it. Docker access on the host is highly privileged. Run the worker only
on a trusted development host. Containers share the host kernel and are
not a sufficient boundary for arbitrary untrusted code.

Pending and completed records persist in PostgreSQL. A worker interrupted
while running leaves a record that is marked failed after three minutes
when a worker next polls. Request a new build to retry. Image changes require
review and a rebuild; the runner will not pull an image at execution time.
