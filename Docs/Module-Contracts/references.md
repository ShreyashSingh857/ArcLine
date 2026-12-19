# Research references

The catalog links individual product documentation. Those links identify
candidate technologies and do not certify interoperability.

| Source | Use in the proposal |
| --- | --- |
| [Backstage catalog descriptors](https://backstage.io/docs/features/software-catalog/descriptor-format/) | Separate components, resources, APIs and dependencies |
| [JSON Schema 2020-12](https://json-schema.org/specification) | Configuration and operation shape validation |
| [OpenAPI](https://spec.openapis.org/oas/v3.1.2.html) | HTTP operations, schemas and security descriptions |
| [AsyncAPI 3](https://www.asyncapi.com/docs/reference/specification/v3.0.0) | Message operations, channels and protocol bindings |
| [CloudEvents](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md) | Event context and envelope fields |
| [Protocol Buffers](https://protobuf.dev/programming-guides/proto3/) and [gRPC](https://grpc.io/docs/what-is-grpc/core-concepts/) | RPC messages and method cardinality |
| [PostgreSQL protocol](https://www.postgresql.org/docs/current/protocol.html) | Wire protocol and connection behavior |
| [Amazon S3 API](https://docs.aws.amazon.com/AmazonS3/latest/API/Welcome.html) | Object operations and request signing context |
| [RabbitMQ confirms](https://www.rabbitmq.com/docs/confirms) | Acknowledgments and delivery behavior |
| [OpenID Connect](https://openid.net/specs/openid-connect-core-1_0-errata2.html) and [discovery](https://openid.net/specs/openid-connect-discovery-1_0-errata2.html) | Identity flows and issuer metadata |
| [JWT access token profile](https://www.rfc-editor.org/rfc/rfc9068) | Access token validation considerations |
| [Semantic Versioning](https://semver.org/) | Versioning conventions and their limits |
| [OpenTelemetry signals](https://opentelemetry.io/docs/concepts/signals/) | Separate logs, metrics and traces |
| [OpenFeature](https://openfeature.dev/docs/) | Feature evaluation interfaces |
| [GraphQL specification](https://spec.graphql.org/September2025/) | Typed queries, mutations and subscriptions |
| [Qdrant documentation](https://qdrant.tech/documentation/) | Vector search and filtering |
| [Drools](https://docs.drools.org/) and [DMN](https://www.omg.org/spec/DMN/) | Business rule and decision models |
| [Airbyte connectors](https://docs.airbyte.com/integrations) and [dbt](https://docs.getdbt.com/) | Data synchronization and transformation |
| [OWASP SSRF guidance](https://api-security.owasp.org/editions/2023/en/0xa7-server-side-request-forgery/) | Restrict connector destinations |
| [SLSA artifact verification](https://slsa.dev/spec/v1.2/verifying-artifacts) | Verify artifact provenance against expectations |
| [Ajv security](https://github.com/ajv-validator/ajv/blob/master/docs/security.md) | Bound untrusted schema processing |

Standards cover different layers. None supplies a universal compatibility
algorithm for arbitrary module behavior. ArcLine must define and test its own
supported profiles.
