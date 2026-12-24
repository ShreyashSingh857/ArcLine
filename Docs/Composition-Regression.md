# Cross-domain composition regression

Historical reference. The old fixtures and regression runner were retired with the previous module catalog. See [Composable modules](roadmaps/composable-modules.md).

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

## Cases

| Application | Storage | Connection path |
| --- | --- | --- |
| Stockroom Inventory | PostgreSQL | Direct |
| Neighborhood Library | PostgreSQL | Direct |
| Clinic Schedule Demo | PostgreSQL | Direct |
| Course Directory | PostgreSQL | Direct |
| Maintenance Desk | PostgreSQL | Direct |
| Issue Tracker | PostgreSQL | Direct |
| Venue Events | Memory | Direct |
| Research Archive | PostgreSQL | Build-time Gemma adapter |
| Commerce Product List | Memory | Direct |
| Volunteer Roster | Memory | Build-time Gemma adapter |

The cases reuse the same item view, PostgreSQL provider or memory provider, and records interface. Each domain has its own publisher and synthetic records. PostgreSQL cases also exercise per-domain enum values through schema generation. The adapter cases deliberately change the list return shape while retaining the same contract version and binding.

## Design observations

- A reusable contract worked across these domains. Keep it narrow and explicit. There is no evidence from this matrix that a new universal integration layer is needed.
- Saved node configuration does not yet drive arbitrary package behavior through the build. Thin domain publishers supply data that a future typed configuration boundary could express more directly.
- The harness has to assemble the same profile import, canvas, and port mapping steps the builder UI performs. Blueprint should eventually own port-level bindings and validation should return the same resolved plan that the build accepts.
- Keep API-to-runtime regression as an acceptance check. Add a fresh-project manual GUI walkthrough and a browser regression as a separate milestone. Confirm keyboard operation, expiry and save conflicts there.

## Defects found during the run

- The existing fresh-project PostgreSQL wire definition prevented importing a concrete pool package with the same contract ID. Fresh projects now have a dedicated pool contract and a separate wire example. Existing saved project definitions keep their original data.
- The initial Research Archive adapter returned a shape that lacked a callable `list` method. The isolated consumer check rejected it and the repair loop produced a working export on build attempt two.
- Volunteer Roster initially failed before the sandbox because the model returned parseable JSON with an invalid adapter file path. The worker now asks once for a corrected response while enforcing the original path and file limits. The Volunteer Roster rerun passed on build attempt two and recovered its export from a new authenticated session.
- The Inventory rerun selected the exact saved schema revision on its PostgreSQL node, recovered its build from history in a new session, and verified the full list plus category filtering after starting the export.

## Final verification

Final receipt `.local-modules/regression/runs/68c347e6/results.json` records **10 of 10 passing** in one sweep on the final code. Each exported application started with its own Compose project and served its page, exact record list, and category-filtered response. All ten exports were recovered from project build history after a new authenticated session. All seven PostgreSQL cases used saved schema revision 1.

All eight direct applications passed in one build attempt. Research Archive passed in one build attempt using Gemma 4 E4B. Volunteer Roster passed in two build attempts using the same local model. The full case time included export and application startup. It ranged from about 7 to 14 seconds for direct cases and was about 28 and 67 seconds for the AI cases on this machine.

The final platform checks passed 96 backend and 33 dashboard tests, both application builds, and the local Compose rebuild. Browser control could not start on this host. Manual GUI verification remains open.

## Automated browser verification

Playwright drove Chrome through all ten scenarios using the local demo account and the already-published private modules. Each successful case created a fresh project through the dashboard, selected real versions, drew both canvas edges, verified bindings in Composition Lab, and queued the build using its button. PostgreSQL cases also created and pinned the schema in Data Designer. Research Archive and Volunteer Roster enabled the adapter checkbox and built with the local Gemma server.

Each case then reloaded ArcLine, reopened the project, downloaded its export from Builds, started the exported Compose application, and verified its page, expected records, and category filtering. All ten passed across three runs. One existing Clinic upload had a custom catalog title and the graph edge and AI checkbox shared an accessible label. The browser harness was updated to select the existing title and distinguish the checkbox by role. Application code was unchanged.

The test runners are tracked under [scripts/regression](../scripts/regression). The concrete packages and `suite.json` stay in `.local-modules/regression/`. Evidence is summarized in `.local-modules/regression/browser-runs/verified-results.json`.

## Running the tests locally

Start the ArcLine Compose stack and the local ArcEngine worker before an end-to-end run. Use Node.js 24. The fixture check also needs a compiled backend.

```powershell
node scripts/regression/verify-fixtures.mjs
node scripts/regression/run.mjs --case inventory --history
```

For the browser test, install `playwright-core` in your local tooling directory and set `ARCLINE_PLAYWRIGHT_CORE` to the package path if it is outside Node’s normal module lookup. Provide an installed Chrome executable through `ARCLINE_CHROME_EXECUTABLE`, or install the Chromium build expected by your Playwright package. Use a local test account that already owns the fixture uploads.

```powershell
$env:ARCLINE_UI_TEST_EMAIL = Read-Host 'Local fixture account email'
$env:ARCLINE_UI_TEST_PASSWORD = Read-Host 'Local fixture account password' -MaskInput
node scripts/regression/browser-run.cjs inventory
Remove-Item Env:ARCLINE_UI_TEST_PASSWORD
```

Omit the case argument for the full matrix. Use `--direct` to run without the local Gemma server or `--ai` to exercise only the two adapter cases. The API runner creates its own disposable account. The browser runner creates clearly named test projects under the configured account. Keep test credentials, concrete packages, exports and receipts local.
