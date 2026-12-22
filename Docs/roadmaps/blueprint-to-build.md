# Blueprint to build roadmap

The goal is to connect modules, resolve issues, and start a build from the main Blueprint workspace. Existing projects and advanced Composition Lab tools stay accessible during the transition.

| Phase | Deliverable | Acceptance |
| --- | --- | --- |
| 1. Save port bindings in Blueprint | Store the provided and required port IDs on an edge. Suggest one clear match, expose explicit selection, and allow multiple distinct connections between the same nodes. | Old edges reopen with their topology. New binding choices survive reload. Two edges can target different required ports, while one required port accepts one provider. |
| 2. Show compatibility on Blueprint | Validate the saved revision against accessible ModuleHub manifests and project contracts. Show edge status, reasons, and missing required ports. Guard the build handoff against stale port mappings. | Direct, adapter-needed, incompatible and unbound connections are distinguishable. ArcEngine rejects a different binding from the one saved in Blueprint. |
| 3. Start builds from Blueprint | Resolve one build input from Blueprint, show blockers, and expose the build action. Keep Builds for status and export and Composition Lab for advanced work. | A fresh project can build without separately importing module profiles or saving a second document. |
| 4. Verify the complete user journey | Run Inventory and Research Archive from the simplified UI, then repeat all ten cross-domain cases. | Each fresh project builds, reopens, downloads, starts and serves the expected data. |

## Persistence and rollout

Blueprint JSON v1 gains an optional pair of edge fields `sourcePort` and `targetPort`. Existing JSON without those fields still represents a draft connection. Saving remains guarded by the project revision. There is no database migration. A new edge with a unique compatible pair can save it immediately. A legacy edge can propose a pair after opening, while its existing topology remains intact until the user accepts a binding.

For phases 1 and 2, Blueprint owns any explicit bindings and Composition Lab continues to support its existing build controls. Legacy links can still resolve in the Lab. The build validates archives and the complete plan before execution. A compatible Blueprint edge describes its two ports and is only one part of overall build readiness.

## Verification of phases 1 and 2

- Backend and dashboard suites passed, including persistence of distinct port pairs, legacy links, version pinning, and rejection of changed build mappings.
- Inventory passed the browser flow from a fresh project through Blueprint save and reopen, Composition Lab, ArcEngine, export, and running the exported app.
- Research Archive passed Blueprint save and reopen and showed which connection needs an adapter. Generating and running the adapter is part of the full workflow verification in phase 4.
