# ArcLine

ArcLine is a visual software composition platform that enables developers to discover, connect, validate, and build applications using reusable modules.

Developers can construct an application blueprint through a drag-and-drop dashboard, integrate compatible modules, and eventually generate a runnable application with its source code.

---

# 1. Project Objectives

- Simplify application development through reusable modules.
- Establish a standardized contract for module interoperability.
- Enable visual application architecture and configuration.
- Allow developers to create and share custom modules.
- Detect compatibility issues before building applications.
- Generate maintainable, extensible, and runnable applications.
- Establish a foundation for a public module marketplace.

---

# 2. Functional Requirements

## Visual data modeling and API generation

- Let users create entities, fields, constraints and relationships in a visual designer.
- Allow optional AI suggestions that users can review and edit.
- Keep definitions database-independent and support PostgreSQL first.
- Generate CRUD operations for every entity by default and let users disable individual operations.
- Validate definitions and access policies before generating schema, migrations, APIs and tests.
- Preserve stable IDs and Blueprint revisions across edits and document upgrades.

## Business workflows and module integration

- Plan a visual workflow designer with typed inputs, outputs and execution connections.
- Start with entity operations and conditions. Add transaction and error handling incrementally.
- Support custom typed functions and reusable ModuleHub operations for specialized logic.
- Validate module operation contracts and mappings. Generate and verify adapters during builds when required.
- Require review of AI-generated changes and define failure handling for external side effects.

## FR-01 — User Authentication

ArcLine shall support user registration and authentication.

### Requirements

- User registration using email and password.
- User login using JWT-based authentication.
- Secure password hashing.
- Access token and refresh token management.
- Logout and session invalidation.
- Protected dashboard routes.
- User profile management.

**Priority:** High

---

## FR-02 — Module Management

ArcLine shall support multiple types of reusable modules.

### Module Categories

- Authentication
- Database
- Backend
- Frontend
- Dashboard
- Storage
- Payments
- Notifications
- Caching
- Messaging
- Background Jobs
- Monitoring
- API Gateway

### Requirements

- Browse available modules.
- Search modules by name and description.
- Filter modules by category and technology.
- View module versions.
- View module documentation.
- Inspect module dependencies.
- Inspect provided capabilities.
- Inspect required capabilities.
- View compatibility information.
- Add or remove modules from a project.
- Maintain module metadata and installation instructions.

**Priority:** High

---

## FR-03 — Module Contract System

ArcLine shall define a standardized contract that every module must follow.

### Requirements

- Define a common module manifest format.
- Define required metadata fields.
- Define module name and version conventions.
- Define required and provided capabilities.
- Define dependencies and supported versions.
- Define configuration parameters.
- Define input and output interfaces where applicable.
- Define module lifecycle requirements.
- Define health-check requirements where applicable.
- Support contract versioning.
- Provide clear validation errors.

### Initial Contract Scope

The initial contract should establish the minimum structure required to register and compose modules.

Detailed standards for runtime communication, adapters, migrations, and lifecycle operations can be specified as the architecture develops.

**Priority:** High

---

## FR-04 — Module Compatibility Validation

ArcLine shall validate modules against its contract and determine whether they can be composed together.

### Requirements

- Validate module manifests.
- Validate required contract fields.
- Detect missing dependencies.
- Detect incompatible versions.
- Detect conflicting configurations.
- Detect unsupported runtimes.
- Detect conflicting service names and exposed ports.
- Identify missing capabilities.
- Display compatibility status in the dashboard.
- Provide actionable error messages.
- Prevent builds with unresolved required dependencies.

### Validation States

- Compatible
- Compatible with Configuration Required
- Incompatible
- Validation Failed
- Unverified

**Priority:** High

---

## FR-05 — Visual Blueprint Editor

ArcLine shall provide an interactive dashboard for constructing application blueprints.

A blueprint represents the modules, connections, and configurations that define an application.

### Requirements

