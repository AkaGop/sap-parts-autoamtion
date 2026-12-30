# SAP Parts Automation: guide for agents

Read this first. It says where things are and which rules hold. Details live in the linked documents.

## What the app does

A Power Apps code app (React 18, TypeScript, webpack) that turns supplier quotes into spare parts in SAP. It replaced
the Python "SAP Spare Part Creator", which is not used any more (decision 106).

There is **one way of working** (decisions 92 and 102). The setting `workflow.fillIn` says where the missing values are filled:
in the app (default) or in an Excel:

```mermaid
flowchart LR
  pdf["Supplier quote<br/>PDF or spare part list"] --> lines["Pick lines<br/>(Parts, step 1)"]
  pdf --> table["Fill table in the app<br/>(Parts, default)"]
  table --> txt
  lines --> excel["Excel to fill"]
  excel --> filled["Filled Excel, preview<br/>(Parts, step 2)"]
  filled --> txt["SAP_request_....txt<br/>one per SAP system"]
  txt --> vbs["create_in_sap.vbs<br/>on the user's PC, SAP GUI"]
  vbs --> res["SAP_results_....txt<br/>results and log"]
  res --> mon["SAP Monitor"]
  mon --> ml["Master list, glossary"]
```

- SAP systems: **C48 = test**, **P50 = real**. The app never talks to SAP itself; only the script does.
- Part status: `to_fill` -> `ready_for_sap` -> `in_handover` (shown as "Sent to SAP") -> `created` (locked), or
  `cancelled`. What SAP refused goes back to `ready_for_sap`. Rules: `react-app/src/domain/workflow.ts`.

## Layers

```mermaid
flowchart TD
  pages["pages/ - one folder per screen"] --> services
  pages --> ui["ui/ - shared building blocks"]
  shell["App.tsx, app/, shell/, identity/ - start, menu, who is signed in"] --> pages
  services["services/ - use cases: rights, saving, files"] --> domain["domain/ - pure rules, no React, no storage"]
  services --> repo["repositories/ - one interface"]
  repo --> local["local/ - IndexedDB, or memory in tests"]
  repo --> sp["sharepoint/ - one SAP_* list per entity"]
  repo --> domain
```

- `domain/` imports nothing from the other folders.
- Pages never use a storage directly: they call services or `ds.repo(...)` from `useApp()`.
- `react-app/src/services/data-service.ts` wraps every repository and writes the audit log.
- Every update passes the version it is based on. A mismatch is a `ConflictError` (someone else saved).
- `react-app/src/domain/schema.ts` defines every entity once: types, checks and SharePoint lists come from it.

## Where to change what

Paths are below `react-app/`.

