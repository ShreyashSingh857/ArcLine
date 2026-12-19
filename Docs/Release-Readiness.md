# Alpha release readiness

## Continuous integration

GitHub Actions runs `.github/workflows/ci.yml` on pull requests targeting
`develop` or `main`, pushes to those branches, and manual dispatch.
It tests and builds each application with Node 24 and locked dependencies,
audits production dependencies, tests the log collector, validates Compose
and builds application images. A separate PostgreSQL job initializes scoped
databases, deploys both migrations and verifies an ArcLine backup and restore.

The hosted workflow does not start the full MinIO stack. The pinned
third-party MinIO image is approved for local testing only. Run the isolated
Compose smoke test locally when changing storage or preparing a release.
Production deployment requires a maintained storage choice and security review.

## Release checks

For the current alpha candidate, local verification passed 40 tests, application
builds, dashboard typecheck, fresh PostgreSQL migrations, backup and restore,
isolated Compose startup, ModuleHub API smoke tests, and browser demo sign-in
and catalog navigation. Test containers and their disposable volumes were removed.

Production dependency audits reported zero findings at review time. Each backend's
full audit reported 21 moderate development dependency findings. Review these
before production and avoid forced major-version updates without verification.

Run the GitHub Actions workflow on the release PR and confirm it passes.
Configure required checks in GitHub branch protection if desired. Review the
release scope and local-only MinIO limitation before approving the merge into
`main`. Tag the approved release commit after the merge.
