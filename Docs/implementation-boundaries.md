# Initial implementation boundaries

## Dependency direction

Dashboard and blueprint editor call the ArcLine HTTP API. The editor receives module metadata through an API client. ArcLine calls ModuleHub through its HTTP API when module data is needed. ArcEngine will consume versioned build inputs through a service boundary. Neither API imports frontend code or infrastructure configuration. Docker depends on service build contexts; service code receives connection settings through environment variables.

## Initial HTTP agreement

Use JSON under `/api`. ArcLine owns `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, and CRUD at `/api/projects`. Return project and blueprint identifiers and revision numbers. Persist blueprint nodes, edges and configuration in a versioned JSON document. Define and document response DTOs in the API OpenAPI description.

Use short-lived bearer access tokens and an HttpOnly refresh cookie. Protect refresh and logout with same-origin/CSRF checks, secure cookies in production and server-side session invalidation. Dashboard keeps access tokens in memory and requests a refresh on reload. Coordinate exact DTO changes through this document before implementing both sides.

ModuleHub owns its module metadata and source storage. A read-only catalog client may use a local test fixture during development while ModuleHub is unavailable. Mark fixtures as development-only. Do not call a frontend component from backend code or write to another service's database.

## Work ownership

- Dashboard and blueprint editor own `dashboard/`.
- Main API and authentication own `backend/`.
- Infrastructure owns `infrastructure/` and Compose configuration.
- The coordinator owns shared documentation and interface decisions. Request changes to the agreement before changing a boundary.

## First-slice DTO agreement

- Project responses contain `id`, `name`, `description`, `updatedAt` and `revision`. Create accepts name and optional description. Project endpoints require an access token and filter by authorization.
- Blueprint document contains `nodes` and `edges`. Nodes contain `id`, `moduleVersionId`, `position: {x,y}` and `config`. Edges contain `id`, `source` and `target`. Use `GET /api/projects/:id/blueprint` and `PUT /api/projects/:id/blueprint` with `{revision, nodes, edges}`; return the saved revision and document. Reject stale revisions with 409.
- Login and refresh return `{accessToken, user: {id, email}}`. Registration accepts email and password. Refresh and logout use the protected cookie flow above.
- Frontend uses HTTP client interfaces and test doubles while APIs are being implemented. Editor UI state is local until saved. No API imports from dashboard or editor code.
- Team authorization is a separate service interface within the main backend. Personal projects can be delivered first; team endpoints require coordinated schema and permission review.
- ModuleHub catalog agreement uses `GET /api/modules` with bearer authorization and returns an array of `{id, name, versionId, version}`. The dashboard uses `NEXT_PUBLIC_MODULEHUB_URL` for the service URL. ModuleHub must validate the token and enforce visibility and ownership. The opt-in development catalog fixture is disabled in production.

## Verification

Test API DTOs against the dashboard client, authorization across users, blueprint round trips and the Compose configuration. Build execution, ModuleHub implementation and AI integration are subsequent work. Queue and image decisions require review.
