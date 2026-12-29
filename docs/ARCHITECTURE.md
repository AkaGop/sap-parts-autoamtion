# Architecture: SAP Spare Part Creator code app

Status: as built (M9.12). Short overview for changing code: [CLAUDE.md](../CLAUDE.md). Decisions: [APP_DECISIONS.md](APP_DECISIONS.md).
Reference for structure and principles: `abf-tracker/react-app`.

## 1. Principles

1. **Same principles as ABF Tracker**: domain logic in pure TypeScript, a repository interface with
   swappable data backends (`local` now, `sharepoint` later, `dataverse` maybe), the signed-in Microsoft
   user, everything environment-specific in `.env` + `power.config.json`.
2. **Configuration over code**: everything that today lives in the Defaults sheet, CharMap, Material_Code,
   Tool_lines, Suppliers, Glossary or the master list "Columns (tool)" sheet is data the admin edits in the app.
3. **One source of truth per thing**: a part is one record from quote line to SAP number; no copies in files.
4. **SAP is behind one boundary**: the app only produces an _SAP hand-over_ (export file / "Ready for SAP"
   records) and accepts _SAP results_ (number, status, message). Manual, Python, PowerShell, PAD or the SAP
   connector can each sit behind that boundary without changing screens.
5. **Behaviour parity with the Python tool**: checks and parsers are ported with tests that compare
   against the Python results (golden files).
6. **SharePoint-ready from day one**: stable IDs, flat records, ISO dates, text choices, indexed filter
   columns, no assumption that a list fits in one request.

## 2. Layers

```
pages/ (screens)          React, ABF look; no business rules
   │
services/ (use cases)     "create parts from quote lines", "take the filled Excel", "take SAP results";
   │                      checks rights, applies status rules, writes the audit log
domain/ (pure TS)         types, checks, status machine, Use-for, supplier match, class and German suggestions,
   │                      duplicates, values for MM01, quote readers - no React, no I/O
repositories/             one interface + adapters: local (IndexedDB, memory in tests), sharepoint
```

Rule: `domain/` imports nothing from the other layers, so it is unit-tested in Node like ABF's domain tests.

## 3. Folder structure (as built, tidied in M8.0)

One rule per folder: **domain** is pure (no React, no I/O), **services** do the work with a `DataService`,
**pages** only show and call services, **ui** holds building blocks every page shares. A page never talks to a
repository directly, and `domain/` imports nothing from the other folders.

```
react-app/src/
  domain/          pure rules, tested in Node
    schema.ts, types.ts          every entity and field (also feeds the SharePoint list definitions)
    part-checks.ts, part-form.ts the part checks (Python validate_row port) and the form fields
    part-progress.ts, quote-stage.ts  what a part still needs; where a quote stands
    workflow.ts, permissions.ts, access-rules.ts   status changes, roles and rights
    duplicates.ts, supplier-match.ts, use-for.ts, translator.ts   checks and suggestions (Python ports)
    class-suggest.ts, to-fill.ts  class suggestions; the Excel to fill
    sap-*.ts                     SAP profile, MM01 values, text file, results, log, SAP Monitor
    master-list.ts, dashboard.ts, analytics.ts, list-stats.ts, dash-figures.ts, reference-*.ts, settings-registry.ts
    quotes/                      PDF / spare part list readers (Python ports - kept 1:1 for parity)
    text.ts, text-case.ts        small text helpers (asText / trimText, Title Case)
  repositories/    storage behind one interface (version check on every save)
    local/                       browser storage (IndexedDB) and the in-memory driver for tests
    sharepoint/                  one SharePoint list per entity, files in SAP_Files
  services/        one file per job: parts, workflow, quotes, to-fill, sap-export / sap-results / sap-monitor, master list,
                   reference data, import / export, backup, users, settings, audit (data-service.ts)
  pages/           one folder per menu entry; big screens are split into small files
    parts/                       PartsHome (three steps, QuoteBoard, FillPreview), PartDetail + PartForm +
                                 PartFormPanels, WorkflowBar, part-format.ts (labels, nav)
    monitor/                     SAP Monitor: one panel per run
    quotes/, sap/, settings/, reference/, dashboard/, masterlist/, help/
  ui/              shared building blocks: Panel / PageHead, Dialog, Confirm (instead of window.confirm),
                   Toasts, Tabs, SegFilter, Icon, ErrorBoundary, useLoad (load / error / retry),
                   useVirtualRows + SpacerRow (long lists), storage.ts (safe browser storage), themes
  shell/           menu routes, hash router, user menu
  app/, identity/, config/       app context, who is signed in, .env settings
  i18n/            every text on screen (en.ts) and the help topics (help.en.ts -> docs/HOW_TO_USE.md)
  seed/            start data: reference lists, roles, SAP profile
e2e/               Playwright: flows (*.e2e.ts), the smoke test, helpers (confirm.ts ...)
tests/             Vitest: unit (domain, components), data (services against the local and SharePoint drivers)
```