- Provide a drag-and-drop canvas.
- Display available modules in a sidebar.
- Allow users to place modules on the canvas.
- Allow users to connect compatible modules.
- Display available connection points.
- Highlight compatible connection points.
- Prevent invalid connections.
- Allow users to move and remove modules.
- Allow users to edit module configurations.
- Support zoom and pan.
- Support undo and redo.
- Display validation errors directly on the canvas.
- Allow users to save and reopen blueprints.

**Priority:** High

---

## FR-06 — Project Management

ArcLine shall allow users to manage multiple application projects.

### Requirements

- Create a new project.
- Rename a project.
- Delete a project.
- Duplicate a project.
- View project creation and modification dates.
- Save blueprint configurations.
- Restore previously saved blueprints.
- Associate projects with their owners.
- Display project status.
- Support project descriptions.

**Priority:** High

---

## FR-07 — Custom Module Creation

ArcLine shall allow developers to introduce custom modules.

### Import Methods

- Upload a module archive.
- Import a module from a public GitHub repository.
- Support private repository imports through authenticated access when implemented.

### Requirements

- Accept module source code and manifest files.
- Validate the module against the ArcLine contract.
- Inspect declared dependencies.
- Report missing or invalid fields.
- Display validation results.
- Allow users to correct and revalidate modules.
- Allow verified modules to be added to personal projects.
- Allow users to keep custom modules private.
- Allow eligible modules to be submitted for publication.
- Default new uploads to public visibility and clearly display this choice before submission. Allow users to choose private visibility before uploading.
- Support personal and team ownership for private modules. Enforce permissions on discovery, source downloads and build access.

**Priority:** High

---

## FR-08 — ModuleHub Registry

ArcLine shall provide a central registry for reusable modules.

### Requirements

- List published modules.
- Provide module detail pages.
- Store module metadata and versions.
- Associate modules with their authors.
- Support public and private module visibility.
- Keep public visibility distinct from publication status. Validate and review eligible submissions before making them publicly discoverable.
- Keep source buckets private and authorize access through ModuleHub.
- Allow authors to publish new versions.
- Validate modules before publication.
- Track module usage and downloads.
- Support module deprecation.
- Display license information.
- Allow users to report problematic modules.
- Allow administrators to review publication submissions.

**Priority:** High

---

## FR-09 — Module Configuration

ArcLine shall allow users to configure individual module instances within a blueprint.

### Requirements

- Generate configuration forms from module metadata.
- Support strings, numbers, booleans, and enumerations.
- Support required and optional fields.
- Validate configuration values.
- Provide default values where defined.
- Support environment variable references.
- Handle secrets separately from public blueprint data.
- Display configuration errors.
- Preserve configuration when saving a blueprint.

**Priority:** High

---

## FR-10 — Application Build Engine

ArcLine shall build runnable applications from valid blueprints.

### Requirements

- Read the blueprint structure.
- Resolve module dependencies.
- Validate module compatibility.
- Resolve module versions.
- Generate application configuration.
- Generate required integration code for supported modules.
- Generate Docker Compose configuration where applicable.
- Include required source code and dependencies.
- Execute supported build steps in an isolated environment.
- Run available integration checks.
- Display build progress.
- Display build logs and errors.
- Produce a downloadable project archive.
- Record the versions used in the build.

### Build States

- Pending
- Validating
- Building
- Testing
- Completed
- Failed
- Cancelled

**Priority:** High

---

## FR-11 — Source Code Export

ArcLine shall allow users to export generated applications.

### Requirements

- Export complete supported application source code.
- Include dependency manifests.
- Include environment variable examples.
- Include startup instructions.
- Include Docker configuration when required.
- Include database migration files where applicable.
- Include a record of selected module versions.
- Ensure exported applications can run independently of ArcLine.
- Support downloading the project as an archive.

**Priority:** High

---

## FR-12 — Build History

ArcLine shall maintain a record of project builds.

### Requirements

- Display previous builds.
- Store build timestamps.
- Store build status.
- Store build logs according to retention settings.
- Associate builds with blueprint versions.
- Allow users to download available build artifacts.
- Allow users to retry failed builds.
- Allow users to inspect failure reasons.

**Priority:** Medium

---

## FR-13 — Blueprint Templates

