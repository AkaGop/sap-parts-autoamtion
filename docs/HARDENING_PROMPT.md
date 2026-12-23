# Prompt: make SAP Parts Automation production-ready

You are a senior engineer hardening the **SAP Parts Automation** app in this repository for daily production use in a
manufacturing plant. The app creates real material masters in SAP (P50 = production, C48 = test) through a VBScript that
runs in SAP GUI on the user's PC. A wrong value or a lost change ends up in SAP, so **correctness, data integrity, safe
failure and the ability to explain what happened matter more than new features or prettier code.**

The goal is production-ready quality: robust, tested and traceable. There is no formal audit or compliance standard to
meet, so don't add process for its own sake.

## 0. Ground rules

1. Read `CLAUDE.md` fully. Its rules are binding. In particular:
   - The readers in `src/domain/quotes/` and the other rules ported from Python are frozen: `tests/parity/` must stay green
     with **unchanged** fixtures. Tidy up in the services, never in the readers.
   - Every screen text goes through `t()` from `src/i18n/en.ts`. No internal ids on screen (use `nameOf`).
   - Services check the right again with `can(...)`, not only the page.
   - `domain/` imports nothing from other layers. Pages never use storage directly.
   - Every update passes its base version; a mismatch is a `ConflictError`.
   - A schema change needs `npm run blueprint`, `npm run lists` and the SharePoint column or list (the user creates it,
     so write the steps in `docs/GO_LIVE.md`). Removed fields go to `RETIRED_FIELDS`.
   - Generated files are never edited by hand.
   - Finished work gets an entry at the top of `docs/PROGRESS.md`. A decision of the user goes to `docs/APP_DECISIONS.md`.
2. Read `docs/ARCHITECTURE.md`, `docs/APP_DECISIONS.md`, `docs/OPEN_QUESTIONS.md`, `docs/SAP_SCRIPT.md`,
   `docs/SAP_ROBOT.md` and `docs/GO_LIVE.md`.
3. **Record the user's answers below in `docs/APP_DECISIONS.md`** (next free numbers) before you start fixing.
4. Don't change behaviour the user already decided without asking. If a fix conflicts with a decision, stop and ask.

### The user's answers (binding)

| Topic                      | Decision                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| Branch                     | Commit directly to `power-app-migration`. No pull requests. Push when a group of fixes is green.      |
| CI                         | **No CI.** `npm run check`, run locally, is the gate. Don't add GitHub Actions or other pipelines.   |
| SharePoint rights          | Users **need Edit** on the `SAP_*` lists (the SharePoint connector in Power Apps writes as the user). Rights can't be enforced in SharePoint, so **detect** changes made outside the app. |
| Audit log (`SAP_AuditLog`) | Keep **2 years** in the list. Older rows are archived to a readable file in SharePoint, then removed from the list. |
| Scale                      | Must stay fast with **20,000 parts**, plus 2 years of audit log.                                      |
| Users at the same time     | **1-3 people.** Detect a conflict and warn clearly; no heavy locking.                                 |
| SAP script                 | **Review only.** Add text checks and a written list of risky spots with proposed fixes. Don't change how the script behaves in SAP until the user approves each fix. |
| Failed sign-in             | **Block** in SharePoint mode: no rights, a clear message and a **Try again** button.                  |
| Error details              | **Inside the app only**: stored in a SharePoint list and shown in Settings. Nothing goes to outside services. |
| Coverage                   | **90 %** lines and branches for `src/domain/` and `src/services/`. No target for pages.               |
| Stricter lint              | **One rule at a time**: each rule with its fixes in its own commit.                                   |
| Go-live date               | None yet. Work through **all** findings in severity order.                                             |
| Checks in the real environment | Done by **the user**. Write exact step-by-step checks in `docs/OPEN_QUESTIONS.md`.                |
| Report readers             | **Only the user.** Plain, direct language.                                                           |
| Data storage (backend)     | **Both stay:** local (data in the browser, for testing) and SharePoint (the 21 `SAP_*` lists, shared, for real use). Chosen with `APP_DATA_BACKEND` in `react-app/.env`. Every fix must work in both (section J). |
| Connection to SAP          | **No SAP ERP connector** (no gateway). SAP is reached only through `create_in_sap.vbs`, started by hand or by the SAP robot (Power Automate Desktop). Don't add any other way to talk to SAP (section K). |
| Check against SAP          | **Build it** (section L): a read-only monthly check from an **MB52** export (the user has access) dropped in the app. MM60 later, once the user has access (open question 16). |
| Files                      | **Move to a SharePoint document library** (section M) instead of 60,000-character pieces in `SAP_Files`. The library is approved. |
| Training                   | **Local mode as a training sandbox** (section N), with a Help page. Nothing may reach SharePoint or SAP. |
| Analytics                  | **Build the 4 areas in section O now**: time per part, suppliers, number of parts, prices. No waiting for more topics. |
| After the audit report     | **Don't stop.** Write the report, then go on and fix everything, Critical first. |
| Start fresh                | **Add a Start fresh button for SharePoint** (section R): the user tests on the real lists and cleans them before go-live. |
| Quote ids on screen        | **Hide them** (`Q-2026-118`): name a quote by supplier and the supplier's quote number (section Q). |
| Settings                   | **19 settings down to 5.** 13 are fixed in the code, 1 moves to Reference data; two of the fixed ones change what goes into SAP (section P). |

### Final review of this plan (2026-12-23)

The plan was checked line by line against the code. These points were wrong or missing and are corrected below:

