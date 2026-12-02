# SAP Spare Part Creator -> Power Apps code app: decisions

Status: planning. No code until a phase is started. Reference project for principles: `abf-tracker`. Behaviour reference: the Python tool in `SAP_Projects` (`main`).

## Agreed

| # | Topic | Decision |
|---|---|---|
| 1 | App type | Power Apps **code app**, React 18 + TypeScript, same principles as ABF Tracker |
| 2 | Build | **webpack only** (same as ABF; ABF tried Vite and dropped it); tests on Vitest |
| 3 | Python GUI | Completely replaced by the app. Users need no Python, no install, no .bat files |
| 4 | SAP creation | Not possible from the browser (SAP GUI Scripting is Windows COM). For now **manual** in MM01; see open questions |
| 5 | Quote PDF reading | Parsers (SCHMID, Stepan, Hirata, general reader, checks) ported to **TypeScript** (pdf.js). AT&S spare part lists (Excel) read with SheetJS. Manual upload in the app for now |
| 6 | Data storage | **SharePoint lists**, designed for a later move to Dataverse |
| 7 | Local testing | **Local mode** like ABF: no `.env` = JSON test data in the browser, fake signed-in user, role switch for testing |
| 8 | Scope v1 | All 5: parts entry + checks, quote import + To-fill, reference data, Ready-for-SAP queue, master list |
| 9 | Roles | Yes. Roles (e.g. manager, admin, key user) and their rights defined later, configurable (Users list + Settings) |
| 10 | Approval step | Configurable on/off in Settings; approving role set later |
| 11 | Workflow | To fill -> (Ready for check -> Approved, if approval on) -> Ready for SAP -> Created; or Cancelled |
| 12 | Look & layout | Same look, menu and style as ABF Tracker |
| 13 | Language | English now; all texts in one place so German can be added later |
| 14 | SharePoint site | Central setting, chosen at go-live |
| 15 | Lists | 12 lists + 1 library (below); material groups and exchange rates inside Settings for now |
| 16 | Master spare part list | **Replaced** by list `SAP_MasterList`, with **Export to Excel** |
| 17 | Excel exports / master file | Saved to a SharePoint document library **with versioning** |
| 18 | First load + updates | Admin **Import from Excel** screen in the app (first load and later updates), preview of new/changed/removed before saving |
| 19 | Rows missing in an import | **Deleted**. Created parts keep their values as plain text; versioned file is the backup |
| 20 | Dashboard | All: parts per status, created per week/month, per supplier / tool line, what's missing and who waits, quote-to-SAP lead time, quotes with CHECK problems |
| 21 | Field rights per role | Everyone fills everything for now; configurable in Settings later |
| 22 | Duplicate warning | Against `SAP_MasterList` + `SAP_Parts` (manufacturer part no., similar description): **warn only** (orange), user may continue |
| 23 | SAP system | Each part records its system (**C48 test / P50 production**) with its SAP number; test parts kept separate |
| 24 | After creation | Part **locked**; only admin can correct, change logged |
| 25 | Unneeded parts | **Cancelled** with reason; hidden from work lists, kept for history |
| 26 | Attachments | Files per part (datasheet, photo, drawing) in the SharePoint library |
| 27 | Comments | One free **Remarks** field per part |
| 28 | Bulk edit | Select several parts and set a field for all at once |
| 29 | Devices | Designed for PC; opens on phone via Power Apps but not optimised |
| 30 | Manual SAP help | Part page with copy buttons in SAP screen order + **Export for SAP** (Excel, SAP field order) |
| 31 | SAP numbers back | Typed in by hand **or** imported from the filled export file |
| 32 | Repo | App lives in its own repo **`sap-parts-autoamtion`** (branch `power-app-migration`); layout `react-app/`, `sharepoint/`, `docs/` like ABF. The Python tool stays in `SAP_Projects` (stop-gap and reference) |
| 33 | Plants | **HTB3 / plant 0230 only**: one SAP profile; a hidden plant field per part keeps a later second plant cheap |
| 34 | Users / volume | ~10 users, rarely at the same time -> **SharePoint lists only** (no one-document JSON mode); simple version check on save |
| 35 | Test data | Local seed JSON made from the **real** Excel files in the repo |
| 36 | Quote samples | Sample PDFs go into the repo (first: `Stepan offer 16621-1.pdf`); each gets a golden result for regression tests |
| 37 | Quote reading | Staged pipeline: extract with positions -> classify supplier -> template per supplier -> normalise -> validate (ERROR/CHECK/NOTE) -> review with PDF highlight (ARCHITECTURE.md section 10) |
| 38 | German supplier texts | Supplier text kept as **German** description; app **suggests an English** one (glossary reversed), user confirms |
| 39 | Export for SAP | **SP_input_template format** (sheets Parts, Defaults, CharMap): works with today's Python tool as a stop-gap, or for manual creation; SAP numbers imported back from the same file |
| 40 | Way of working | Phase/milestone plan; after every milestone: full test suite + screenshots, committed (see PLAN.md, TEST_STRATEGY.md) |
| 41 | Settings vs SAP profile (my judgement, M1.1) | Rules the Python tool also reads from the Defaults sheet (Use-for required/length, supplier strict, material groups, translate, PO text templates, extra languages, MOQ, master list systems/names, allowed systems) are **stored in the SAP profile** and edited on the Settings screen. One place only, and Export for SAP writes them unchanged. App-only settings (approval, cancel reason, duplicate warnings, export file name) are rows in `SAP_Settings` |
| 42 | Validation messages (my judgement) | Messages from domain rules (settings, record checks) are English in the domain code for now; they move to the text files together with German (open question 7 / decision 13) |
| 43 | Smoke test | `npm run smoke` runs the main flow on the **production build** at the end of every phase (part of `npm run check`) |
| 44 | "Use for" groups with a comma (my judgement, M2.1) | A group name containing a separator, e.g. `Buffer (DFX,UBY)`, is recognised as the group and expands to its lines. The Python tool splits it at the comma first and gives `(DFX, BUFFER, UBY)`. Everything else matches Python exactly (parity test on 90 cases from the real Tool_lines.xlsx) |
| 45 | Reference list rules (my judgement, M2.1) | On top of the schema: class `ECL_B_` + 8 digits; tool-line codes upper case without `, ; ( )`; a group needs 2+ known lines and a name with 4+ letters; material group 4 digits; currency 3 letters, not EUR, rate > 0; CharMap target must be a column of the SAP template; supplier no. 4-10 digits (as the Python tool); country 2 letters. Every row of the real Excel files passes them. A tool line used by a group cannot be deleted |
| 46 | Supplier search (my judgement, M2.2) | Port of Python `SupplierMaster.find / best` (same words, legal forms, scores 100 / 80 / 50, +5 country, "clear match only without a rival"); parity test on 434 cases from the real master list. Equal scores are ordered by name, then number (Python: file order - the app has no file order). Big lists (suppliers, glossary) draw only the visible rows |
| 47 | Import columns (my judgement, M2.3) | Columns are found by their **header words**, as the Python tool does (e.g. "supplier_number", "searchterm") - no manual column mapping step. A file without a needed column is refused with the column name. One file per list (materials groups and CharMap from SP_input_template.xlsx, exchange rates from exchange_rates.txt) |
| 48 | Import copy of the file (my judgement, M2.3) | Every import writes one audit entry with the **file name, size and SHA-256** plus the counts, and one audit entry per changed / deleted row (new rows: one entry). Storing the file itself is for the SharePoint document library (Phase 7). Imports keep texts as in the file (only trimmed). A file with any row problem imports nothing; a conflict stops the import and importing again finishes it |
| 49 | Export to Excel (my judgement, M2.4) | Each list is exported in the **layout of the file it is imported from** (same sheet names and headings), so it can be edited in Excel and imported again; round trip = no changes (tested for all 8 lists). App-only fields go into extra columns the importer reads when present and today's files simply don't have: `Active (Y/N)`, a tool line's `Kind`, glossary `SAP number` / `Note`, `CUR=rate @YYYY-MM-DD`. Not carried: a group's meaning text (it is rebuilt from its lines). Material groups and CharMap export as their own small files (not the whole SP template). Everybody who can see a list can export it; each export is in the audit log |
| 50 | Reference rows that parts use (answer to open question 12) | A class, material group, tool line or supplier that **any part uses cannot be deleted - it is deactivated** (Active = off): the parts keep the value, new parts are not offered it. Delete shows "used by N part(s) - Deactivate". An import's "not in the file" rows are deactivated instead of deleted when parts use them. Suppliers got an Active field for this. Groups are never stored in parts (they are expanded), so a group can be deleted; a line used by a group cannot |
| 51 | Supplier numbers with unreadable names (answer to open question 13) | The 161 numbers of sheet `Removed_PDF_Artifacts` are **imported as suppliers** named "(name unreadable in the SAP export)" (3,391 + 161 = 3,552). As in the Python tool they count as existing, but the name search never offers them; found by number in the table search. Deactivated suppliers are not offered by the name search either |
| 52 | Demo parts (my judgement, M3.1) | Local test data gets **16 made-up demo parts** in every status, built from the real classes, material groups, suppliers and tool lines (`src/seed/demo-parts.ts`), so lists and screens can be tried. Not real data; SharePoint starts without them |
| 53 | Parts list views (my judgement, M3.1) | The open tab, filters, sort and columns are remembered **per person in this browser**; **saved views** (max. 30, by name) too. Shared team views would need a list in SharePoint - later if wanted. Search: every typed word must appear (any order) in text, part numbers, SAP number, ID, class, Use for |
| 54 | Part form checks (my judgement, M3.2) | Live checks = Python `validate_row` (same rules, order and messages, incl. difflib "did you mean"). Errors do **not** block saving a draft; they will block "Ready for check" (M3.4). A **deactivated** class, tool line, material group or supplier is a **warning**, not an error, so older parts are not blocked. Saving writes the cleaned SAP values (class code, expanded Use for "DSM, ECP", 4-digit material group, supplier number, country in capitals). Numbers are read like Python (1,5 / 1.234,56). Units: picker with common SAP units, any 1-3 letter unit can be typed (Python has no unit list). Editable in To fill and Ready for check only |
| 55 | Description suggestions (my judgement, M3.3) | EN -> DE = Python de_translator glossary part (learned pairs, glossary phrases, codes kept, position words at the end, capitals, shortened to 40). The **local AI (Ollama) is not ported** (nothing to run it on in M365 without premium) - unknown words stay and are listed. The 46 terms built into the Python tool but missing in Glossary_EN_DE.xlsx, plus 5 terms for German supplier texts (Stepan), are **normal glossary rows** (no hidden list); a glossary import never removes them. A learned pair and a glossary term may have the same English (two lists, as in Python). DE -> EN = the glossary reversed (per German word: English without abbreviation dot, then fewest words, then A-Z; two-part German compounds split; position words first). A used suggestion stays **"not confirmed"** until a person confirms or edits it, and that is an error (Python stops such a row). Pairs are **learned when the part is created in SAP** (as in Python; M5) |
| 56 | Workflow details (my judgement, M3.4) | Submit and approve need **all checks passed** on the saved part (red errors block, orange warnings do not; unsaved changes must be saved first). Approval off: submit -> Ready for SAP. **Send back** (Ready for check / Ready for SAP -> To fill) and **cancel** (To fill / Ready for check / Ready for SAP) need a reason (same minimum length setting); the send-back reason is added to the remarks. **Reopen** (Cancelled -> To fill) with the right `parts.cancel`. Editable: To fill and Ready for check. Ready for SAP / In hand-over / Cancelled are read-only; Created only via **admin correction** (`parts.admin_correct` + reason, logged; SAP itself is not changed). Each status change writes one "Status" audit entry with the reason. The approver may be the submitter (no four-eyes rule yet - open question 14) |
| 57 | Remarks, attachments, bulk edit (my judgement, M3.5) | **Remarks** are an append-only log in the part's Remarks field, one line "YYYY-MM-DD name: text" (max. 500 characters each), added in **every status** by anyone who may edit, submit, approve or send back; old lines are never changed (send back / cancel reasons go there too). **Attachments** live in their own list `SAP_Attachments` (later a document library; the file is stored as base64 locally, the audit log only says "(file, N characters)"): PDF, pictures, drawings (DWG, DXF, STEP, IGES), Office, text; max. 10 MB each, 20 per part; type checked by file ending; adding / removing needs parts.edit and is refused on cancelled parts, allowed on submitted / created parts (a datasheet can come later). **Bulk edit** (right parts.bulk_edit): one field from a fixed list of 17 on the selected parts; each part is cleaned and saved on its own (same rules as the form, version check, own audit entry) plus one summary entry; parts not in To fill / Ready for check are **skipped with the reason**, not refused as a whole; a value that is not a number stops before anything changes |
| 58 | Duplicate warning (my judgement, M3.6) | The Python `DuplicateChecker` rules are ported 1:1 (exact, separator-tolerant, written-differently, part number inside a longer one, part number in an old description, same / similar description with max. 5 listed) - but instead of the SAP F4 search they run over the **master list** (SAP number) and the **other parts** (cancelled ones and parts already in the master list left out, the part itself never). As the settings offer only WARN / OFF it is always an **orange warning that does not block** submit; the setting "similar words" sets how many leading words the description search uses (Python: 2). The form runs the full check live; the parts list shows a flag only for the **same** part number (letters + digits) or the **same** description, so it stays fast with thousands of parts. A check in SAP itself (MM03) stays with the SAP hand-over (Phase 5 / 8) |
| 59 | Four-eyes rule (answer to open question 14) | **No four-eyes rule:** the person who submitted a part may also approve it, if they have both rights. Every submit and approve is in the audit log with name and time |
| 60 | Quote readers (my judgement, M4.2) | The Python readers are ported **1:1** (same rules, notes and numbers; parity tests against Python with the same input). A supplier template = **fingerprint** (texts that must all be on the PDF, Python order: SCHMID, Stepan, Hirata) + a **table of document fields** (pattern -> field) + a line reader; a new supplier is a new template, not a change to the others. Line readers stay code where the Python reader uses positions (Hirata) or continuation rules (Stepan) - a fully declarative format would not cover these without losing parity. Unknown layouts go to the general reader; **no local AI step** (decision 55). The check "validity expired" uses the day of reading. Fields the Python tool did not read (payment terms, Incoterms, minimum order amount, VAT, inquiry) are read in addition, dates are stored as ISO dates |
| 61 | Quote checks and review (my judgement, M4.4) | Each finding has a level: **Error** (cannot become a part as it is: no description, no price, price 0, nothing read), **Check** (look at it: sum of lines <> net total, net + VAT <> offer amount, unusual VAT rate, validity expired, older than a year, no currency / no exchange rate, same supplier + quote number uploaded before, description > 40, German description, no supplier / manufacturer part number, unit not an SAP unit, qty x price <> line value, kit, Japanese model number, part number already in the master list or a part), **Note** (good to know: minimum order amount, price per N units, merged lines, new layout). The line result is the worst level; a line the supplier quotes with an AT&S number is **In SAP** (unless it has an error). A quote is **kept even with errors** (scanned PDF = quote with 0 lines and an error), so the file is not lost. Net EUR per unit = price / price unit x (1 - line or document discount) x exchange rate. Upload: PDF and AT&S spare part list .xlsx only, max. 15 MB, right `quotes.upload`; the file is kept with the quote (local: base64, not in the audit log). The supplier number comes from the **supplier aliases** first (all alias words in the name), then the supplier list (score 80+). The PDF view highlights the row of the selected line (found by part number, else first description word, in reading order). Deleting a quote deletes its lines; parts created from it stay |

