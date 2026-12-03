# Plan: phases and milestones

Decisions: [APP_DECISIONS.md](APP_DECISIONS.md) · Architecture and data model: [ARCHITECTURE.md](ARCHITECTURE.md) ·
Tests and screenshots: [TEST_STRATEGY.md](TEST_STRATEGY.md)

## Ground rules

- **Local JSON first.** Everything runs in local mode (no `.env`): seed JSON from the real Excel files,
  browser storage, stand-in user, role switcher. SharePoint is designed in parallel
  (`sharepoint/SAP_LIST_BLUEPRINT.md` updated in every milestone) but connected only in Phase 7.
- **SAP ends at a file.** Export for SAP in SP_input_template format; SAP numbers come back by typing or by
  importing the filled file. SAP automation is Phase 8 (later).
- **No code until you start a phase.** Each phase starts on your "go".
- **Every milestone ends the same way** ("milestone gate"):
  1. `npm test` - all unit, component and golden tests green
  2. `npm run e2e` - Playwright end-to-end tests green
  3. `npm run build` - type check + production build green
  4. screenshots of every new/changed screen saved to `docs/screenshots/<milestone>/`
  5. `docs/PROGRESS.md` updated (what was done, test counts, screenshots, open points)
  6. commit + push to `power-app-migration`
  A milestone is not done while any of the six is missing.

## Overview

| Phase | Goal | Milestones |
|---|---|---|
| 0 | Foundation: app shell, data layer, seed data, test tooling | M0.1 - M0.4 |
| 1 | Setup and configuration: settings, SAP profile, roles, users, audit | M1.1 - M1.4 |
| 2 | Reference data + Excel import/export | M2.1 - M2.4 |
| 3 | Parts: entry, checks, German/English, workflow | M3.1 - M3.6 |
| 4 | Quotes: PDF/Excel reading pipeline, review, create parts | M4.1 - M4.5 |
| 5 | SAP hand-over + master list | M5.1 - M5.4 |
| 6 | Dashboard, polish, help, user test | M6.1 - M6.4 |
| 7 | SharePoint go-live (**done**, ready for the chosen site) | M7.1 - M7.4 |
| 8 | (later) SAP automation, triggers, notifications | open questions decide |

## Phase 0 - Foundation

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M0.1 Skeleton + spikes** | `react-app/` with webpack, TypeScript strict, ESLint/Prettier, Vitest, Playwright; Power Apps SDK; **spikes**: pdf.js worker reads the Stepan PDF in the browser, exceljs writes a styled file with a dropdown | build, lint, 1 smoke unit test, 1 e2e "app opens", spike tests (PDF text contains "Offer 16621-1", Excel file has fill + validation) | empty app |
| **M0.2 Shell + look** | ABF look (styles, kit components), top bar, left menu with all planned pages (placeholders), user menu, theme light/dark, text catalog `i18n/en.ts`, error boundary | component tests for menu/navigation; e2e: every menu entry opens its page; no hard-coded UI text (lint rule) | shell light + dark, each placeholder page |
| **M0.3 Domain types + data layer** | `domain/types.ts` (all entities), repository interface, local adapter (browser storage, version check), service factory, audit writer; `sharepoint/SAP_LIST_BLUEPRINT.md` v1 | repository contract tests (one suite every adapter must pass later), version conflict test, audit entry test | - |
| **M0.4 Seed data + identity** | `tools/seed-from-excel` converts the real Excel files to `public/seed/*.json`; seed loader; stand-in user + role switcher; "Reset test data" | seed tests: counts match Excel (classes ~290, tool lines ~120, suppliers ~3,390, glossary ~265...), required fields present, no duplicate keys | role switcher, data reset |

## Phase 1 - Setup and configuration

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M1.1 Settings registry + screen** | `settings-registry.ts` (key, type, default, validation, help, group); Settings page with groups: Workflow (approval on/off), Checks (duplicate modes, Use-for rules, supplier strict), Texts (PO templates, KO/ZH), MOQ mode, Master list, Export layout | every setting has default + validation; invalid values refused; e2e change + persist after reload | each settings group |
| **M1.2 SAP profile** | Editor for the ~60 SAP default values (HTB3 / 0230), grouped like the MM01 views, with the "check!" notes from today's Defaults sheet | values from seed equal the Defaults sheet; required SAP values cannot be emptied | SAP profile editor |
| **M1.3 Roles, permissions, users** | permission keys, roles editor (rights matrix), field rights (off by default), users list (email, name, roles, active), first-admin rule | permission matrix tests per key; UI hides/blocks actions without right; e2e role switch changes visible buttons | roles matrix, users |
| **M1.4 Audit log + backup** | audit log viewer (filter by who/what/when), JSON backup download / restore (local) | every write creates an audit entry; restore round-trip equals original | audit log, backup |

## Phase 2 - Reference data

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M2.1 Reference tables** | screens for classes, tool lines (+groups, N/A), material groups, exchange rates, CharMap: search, sort, add, edit, delete | CRUD tests per entity; Use-for group expansion equals Python `expand_lines` | each table |
| **M2.2 Suppliers + aliases + glossary** | big tables (virtualised, 3,400+ rows), supplier aliases (learned), glossary (seed / learned) | supplier match equals Python `SupplierMaster` on test cases; table stays fast with 5,000 rows (perf test) | suppliers, glossary |
| **M2.3 Import from Excel** | admin import per entity: drop file -> column mapping -> preview (new / changed / deleted) -> confirm; deleted rows removed (decision 19); imported file kept as versioned copy | import of every real Excel gives the seed result; preview counts correct; bad files refused with clear message | import wizard steps |
| **M2.4 Export to Excel** | export any reference table / view to Excel; versioned copy kept | exported file re-imports without changes (round trip) | export dialog |