| Point | What the code shows | Change |
| --- | --- | --- |
| Old results file (was missing) | A results file is matched by App ID only. The old file of a first run, dropped again after the part was corrected and sent a second time, sets the part back to "failed" although SAP may be creating it. | **Critical**, first in M11.5 |
| New lists stop the app (was missing) | At start `ensureLists()` wants every list of the schema. A new entity would stop the app on SharePoint until its list is made. | New lists are **optional**: the app starts without them and says what is missing (M12.1) |
| Damaged rows (was missing) | A row whose `data_json` is broken disappears without a word (`fromItem` gives null), and the next save makes a second row. | High, M11.3 |
| ETag | The Power Apps SDK has no ETag / `If-Match` at all. | No check by the user; read back after every write (M11.3) |
| "15 swallowed catches" | There is no empty catch. Of the 15 `catch {` blocks, two matter: the sign-in fallback and the damaged row. | M13.5 is small |
| `package-lock.json` | Is committed; `npm ci` works from it. Open question 8 is done. | Removed from M12.8 |
| Hash chain over the audit log | Breaks as soon as two people save at the same time, and with Start fresh. | A checksum per row instead (section B) |
| Cancel reason "optional" | Setting it to 0 is not enough: `blockReason` always wants 1 character, and the same setting guards the **admin correction of a locked part**. | Cancelling: optional. Admin correction keeps a reason of at least 5 characters |
| Audit archive | No row can be older than 2 years before the end of 2028. | Moved after the document library (M15.5), so it needs no extra list |
| Reading the audit log | The Audit tab reads every row; that gets slow within months, long before the archive helps. | Newest rows first, more on request (M13.1) |
| Lists to create | Only **two**: `SAP_ErrorLog` and `SAP_MachineNames`. The runs of the SAP check are kept in `SAP_Settings`. | One step for the user, not several |

## 1. Baseline (before you change any code)

