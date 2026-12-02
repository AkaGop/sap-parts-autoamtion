# Progress

## M0.3 Domain types + data layer - done (2026-12-02)

**What was built**
- `src/domain/schema.ts`: the **whole data model defined once** - 18 entities with every field (type, required, max length, choices, indexed, unique). Record types (`src/domain/types.ts`) are **derived** from it, so code and model cannot drift apart.
- `src/domain/validate-record.ts`: schema checks every backend runs before saving (required, type, length, choices, ISO dates, unknown fields).
- `src/repositories/repository.ts`: the data interface (list with filter / search / sort / paging, all, get, create, update, remove, count). Screens and services only use this.
- Local backend: `LocalRepository` on a storage driver - **IndexedDB** in the browser (no 5 MB limit, survives reloads), memory for tests. Unique checks (ignoring case/spaces), readable ids for parts / quotes / hand-overs (`SP-2026-00001`), random ids elsewhere.
- **Parallel-edit check**: every record has a `version`; saving an old version fails with `ConflictError` carrying the newest record (also when it was deleted meanwhile).
- `src/services/data-service.ts`: one entry to all data; **every create / update / delete writes an audit entry** (who, when, field: old -> new). Audit log is read-only; services can add entries (status changes, imports).
- `src/config/app-config.ts` (`APP_DATA_BACKEND=local|sharepoint`), `service-factory.ts` (SharePoint backend comes in Phase 7).
- **`sharepoint/SAP_LIST_BLUEPRINT.md` v1**, generated from the schema (`npm run blueprint`); a test fails if it is out of date.

**Lists: 18, not 12.** Small lookups (material groups, exchange rates, CharMap, SAP profiles, roles, hand-overs) are their own small lists - simpler and safer than packing them into Settings. ABF Tracker has 19. They can still be merged if you prefer fewer lists.

**Milestone gate**
| Check | Result |
|---|---|
| `npm run lint` | passed |
| `npm test` | 80 passed (10 files): **repository contract 15 tests x 2 backends** (memory, IndexedDB), IndexedDB persistence / parallel ids / clear (3), schema rules + blueprint up to date (5), field checks (18), record types (2, compile-time), config (2), plus M0.1/M0.2 tests |
| `npm run build` | passed |
| `npm run e2e` | 10 passed (unchanged screens) |
| `npm run screenshots` | no new screens in M0.3 (data layer only); M0.2 set re-taken unchanged |

## M0.2 Shell + look - done (2026-12-02)

**What was built**
- ABF look: `src/styles/abf.css` = ABF Tracker stylesheet sections 1-4 (tokens, base, components, shell), copied unchanged; ABF icon set (`src/ui/icon-paths.ts`, 49 icons).
- App shell like ABF: top bar (brand, Help, next-theme button, user menu), left menu with all planned pages, collapse button (remembered), skip link, one error boundary per page.
- 4 themes as in ABF (Dark default, Light, Copper, High contrast), personal pick remembered in this browser.
- Hash routing (`#/parts`), browser back/forward, unknown page -> message + dashboard, page title per page.
- Placeholder page for each menu entry, saying which milestone fills it. M0.1 checks moved to `#/checks`.
- Text catalog `src/i18n/en.ts` + `t()` with placeholders; ESLint rule `react/jsx-no-literals` blocks literal UI text in screens (German later = second file).
- Kit components with ABF markup: Panel, PageHead, Empty.

**Milestone gate**
| Check | Result |
|---|---|
| `npm run lint` | passed (incl. no-literal-text rule; checked that it catches a literal) |
| `npm test` | 20 passed (6 files): shell (6), routes (5), text catalog (3), error boundary (1), pdf.js (4), exceljs (1) |
| `npm run build` | passed |
| `npm run e2e` | 10 passed: opens on dashboard, every menu entry opens its page, Help from top bar, theme survives reload, collapse survives reload, back/forward, **accessibility (axe) on every page in dark + light: no serious/critical issues**, pdf.js + exceljs checks |
| `npm run screenshots` | 13 saved |

**Screenshots** (`docs/screenshots/M0.2/`)
- `01-shell-dark|light|copper|hc.png` - shell in all 4 themes
- `02`-`08` - each menu page (dashboard, quotes, parts, sap, master-list, reference, settings)
- `09-user-menu.png`, `10-menu-collapsed.png`

**Fixed during the gate**
- Axe found the user button's label did not contain its visible text -> label now includes the user name.
- Left menu did not reach the bottom of the window -> `#root` full height.
- Screenshots caught the menu's slide animation mid-way -> screenshots now taken with animations off.

## M0.1 Skeleton + spikes - done (2026-12-02)

**What was built**
- `react-app/`: React 18 + TypeScript (strict, `noUncheckedIndexedAccess`), webpack 5 (dev server port 5175, so it runs next to ABF on 5174), ESLint 9 + Prettier, Vitest, Playwright.
- `.env` loading (`APP_*` keys only), `.env.example`; local mode needs no `.env`.
- Spike 1 - **pdf.js**: `src/spikes/pdf-text.ts` reads a PDF into text items with positions and groups them into lines; the pdf.js worker is copied into `dist/assets/` (no CDN).
- Spike 2 - **exceljs**: `src/spikes/excel-styled.ts` writes a workbook with coloured headers, a yellow suggestion cell, a dropdown and a comment.
- A temporary start page with both checks (replaced by the app shell in M0.2).

**Milestone gate**
| Check | Result |
|---|---|
| `npm run lint` | passed (ESLint + Prettier) |
| `npm test` | 6 passed (3 files): pdf.js on Stepan PDF (2), line grouping (2), exceljs round trip (1), app render (1) |
| `npm run build` | passed (type check + production build) |
| `npm run e2e` | 3 passed: app opens; pdf.js worker reads Stepan PDF in Chromium; styled Excel download keeps fill + dropdown |
| `npm run screenshots` | 4 saved |

**Screenshots** (`docs/screenshots/M0.1/`)
- `01-start-light.png`, `01-start-dark.png` - start page
- `02-checks-done-light.png`, `02-checks-done-dark.png` - Stepan PDF read (1 page, 40 lines), Excel created

**Findings / open points**
- pdf.js groups some lines differently from pdfplumber (e.g. `AUSTRIA E-Mail: ...` is one line in pdf.js, two in pdfplumber; a few lines come in a different order). Expected: M4.1 builds a proper words -> lines -> columns layer and compares against pdfplumber output.
- **Not yet checked inside Power Apps** (`pa app run` / `pa app push` need your Microsoft sign-in and an environment). The build is self-contained (worker file shipped next to the app), so no CDN is needed; please try once when convenient: `npm run build`, then `npx pa app run` in `react-app/`.
- `power.config.json` is not created yet: it is written by `npx pa app init` in your environment (never by hand, as in ABF).