| Topic                           | Code                                                                                                                                                                                                              | Tests                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Read a PDF or spare part list   | `src/domain/quotes/`, `src/services/quote-service.ts`                                                                                                                                                             | `tests/parity/`, `tests/data/m4-4.test.ts`                   |
| Quote lines to parts            | `src/domain/quotes/transfer.ts`                                                                                                                                                                                   | `tests/data/m4-5.test.ts`                                    |
| Fill table in the app           | `src/domain/fill-table.ts`, `src/services/fill-service.ts`, `src/pages/parts/FillTable.tsx`                                                                                                                       | `tests/data/m9-14.test.ts`, `tests/unit/fill-table.test.tsx` |
| Excel to fill, filled Excel     | `src/domain/to-fill.ts`, `src/services/to-fill-service.ts`                                                                                                                                                        | `tests/data/m9-1.test.ts`, `e2e/to-fill.e2e.ts`              |
| Class suggestions               | `src/domain/class-suggest.ts`                                                                                                                                                                                     | `tests/data/m9-12.test.ts`                                   |
| Reorder point = MOQ             | `src/domain/reorder-point.ts` (checks go through `checkPartFields`)                                                                                                                                               | `tests/data/m14.test.ts`                                     |
| Checks of a part                | `src/domain/part-checks.ts`, `src/services/part-rules.ts`                                                                                                                                                         | `tests/parity/part-checks.parity.test.ts`                    |
| Values for MM01                 | `src/domain/sap-values.ts`, `src/domain/sap-profile.ts`                                                                                                                                                           | `tests/parity/sap-values.parity.test.ts`                     |
| Text file for the script        | `src/domain/sap-request.ts`, `src/services/sap-export-service.ts`                                                                                                                                                 | `tests/data/m8-2.test.ts`                                    |
| SAP script                      | `public/sap-script/create_in_sap.vbs`                                                                                                                                                                             | text checks only, in `tests/data/` (m8-2, m9-*)              |
| Results and log from SAP        | `src/domain/sap-results.ts`, `src/domain/sap-log.ts`, `src/services/sap-results-service.ts`                                                                                                                       | `tests/data/m5-3.test.ts`, `tests/data/m9-9.test.ts`         |
| SAP Monitor                     | `src/domain/sap-monitor.ts`, `src/pages/monitor/`                                                                                                                                                                 | `e2e/sap-monitor.e2e.ts`                                     |
| Check against SAP (MB52)        | `src/domain/sap-check.ts`, `src/services/sap-check-service.ts`, `src/pages/monitor/SapCheckPage.tsx`                                                                                                              | `tests/data/sap-check.test.ts`                               |
| SAP robot (Power Automate)      | `src/services/sap-robot-service.ts`, `sap-robot-folder.ts` (synced folder), flow fields in `src/repositories/sharepoint/`                                                                                         | `tests/data/sap-robot.test.ts`, `sap-robot-folder.test.ts`   |
| Quote page and SAP Monitor page | `src/pages/quotes/QuoteDetail.tsx`, `src/pages/monitor/SapMonitorPage.tsx`                                                                                                                                        | `tests/unit/quote-and-monitor-pages.test.tsx`                |
| Duplicates                      | `src/domain/duplicates.ts`, `src/services/duplicate-service.ts`                                                                                                                                                   | `tests/unit/duplicates.test.ts`                              |
| Dashboard figures, all tabs     | `src/domain/list-stats.ts` (parts, groups), `dash-figures.ts` (filter, suppliers, main costs), `management.ts` (targets), `analytics.ts` (prices, times), `dashboard.ts` (Today), `src/services/stats-service.ts` | `tests/data/m15-2.test.ts`, `management.test.ts`             |
| Dashboard screens               | `src/pages/dashboard/management-views.tsx`, `team-views.tsx` (one view per tab), `StatsTab.tsx` (filter, Excel), `TodayTab.tsx`                                                                                   | `tests/unit/list-tab.test.tsx`                               |
| Decisions about risk parts      | `src/domain/risk-decision.ts`, `src/services/risk-service.ts`, `src/pages/dashboard/RiskList.tsx`                                                                                                                 | `tests/data/risk.test.ts`, `tests/unit/risk-list.test.tsx`   |
| Record of missing parts         | `src/domain/missing-part.ts`, `src/services/missing-part-service.ts`, `src/pages/dashboard/MissingParts.tsx`                                                                                                      | `missing-parts.test.*` in `tests/data/`, `tests/unit/`       |
| Load the old spare part list    | `src/domain/spare-list.ts`, `src/services/spare-list-service.ts`, `src/pages/masterlist/ListLoad.tsx`                                                                                                             | `tests/data/spare-list.test.ts`                              |
| Master list                     | `src/domain/master-list.ts`, `src/services/masterlist-service.ts`                                                                                                                                                 | `tests/data/m5-4.test.ts`                                    |
| Rights and users                | `src/domain/permissions.ts`, `src/services/users-service.ts`, `src/identity/access.ts`                                                                                                                            | `tests/unit/access.test.ts`                                  |
| Settings                        | `src/domain/settings-registry.ts`, `src/domain/fixed-values.ts`, `src/services/settings-service.ts`                                                                                                               | `tests/data/settings-service.test.ts`                        |
| SharePoint storage              | `src/repositories/sharepoint/`                                                                                                                                                                                    | `tests/contract/`, `tests/data/sharepoint.test.ts`           |
| Files in the library            | `src/repositories/sharepoint/library-files.ts`, `src/services/library-service.ts`                                                                                                                                 | `tests/data/library.test.ts`                                 |
| Delete a quote, clean up        | `src/services/quote-service.ts` (`deleteQuote`), `src/services/work-data-service.ts`                                                                                                                              | `tests/data/m4-4.test.ts`, `tests/data/clean-up.test.ts`     |
| Start fresh                     | `src/services/start-fresh-service.ts`, `src/pages/settings/StartFreshPanel.tsx`                                                                                                                                   | `tests/contract/`, `tests/data/m11-4.test.ts`                |
| Errors: texts and error log     | `src/ui/errors.ts`, `keepError` in `src/services/data-service.ts`, `src/pages/settings/ErrorsTab.tsx`                                                                                                             | `tests/unit/error-log.test.tsx`                              |
| Changes made outside the app    | `checkOutside` in `sharepoint-driver.ts`, checksum in `mapping.ts`                                                                                                                                                | `tests/data/m12-4.test.ts`                                   |
| Training app                    | `src/services/training-service.ts`, `src/app/SapFiles.tsx`, `tools/training-data.ts`                                                                                                                              | `tests/data/training.test.ts`, `e2e/training.training.ts`    |
| Backup and restore              | `src/services/backup-service.ts`                                                                                                                                                                                  | `tests/data/backup.test.ts`                                  |
| Screen texts and Help           | `src/i18n/en.ts`, `src/i18n/help.en.ts`                                                                                                                                                                           | `tests/unit/i18n.test.ts`, `tests/unit/help.test.tsx`        |

