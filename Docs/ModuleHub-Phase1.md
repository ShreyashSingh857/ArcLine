# ModuleHub phase 1

## Scope and sequence

Verify and configure MinIO first. ModuleHub phase 1 delivers an authenticated module catalog, uploads, public/private access and basic discussion threads. Phase 2 will define module contracts and compatibility validation. Demo listings contain metadata and are clearly labeled as demos.

## Boundaries

- ModuleHub runs as a separate NestJS backend under `moduleHUB/backend/` with its own PostgreSQL database on the shared instance.
- ArcLine remains the identity authority. ModuleHub validates bearer tokens through ArcLine's authenticated `GET /api/auth/me` endpoint, using a configurable internal URL. Deny access if validation fails. Never access ArcLine's database directly.
- Store uploaded archives in a private MinIO bucket using scoped credentials and the S3 SDK. Store ownership, visibility and object references in ModuleHub's database.
- All ModuleHub endpoints require authentication. Public modules are visible to authenticated users. Private modules are visible only to their owner in this phase. Default uploads to public and show the visibility choice before submission.
- The dashboard calls the Hub through a `/hub-api` proxy. No browser receives storage credentials.

## HTTP agreement

All routes below are relative to the ModuleHub `/api` prefix and require a bearer access token.

Visibility values are lowercase `public` and `private`.

| Method and path | Behavior |
|---|---|
| `GET /modules` | Return visible listings as an array of `{id, name, description, versionId, version, visibility, ownerId, isDemo}`. |
| `POST /modules` | Multipart fields `name`, `description`, `version`, `visibility` and `file` (ZIP). Return the created listing. |
| `GET /modules/:id` | Return a visible listing or 404. |
| `GET /modules/:id/source` | Authorized source download. Demo entries have no source and return 404. |
| `GET /modules/:id/threads` | Return discussions and replies for a visible module. |
| `POST /modules/:id/threads` | Accept JSON `{title, body}` and return the created thread. |
| `POST /modules/:id/threads/:threadId/replies` | Accept JSON `{body}` and return the created reply. |

Threads contain `id`, `title`, `body`, `authorId`, `createdAt` and `replies`. Replies contain `id`, `body`, `authorId` and `createdAt`. Enforce module visibility on every source and discussion operation. Limit upload size and reject unsafe archives. Contract validation and publication review are deferred.

## Ownership

- MinIO agent owns infrastructure and image verification. Do not change the application databases or UI.
- Backend agent owns `moduleHUB/backend/`. Use separate database credentials and scoped S3 access.
- Frontend agent owns ModuleHub UI components and client. Export a `ModuleHub` component accepting `token` and `onBack` props for the dashboard shell.
- Coordinator owns dashboard shell integration, demo credential controls, proxy configuration, Compose integration and final verification.

## Acceptance

- Authenticated users can browse labeled demo listings and upload a module.
- Public uploads appear to a second signed-in user. Private uploads and their source and threads return 404 to other users.
- Unauthenticated requests return 401. Uploads are size-limited and private storage is never directly public.
- Users can create threads and replies on visible modules.
- Test API authorization, storage round trips, UI loading and demo credentials. Verify the combined Compose deployment.
