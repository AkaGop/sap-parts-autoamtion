# SAP Parts Automation

Power Apps code app (React + TypeScript, webpack) that replaces the Python "SAP Spare Part Creator":
supplier quotes (PDF / Excel) -> spare parts with checks -> hand-over file for SAP -> SAP numbers -> master list.
Data in SharePoint lists later; local JSON mode for now. Same principles as `abf-tracker`.

Status: **Phase 6 done** - settings, SAP profile, roles and users, audit log, backup/restore; reference data with import / export; parts: list with views, the part form with the Python checks, German / English suggestions, workflow (submit, approve, send back, cancel), remarks, attachments, bulk edit and duplicate warning; quotes: upload supplier PDFs and AT&S spare part lists, read them in the browser (Python readers ported 1:1), checks, review with the PDF line highlighted, ticked lines -> prefilled parts; SAP hand-over: Ready-for-SAP queue with the MM01 copy view, Export for SAP on the real SP_input_template (accepted by the Python tool), SAP results back from the filled file or by hand, and the master spare part list with Export to Excel; dashboard, Help (same text as [docs/HOW_TO_USE.md](docs/HOW_TO_USE.md)), accessibility in four themes, load errors with Try again, performance budget and the whole way quote -> master list tested through every role. Next: SharePoint go-live (Phase 7). See [docs/PROGRESS.md](docs/PROGRESS.md).

| Document | What is in it |
|---|---|
| [docs/HOW_TO_USE.md](docs/HOW_TO_USE.md) | user guide (the same topics as Help in the app) |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | setup, roles, reference data, settings, backup, trouble |
| [docs/APP_DECISIONS.md](docs/APP_DECISIONS.md) | everything decided + open questions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | layers, folders, data model, status flow, permissions, screens, quote pipeline, risks |
| [docs/PLAN.md](docs/PLAN.md) | phases and milestones, milestone gate (tests + screenshots) |
| [docs/TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | test layers, coverage, screenshots, commands |
| [sharepoint/SAP_LIST_BLUEPRINT.md](sharepoint/SAP_LIST_BLUEPRINT.md) | every SharePoint list and column (generated from the code) |
| `samples/quotes/` | sample supplier quotes + the Python tool's result (golden files) |

Behaviour reference: the Python tool in the `SAP_Projects` repo.
