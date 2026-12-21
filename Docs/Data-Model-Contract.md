# Data model contract v1

## Document
The project stores an independent versioned JSONB document with an optimistic revision.
Missing models start empty. Stable IDs survive renames. The definition is
database-independent. The initial generator targets Node.js, Prisma and PostgreSQL.

```json
{
  "schemaVersion": 1,
  "entities": [{
    "id": "product", "name": "Product",
    "fields": [
      {"id": "id", "name": "id", "type": "uuid", "required": true, "unique": true}
    ],
    "operations": ["list", "read", "create", "update", "delete"],
    "authEnabled": true,
    "access": {"list": "deny", "read": "authenticated", "create": "deny", "update": "deny", "delete": "deny"}
  }],
  "relationships": []
}
```

Field types are string, integer, decimal, boolean, datetime and uuid. Fields
require explicit required and unique booleans. Names are safe identifiers;
normalized names must be unique within their scope. IDs are stable strings.
Relationships contain id, sourceEntityId, sourceFieldId, targetEntityId,
targetFieldId and onDelete (restrict, cascade or setNull). Targets must be unique,
types must match, and setNull requires a nullable source.

Operations default to list, read, create, update and delete. Set authEnabled
false explicitly to disable JWT. Each operation has an access policy of deny,
authenticated or public. Missing policies default to deny. Authenticated
requires JWT enabled. Public is an explicit opt-in and permits anonymous
requests. JWTs are verified against the configured external issuer and audience.
Authentication alone does
not establish record ownership. Unsupported ownership policies require future design.

## API
GET /api/projects/:id/data-model returns schemaVersion, revision, entities and
relationships. PUT accepts the same shape and returns the incremented revision.
Invalid input returns 400, inaccessible projects 404 and stale revisions 409.
Blueprint and data-model revisions are independent. Unknown stored versions
are rejected rather than overwritten. Limits are 100 entities, 200 fields per
entity and 1000 relationships, in addition to HTTP body limits.

## Generation
The generator consumes validated definitions, rejects unsupported features
and enforces access policy. SQL and TypeScript naming conversions must detect
collisions. Generated code and migrations require validation before release.

The authenticated generation preview returns source for the saved revision.
The local build endpoint captures an immutable model snapshot and queues it
for the local Docker worker. Build status and generated files are visible only
to the project owner. The first migration is generated from an empty schema.
Subsequent changes require migration review before use with existing data.

## Enumerated fields

Select enum in Fields and enter comma-separated choices such as BOOKS, ART.
The field stores a values array of 1–100 identifiers, each starting with a
letter and containing up to 63 ASCII letters, digits or underscores. Duplicate
choices ignoring case are rejected. CRUD requests must use the exact spelling.
Required rejects null and requires a value on creation. Optional allows null.
Each field generates its own native PostgreSQL enum through Prisma. Enum
fields cannot serve as relationship keys. Changes to deployed schemas still
require migration review.
