# ModuleHub backend

Requires Node.js 24, PostgreSQL and an S3-compatible endpoint.

## Configuration

- `DATABASE_URL`: connection string for the separate ModuleHub database.
- `ARCLINE_INTERNAL_URL`: ArcLine API origin, e.g. `http://localhost:3001`. The Hub calls `/api/auth/me` to verify bearer tokens and session revocation.
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`: scoped object storage configuration. `S3_FORCE_PATH_STYLE` defaults to true.
- `PORT`: defaults to 3002.
- `DEMO_SEED_ENABLED=true`: explicitly seed metadata-only demo listings. Enable only in a test environment.

Keep secrets in local environment configuration. The bucket must remain private. Uploaded ZIPs are limited to 8 MiB, inspected without extraction, and downloaded through the authenticated API. Private listings are visible only to their owner.

## Local commands

Run `npm ci`, `npm run prisma:generate`, `npx prisma migrate deploy`, then `npm run dev`. Run `npm test` and `npm run build` for checks.

The scoped Prisma Effect override follows the same security mitigation as the main backend. Remove it once upstream pins a patched release and verify generation, migrations and tests.