ArcLine shall provide reusable application blueprints.

### Initial Templates

- REST API
- E-commerce Backend
- SaaS Starter
- Admin Dashboard
- Authentication Service
- Content Management System

### Requirements

- Browse available templates.
- Preview template architecture.
- Create projects from templates.
- Modify imported templates.
- Duplicate existing blueprints.
- Display required modules before import.

**Priority:** Medium

---

## FR-14 — Module Versioning

ArcLine shall support versioned modules.

### Requirements

- Support semantic versioning.
- Store multiple versions of a module.
- Declare compatible dependency version ranges.
- Pin module versions in project blueprints.
- Detect breaking changes where possible.
- Notify users of available updates.
- Revalidate blueprints after version changes.
- Preserve reproducible builds through a lock file.

**Priority:** High

---

## FR-15 — Administrative Dashboard

ArcLine shall provide administrative controls for platform management.

### Requirements

- Manage published modules.
- Review module submissions.
- Suspend malicious or invalid modules.
- Manage user accounts and permissions.
- View platform build failures.
- Review relevant audit logs.
- Manage reported content.

**Priority:** Medium

---

## FR-16 — AI-Assisted Build Support

ArcLine may provide an AI assistant to help users understand and resolve build problems.

### Requirements

- Explain build errors.
- Explain module incompatibilities.
- Suggest configuration changes.
- Suggest compatible modules.
- Summarize build logs.
- Request user approval before applying changes.
- Revalidate proposed changes through the contract system.
- Avoid exposing secrets in AI requests.

**Priority:** Future Enhancement

---

## FR-17 — Teams and Project Collaboration

- Support individual user accounts and personal projects.
- Allow users to create teams, invite members and manage membership according to roles.
- Allow a project to belong to a team. Authorize project, blueprint, build and artifact access using current membership and permissions.
- Handle concurrent blueprint saves with revision checks and actionable conflict feedback.

**Priority:** High

---

## FR-18 — AI Blueprint Suggestions

- Explain compatibility issues and suggest module, connection or configuration changes using relevant contract metadata.
- Display suggestions as proposals with reasons. Require user approval before applying changes.
- Revalidate accepted changes with the deterministic contract validator.
- Minimize and redact data sent to the AI provider. Never send secrets.
- Show clear failures when AI is unavailable. Core editing and validation must continue to work.

**Priority:** High

---

## FR-19 — Build-Time Adapter Generation

- During builds, use supported direct integrations where possible.
- For supported integration gaps, generate candidate adapter source and tests from documented interfaces.
- Validate candidates with static checks, contract tests and available integration tests in isolation.
- Require user review and approval before accepting generated code. Request clarification or fail clearly when semantics are ambiguous or checks fail.
- Bound generation retries and record validation results. Pin approved source hashes and module versions in the build lock data.
- Retain generated adapter source with the owning project's build artifacts and enforce project access on retrieval. Define retention and deletion policies for these artifacts. A global adapter registry is not required.
- Include approved adapter source in exports. Generated applications must run without AI access. Replacements require a new validated build.

**Priority:** High

---

# 3. Non-Functional Requirements

## NFR-01 — Completeness and Reliability

ArcLine shall be developed as a complete, working product with integrated functionality.

### Requirements

- Core features shall work end to end.
- Module imports shall include real validation.
- Blueprint connections shall persist correctly.
- Builds shall produce usable application artifacts.
- Failed operations shall provide clear recovery information.
- Production features shall avoid placeholder implementations.
- Critical workflows shall have automated tests.
- Interrupted builds shall reach a consistent state.
- Repeated build requests shall be handled safely.

**Priority:** High

---

## NFR-02 — User Experience

ArcLine shall provide a smooth and intuitive developer experience.

### Requirements

- Provide a consistent interface across all pages.
- Make module discovery straightforward.
- Provide immediate feedback during canvas interactions.
- Clearly indicate connection compatibility.
- Display meaningful loading states.
- Provide actionable error messages.
- Reduce unnecessary configuration steps.
- Provide sensible defaults.
- Support keyboard navigation for core workflows.
- Allow users to recover from accidental actions.