In `react-app/`, run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`,
`npx playwright test --project=e2e --workers=2 --trace off` and `npm run smoke:dist`. Don't run Playwright and Vitest at
the same time. Write the pass/fail counts, run times and bundle size into `docs/HARDENING_REPORT.md`. If anything fails at
baseline, report it and fix it first. Never skip, weaken or delete a test to get a green result.

## 2. Audit first, report before you fix

The user doesn't need to review the report before you fix: once it's written, go on with the milestones in section 4 (user decision).

Write `docs/HARDENING_REPORT.md` with one row per finding: id, severity (Critical / High / Medium / Low), file:line, a
concrete scenario of what can go wrong, the proposed fix, the effort, and whether it needs the user (a decision, a C48 run
or a check in Power Apps). Cover at least the areas below. Items marked **[verify]** come from a first read: prove or
disprove each one with evidence (the code, plus a failing test where possible). Don't take them on trust.

### A. Identity and rights (highest priority)

- **[verify]** In `src/identity/current-user.ts`, if `getContext()` fails or takes longer than 1.5 s, the user quietly
  becomes the `local` developer user, even with `APP_DATA_BACKEND=sharepoint`. `resolveAccess` then honours
  `sessionStorage["sap.actAs"]`, which any user can set in the browser's developer tools. The result could be acting with
  another person's rights and a wrong "by" in the audit log.
  **Fix (user decision):** in SharePoint mode, never fall back to the local user or to act-as. Wait longer (about 10 s,
  configurable), then show a blocking screen with a clear message from `en.ts` and a **Try again** button. Act-as works
  in local mode only. Add tests for every branch.
- **[verify]** The first-time-setup rule in `src/identity/access.ts` gives everyone every right while no active user with
  `users.manage` has an email. Make sure this can't open up again in production: the last admin is deactivated, the users
  or roles read fails or comes back empty, or the read is stale from cache. A failed read must give no rights. Removing or
  deactivating the last admin must be refused.
- Check that every service function that changes data calls `can(...)`. Where you can, add a test that lists the services
  and fails when a check is missing.

### B. Changes made outside the app (users have Edit on the lists)

Users can edit any `SAP_*` list directly in SharePoint, so rights and checks in the app can be bypassed. The plan is to
detect this, not block it:

- Write down in `docs/GO_LIVE.md` what a user with direct list access could do. Require **SharePoint version history** on
  every list.
- Add a check, in Settings and run on demand: items whose checksum is wrong, whose columns differ from `data_json`, or
  whose `data_json` cannot be read, were changed outside the app. Show them with name (not id), and who and when from
  SharePoint's `Editor` and `Modified`. Don't compare times: PC clocks differ, and a restore keeps the old dates.
- Before writing a request file for SAP, re-check every part with the full rules (`part-checks`, `part-rules`) on a fresh
  read, so a part edited directly in the list can't reach SAP unchecked.
- `SAP_AuditLog` can be edited too. Every row the app writes carries a checksum of its content in `data_json`; the same
  Settings check recomputes it. Rows from before the checksum are counted, not reported. No chain over the rows: two
  people saving at the same time would break it. The goal is to notice, not to prevent.

### C. Data integrity on SharePoint

- **[verify]** In `sharepoint-driver.ts` `put()`, the version check reads first and writes after, so it isn't atomic.
  With 1-3 users the goal is to **detect and warn**. The Power Apps SDK has no ETag / `If-Match`, so re-read the item after
  each write. If the stored content isn't yours, show the `ConflictError` message ("someone else saved in the
  meantime"). No locking.
- A row whose `data_json` is broken must not disappear: saving over it is refused with a clear message, and the check of
  section B lists it.
- Steps that write many rows can stop half way, because SharePoint has no transactions: delete a quote, clean up, make an
  SAP run, imports, restore, file pieces in `SAP_Files`, the audit archive. For each one: running it again must finish the
  job, and it must leave no orphan rows or file pieces. Add a test that fails at every step and then re-runs to a
  consistent state.
- Readable ids in `SAP_Counters`: test with simulated concurrent clients.
- The status rules (`src/domain/workflow.ts`): add tests that no path skips a state, that `created` is locked in every
  service (not only on screen), and that what SAP refused goes back to `ready_for_sap`.
- **Critical: a results file belongs to one run.** Today a row is taken when its part is "Sent to SAP", whichever run the
  file is from. Take a row only when the file is from the run the part is waiting in: by the request file named in the
  log inside the file, by the file name, and never when the row was processed before that run was made.
- Results matched by `App ID`: a duplicate, missing, foreign or replayed results file must never mark the wrong part
  `created`. Results from P50 must never be applied to a C48 run, and the other way round.
- Backup and restore: check the whole file (schema, versions, retired fields) before anything is replaced. A restore must
  either finish completely or be safe to run again.

### D. Size, speed and SharePoint limits

- Target: **20,000 parts** and 2 years of audit log. Add a scale test with the memory driver and the fake SharePoint
  client: 20,000 parts, matching quotes and lines, and audit rows for 2 years at the top rate. Set time budgets for the
  parts list, the duplicate check, the dashboard and SAP Monitor.
- SharePoint's list view threshold is 5,000 items. Every filtered read must use an indexed column, and `getAll` paging
  must work past 20,000 rows. If a page reads every part and filters in the browser, decide with numbers from the scale
  test whether it must ask SharePoint per tab (status).
- **Audit log on screen:** the Audit tab reads the newest rows first and more on request, never the whole list.
- **Audit archive (user decision: 2 years; M15.5, after the document library).** Add a step in Settings > Data (right `settings.edit`). It writes audit rows
  older than 2 years to a readable file in SharePoint (CSV or JSON, one file per period, listed and downloadable in the
  app), checks that the file is complete, and only then deletes those rows. Running it again must be safe. Test it.
- Cache (lists 10 s, reference lists 5 min): every write decision must read with `{ fresh: true }` or `repo.get(id)`.
  Search the code for violations and add tests.
- **[verify]** There are no retries for SharePoint throttling (HTTP 429/503, `Retry-After`) or short network failures in
  `list-client.ts` or the driver. Add a limited number of retries with growing waits for reads and for writes that are
  safe to repeat. Never blindly retry a create.

### E. Errors the user and support can understand (user decision: inside the app only)

- Add an error log as a new entity in `src/domain/schema.ts` (for example `errors`, list `SAP_ErrorLog`): when, who, app
  version, script version, page, action, message, technical detail. Run `npm run blueprint` and `npm run lists`, and add
  the "create this list" step to `docs/GO_LIVE.md`. Nothing is sent outside the tenant. The list is **optional**: without it
  the app starts and works, and Settings says that the list is missing.
- Write to it from the `ErrorBoundary`, from failed saves, from failed SharePoint calls (after retries) and from failed
  imports or exports. If writing the log fails, the app must not fail too.
- Show it in Settings (an admin right) with filters. Old entries follow the same 2-year archive rule.
- Users see a clear message from `en.ts` that says what happened and what to do. Never show raw SharePoint exception text.
  No failure is silent.
- Show the app version, git commit and script version in Help and in every request and results file header, so any case
  can be traced to the exact code.

### F. The SAP script (`public/sap-script/create_in_sap.vbs`, about 3,400 lines, about 53 `On Error Resume Next`)

**Review only (user decision). Don't change what the script does in SAP.**

- Add text checks in `tests/data/`: ASCII only, CRLF line endings, `Option Explicit`, `SCRIPT_VERSION` equal to the one in
  `src/domain/sap-request.ts`, every `On Error Resume Next` followed by an `Err.Number` check or `On Error GoTo 0` within a
  few lines (list today's exceptions explicitly so new ones fail), no way to write into P50 without the confirmation, and
  every SAP field written is also logged.
- In the report, add a section "SAP script: risky spots". List each place where an error is swallowed and the script goes
  on writing into SAP, with line numbers, what could end up in SAP, and a proposed fix. The user decides which fixes to
  make. Each one is a separate change that raises `SCRIPT_VERSION` in both files and stays "to be proven in C48" until the
  user sends the results and log.
- Check that the script reads the escaping from `sap-request.ts` (`\t`, `\n`, `\\`) exactly, and that no field value can
  add an extra field or line.

### G. Input files and security

- Uploaded PDFs and Excel files are untrusted. Add limits on size, pages, rows and cells, and a time limit. Protect against
  zip bombs in `.xlsx` (JSZip/ExcelJS). A corrupt file gets a clear error. Keep `isEvalSupported: false` for PDF.js.
- Excel exports: a cell from supplier text that starts with `=`, `+`, `-`, `@`, TAB or CR must not become a formula
  (Excel formula injection). The app's own formulas stay.
- `dangerouslySetInnerHTML` in `src/ui/Icon.tsx`: confirm the HTML only comes from the fixed icon map, and add a test.
- Run `npm audit --omit=dev` and fix what it finds (`package-lock.json` is committed already), and write a short "how to update dependencies" note in `react-app/README.md`. Check the licences of production
  dependencies.
- No secrets, tenant ids or more personal data than needed in the repo, logs, error log or audit summaries.

### H. Code quality (only where it lowers risk; no cosmetic churn)

- Turn on stricter lint, **one rule per commit** with its fixes: from `typescript-eslint` type-checked rules at least
  `no-floating-promises`, `no-misused-promises`, `await-thenable` and `switch-exhaustiveness-check`, then
  `eslint-plugin-jsx-a11y`. Explain in each commit message what risk the rule removes.
- The 15 `catch {` blocks were reviewed on 2026-12-23: none is empty. Only `current-user.ts` (section A) and
  `mapping.ts` `fromItem` (section C) hide a real problem.
- Go through the 7 `eslint-disable` lines, mostly `react-hooks/exhaustive-deps`, and look for stale-closure bugs.
- Go through the about 60 non-null assertions (`!.`) in `src/`. Replace them with a check where the value can really be
  missing.
- Files over about 450 lines (`quote-service.ts`, `FillTable.tsx`, `to-fill-service.ts`, `sap-values.ts`, ...): split
  one only if that makes a responsibility clearer and its tests stay the same. Frozen readers are not split.
- **Coverage (user decision: 90 %).** Add `vitest --coverage` with thresholds of 90 % lines and branches for
  `src/domain/` and `src/services/`, enforced in `npm test`. Report the other folders without a threshold. Write tests that
  prove behaviour, not tests that only touch lines.

### I. Running and supporting it

- `npm run check` is the only gate (no CI). Make sure it covers lint, types, tests with coverage, build, e2e and smoke.
  Write in `CLAUDE.md` that it must be green before any push.
- Write short runbooks in `docs/` for the user:
  - an SAP run that half failed
  - SharePoint is throttling or slow
  - restoring a backup
  - going back to the previous app version
  - going back to the previous script version
  - reading the error log and the "changed outside the app" check
- Accessibility (axe) and performance budgets in e2e become hard limits, with numbers.

### J. Two storage backends: local and SharePoint (user decision: both stay)

The app must keep working with either backend, chosen by one setting in `react-app/.env`:

| `APP_DATA_BACKEND`        | Where the data is                                    | For                                        |
| ------------------------- | ---------------------------------------------------- | ------------------------------------------ |
| `local` (or no `.env`)    | IndexedDB in this browser only; memory in tests      | development, tests, trying the app on a PC |
| `sharepoint`              | the 21 `SAP_*` SharePoint lists, through the standard SharePoint connector in Power Apps | real use, shared by everyone |

- **Keep one code path.** Both backends sit under the same `Repository` interface (`src/repositories/`), built in
  `src/services/service-factory.ts`. Services and pages must never check which backend is active, except where a feature
  can only exist on one of them (listed below). No `if (backend === ...)` spread through the code.
- **Contract tests decide.** Every new or changed storage behaviour (error log, audit archive, retries, conflict detection,
  steps that are safe to run again) gets a test in `tests/contract/` that runs against **both** the local driver and the
  fake SharePoint client and expects the same result.
- **Features that exist on only one backend** must be clearly hidden or refused on the other, with a message from `en.ts`,
  and tested on both:
  - SharePoint only: the "changed outside the app" check (section B), the SAP robot (its cloud flow reads
    `SAP_Handovers` in SharePoint), Load start data.
  - Local only: act-as (test users), Reset test data, Delete work data.
  - **[verify]** `src/services/sap-robot-service.ts` doesn't check the backend: in local mode a run can be put to
    "waiting" although no flow will ever pick it up. Refuse it, or hide the setting, in local mode.
- **Make the switch easy and safe:**
  - Add npm scripts so the backend is chosen on purpose, not by a forgotten `.env`: `dev:local`, `dev:sharepoint`,
    `build:local`, `build:sharepoint`. They set `APP_DATA_BACKEND` for that run. The value is fixed at build time
    (webpack `DefinePlugin`), so say in the README that a change needs a restart or rebuild.
  - Publishing to Power Apps must never ship a local build by mistake (each user would get their own empty data in the
    browser). Add a `publish` script that builds with `sharepoint` and then runs `npm run pa -- app push`, and make it
    refuse when the build isn't SharePoint.
  - Always show which backend is active (the menu already says "SharePoint lists" or "Test data (this browser)"). Add it
    to Help/About and to the error log entries.
  - An unknown value of `APP_DATA_BACKEND` stops the start with a clear message (it does today, keep the test).
- **Moving data between them:** a backup made in one backend must restore in the other. Add a test for local → SharePoint
  and SharePoint → local with the same file.
- **Sign-in per backend:** local mode keeps the local admin and act-as for tests. SharePoint mode never uses them
  (section A).
- `npm run check` runs the whole suite in local mode plus the contract tests on the fake SharePoint client. Write in
  `react-app/README.md` how to run the app against real SharePoint on a PC, and that this is checked by the user.

### K. Connection to SAP (user decision: no SAP connector)

There is **no SAP ERP connector** (no on-premises data gateway). The app never talks to SAP. The only way into SAP is
`create_in_sap.vbs` with the request text file, started either:

- **by hand:** the user downloads the text file and drops it on the script, or
- **by the SAP robot:** a Power Automate cloud flow sees the run in `SAP_Handovers` and starts Power Automate Desktop
  (PAD) on the user's PC, which runs the script with `/quiet` (see `docs/SAP_ROBOT.md`).

Rules for the agent:

- Don't add an SAP connector, RFC/BAPI calls, OData to SAP or any other direct SAP connection. Don't make work depend on
  one. Section "Later: SAP ERP connector" in `docs/SAP_SCRIPT.md` stays a future idea only.
- The manual path must always keep working, also when the robot is switched on (the robot is an extra, not a
  replacement). Test that both paths give the same request file and accept the same results file.
- Harden the robot path the same way as the rest: a robot run that never finishes (PC off, PAD not signed in) must time out
  and show a clear state with a way to cancel or fall back to the manual path; a results text that arrives twice or in
  broken pieces (`SAP_Files`) must never be saved twice or half; P50 still needs `/confirm-p50`.
- Changes to the PAD desktop flow or the cloud flow are made by the user. Write any needed change as exact steps in
  `docs/SAP_ROBOT.md` and put the check in `docs/OPEN_QUESTIONS.md`.

## 3. New features the user asked for

Build these in the milestone order of section 4 (after the Critical and High findings). They follow the same rules: tests first, both backends,
texts in `en.ts`, rights checked in the service, a `PROGRESS.md` entry and the decision in `APP_DECISIONS.md`.

### L. Check against SAP (read-only, no connector)

Nothing today compares what the app believes is in SAP with what SAP really has. Build a monthly check:

- The user exports the plant's materials from SAP to Excel and drops the file on a new **SAP check** tile (SAP Monitor or
  Settings > Data; right: a new `sap.check` permission, given to Admin and Key user by default).
- **The export is MB52** (stock list; the user has access in P50; MM60 is not available yet, see open question 16).
  The user runs it by hand once a month: plant 0230, material groups 3601-3608, **"No zero stock lines" unticked** (so parts
  without stock are included), exported to Excel, selection saved as a variant. Ask the user for one real file before you
  build the reader, and read it with a column mapping the user can set (like the other imports), because the layout can
  differ. Expected columns: SAP material number, plant, storage location, description, unrestricted / quality / blocked
  stock, stock value, currency.
- What MB52 can and can't do, and what that means for the check:
  - One row per material **and storage location**: group by material number first.
  - It lists only materials with a storage location. Parts made by the app always get 023E, so all of them are included.
  - **No "created on / created by"**: list 2 below shows SAP materials the app doesn't know, but not who made them or when.
    That waits for MM60.
  - Price per piece = stock value / quantity, only where there is stock. Keep it for analytics (section O); never write
    it into parts.
  - Stock per part is kept per run, for analytics later (parts that sit in stock, parts never used).
- Build the reader so a second source can be added later without changing the comparison: **MM60** (once the user has
  access), and a read-only script run by the SAP robot (open question 16). The comparison rules don't care which
  export the data came from.
- The result lists, each with counts and a download as Excel:
  1. **In the app as created, not in SAP** (or marked for deletion in SAP): the script or the results went wrong.
  2. **In SAP, not in the app and not in the master list**: made outside the app. Show them, don't import them.
  3. **In both, but different**: description (and, once a source has them, material group or manufacturer part number)
     doesn't match. Show field by field.
  4. **Parts still "Sent to SAP" in the app but already in SAP**: results file never dropped. Offer to open the part.
- It **never changes SAP and never changes parts on its own.** Any fix is a normal, audited action by the user.
- Each run is kept in one row of `SAP_Settings` (no new list: date, file name, size, SHA-256, counts, who; the last 60) so the trend is visible, and the last run date shows on the
  Dashboard ("SAP check: 34 days ago").
- The comparison rules are pure functions in `src/domain/sap-check.ts` with unit tests; reading the file is in a service.
  Normalise numbers the way the duplicate check does (leading zeros, spaces, case).
- Scale: an export of 50,000 materials must be checked in under 10 s in the browser.

### M. Files in a SharePoint document library

Today quote PDFs, attachments and hand-over texts are stored as text in list items, cut into 60,000-character pieces in
`SAP_Files`. A save that stops half way leaves a broken file. Move files to a document library:

- One library (for example `SAP_Documents`) with folders per kind (`quotes/<id>/`, `attachments/<part>/`,
  `handovers/<id>/`), **version history on**. One file per document, under a name a person can read; the record keeps
  the file's path and size.
- **[verify first]** Whether the Power Apps code app SharePoint connector can create, read, replace and delete files in a
  library (it is connected to lists today). Prove it with a small spike and write the result in the report. If it can't,
  stop and tell the user; keep `SAP_Files`.
- **Keep the repository interface.** File content is still read only by `repo.get(id)` (`all()` returns `null` for file
  fields). Local mode keeps files in IndexedDB. Contract tests run on both.
- Write the new file completely first, then point the record to it, then remove the old one: a stop in between must
  never leave a record pointing to nothing. Running it again must finish the job.
- **Moving existing files:** a step in Settings > Data (right `settings.edit`) moves every file from `SAP_Files` to the
  library, checks size and SHA-256, then deletes the old pieces. It can stop and run again. Until a file is moved, the app
  still reads it from `SAP_Files`.
- **The SAP robot's results** (`handovers/<id>/robot_result` pieces, written by the cloud flow) stay in `SAP_Files` for now.
  Write in `docs/SAP_ROBOT.md` what the flow would need to change to use the library, as steps for the user, and ask
  before changing the app's side.
- Users can open a quote PDF or an attachment from the app in SharePoint (link), not only download it.
- Update `npm run blueprint`, `npm run lists`, `sharepoint/` setup files and `docs/GO_LIVE.md` (create the library, its
  folders, versioning, and the same Edit rights as the lists).

### N. Local mode as a training sandbox

New users practise the whole flow without touching SharePoint or SAP:

- A training build: `npm run build:training` = local backend plus `APP_TRAINING=true`. It can be published as a **separate**
  Power Apps app ("SAP Parts - Training"); the `publish` guard from section J allows a local build only for that app.
- A clear, always visible banner on every page: "Training - nothing goes to SharePoint or SAP" (from `en.ts`).
- **Nothing can reach SAP from training:** no request file download, no SAP robot, no SAP script download. "Save and get
  text file" shows the file's content in a dialog instead. This needs no change to the script.
- **Practise the results step:** a "Simulate SAP results" button makes a results file for the run (most parts created with
  a made-up SAP number clearly marked as training, one "Created, please check", one failed with a typical SAP message),
  based on `tests/sample/results-file.ts`.
- **Start data for training:** a "Load training data" button loads the reference data plus the sample parts and quotes from
  `tests/sample/` (decision 94 keeps demo data out of the real app; in training it is allowed and only there). "Reset
  training" starts again.
- A Help page "Practise in training" (`src/i18n/help.en.ts`, then `npm run docs`): what training is, a 10-step exercise
  from quote to SAP Monitor, and how it differs from the real app.
- Tests: in training mode every path to SharePoint, the robot and file downloads for SAP is refused (unit tests and one e2e).

### O. Analytics (user decision: build these 4 areas now)

The user's main focus is the **business side**: suppliers, how many parts, prices, and **how long a part takes**. Build
on the existing Dashboard (`src/domain/dashboard.ts`, pure functions, unit-tested). Build these four areas:

- **Time per part:** total time from quote to SAP, and the time in each step (quote received → lines picked → filled →
  sent to SAP → created). The slowest step per month, parts waiting too long (a fixed limit, start with 5 days, and confirm it with the user; no new setting), and the monthly trend.
- **Suppliers:** quotes and parts per supplier, per month and year; share of parts per supplier; new suppliers.
- **Number of parts:** created per month and year, by tool line, by type (spare part / consumable), by manufacturer.
- **Prices:** quoted price per part converted to one currency with the stored exchange rates; total quoted value per
  supplier and month; price of the same manufacturer part number across suppliers and over time.

Record the four areas in `APP_DECISIONS.md`; more topics may come later. Every figure must be a pure function with a unit test, read only fields the app already has (or add
them through the schema), and be fast at 20,000 parts. Exports to Excel for every table.

### P. Settings cleanup (user decisions, setting by setting)

Today Settings has 19 settings (`src/domain/settings-registry.ts`). The user went through each one. Most are fixed values
that only clutter the screen. Result:

**Fixed in the code, removed from Settings** (the value is a constant in `src/domain/`, with a test):

| Setting                                  | Fixed value                                                   |
| ---------------------------------------- | ------------------------------------------------------------- |
| `workflow.cancelReasonMin`               | cancelling: reason **optional**. Admin correction of a locked part: still at least 5 characters |
| `checks.similarWords`                    | 2 words                                                       |
| `checks.useForMaxLength`                 | 30 characters                                                 |
| `checks.useForRequired`                  | always required (N/A allowed)                                 |
| `checks.moqRequired`                     | always required                                               |
| `checks.allowedMaterialGroups`           | 3601-3608                                                     |
| `checks.duplicatePartNo`                 | always WARN                                                   |
| `checks.duplicateDescription`            | always WARN                                                   |
| `texts.translateSuggest`                 | always on                                                     |
| `texts.poTextEn`                         | `{mfr_part_no}\n{desc_en}` (as today)                         |
| `texts.poTextDe`                         | `{mfr_part_no}\n{desc_de}` (as today)                         |
| `texts.extraLanguages`                   | **none: stop writing the Korean (KO) description** (changes SAP, see below) |
| `texts.moqUse`                           | **replaced: Reorder point = MOQ** (changes SAP, see below)    |

**Moved:** `masterList.machineNames` ("Use for" name → machine manufacturer, one long text line today) becomes a small
reference list in Reference data (columns: name, machine manufacturer) with Add / Edit / Delete (right `ref.edit`). Move
today's five pairs over once, as a step that is safe to run again. It needs a schema entity, `npm run blueprint`,
`npm run lists` and the list in `docs/GO_LIVE.md` (approved by the user). The list is optional like `SAP_ErrorLog`: without
it the five names of today apply.

**Kept in Settings (5):** `workflow.fillIn`, `workflow.robot`, `checks.supplierStrict` (with a link next to it to
Settings > Reference data > Suppliers, where suppliers are added and removed), `masterList.systems`,
`export.allowedSystems`. With only 5 left, put them on **one** tab ("General") instead of five group tabs. Don't change
the other tabs (SAP profile, Reference data, Roles, Users, Audit log, Data) without asking.

**Two changes that change what goes into SAP: both are "to be proven in C48"**

1. **No Korean description any more.** SAP gets the description in German and English only. Find where KO goes into the
   request file (`sap-values.ts`, `sap-request.ts`) and into the script. If only the request file changes, the script stays
   as it is. If the script must change, that's a script change: propose it and wait for the user's approval (section F).
   Parts already created in SAP keep their Korean text.
2. **Reorder point is always the MOQ.** The separate Reorder point field disappears from the part form, the fill table
   and the Excel to fill. On every save the service sets `reorder_point = moq`, so the request file still writes SAP field
   Reorder Point (`MARC-MINBE`) and the master list column "Suggested minimum stock" is the MOQ. Keep the `reorder_point`
   field in the schema (old records, backups). Parts not yet in SAP get `reorder_point = moq` once, as a step that is safe
   to run again. Parts already created in SAP are not changed. The frozen Python rules (`part-checks`, `tests/parity/`)
   stay as they are: set the value in the service before they run.

**Traps:**

- Settings stored in the SAP profile (`store: "profile"`) are hidden from the SAP profile editor only while they are in
  `SETTINGS` (`PROFILE_KEYS_IN_SETTINGS`). When you remove one from `SETTINGS`, make sure it doesn't reappear in the SAP
  profile editor, and that old profiles and backups that still have the key load without error (ignore it, like
  `RETIRED_FIELDS`).
- Saved values in `SAP_Settings` for removed keys are ignored, not an error.
- Help texts (`src/i18n/help.en.ts`, then `npm run docs`) and `docs/ADMIN_GUIDE.md` are updated to match.
- Record all of this in `docs/APP_DECISIONS.md`. It changes earlier decisions (MOQ use, extra languages).

### Q. Small changes

- **Hide quote ids on screen** (`Q-2026-118` in the quote header, the quotes list and the delete question), as part ids
  already are. Name a quote by supplier and the supplier's own quote number ("Stepan GmbH · 16621-1"); without a quote
  number, by supplier and file name. Use one helper like `nameOf`, with a test that no screen shows a `Q-` id.

### R. Start fresh on SharePoint (user decision)

The user tests on the real SharePoint lists (in C48) and needs one button to clean them before go-live. Today
**Delete work data** exists only in local mode (`src/services/work-data-service.ts`, user menu).

- **Where:** Settings > Data > **Start fresh**, on both backends (in local mode it replaces Delete work data, so there is
  one way, not two). Right: `settings.edit` **and** `users.manage` (Admin only), checked again in the service.
- **What it deletes:** all quotes, quote lines, parts (in every status, also "created" in C48), attachments, SAP runs
  (`SAP_Handovers`, including robot runs that are waiting), their files and file pieces in `SAP_Files`, the **audit log**
  and the error log. Readable-id counters start again.
- **What it keeps:** reference data (classes, tool lines, suppliers, aliases, glossary, CharMap, material groups,
  exchange rates, "Use for" names), SAP profile, settings, users and roles, and master list rows that were **imported**.
- **Afterwards:** one audit entry "Started fresh by <name> on <date>, N quotes and M parts deleted", so the history isn't
  silently empty.
- **Safety, all required:**
  - **Only before go-live:** refused, and the button hidden, as soon as **any part was created in P50**. From then on,
    parts made in SAP must never be deleted by the app (decision 110). Test with a P50 part present.
  - **Backup first:** the app makes and downloads a full backup before anything is deleted. If the download fails, nothing
    is deleted.
  - **Confirm by typing:** the dialog lists what will go and what stays, with counts, and the user types `START FRESH`.
  - **Safe to run again:** SharePoint has no transactions. Delete in an order that never leaves broken links (lines and
    files before quotes, runs before parts, as in `WORK_LISTS`), and if it stops half way, pressing Start fresh again
    finishes the job. Test with a failure injected at every step.
  - It reads with `{ fresh: true }` so the 10-second cache can't hide rows.
- **Help and docs:** a short section in `docs/GO_LIVE.md` ("Before go-live: start fresh"): lock Allowed SAP systems to C48
  while testing, press Start fresh, then open P50. Remind the user that parts created in C48 stay in C48; that's fine.
- Tests in `tests/data/` on both backends, plus one e2e.

## 4. Milestones (the order of work)

Work through the milestones in this order. The app's progress log ends at M9.26, so these start at M10. Each milestone
gets its own entry at the top of `docs/PROGRESS.md` ("## M11.3 No lost changes (date)") when it is done, with its tests
and what was not run. A finding in the report that no milestone names goes into the phase that fits its severity
(Critical and High: Phase 2; Medium: Phase 3 or 4; Low: Phase 4). **"You"** = a step only the user can do: write it in
`docs/OPEN_QUESTIONS.md` with exact steps, don't wait for it, and go on with the next milestone that doesn't need it.

### Phase 1: Start (M10)

| Milestone              | What                                                                   | Sections | You |
| ---------------------- | ---------------------------------------------------------------------- | -------- | --- |
| M10.1 Baseline         | Install, run every test, write down the results                       | 1        |     |
| M10.2 Audit report     | `docs/HARDENING_REPORT.md`: every finding, sorted by severity         | 2        |     |
| M10.3 Decisions        | The user's answers into `docs/APP_DECISIONS.md`                       | 0        |     |

### Phase 2: Safety, the Critical and High findings (M11)

| Milestone                | What                                                                                     | Sections | You |
| ------------------------ | ---------------------------------------------------------------------------------------- | -------- | --- |
| M11.1 Sign-in            | SharePoint mode never uses the local user or act-as; error screen with Try again; last admin protected | A | |
| M11.2 Rights             | Every service that changes data checks the right again                                  | A        |     |
| M11.3 No lost changes    | Read back after every write; damaged rows never disappear                               | C        |     |
| M11.4 Repeatable steps   | Delete quote, clean up, SAP run, import, restore: after a stop, running again finishes  | C        |     |
| M11.5 SAP results safe   | **Do this one first.** A results file only counts for its own run; C48 and P50 never mixed | C     |     |
| M11.6 Retries            | Bounded retries with waits when SharePoint is busy or the network drops                 | D        |     |

### Phase 3: Ready to support (M12)

| Milestone                     | What                                                                                  | Sections | You |
| ----------------------------- | ------------------------------------------------------------------------------------- | -------- | --- |
| M12.1 Error log               | New lists are optional at start; `SAP_ErrorLog`, shown in Settings; clear messages    | E        | Create both new lists (once) |
| M12.2 Version shown           | App version, commit and script version in Help and in every file                      | E        |     |
| M12.3 Start fresh             | Settings > Data > Start fresh, both backends                                          | R        |     |
| M12.4 Changes outside the app | Check for rows edited directly in SharePoint; audit log tampering visible             | B        | Switch on version history on the lists |
| M12.5 Both backends           | Contract tests on both; `dev:`/`build:` scripts; `publish` guard; robot refused in local mode | J | |
| M12.6 Robot path              | Stuck robot runs time out with cancel / manual way; results never saved twice or half | K        |     |
| M12.7 SAP script review       | Text checks and the list of risky spots with proposed fixes; no behaviour change     | F        | Read the list, approve fixes |
| M12.8 Input files             | PDF/Excel limits, no formula injection, `npm audit`                                  | G        |     |
| M12.9 Document library spike  | Prove whether the code app can create, read, replace and delete library files         | M        | Try it in Power Apps |

### Phase 4: Size and code quality (M13)

| Milestone            | What                                                                         | Sections | You |
| -------------------- | ---------------------------------------------------------------------------- | -------- | --- |
| M13.1 Scale test     | 20,000 parts plus 2 years of audit log, with time budgets; Audit tab in steps | D      |     |
| M13.3 Coverage 90 %  | Tests for `domain/` and `services/`; thresholds enforced in `npm test`      | H        |     |
| M13.4 Stricter lint  | One rule per commit                                                          | H        |     |
| M13.5 Cleanup        | Non-null assertions, `exhaustive-deps` disables                              | H        |     |
| M13.6 Runbooks       | Half-failed SAP run, SharePoint slow, restore, roll back app or script      | I        |     |

### Phase 5: Simpler app (M14)

Placed before the new features so the user's C48 runs can happen early.

| Milestone                  | What                                                          | Sections | You |
| -------------------------- | ------------------------------------------------------------- | -------- | --- |
| M14.1 Settings 19 to 5     | 13 fixed values; the 5 kept on one tab                        | P        |     |
| M14.2 "Use for" names      | Moved to Reference data as a small list                       | P        |     |
| M14.3 No Korean            | SAP gets German and English only                              | P        | C48 run |
| M14.4 Reorder point = MOQ  | Field gone from the screens; SAP still gets the value         | P        | C48 run |
| M14.5 Quote ids hidden     | Quotes named by supplier and the supplier's quote number      | Q        |     |

### Phase 6: New features (M15)

| Milestone                | What                                                                         | Sections | You |
| ------------------------ | ---------------------------------------------------------------------------- | -------- | --- |
| M15.1 SAP check (MB52)   | Drop the monthly MB52 export; the app lists mismatches                       | L        | Send one real MB52 file first |
| M15.2 Analytics          | Time per part, suppliers, number of parts, prices; Excel export              | O        | Confirm "too long" = 5 days |
| M15.3 Document library   | Files move from `SAP_Files` to the library. Only if M12.9 proved it works   | M        | Create the library |
| M15.4 Training sandbox   | Training build and app, banner, simulated results, Help exercise            | N        | Publish the training app |
| M15.5 Audit archive      | Audit and error rows older than 2 years to a file, then removed. Not needed before the end of 2028 | D | |

### Go-live (the user)

Write these steps at the top of `docs/GO_LIVE.md` as a checklist:

1. Create the new lists and the library.
2. Test on SharePoint with Allowed SAP systems = C48 only.
3. Do the C48 runs from M14.3 and M14.4 and send the results.
4. Press Start fresh.
5. Open P50 in Allowed SAP systems.

**Later, not in this plan:** MM60 once the user has access (open question 16), a read-only robot script, Dataverse if IT
gives the app its own environment.

## 5. How to work

- Work through the milestones of section 4 in order; inside a milestone, Critical findings first. Commit one finding (or one tight group) per commit on
  `power-app-migration`. The message says what risk is removed. Push once `npm run check` is green. No pull requests.
- Every fix comes with a test that fails before and passes after. `tests/parity/` and `tests/contract/` stay green.
- Report real output. If something wasn't run (browser tests on a small machine, anything that needs SAP, real
  SharePoint or Power Apps), say so.
- Everything that needs the real environment goes to `docs/OPEN_QUESTIONS.md` as exact steps **the user** can follow:
  downloads, uploads and printing inside the Power Apps frame, the SharePoint connector (ETag, throttling, `Editor`
  column), SharePoint version history, and C48 runs.
- Keep `docs/PROGRESS.md`, `docs/APP_DECISIONS.md` and `docs/HARDENING_REPORT.md` up to date as you go.

## 6. Done means

- Every milestone of section 4 has its `PROGRESS.md` entry; the user's open steps are in `OPEN_QUESTIONS.md`.
- Every finding in `docs/HARDENING_REPORT.md` is fixed, or the user accepted it in `docs/APP_DECISIONS.md`.
- `npm run check` is green locally, including the 90 % coverage thresholds.
- In SharePoint mode the app fails closed on any sign-in, rights or storage read error, with a Try again path.
- No silent lost change. Every step that writes many rows is safe to run again, proven by tests that inject failures.
- Changes made directly in SharePoint, and tampering with the audit log, are detected and shown.
- The scale test passes at 20,000 parts plus 2 years of audit log, within its time budgets. The 2-year audit archive works
  and is safe to run again.
- Errors are stored in the app's error log and shown in Settings. Users see clear messages.
- The SAP script has text checks and a reviewed list of risky spots. Its behaviour is unchanged unless the user approved a
  fix, and any approved fix waits for a C48 run.
- Every version is traceable: app version, commit and script version are visible in the app and in the files.
- Both backends work: the contract tests pass on the local driver and on the fake SharePoint client, features of only one
  backend are hidden or refused on the other, and publishing can't ship a local build.
- SAP is still reached only through the script, by hand or by the robot. The manual path works with the robot on, and a
  stuck or duplicated robot run is handled.
- The SAP check, the document library (or a proven reason it can't be used) and the training sandbox are built and tested.
- Start fresh cleans every work list and the audit log on both backends, is refused once a part exists in P50, and can
  run again after a stop.
- Settings shows only the 5 kept settings; the fixed values are constants with tests; the Korean and Reorder point
  changes wait for a C48 run.

**Stop and ask the user before you:** change how the SAP script behaves, change an earlier user decision, add an outside
service, add any direct connection to SAP, drop or weaken one of the two backends, delete data or SharePoint columns, add
a SharePoint list or library beyond `SAP_ErrorLog`, `SAP_MachineNames` and the document library of section M, or do anything that needs real SharePoint, Power Apps or SAP access.