## 4. Data model

All records share: `id` (stable app ID, not the SharePoint item ID), `created_at`, `created_by`,
`modified_at`, `modified_by`, `version` (for "someone else changed this" checks).

### 4.1 Work data

**Part** (`SAP_Parts`) - one spare part from first idea to SAP number

| Group                   | Fields                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity / state        | `id` (e.g. `SP-2026-00042`), `status`, `sap_system` (C48/P50), `sap_profile_id`, `approval_required` (copied at submit)                                 |
| Basic data              | `desc_en` (40), `desc_de` (40), `de_state` (suggested / confirmed), `base_uom`, `material_group`, `class_name`, `part_category` (New part / Consumable) |
| Manufacturer / supplier | `manufacturer_name`, `mfr_part_no`, `manufacturer_no` (SAP supplier no.), `country_origin`, `comm_code`, `military`                                     |
| Purchasing / MRP        | `price` (EUR), `moq`, `planned_deliv_time`, `reorder_point`, `mrp_controller`, `purchasing_group`, `consignment`                                        |
| Texts / classification  | `po_text_en`, `po_text_de` (empty = template), `use_for` (lines), `extra_chars` (list of name=value)                                                    |
| Source                  | `quote_id`, `quote_line_id`, `src_desc`, `src_mfr_part`, `src_qty`, `src_ref`, `mnt_engineer`                                                           |
| Workflow                | `remarks`, `create_anyway` (duplicate override), `cancel_reason`, `cancelled_by/at`, `submitted_by/at`                                                  |
| SAP result              | `sap_matnr`, `sap_main` / `sap_new` / `sap_unv` (ok/failed), `sap_message`, `sap_created_by/at`, `handover_batch_id`                                    |

**Quote** (`SAP_Quotes`): `id`, `file_name`, `kind` (PDF / SPL Excel), `layout` (SCHMID / Stepan / Hirata /
general / SPL), `supplier_name`, `supplier_no`, `quote_no`, `quote_date`, `currency`, `valid_until`, `line_count`,
`check_count`, `uploaded_by/at`.

**Quote line** (`SAP_QuoteLines`): `id`, `quote_id`, `pos`, `supplier_part_no`, `mfr_part_no`, `description`, `qty`, `unit`,
`list_price`, `currency`, `discount`, `net_price_eur`, `moq`, `lead_time`, `ats_matnr` (already in SAP), `check`
(OK / NOTE / CHECK / IN_SAP), `check_message`, `part_id` (once taken).

**Hand-over batch** (`SAP_Handovers`, new): one export to SAP: `id`, `system`, `part_ids`, `file_name`,
`exported_by/at`, `imported_at`, `result_summary`. Lets us see which parts went out in which file and
read the results back safely.

**Master list row** (`SAP_MasterList`): the 24 columns of today's master list (Item no., supplier
description, supplier part no., manufacturer, ... AT&S SAP number, created by, date, supplier, country,
machine manufacturer, MNT engineer, comments, transfer flag) + `part_id`, `sap_system`.

### 4.2 Reference data (imported from Excel, editable)

