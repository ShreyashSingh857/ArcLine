# Profile and workspace screens

The dashboard opens Data Designer on the schema overview. Select a table in
the map or entity list to edit its fields. Use Relationships to connect
matching fields to a unique target, and Access to configure generated API
operations. Save the model before previewing or building. The Blueprint
editor remains available in the workspace tab.

The project home supports searching, creating, editing and deleting projects.
Open Profile from the top bar to change the display name, bio and picture.
The account email is read-only. The demo credential button remains available
when the existing local testing flag is enabled.

## Profile API and storage

All profile routes require an ArcLine access token. The API reads and writes
the current user's profile and avatar.

* `GET /api/profile` returns profile details and the avatar update timestamp.
* `PATCH /api/profile` accepts a display name of up to 80 characters and a bio
  of up to 300 characters.
* `PUT /api/profile/avatar` accepts a multipart `avatar` file.
* `GET /api/profile/avatar` returns the current user's WebP picture.
* `DELETE /api/profile/avatar` removes the picture.

The server accepts still JPEG, PNG and WebP files up to 2 MB and 16 megapixels.
It strips metadata and crops images to 256 × 256 WebP. The normalized image
is stored in a separate PostgreSQL table, keeping profile queries small and
making the picture part of database backups. Review object storage if avatar
volume or delivery requirements grow.

## Apply the migration locally

Back up an existing database before applying migrations. From the repository
root, with the local infrastructure configured and PostgreSQL running, run

```powershell
docker compose -f infrastructure/compose.yaml --profile apps build backend dashboard
docker compose -f infrastructure/compose.yaml --profile apps run --rm backend npx prisma migrate deploy
docker compose -f infrastructure/compose.yaml --profile apps up -d
```

Open http://localhost:14300 after the services become healthy.
