# Candidate compatibility matrix

This matrix summarizes the proposed catalog. A type appearing on both sides
does not establish a connection. Match the specific port, binding, version,
features and interface evidence. Empty consumer lists mean no candidate in
this catalog currently requires that port.

| Port | Provider families | Consumer families |
| --- | --- | --- |
| `sql.postgres` | Relational database, Time series database | HTTP backend, RPC backend, Vector database, GraphQL backend, Data pipeline, Content management |
| `sql.mysql` | Relational database | HTTP backend |
| `data.document` | Document database | HTTP backend |
| `data.graph` | Graph database | None proposed |
| `data.timeseries` | Time series database | None proposed |
| `search.query` | Search engine | None proposed |
| `cache.kv` | Cache | Queue and job broker, HTTP backend |
| `object.s3` | Object storage | HTTP backend, Data pipeline |
| `files.access` | File storage | None proposed |
| `queue.amqp` | Queue and job broker | Background worker |
| `queue.jobs` | Queue and job broker | Background worker, Scheduler |
| `stream.kafka` | Event stream | None proposed |
| `pubsub.mqtt` | Pub/sub broker | None proposed |
| `http.openapi` | HTTP backend | Web frontend, Gateway and ingress, Workflow engine, External integration, Content management, Mobile frontend |
| `rpc.grpc` | RPC backend | None proposed |
| `ui.web` | Web frontend | None proposed |
| `identity.oidc` | Identity and authentication | Web frontend, Identity and authentication, Mobile frontend |
| `identity.jwt` | Identity and authentication | HTTP backend, RPC backend, GraphQL backend |
| `policy.check` | Authorization | HTTP backend |
| `http.ingress` | Gateway and ingress | None proposed |
| `jobs.execute` | Background worker | Workflow engine |
| `schedule.trigger` | Scheduler | None proposed |
| `workflow.run` | Workflow engine | Scheduler |
| `notify.email` | Notification service | None proposed |
| `notify.sms` | Notification service | None proposed |
| `notify.push` | Notification service | None proposed |
| `payments.checkout` | Payment service | None proposed |
| `payments.events` | Payment service | None proposed |
| `media.process` | Media and file processing | None proposed |
| `analytics.query` | Analytics service | None proposed |
| `ai.inference` | AI service | None proposed |
| `ai.embedding` | AI service | None proposed |
| `telemetry.logs` | Observability | None proposed |
| `telemetry.metrics` | Observability | None proposed |
| `telemetry.traces` | Observability | None proposed |
| `secrets.read` | Secret manager | None proposed |
| `flags.evaluate` | Feature flags | None proposed |
| `runtime.oci` | Container runtime | Scheduler, Workflow engine, Deployment target |
| `delivery.deploy` | Deployment target | None proposed |
| `sql.sqlite` | Relational database | None proposed |
| `vector.search` | Vector database | None proposed |
| `graphql.api` | GraphQL backend | Web frontend, External integration |
| `external.action` | External integration | None proposed |
| `rules.evaluate` | Business rules | None proposed |
| `data.pipeline` | Data pipeline | None proposed |
| `content.read` | Content management | None proposed |
| `ui.mobile` | Mobile frontend | None proposed |

## Important exclusions

- A PostgreSQL client cannot connect to MySQL or SQLite through a shared relational label.
- A Redis key-value client does not automatically implement BullMQ job semantics.
- A Kafka consumer cannot consume an AMQP queue without an explicitly designed bridge.
- An S3-compatible endpoint needs operation, signing, addressing and policy checks.
- A service that returns JSON is insufficient for a specific HTTP operation contract.