## Commands (in `react-app/`)

| Command                                    | What it does                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `npm run dev`                              | the app on http://127.0.0.1:5175, local mode without a `.env`                                  |
| `npm test`                                 | all Vitest tests with coverage (90 % limit), about 45 seconds; `npx vitest run <file>` for one |
| `npm run typecheck`, `npm run lint`        | types; ESLint and Prettier                                                                     |
| `npx playwright test --project=e2e <file>` | browser tests; uses a running dev server                                                       |
| `npm run dev:training`                     | the training app: made-up data, SAP is played                                                  |
| `npm run publish`                          | builds for SharePoint, checks the build, publishes (user only)                                 |
| `npm run check`                            | everything; must be green before a milestone is done and before go-live                        |

### Work in parallel and in the background (always, rule of the user, 2026-12-23)

Do not wait for something slow when something else can be done, and do not ask first.

| Do this                                                         | How                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Read files and search                                           | all independent reads in one step                                       |
| Type check, ESLint, Prettier                                    | side by side, they do not disturb each other                            |
| The Vitest files of the change                                  | in the foreground, seconds                                              |
| `npm test`, all browser tests, `npm run build`, `npm run check` | in the background; meanwhile write documents or plan the next milestone |
| The last check before a milestone is done                       | in a second `git worktree` on the pushed commit, so work can go on      |

Never at the same time:

- Vitest and Playwright on one small machine (4 cores): tests fail only because they are slow. Playwright: `--workers=2`.
- Two test runs on the same port or in the same `test-results/`: set another `PORT`.
- Changing source files while a check or a commit runs in the same folder: the commit would take half a change.
- Two agents on the same files. Commits and pushes go one after the other.
- Anything in SAP: one script, one PC, one run at a time.

What the tests are (all below `react-app/`):

| Folder                   | Runner     | What it proves                                                      |
| ------------------------ | ---------- | ------------------------------------------------------------------- |
| `tests/unit/`            | Vitest     | rules and components                                                |
| `tests/data/`            | Vitest     | services on the storage in memory                                   |
| `tests/parity/`          | Vitest     | readers and ported rules give the frozen answers of the Python tool |
| `tests/contract/`        | Vitest     | local storage and SharePoint behave the same                        |
| `tests/scale/`           | Vitest     | 20,000 parts and 2 years of history stay within time budgets        |
| `tests/style/`           | Vitest     | class and icon names used in the app exist                          |
| `e2e/*.e2e.ts`           | Playwright | real flows in the browser, accessibility, speed                     |
| `e2e/main-flow.smoke.ts` | Playwright | the main flow on the production build                               |

Generated, never edit by hand:

| File                                                                           | Made by                                                                           |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `docs/HOW_TO_USE.md`                                                           | `npm run docs`, from `src/i18n/help.en.ts`                                        |
| `sharepoint/SAP_LIST_BLUEPRINT.md`                                             | `npm run blueprint`, from the schema                                              |
| `sharepoint/sap-lists.json`                                                    | `npm run lists`, from the schema                                                  |
| `react-app/public/seed/seed.json`                                              | `npm run seed`, from `samples/reference/`                                         |
| `react-app/training/training-data.json`                                        | `npm run training-data`, from `tools/training-data.ts` and `tests/sample/`        |
| `react-app/power.config.json`, `react-app/.power/`, `react-app/src/generated/` | Power Apps CLI: `npm run pa -- app init`, `sharepoint/connect-lists.ps1 -Tool pa` |

## Rules