**Priority:** High

---

## NFR-03 — User Interface Design

ArcLine shall provide a polished, professional visual interface.

### Requirements

- Use a consistent design system.
- Maintain consistent typography and spacing.
- Use clearly distinguishable module cards.
- Use readable connection lines and status indicators.
- Support light and dark themes.
- Provide responsive layouts.
- Optimize the blueprint editor for desktop screens.
- Support accessible color contrast.
- Avoid relying exclusively on color to communicate status.

**Priority:** High

---

## NFR-04 — Initial Module Quality

ArcLine shall provide a useful set of officially maintained modules at launch.

### Initial Module Set

| Module | Purpose |
|---|---|
| JWT Authentication | User identity and access |
| PostgreSQL | Relational data storage |
| MongoDB | Document storage |
| Redis | Caching and temporary data |
| REST API | Backend endpoints |
| Admin Dashboard | Application administration |
| File Storage | File and asset management |
| Email | Email notifications |
| Background Jobs | Asynchronous task processing |
| Frontend | Application user interface |

### Quality Requirements

- Each official module shall include documentation.
- Each module shall include a valid manifest.
- Each module shall declare its dependencies.
- Each supported integration shall have automated verification.
- Modules shall expose configuration examples.
- Supported versions shall be documented.

**Priority:** High

---

## NFR-05 — Performance

ArcLine shall remain responsive during normal usage.

### Requirements

- Canvas interactions should respond within 100 ms under typical conditions.
- Module searches should return results within 500 ms under expected load.
- Blueprint saving should provide immediate feedback.
- Build execution shall occur asynchronously.
- Large module catalogs shall support pagination or incremental loading.
- The editor shall avoid unnecessary re-rendering.

Performance targets shall be verified against documented test conditions.

**Priority:** High

---

## NFR-06 — Scalability

ArcLine shall support growth in users, modules, projects, and builds.

### Requirements

- Separate build execution from request handling.
- Support multiple build workers.
- Support concurrent projects.
- Support persistent module storage.
- Allow horizontal scaling of stateless services.
- Apply build queue limits and resource quotas.
- Support expansion of the module registry.

**Priority:** High

---

## NFR-07 — Security

ArcLine shall protect user accounts, projects, credentials, and build infrastructure.

### Requirements

- Hash passwords using a suitable password hashing algorithm.
- Validate JWT signatures and expiration.
- Use short-lived access tokens.
- Protect refresh tokens.
- Enforce authorization on every protected resource.
- Validate uploaded files and repository imports.
- Prevent path traversal during archive extraction.
- Isolate untrusted module builds.
- Restrict build network and filesystem access.
- Apply CPU, memory, and execution-time limits.
- Protect stored secrets.
- Redact credentials from logs and exported public metadata.
- Require explicit authorization for private repositories.
- Audit administrative actions.
- Scan dependencies and artifacts for known vulnerabilities.

**Priority:** High

---

## NFR-08 — Maintainability

ArcLine shall be easy to maintain and extend.

### Requirements

- Follow modular software architecture.
- Separate the editor, registry, validation engine, and build engine.
- Use consistent coding standards.
- Document public interfaces.
- Maintain automated tests for critical components.
- Avoid unnecessary coupling between services.
- Support versioned internal APIs.
- Keep module contracts documented and discoverable.

**Priority:** High

---

## NFR-09 — Extensibility

ArcLine shall support additional module categories, frameworks, and runtimes.

### Requirements

- Allow new modules without modifying the core editor.
- Support pluggable validators where appropriate.
- Allow additional build strategies.
- Support future programming languages and frameworks.
- Support evolving contract versions.
- Provide a documented path for third-party module authors.

**Priority:** High

---

## NFR-10 — Compatibility

ArcLine shall support a documented set of environments.

### Requirements

- Support modern desktop browsers.
- Support Docker-based local application execution.
- Define supported runtime versions.
- Validate supported framework combinations.
- Maintain compatibility information for module versions.
- Clearly identify unsupported combinations.

**Priority:** High

---

## NFR-11 — Reproducibility

