# Progress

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