## SharePoint lists (draft)

| # | List | Content | Replaces |
|---|---|---|---|
| 1 | SAP_Parts | One row per spare part, all fields, status, SAP number + system | SP_input_template.xlsx, To-fill files |
| 2 | SAP_Quotes | One row per uploaded quote | - |
| 3 | SAP_QuoteLines | Lines read from quotes + check result | Quotes_extracted_*.xlsx |
| 4 | SAP_Classes | Allowed classes + meaning | Material_Code.xlsx |
| 5 | SAP_ToolLines | Lines, groups, names for "Use for" | Tool_lines.xlsx |
| 6 | SAP_Suppliers | SAP supplier master | Supplier_Master_List.xlsx |
| 7 | SAP_SupplierAliases | Quote name -> SAP supplier no. (learned) | Suppliers.xlsx |
| 8 | SAP_Glossary | EN -> DE terms (learned) | Glossary_EN_DE.xlsx |
| 9 | SAP_MasterList | Master spare part list | Spare_Part_Master_List_HTB3.xlsx + flow |
| 10 | SAP_Users | Users and roles | - |
| 11 | SAP_Settings | Defaults, approval on/off, role rights, material groups 3601-3608, exchange rates, MOQ mode, SAP systems | Defaults sheet, exchange_rates.txt |
| 12 | SAP_AuditLog | Who changed what, when | - |
| + | Library SAP_QuoteFiles | Quote PDFs/Excel, part attachments, versioned exports | Local folders |

