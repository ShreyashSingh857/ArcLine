# Concrete module uploads

Upload a ZIP using ModuleHub. The root must contain `arc-module.json` and the
entrypoint under `src/`. The upload form version must match the manifest version.
The ZIP may contain additional source files. Archives are decoded in memory with
path, compression, size and CRC checks. ModuleHub stores the original ZIP and
its SHA-256 digest alongside the parsed manifest.

```json
{
  "schemaVersion": 1,
  "id": "commerce.catalog",
  "name": "Commerce catalog",
  "version": "1.0.0",
  "runtime": "node",
  "type": "service",
  "dataAccess": "pg",
  "entrypoint": "src/index.mjs",
  "provides": [{"id":"catalog","contractId":"commerce.catalog","version":"1.0.0","binding":"http","features":{}}],
  "requires": [{"id":"database","contractId":"sql.postgres","version":"1.0.0","binding":"postgres-wire","features":{"dialect":"postgresql"}}]
}
```

`dataAccess` is optional. Ports use the same identifiers, version, binding and
feature values as ArcLine composition definitions. Upload validates the archive
and manifest structure. ArcLine validates contract compatibility against the
project's contract definitions during composition. A successful upload does not
establish runtime compatibility or trust in the uploaded code.

Authenticated users can read public modules and their own private modules.
`GET /api/modules/:id` returns the manifest and digest. The source endpoint
`GET /api/modules/:id/source` streams the ZIP under the same access policy.
Older demo entries without a manifest cannot be used as concrete modules.
