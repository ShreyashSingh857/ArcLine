# Cross-domain composition regression

The milestone is a fresh ArcLine project that can select published modules, resolve its ports, build, export and serve an application. The regression expands that path across ten small applications to test whether modules can be reused outside the domain they originated in.

| Task | Completion evidence |
| --- | --- |
| Align fresh-project contracts with executable packages | A PostgreSQL pool package imports into a fresh project without overriding the built-in wire example. |
| Make connection suggestions explainable | Unique direct matches take precedence. Mismatched versions and bindings remain unresolved. A shape mismatch on the same interface can be considered for an explicit adapter. |
| Define local domain fixtures | Each app has distinct data and behavior. Multiple apps use the same published database, memory or UI modules. |
| Exercise the normal services | Use authenticated ModuleHub ZIP upload, save a real project, data model and canvas, then run the ordinary ArcEngine build and export. |
| Verify application startup and responses | Start each exported Compose project in isolation. Check its HTML and API payload, including correct records and storage behavior. |
| Exercise rejection and recovery | Verify that a bad port mapping fails validation and that a user can recover an existing build after refreshing. |
| Exercise local AI | Opt in only on explicit shape mismatches. Use the local model on port 8083 and check the generated adapter against the consumer behavior. |
| Record what remains | Track failures by stage and distinguish API-to-runtime coverage from manual browser coverage. |

The executable source, ZIPs, synthetic data, and run receipts live in the gitignored `.local-modules/regression/` directory. The suite uses private uploads and local services. Browser coverage and API-to-runtime coverage are separate.