- Every text on screen comes from `src/i18n/en.ts` through `t()`; ESLint refuses text in the markup.
- Never show internal ids (`SP-...`, `HO-...`, `Q-...`) to the user. Name a part with `nameOf`.
- Dashboard: one tab = one question, a figure is on one tab only (decisions 129, 130); `tests/unit/list-tab.test.tsx` checks it.
- Services check the right again (`can(...)`), not only the page.
- The readers in `src/domain/quotes/` and the other rules ported from Python stay as they are: `tests/parity/` compares
  them with frozen answers (`tests/fixtures/python/*.json`). Tidying happens in the services.
- Results come back only as the text file of `create_in_sap.vbs`, matched by `App ID`. No Excel.
- Both ways to fill stay: in the app and in an Excel (setting `workflow.fillIn`).
- Script version: `SCRIPT_VERSION` in `create_in_sap.vbs` and in `src/domain/sap-request.ts` are raised together. The
  script is plain ASCII with CRLF line endings. No test runs it: a change is only proven by a run in C48.
- No demo data in the app (decision 94). Sample parts are in `tests/sample/`; only the training build has them.
- A text file for SAP reaches the PC only through `useSaveSapFiles` (`app/SapFiles.tsx`): training just shows it.
- A new schema field needs `npm run blueprint` and `npm run lists`, and the column in the SharePoint list.
- Finished work gets an entry at the top of `docs/PROGRESS.md`; a decision of the user goes to `docs/APP_DECISIONS.md`.

## Known traps

- `repo.all()` on SharePoint returns file fields (`content`) as `null`; only `repo.get(id)` reads the file.
- SharePoint lists are kept 10 seconds, reference lists 5 minutes (`REFERENCE` in `sharepoint-driver.ts`). Code that
  decides about a write reads with `{ fresh: true }` or `repo.get(id)`.
- The Power Apps SDK gives only the first page of a list and no sign of more: `PowerAppsListClient.read` pages by ID.
- A list of 1,000 rows and more is refreshed with the rows changed since (SharePoint column `Modified`), read whole every
  15 minutes. Logs are read with `repo.newest(...)`, never with `all()`.
- `data_json` also holds `$save` (mark of the save) and `$sum` (checksum); `fromItem` takes both out.
- A new list is `optional: true` in the schema until the user has made it: it reads as empty (`ds.hasList`).
- Thrown values reach the screen only through `errorText` (`ui/errors.ts`); reasons in services use `reasonOf`.
- Files of quotes and attachments are in `SAP_Files` or in the library `SAP_Documents`: the marker in the record says where. Text
  files for SAP must stay in `SAP_Files`, the robot's cloud flow reads them there.
- Fields marked `flow` (robot columns of SAP_Handovers) are written by a Power Automate flow: SharePoint reads them
  from the column, not from `data_json`; `robot_result` may come in pieces in SAP_Files (`docs/SAP_ROBOT.md`).
- Removed fields stay in old records and backups: list them in `RETIRED_FIELDS` (`schema.ts`), or saving fails.
- Each SharePoint call takes about a third of a second: many rows go through `eachAtOnce` (`services/at-once.ts`), never one by one in a
  loop. `tests/scale/calls.test.ts` counts the calls.
- SharePoint has no transactions: a write of many rows can stop half way. Make steps repeatable.
- `src/i18n/en.ts` keys are often built in code (`t(`monitor.find.${key}`)`), so a search for the full key is no
  proof that a text is unused.
- Settings are only partly in `SAP_Settings`; some values live in the SAP profile (see `settings-service.ts`).
- The menu hides pages that still open by link: `#/sap/<part>`, `#/master-list`.
- Types: only `npm run typecheck` checks something. `npx tsc -p .` reads no file and always says OK.

## Documents

| Document                                             | For                                |
| ---------------------------------------------------- | ---------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)         | data model, quote pipeline, risks  |
| [docs/APP_DECISIONS.md](docs/APP_DECISIONS.md)       | every decision with its number     |
| [docs/PROGRESS.md](docs/PROGRESS.md)                 | what was built, newest first       |
| [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md)     | what is not decided or not checked |
| [docs/SAP_SCRIPT.md](docs/SAP_SCRIPT.md)             | how the SAP script works           |
| [docs/SAP_ROBOT.md](docs/SAP_ROBOT.md)               | SAP robot: PAD and the cloud flow  |
| [docs/GO_LIVE.md](docs/GO_LIVE.md)                   | SharePoint go-live                 |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)           | roles, settings, backup            |
| [docs/RUNBOOKS.md](docs/RUNBOOKS.md)                 | what to do when something breaks   |
| [docs/HARDENING_REPORT.md](docs/HARDENING_REPORT.md) | findings of the review, SAP script |