ArcLine shall produce consistent builds from the same locked inputs.

### Requirements

- Pin module versions.
- Record dependency versions.
- Store build configuration snapshots.
- Record relevant build tool versions.
- Use immutable artifact identifiers where possible.
- Preserve source revisions for imported modules.
- Document any external dependencies that affect reproducibility.

**Priority:** High

---

## NFR-12 — Data Integrity

ArcLine shall preserve consistent project and registry data.

### Requirements

- Validate data before persistence.
- Use transactional operations where required.
- Prevent incomplete module publications.
- Handle concurrent blueprint edits safely.
- Maintain backups of persistent platform data.
- Test restoration procedures.
- Ensure failed builds do not corrupt saved projects.

**Priority:** High

---

## NFR-13 — Observability

ArcLine shall provide visibility into platform operations.

### Requirements

- Use structured application logs.
- Track build execution times.
- Track build failure rates.
- Expose service health checks.
- Record module validation failures.
- Monitor build queue depth.
- Associate relevant logs with request and build identifiers.
- Provide alerts for critical service failures.

**Priority:** Medium

---

## NFR-14 — Accessibility

ArcLine shall support users with different accessibility needs.

### Requirements

- Provide keyboard-accessible controls.
- Use semantic interface elements.
- Provide accessible labels.
- Maintain sufficient text contrast.
- Support visible keyboard focus.
- Provide an alternative way to add and connect modules without dragging.
- Aim for WCAG 2.2 AA conformance.

**Priority:** High

---

## NFR-15 — Documentation

ArcLine shall provide clear documentation for users and module developers.

### Requirements

- Provide installation instructions.
- Document the blueprint editor.
- Document module creation.
- Document the module contract.
- Provide example manifests.
- Document validation errors.
- Provide build troubleshooting guidance.
- Document supported technologies and versions.
- Provide contribution guidelines for official modules.

**Priority:** High

---

## NFR-16 — Portability

Applications generated by ArcLine shall be portable.

### Requirements

- Export standard source-code projects.
- Support local execution for supported stacks.
- Include environment configuration examples.
- Avoid requiring an active ArcLine account to run exported applications.
- Document deployment dependencies.
- Support containerized execution where appropriate.

**Priority:** High

---


## Contract Validation

A module must satisfy the applicable contract version before it can be registered as verified.

Validation should cover

- Manifest structure.
- Required metadata.
- Version format.
- Declared capabilities.
- Dependency declarations.
- Configuration schema.
- Supported runtime declarations.
- Required source files.
- Integration checks where available.

A valid manifest alone does not establish runtime compatibility. Verified integrations require executable checks for the declared behavior.

---

# 5. System Architecture

ArcLine should contain the following core components.

## 5.1 Visual Editor

Responsible for

- Blueprint creation
- Module placement
- Connection management
- Configuration forms
- Visual validation

## 5.2 Module Registry

Responsible for

- Module discovery
- Version storage
- Publication
- Module metadata
- Source references

## 5.3 Contract Validator

Responsible for

- Manifest validation
- Contract compliance
- Dependency validation
- Compatibility checks

## 5.4 Composition Engine

Responsible for

- Dependency resolution
- Blueprint interpretation
- Integration planning
- Configuration generation
- Supported adapter generation

## 5.5 Build Engine

Responsible for

- Source assembly
- Dependency installation
- Build execution
- Integration testing
- Artifact generation
- Build logs

## 5.6 Authentication Service

Responsible for

- User registration
- JWT authentication
- Session management
- Authorization

## 5.7 Project Service

Responsible for

- Project storage
- Blueprint persistence
- Configuration management
- Build history

## 5.8 ModuleHub and Storage

ModuleHub runs as a separate backend under `moduleHUB/`. ArcLine and ModuleHub use separate PostgreSQL databases on a shared instance, with distinct credentials. Use separate MinIO buckets for module sources and build artifacts, accessed via the AWS S3 SDK. Store object references and checksums in the owning database. Verify the chosen image before deployment.

## 5.9 ArcEngine and AI

