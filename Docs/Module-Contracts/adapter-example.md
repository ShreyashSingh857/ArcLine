# Example build-time adapter

Suppose a provider returns a product with `displayName` and a consumer
expects `name`. Both contracts describe the same product identifier and
the same meaning for the name. A reviewed mapping can bridge this difference.

| Provider response | Consumer response |
| --- | --- |
| `{"id":"p1","displayName":"Desk"}` | `{"id":"p1","name":"Desk"}` |

The proposed mapping copies `id` and renames `displayName` to `name`.
Both fields are required strings. Reject missing fields, null values and
unexpected fields for this restricted example. The adapter preserves status,
authorization requirements and error responses.

Before accepting the adapter, pin both interface digests and the adapter
source digest. Test the valid example, empty strings, missing fields, nulls,
unexpected fields and upstream failures. Review the generated source and
record approval with the owning project. The build must stop if the source
contract changes or any test fails.

A field mapping cannot establish payment idempotency, add missing permissions
or guarantee message ordering. Such changes require a separately designed
integration and evidence of its behavior.
