# Test strategy

Goal: every rule, parser and screen is covered, and every milestone ends with green tests and screenshots.

## Test layers

| Layer | Tool | What | Where |
|---|---|---|---|
| Unit | Vitest | domain rules and components (Testing Library) | `react-app/tests/unit/` |
| Data | Vitest | services on the in-memory storage, one file per milestone or service | `react-app/tests/data/` |
| Parity | Vitest + fixtures | TypeScript result = Python result for the same input, also for the sample quotes | `react-app/tests/parity/`, `react-app/tests/fixtures/python/` |
| Contract | Vitest | one suite both storages must pass: create / change / delete, version conflict, paging, audit | `react-app/tests/contract/` |
| Style | Vitest | class names and icon names used in the app exist | `react-app/tests/style/` |
| End-to-end | Playwright (Chromium) | the real flows, accessibility (axe) and the speed test | `react-app/e2e/*.e2e.ts` |
| Screenshots | Playwright | pictures of the main screens | `react-app/e2e/*.screens.ts` |
| Smoke | Playwright | the main flow on the production build | `react-app/e2e/main-flow.smoke.ts` |

Not covered by any test: `create_in_sap.vbs` in a real SAP. The tests only read its text; it is tried in C48 by hand.

## Coverage target

- Domain + services: 90 % lines, every rule has a positive and a negative test.
- Every status transition and permission key tested.
- Every sample file has a golden test.

## Screenshots

- Taken by Playwright at the end of each milestone (`npm run screenshots`), 1440x900, scale 2, light and
  dark theme for main screens.
- The newest are kept in `docs/screenshots/<milestone>/`. The tests of older milestones still run and write to
  `react-app/test-results/screenshots/`, which is not in git.
- Same seed data every time, so screenshots are comparable between milestones.

## Commands (from Phase 0)

| Command | Runs |
|---|---|
| `npm test` | unit, data, parity, contract, style |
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
