# Test strategy

Goal: every rule, parser and screen is covered, and every milestone ends with green tests and screenshots.

## Test layers

| Layer | Tool | What | Where |
|---|---|---|---|
| Unit (domain) | Vitest | validation rules, status machine, permissions, Use-for, supplier match, translators, normalisers, duplicate scoring, SAP hand-over mapping, master list mapping | `react-app/tests/unit/` |
| Parity | Vitest + fixtures | TypeScript result = Python result for the same input (validate_row, expand_lines, translator, build_entry, quote_transfer mapping) | `react-app/tests/parity/` + `tests/fixtures/python/` |
| Golden (quotes) | Vitest | each sample in `samples/quotes/` -> result equals its `*.python.json` (later `*.expected.json` once reviewed) | `react-app/tests/golden/` |
| Contract (data) | Vitest | one suite every repository adapter must pass (local now, SharePoint later): CRUD, version conflict, paging, audit | `react-app/tests/contract/` |
| Component | Vitest + Testing Library | forms, tables, dialogs, permission-based visibility | `react-app/tests/components/` |
| End-to-end | Playwright (Chromium) | real flows in the running app with seed data: navigation, settings, import, part workflow, quote upload, export, results import | `react-app/e2e/` |
| Accessibility | axe in Playwright | no serious/critical issues on every page | `react-app/e2e/` |
| Compatibility | Python in CI | exported SP_input_template file passes the Python tool's `--validate` | `react-app/e2e/compat/` |
| Performance | Vitest / Playwright | supplier table with 5,000 rows renders and filters within budget | `react-app/tests/perf/` |

## Coverage target

- Domain + services: 90 % lines, every rule has a positive and a negative test.
- Every status transition and permission key tested.
- Every sample file has a golden test.

## Screenshots

- Taken by Playwright at the end of each milestone (`npm run screenshots`), 1440x900, scale 2, light and
  dark theme for main screens.
- Saved in `docs/screenshots/<milestone>/<nn>-<screen>.png` and listed in `docs/PROGRESS.md`.
- Same seed data every time, so screenshots are comparable between milestones.

## Commands (from Phase 0)

| Command | Runs |
|---|---|
| `npm test` | unit, parity, golden, contract, component |
| `npm run e2e` | Playwright end-to-end + accessibility |
| `npm run screenshots` | screenshot set for the current milestone |
| `npm run build` | type check + production build |
| `npm run smoke` | production build + smoke test of the main flow (end of each phase) |
| `npm run check` | all of the above (the milestone gate) |

## Test data

- Seed JSON made from the real Excel files (decision 35).
- Sample quotes in `samples/quotes/` with the Python result next to each.
- Parity fixtures: inputs + Python outputs generated once with a small script against `SAP_Projects` and committed.
- More samples needed: SCHMID, Hirata, an unknown supplier, an AT&S spare part list Excel.
