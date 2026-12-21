# SAP Parts Automation

Power Apps code app (React + TypeScript, webpack) that replaces the Python "SAP Spare Part Creator":
supplier quote (PDF / spare part list) -> Excel to fill -> text file for the SAP script -> results on SAP Monitor -> master list.
Data in SharePoint lists (`APP_DATA_BACKEND=sharepoint`) or, without a `.env`, in the browser (starts empty). Same principles as `abf-tracker`.

Status: ready for go-live on SharePoint; until then the data is in the browser. The SAP script runs on the user's PC
(C48 = test, P50 = real). What was built when: [docs/PROGRESS.md](docs/PROGRESS.md). What is still open:
[docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md).

Start the app: `open-app.bat` on a Windows PC, or see [react-app/README.md](react-app/README.md).

| Document | What is in it |
|---|---|
| [CLAUDE.md](CLAUDE.md) | start here to change the code: workflow, layers, where things are, rules |
| [docs/SAP_SCRIPT.md](docs/SAP_SCRIPT.md) | the SAP script: how to run it and what it does |
| [docs/HOW_TO_USE.md](docs/HOW_TO_USE.md) | user guide (the same topics as Help in the app) |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | setup, roles, reference data, settings, backup, trouble |
| [docs/GO_LIVE.md](docs/GO_LIVE.md) | SharePoint go-live step by step (lists, connect, publish, start data) |
| [docs/IT_REQUIREMENTS.md](docs/IT_REQUIREMENTS.md) | what to ask IT for (code apps, licences, site) |
| [docs/APP_DECISIONS.md](docs/APP_DECISIONS.md) | everything decided + open questions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | layers, folders, data model, status flow, permissions, screens, quote pipeline, risks |
| [docs/PLAN.md](docs/PLAN.md) | phases and milestones, milestone gate (tests + screenshots) |
| [docs/TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | test layers, coverage, screenshots, commands |
| [sharepoint/SAP_LIST_BLUEPRINT.md](sharepoint/SAP_LIST_BLUEPRINT.md) | every SharePoint list and column (generated from the code) |
| [sharepoint/CREATE_LISTS.md](sharepoint/CREATE_LISTS.md) | Power Automate flow that creates the lists from `sap-lists.json`; `connect-lists.ps1` connects them |
| `samples/quotes/` | sample supplier quotes + the Python tool's result (golden files) |

Behaviour reference: the Python tool in the `SAP_Projects` repo.
