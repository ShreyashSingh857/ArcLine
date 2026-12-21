# Module contracts and catalog

See [Modules and contracts in ArcLine](current-workflow.md) for the dashboard flow and contract examples from the current implementation.

This is a research proposal for review. It defines candidate module families,
logical ports and compatibility rules for ArcLine. The catalog entries are
proposed integration profiles and have not been implemented or certified.
No runtime, database or ModuleHub behavior changes in this proposal.

## Read in this order

1. [Contract design](contract-design.md) explains types, ports, validation,
   adapters, security and versioning.
2. [Catalog](catalog.json) contains 37 module types and 120 candidate profiles.
   Each profile lists its type, provided and required ports, proposed bindings,
   configuration schema reference, capabilities and documentation link.
3. [Port registry](port-registry.json) defines 47 versioned logical ports,
   operation request and response schemas, bindings and semantic requirements.
   [Feature rules](feature-rules.json) define the proposed comparisons per port.
4. [Compatibility matrix](compatibility-matrix.md) shows candidate provider
   and consumer families for each port.
5. [Manifest schema](manifest.schema.json) and [examples](examples.json)
   illustrate the proposed descriptor and connection decisions.
   The [adapter example](adapter-example.md) shows a bounded transformation.
6. [Research references](references.md) link the specifications and source
   material used for the proposal.

## Recommended first slice

Start with a PostgreSQL provider, a NestJS API template, a web client and a JWT
verifier using the configured trusted issuer. Bind the API to the project's
Data Designer definition. Validate the selected connections and generate only
the supported Node.js and PostgreSQL combination. A catalog listing alone
does not make a module buildable.

Review the decisions in the contract design before implementation. The other
families provide a discovery backlog and are not commitments to support every
vendor or protocol.