## Possible / not possible (M365 + Power Platform only, no premium)

- Possible: everything users do today except typing into SAP (entry, checks, PDF/Excel reading, To-fill, German suggestion, reference data, master list, roles, audit, exports, dashboard).
- Not possible: creating materials in SAP, live SAP duplicate search, PO text read-back from MM03, the "local AI" German fallback.

## Open questions

1. **SAP step (automation):** manual (now) / Power Automate Desktop (RPA licence) / scheduled PowerShell script on one PC with synced folder / SAP ERP or OData connector (premium + data gateway + SAP user; check BAPIs for classification, PO texts, UNV/NEW).
2. **Triggers:** SharePoint upload or "Ready for SAP" starting the SAP step (Power Automate).
3. **Notifications:** email / Teams via Power Automate - later.
4. **Role names and rights:** who can do what (incl. approver, field rights).
5. **SharePoint site** for go-live.
6. Does AT&S already have an on-premises data gateway / SAP connectors? SAP ECC or S/4HANA?
7. German fallback instead of local AI (AI Builder / Azure OpenAI, premium) or glossary only.
8. More sample quote PDFs needed (SCHMID, Hirata, unknown supplier, AT&S spare part list Excel) to test the TypeScript parser port against the Python results.
9. **Duplicate check in the app (decision 22):** warn on same manufacturer part no. and on same first N words of the description (N = 2, setting). Python's SAP-side F4 check (STOP/WARN/OFF) stays in the profile for the Python tool. OK, or should the app also be able to *stop* a duplicate?
10. **Cancel reason minimum length:** set to 5 characters by default (setting). Change if wanted.
11. **SAP values marked "check!" in the Defaults sheet** (4): `storage_type`, `stock_removal`, `stock_placement` (E23 or E20?) and `unv_price_control` (V or S?). The app shows them with a "check!" flag and an "Only values to check" filter; please confirm in SAP and remove "check!" from the note.
12. ~~**Deleting reference rows:** a deleted class / material group / tool line stays in parts that already use it (they keep their value). Should the app instead only allow *deactivating* (Active = off) rows that parts use? Today: delete is allowed except tool lines used by a group.~~ **Answered: deactivate (decision 50).**
13. ~~**161 supplier numbers with unreadable names** (sheet `Removed_PDF_Artifacts` of Supplier_Master_List.xlsx): the Python tool still accepts these numbers ("exists, name unreadable"). The app does not import them yet, so they would count as unknown. Import them as suppliers with name "(unreadable in the export)", or get a clean export from SAP?~~ **Answered: import them (decision 51).**
14. ~~**Four-eyes rule for approval:** today the person who submitted a part may also approve it (if they have both rights). Should approve be blocked for the submitter?~~ **Answered: not blocked** (decision 59).
15. **Real sample quotes:** only the Stepan offer is a real PDF. SCHMID, Hirata, the general reader (German table, English blocks) and the AT&S spare part list are tested with **synthetic samples** (`samples/quotes/synthetic/`, made-up data in the layouts of the Python readers, the SAT and Hirata ones built from the raw text the Python tool saved). Please send real PDFs (SCHMID, Hirata, SAT, others) and a real spare part list - each one becomes a golden test so a fix for one supplier never breaks another.
