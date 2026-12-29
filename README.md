# SAP Parts Automation

Power Apps code app (React + TypeScript, webpack) for new spare parts in SAP:
supplier quote (PDF / spare part list) -> fill the missing values in the app (or in an Excel) -> text file for the SAP script -> results on SAP Monitor -> master list.
Data in SharePoint lists (`APP_DATA_BACKEND=sharepoint`) or, without a `.env`, in the browser (starts empty). Same principles as `abf-tracker`.

Status: ready for go-live on SharePoint; until then the data is in the browser. The SAP script runs on the user's PC
(C48 = test, P50 = real). What was built when: [docs/PROGRESS.md](docs/PROGRESS.md). What is still open:
[docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md).

Every month the parts can be checked against an MB52 list from SAP. To practise there is a training app with made-up data.

Start the app on a Windows PC: `open-app-sharepoint.bat` (in Power Apps, with the real SharePoint lists) or `open-app.bat` (in the
browser only; its data stays in the browser unless `.env` says otherwise). See also [react-app/README.md](react-app/README.md).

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
| [docs/PROGRESS.md](docs/PROGRESS.md) | what was built, newest first |
| [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md) | what is not decided or not checked |
| [docs/RUNBOOKS.md](docs/RUNBOOKS.md) | what to do when something breaks |
| [docs/SAP_ROBOT.md](docs/SAP_ROBOT.md) | the SAP robot: Power Automate Desktop and the cloud flow |
| [docs/HARDENING_REPORT.md](docs/HARDENING_REPORT.md) | findings of the review and what was fixed; risky spots of the SAP script |
| [sharepoint/SAP_LIST_BLUEPRINT.md](sharepoint/SAP_LIST_BLUEPRINT.md) | every SharePoint list and column (generated from the code) |
| [sharepoint/CREATE_LISTS.md](sharepoint/CREATE_LISTS.md) | Power Automate flow that creates the lists from `sap-lists.json`; `connect-lists.ps1` connects them |
| `samples/reference/` | the Excel lists the start data is made from (`npm run seed`) |
| `samples/quotes/` | sample supplier quotes and the expected result (the tests read them) |