| Entity         | Fields                                                                        | Source today              | Size today |
| -------------- | ----------------------------------------------------------------------------- | ------------------------- | ---------- |
| Class          | `class`, `keyword`, `language`, `type`, `active`                              | Material_Code.xlsx        | ~290       |
| Tool line      | `code`, `meaning`, `kind` (line / name / group / N/A), `members` (for groups) | Tool_lines.xlsx           | ~120       |
| Supplier       | `supplier_no`, `name`, `search_term`, `country`, `postal_code`, `city`, `por` | Supplier_Master_List.xlsx | ~3,400     |
| Supplier alias | `quote_name`, `supplier_no`, `country`, `manufacturer_name`, `note` (learned) | Suppliers.xlsx            | few        |
| Glossary term  | `en`, `de`, `note`, `source` (seed / learned), `sap_matnr`                    | Glossary_EN_DE.xlsx       | ~270       |
| CharMap entry  | `characteristic`, `part_field`                                                | CharMap sheet             | ~17        |
| Material group | `code`, `meaning`, `active`                                                   | Defaults / sheet          | 8          |
| Exchange rate  | `currency`, `rate_to_eur`, `valid_from`                                       | exchange_rates.txt        | few        |

### 4.3 Configuration and people

- **SAP profile** (per plant/system): the ~60 SAP default values from the Defaults sheet (plant 0230,
  storage location, warehouse, MRP/forecast profiles, valuation classes NEW/UNV, price control, views,
  date format, decimal separator, ...). A part points to one profile.
- **Settings**: five typed key/value settings in `settings-registry.ts` (type, default, help). The 13 fixed ones of
  before are constants in `fixed-values.ts` (decision 123).
- **User**: `email`, `name`, `roles[]`, `active`.
- **Role**: `name`, `permissions[]`, optional field rights (which field groups it may edit).
- **Audit entry**: `at`, `by`, `entity`, `record_id`, `action`, `changes` (field: old -> new).

### 4.4 Files

Quote files and attachments: in the SharePoint library `SAP_Documents` once an admin has switched it on (Settings > Data),
before that in the list `SAP_Files`, as text in pieces of 60,000 characters. The record says where its file is
(`$file` in `data_json`), so both places are always read. Text files for SAP and results of the robot stay in `SAP_Files`: the
cloud flow works there. Local mode: IndexedDB. Code: `library-files.ts`, `sharepoint-driver.ts`.
Kept are: the quote PDF or spare part list, attachments of parts, the text file for SAP
and the results the robot brings back. The results file you drop is read, not kept: its result per part is in the run.

## 5. Part status machine

```
[To fill] ──submit──> [Ready for SAP] ──text file──> [Sent to SAP] ──result──> [Created] (locked)
   ▲   ▲ (complete)       │        ▲                       │
   │   └──── send back ───┘        └── failed / already in SAP
   └── reopen ── [Cancelled] <── cancel (reason), from To fill or Ready for SAP
```

- One way of working, no approval step (decision 92). Rules: `domain/workflow.ts`.
- "Complete" = all checks pass (red errors block, orange warnings do not).
- Created = locked; admin correction only, logged.
- Every transition: permission check + audit entry.

## 6. Permissions

Permission keys and their labels: `domain/permissions.ts`. Roles get them in Settings > Roles & rights; the role Admin
always has all of them (decision 99). First-time setup only while the list of users is empty: then the signed-in person
has every right and becomes the first admin with the start data (M11.1).

## 7. Screens

| Menu        | Screens                                                                                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard   | parts per status, per week / month, suppliers and lines, waiting parts, lead time; over all parts of the master list: costs, suppliers, numbers, prices, times |
| Quotes      | upload, list, one quote with its lines, checks and the PDF                                                                                                     |
| Parts       | three steps: add quote, return the filled Excel, run in SAP; one line per quote; the page of one part                                                          |
| SAP Monitor | drop the results file, get the script; one panel per run; check against SAP (`#/sap-monitor/check`)                                                            |
| Settings    | general, SAP profile, reference data, roles & rights, users, audit log, error log, data (backup, restore, start fresh, changes made outside)                   |
| Help        | the topics of `i18n/help.en.ts`                                                                                                                                |

Not in the menu, open by link: the MM01 copy view (`#/sap/<part>`) and the master list (`#/master-list`).

## 8. Libraries

| Need               | Library                 | Why                                                                                                                  |
| ------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Read PDFs          | `pdfjs-dist`            | text with positions, runs in the browser                                                                             |
| Read / write Excel | `exceljs`               | keeps colours, dropdowns, comments (needed for SP_input_template-style files); SheetJS community cannot write styles |
| Big tables         | own `useVirtualRows`    | only the rows in view are drawn                                                                                      |
| Charts             | own `ui/charts.tsx`     | plain HTML / SVG                                                                                                     |
| Power Apps         | `@microsoft/power-apps` | sign-in, connectors                                                                                                  |