## Phase 3 - Parts

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M3.1 Parts list** | status tabs, table (filter, search, sort, column choice, saved views), new part button | filter/sort tests; e2e create + find | parts list |
| **M3.2 Part form + live checks** | form grouped like SAP views; dropdowns (class with meaning, material group, Use for, supplier, unit); live checks = TypeScript port of `validate_row`, ClassList, ToolLines, supplier check, 40 chars, Use-for length | **parity tests**: same rows -> same errors as Python `validate_row` (fixture table of good/bad rows); every rule has a test | form with errors / clean |
| **M3.3 German + English suggestions** | EN->DE (port of de_translator glossary part) and DE->EN (glossary reversed); suggested/confirmed state; learned terms saved | parity tests vs Python translator on glossary cases; DE->EN cases incl. Stepan text | suggestion + confirm |
| **M3.4 Workflow** | status machine (To fill -> Ready for check -> Ready for SAP -> In hand-over -> Created; Cancelled with reason; send back); approval on/off; lock after Created, admin correction | every transition allowed/blocked per status + permission; locked part cannot be edited; audit per transition | each status, cancel dialog |
| **M3.5 Bulk edit + remarks + attachments** | select many -> set field; remarks; attachments (local: browser storage) | bulk edit changes only selected + audits each; attachment add/remove | bulk edit, attachments |
| **M3.6 Duplicate warning** | warn (orange) vs master list + parts: same mfr part no., same / similar description (modes from Settings) | scoring tests incl. Python `DuplicateChecker` similar-description rule | warning in form + list |

## Phase 4 - Quotes

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M4.1 Extract layer** | pdf.js -> words with positions -> lines -> columns (pdfplumber-like) | golden: Stepan text lines equal pdfplumber lines; column detection on header row | - |
| **M4.2 Classify + Stepan template** | supplier fingerprints; declarative template format; Stepan template; normalise (numbers, units, currency, dates, validity) | **golden test**: Stepan result equals `samples/quotes/*.python.json`; normaliser unit tests (`1.155,48`, `pcs.`, "30 Days") | - |
| **M4.3 SCHMID, Hirata, general reader, SPL Excel** | templates for SCHMID + Hirata, general reader, AT&S spare part list reader | golden test per sample (needs your sample files) | - |
| **M4.4 Validation + review screen** | document + line rules (ERROR/CHECK/NOTE, ARCHITECTURE section 10); upload drop zone; quote list; quote detail with lines, colours, reasons and PDF view with highlighted source area; duplicate-quote warning | rule tests (each rule positive + negative); e2e: drop Stepan PDF -> 1 line, notes shown | upload, quote detail, PDF highlight |
| **M4.5 Lines -> parts** | tick lines -> create parts prefilled (desc, DE/EN suggestion, unit, EUR price, MOQ, lead time, supplier no. via aliases); merged same parts | mapping tests vs Python `quote_transfer`; e2e quote -> part in To fill | create-parts dialog, new parts |

## Phase 5 - SAP hand-over and master list

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M5.1 Ready-for-SAP queue + copy view** | queue; part view in MM01 screen order with copy buttons; SAP system C48/P50 per part | e2e copy buttons; system rules | queue, copy view |
| **M5.2 Export for SAP** | hand-over batch; SP_input_template file (Parts, Defaults from SAP profile, CharMap, dropdowns, colours); parts -> "In hand-over" | **compat test**: exported file passes the Python tool's `--validate` (run in CI with Python) and matches the template columns | export dialog, file preview |
| **M5.3 SAP results back** | type SAP number or import the filled file (match by batch + row); status Created/failed; lock | import tests: all created / partial / wrong file / changed rows | import results |
| **M5.4 Master list** | automatic row on Created (port of `master_list.build_entry`, column mapping from Settings, P50 only); master list page; Export to Excel (versioned) | parity vs Python `build_entry`; P50-only rule; export round trip | master list, export |

## Phase 6 - Dashboard and polish

| Milestone | Content | Tests | Screenshots |
|---|---|---|---|
| **M6.1 Dashboard** | 6 views: per status, per week/month, per supplier/line, missing/waiting, quote-to-SAP lead time, quotes with CHECK | calculations unit-tested on fixed data | dashboard |
| **M6.2 Quality pass** | keyboard use, empty/error/loading states, accessibility (axe), performance with large data | axe checks in e2e (no serious issues); perf budget | key screens |
| **M6.3 Help + docs** | Help page, README, HOW_TO_USE, admin guide | doc links checked | help |
| **M6.4 User test** | you run the full flow with real data; fixes | full e2e "quote to master list" | final set |

## Phase 7 - SharePoint go-live (done, decisions 71-72)

M7.1 list creation script + `CREATE_LISTS.md` · M7.2 SharePoint adapter (passes the same repository contract
tests as local) · M7.3 connect + `pa app push` + `GO_LIVE.md` / `IT_REQUIREMENTS.md` · M7.4 first data load + go-live.

## Phase 8 (later) - SAP automation

Decided by the open questions (connector / PowerShell / PAD, triggers, notifications). The hand-over boundary
(export file + results import) stays, so the app does not change.
