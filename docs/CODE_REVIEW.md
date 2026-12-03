# Code review and refactoring (M8.0, 2026-12-03)

Whole `react-app/src` reviewed for simplicity (KISS), reuse, maintenance and scalability. What was changed is
listed first; what is recommended but not done yet follows with the reason. Questions and things I am not sure
about are in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

**Overall:** the layers are clean - `domain/` is pure, pages never use a repository directly, services hold the
rules, every text is in `i18n/en.ts`. The problems were mostly copies of small helpers, two very large screens,
and lists that draw or read more than they need. Nothing needed a rewrite.

## Done in this round

| # | What | Why (principle) | Effect |
|---|------|-----------------|--------|
| 1 | **Master list draws only the rows in view** (`useVirtualRows`, as the parts list) and builds each row's search text once per load | scalability | opening 2,000 rows: 2-6 s -> 0.3 s; search 1 s -> 0.04 s (performance test) |
| 2 | **Parts list reads the parts once** - the duplicate check reuses them (`loadPartRules(ds, parts)`) | scalability | half the reads of the biggest list each time the page opens (matters on SharePoint) |
| 3 | **`ui/Confirm.tsx` instead of `window.confirm`** (6 places: delete quote, reset test data, delete role, load start data, restore backup, remove attachment) | reliability, one look | browser pop-ups may be blocked inside Power Apps (iframe); the app's dialog always works, is styled and accessible |
| 4 | **`ui/storage.ts`** - one safe wrapper for browser storage (5 files had their own try/catch) | DRY | a damaged stored list setting no longer crashes the Parts page (`JSON.parse` was unguarded) |
| 5 | **`ui/SpacerRow.tsx`** - the empty rows around a long list (3 copies) | DRY | one place for the virtual list markup |
| 6 | **`domain/text.ts`** (`asText`, `trimText`) - 5 copies of "value as text" | DRY | same rule everywhere (Python `cell_str`) |
| 7 | **Parts list split**: toolbar (search, filters, columns, saved views) -> `PartsToolbar.tsx` | small files | PartsList 695 -> 540 lines |
| 8 | **Part form split**: progress and duplicates boxes -> `PartFormPanels.tsx`, one `fieldId()` | small files | PartForm 606 -> 525 lines |
| 9 | **Master list uses `useLoad`** (load / error / retry) instead of its own copy | reuse | one loading pattern |
| 10 | **Removed the M0 spikes** (`src/spikes`, `#/checks` page, their tests) - the real PDF / Excel code lives in `services/` and is tested there | YAGNI | 274 lines less, one hidden page less |
| 11 | **One UI folder**: `components/ErrorBoundary` -> `ui/` | clear structure | `components/` held one file |
| 12 | **ARCHITECTURE.md folder map** rewritten from the Phase 0 plan to the real structure | maintenance | new developers find things where the doc says |
| 13 | Informing dialogs show one **Close** button (no Cancel next to Close); the "test data loaded again" message is a toast (the menu closes when the confirm dialog opens) | UX consistency | |

## Recommended next (not done yet)

| # | What | Why not now |
|---|------|-------------|
| A | **SAP hand-over pages** (`pages/sap/*`, `sap-export-service`, `sap-results-service`): remove the hand-over record (HO-...) and match results by part no. + description | approved as the next page round - refactoring these files now would be thrown away |
| B | **Typed create / update** for repositories: 60 `as never` casts come from `NewRecord<E>` / `Patch<E>` being stricter than what services build. A small typed helper per entity would let TypeScript check these writes | touches every service; worth a round of its own with the data tests as safety net |
| C | **`useLoad` on the other screens** that still have their own loader (part detail, quote detail, PDF view, start data panel, export dialog) | low risk but many screens; best done when each page is reviewed (SAP pages are rewritten anyway) |
| D | **Part rules cached per session** (classes, lines, suppliers, glossary, master list): each part opened reads them again. On SharePoint the 10 s read cache helps, but Save and next through 20 parts still reads the master list many times | needs a clear "reference data changed" signal; see the question about list sizes |
| E | **Server-side filtering on SharePoint** for the parts list (status is a mirror column) instead of reading all parts and filtering in the browser | only needed above a few thousand parts - depends on the expected numbers (open question 2) |
| F | **PartsList table** (rows, cells, next step) into its own file | the list is readable at 540 lines; split when it grows again |
| G | **en.ts** (850 lines) split per page | one file is still easy to search; split when a second language comes |
| H | **Quotes show internal quote ids** (Q-2026-118) in the head, list and delete question - same rule as SP-... (decision 74) | UX change: to be asked in the Quotes follow-up, not changed silently |

## Not changed on purpose

- `domain/quotes/*` (PDF and spare part list readers) stay line by line like the Python tool, so results can be
  compared (parity tests); tidying happens in `services/quote-service.ts`.
- The local and SharePoint drivers keep one repository contract (same tests for both) - no shortcuts per backend.