## 9. Risks and how we handle them

| Risk                                                                                    | Handling                                                                                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| pdf.js gives text differently from pdfplumber, so the ported parsers behave differently | build a small pdfplumber-like word/line layer first; golden tests on sample PDFs vs Python output |
| pdf.js worker / big bundle inside Power Apps hosting                                    | spike in Phase 0: load a PDF inside `pa app run` before porting parsers                           |
| SharePoint 5,000-item view limit (suppliers 3,400, master list growing)                 | indexed columns, paged reads, filter on server; designed now                                      |
| Two people editing the same part                                                        | `version` check on save; reload + redo message (as ABF)                                           |
| Deleting reference rows on import (decision 19)                                         | parts keep values as text; preview before delete; versioned copy of each imported file            |
| German suggestion without the local AI                                                  | glossary + learned terms only; AI option stays open                                               |

## 10. Quote reading and validation (industry-standard pipeline)

Checked against the real sample `Stepan offer 16621-1.pdf` (SAP_Projects `main`; copied to `samples/quotes/`). Today's Python reader works on
flattened text with one regex per layout. The app uses a staged pipeline instead, the usual pattern in
document-capture tools (extract -> classify -> parse -> normalise -> validate -> human review):

| Stage       | What it does                                                                                                                                   | Stepan example                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1 Extract   | pdf.js text **with positions** (page, x, y, font) -> words -> lines -> columns                                                                 | header row `Item Art.No. Description Quantity EUR Amount` found with its column x-ranges |
| 2 Classify  | supplier fingerprint (name, VAT no., header row); unknown -> general reader                                                                    | `Stepan GmbH` + `Art.No.` + VAT `ATU14736507` -> Stepan                                  |
| 3 Parse     | **declarative template per supplier** (anchors, column ranges, line patterns, continuation rules) - new suppliers = new template, not new code | item 1, Art.No. 10018994, continuation lines, mfr part `KQG2L12-02S`                     |
| 4 Normalise | numbers by locale (`1.155,48` -> 1155.48), units to SAP/ISO (`pcs.` -> PCE/PC), currency ISO 4217, dates ISO 8601, validity "30 Days" -> date  | 10 PC x 96.29 EUR, valid until 2026-10-30                                                |
| 5 Validate  | schema check per field (types, required) + business rules, each with severity ERROR / CHECK / NOTE                                             | see below                                                                                |
| 6 Review    | lines shown with colour, reason and **where it came from** (page + highlighted area in the PDF); user corrects before "Create parts"           | user sees "description German, 42 chars" and fixes it                                    |

**Business rules (document level)**: qty x unit price = line value (tolerance 0.01); sum of lines = net;
net + VAT = offer amount; VAT rate plausible; validity date passed -> CHECK; currency known with an exchange
rate; minimum order amount captured (Stepan: EUR 150) ; duplicate quote (same supplier + quote no.) -> warn.

**Business rules (line level)**: description present; EN description <= 40 chars; language detected
(German -> needs EN text); mfr part no. present; unit maps to an SAP unit; price > 0; part already quoted
with an AT&S number or already in master list / parts -> IN_SAP / duplicate warning.

**Also captured (today not read)**: payment terms (60 days net), Incoterms (DDP), minimum order amount,
contact person, inquiry reference.

**Python result for the sample (golden file for the TypeScript port)**: supplier Stepan GmbH, offer 16621-1,
30.09.2026, valid until 30.10.2026, EUR, net 962.90, offer amount 1155.48, 1 line: item 1, supplier part
10018994, mfr part KQG2L12-02S, "Edelstahl-Einschraubwinkel 360° schwenkbar", 10 PC x 96.29 = 962.90;
notes: description German, 42 chars > 40; document: total OK, CHECK validity expired.

**Tests**: every sample PDF gets a golden JSON (expected result). The test suite runs all samples on every
change, so a fix for one supplier can never silently break another (regression corpus).

- Audit log size (Phase 7): the viewer loads all entries in local mode; with SharePoint it must filter on the indexed `at`, `by`, `entity` columns server-side and page.
