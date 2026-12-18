# Dependency maintenance

## Prisma and Effect

Prisma 7.10.1 pins Effect 3.20.0 through `@prisma/config`. The backend uses a scoped npm override to Effect 3.22.1 to address [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw). The override crosses Prisma's exact pin, so verify client generation, migrations and application tests after dependency changes.

Remove the override when an upstream Prisma release pins a patched Effect version. Reinstall, inspect the resolved tree, run generation, build, tests and a database smoke test, then re-audit.

The production audit reported zero findings after the override. The full audit reported 21 moderate entries in development tooling, including Jest and Nest CLI transitive dependencies. Review these when updating the test and CLI toolchain.