ArcEngine runs asynchronous builds in isolated environments. A build manager tracks status and reliably dispatches jobs. Queue technology and event delivery remain open decisions. AI services provide advisory blueprint suggestions and generate candidate adapters during builds. Approved adapters are pinned and exported. AI output cannot bypass validation or authorization.

## 5.10 Observability

Centralize structured logs from the backend, ModuleHub and build workers, with request and build identifiers and secret redaction. Provide integration points for Prometheus and Grafana. Their deployment and integration are deferred.

---

# 6. Core User Workflows

## 6.1 Create an Application

1. User logs into ArcLine.
2. User creates a project.
3. User opens the blueprint editor.
4. User selects modules from the registry.
5. User connects compatible modules.
6. User configures module settings.
7. ArcLine validates the blueprint.
8. User saves the blueprint.
9. User selects Build Machine.
10. ArcLine builds the application.
11. User downloads the generated project.

## 6.2 Publish a Custom Module

1. User creates a custom module.
2. User uploads an archive or provides a GitHub repository.
3. ArcLine imports the source.
4. ArcLine validates the module contract.
5. ArcLine displays validation results.
6. User resolves any issues.
7. User chooses private or public visibility.
8. ArcLine publishes the eligible module.
9. Other users can discover public modules.

## 6.3 Update a Module

1. User selects a newer module version.
2. ArcLine checks dependency compatibility.
3. ArcLine identifies affected connections.
4. User reviews configuration changes.
5. ArcLine validates the updated blueprint.
6. User saves the new version selection.

---

# 7. Suggested Technology Stack

The following stack is a proposed starting point.

| Component | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Blueprint Editor | React Flow |
| Backend | NestJS |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | JWT, Argon2 |
| Build Queue | Redis, BullMQ |
| Containerization | Docker, Docker Compose |
| Manifest Format | YAML or JSON |
| Contract Validation | JSON Schema, Ajv |
| Artifact Storage | S3-compatible storage |
| API Documentation | OpenAPI |
| Testing | Jest, Playwright |
| Version Control | Git, GitHub |
| CI/CD | GitHub Actions |

Queue, AI provider and exact deployment versions require approval. The table remains a proposed stack except for the storage decisions recorded in the architecture.

---

# 8. Project Acceptance Criteria

ArcLine shall be considered functionally complete for its initial supported scope when

- [ ] Users can register and log in using JWT authentication.
- [ ] Users can create and manage projects.
- [ ] Users can browse the module registry.
- [ ] Users can construct blueprints using drag and drop.
- [ ] Compatible modules can be connected.
- [ ] Invalid connections produce understandable errors.
- [ ] Module configurations can be edited and saved.
- [ ] Custom modules can be imported.
- [ ] Imported modules undergo contract validation.
- [ ] Eligible modules can be published to ModuleHub.
- [ ] Valid blueprints can produce runnable applications.
- [ ] Build failures are reported clearly.
- [ ] Generated applications can be exported.
- [ ] Exported projects include startup instructions.
- [ ] Official modules have documentation and integration checks.
- [ ] Core workflows have automated test coverage.
- [ ] Users cannot access another user's private projects without authorization.
- [ ] Team members can access projects according to membership and role.
- [ ] AI suggestions require approval and pass deterministic revalidation.
- [ ] Build-time generated adapters pass isolated checks, receive approval and are pinned in exports.
- [ ] Exported applications operate without an AI provider.

---

# 9. Future Enhancements

- AI-assisted build debugging
- Multi-language module support
- Real-time collaborative editing
- Private organization registries
- Paid module marketplace
- Module author SDK
- CLI integration
- Cloud deployment integrations
- Architecture templates shared through public links
- Module dependency visualization
- Resource usage estimates
- Automated module security scanning
- Signed module artifacts
- Blueprint version control
- Advanced migration management
- Framework-specific code generators

---

# 10. Project Vision

ArcLine aims to make software development more modular, visual, and reusable.

Developers should be able to discover capabilities, assemble compatible modules, validate application architecture, and generate maintainable applications through a unified development environment.

The long-term objective is to establish an ecosystem in which developers can create, distribute, integrate, and maintain reusable application modules.
