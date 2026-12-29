# Progress

Screenshots, screenshot tests, PLAN, CODE_REVIEW and TEST_STRATEGY named below were deleted on 2026-12-21; they are in
the git history.

## Dashboard: record of missing parts (2026-12-29)

- Step 3 of decision 130. Dashboard, Team, **Missing parts**: the button **A part was missing** asks when, which part (from the list or any
  name), which machine, how many hours it stood, why, and how it was solved. A part of the list brings its machine manufacturer.
- Figures: hours lost, most frequent reason, parts missing more than once; hours per machine, why parts were missing. A click on a figure shows
  its cases, a click on a case changes or deletes it. The year of the filter counts, the choice of parts does not.
- Management, Overview: days since a missing part last stopped a machine. A case with 0 hours does not count there.
- New SharePoint list **SAP_MissingParts**, optional like SAP_RiskDecisions; both are made in one run of the flow (`GO_LIVE.md`, step 2).
  Recording needs the right Create parts.
- `sharepoint/connect-lists.ps1` skips the lists that are connected already, so only the new ones are asked; `-All` connects every list again.
  Tried with PowerShell and a stand-in for the Power Apps CLI, not with the real one.
- Standstill in hours and days, not in euros: nobody knows the costs yet. Not tried in a browser; the browser tests are adapted, not run.
- Tests: `tests/data/missing-parts.test.ts` (rules, both storages), `tests/unit/missing-parts.test.tsx` (the page).

## Dashboard: a decision per risk part (2026-12-29)

- Step 2 of decision 130. Dashboard, Team, **Risks** has one line per part with a long delivery and no minimum stock; what needs a decision is
  at the top, then the cheapest order. A click asks: does it stop a machine, what do we do, who, until when; then Done, and a note.
- Figures: open risks, without a decision, overdue, accepted. They replace "Without a minimum stock" and "Average delivery time".
- A part is covered (Management, Overview) when it has a minimum stock, stops no machine, or its work is done. An accepted risk is decided but
  stays open, so management sees it.
- New SharePoint list **SAP_RiskDecisions**, optional: without it the tab shows the parts and says what is missing. Steps in `GO_LIVE.md`, step 2.
- New right **Decide about risk parts**: Admin at once; Key user and Manager in a new installation, in an old one tick it in Settings, Roles.
- Two people at the same time: the second one is told, nothing is overwritten. Not tried in a browser.
- Tests: `risk.test.ts` (rules, both storages), `risk-list.test.tsx` (the page).

## Dashboard: a view for management and one for the team (2026-12-29)

- Asked by the user: which KPIs does higher management need, and which ones help the team; look at how big companies do it (decision 130,
  plan approved by the user). Three steps; this is step 1. Next: a decision per risk part, then a record of missing parts.
- **Management / Team** at the top. Management: Overview, Money, Suppliers. Team: Today, Risks, Speed and data quality. Old links open the
  new tabs.
- **Overview** (new): long-delivery parts covered, longest wait if a part breaks today, money to close the open risks, minimum stock money
  in parts that arrive within 30 days. Each has a target and a word: Good, Watch, Act. Charts: longest wait per machine manufacturer, minimum
  stock money by delivery time. Targets and limits are in one place, `targetsOf` in `domain/management.ts`.
- The first look of an Admin or Key user each month keeps the four values in one row of SAP_Settings (`_kpiHistory`); from the next month on
  they show next to the target. Nothing to do in SharePoint.
- **Money** = Parts and costs + Savings, with the value of the minimum stock. The tile "Price went up" is gone: the change is in the table of
  the offers. **Suppliers**: parts where a second supplier is possible (manufacturer and its part number known, supplier is another one).
- New setting **Long delivery**: 30, 45, 60 (as before) or 90 days.
- Checked with the user's sample of 100 rows against a separate calculation: 33.3 % covered, 165 days, EUR 32,849 (11 of 16 parts need
  EUR 7,641), 66.2 %. Not tried in a browser; the browser tests are adapted, not run.
- Tests: `management.test.ts`, `list-tab.test.tsx` (all six tabs).

## Dashboard: one tab = one question, no figure twice (2026-12-29)

- Asked by the user: the tabs repeated the same tiles (spare parts, costs, delivery time). Every tab must have its own useful KPIs
  (decision 129, plan approved by the user).
- **Today:** what is there to do now. Parts to fill, ready, waiting for SAP, waiting too long, quotes to check; which fields are missing.
- **Parts and costs:** main cost parts (the few that make 80 % of the costs), costs per machine manufacturer, per year or month, per tool line.
- **Suppliers:** share of the biggest one, the slowest one, costs and parts; a table with machines, longest delivery, average price, quotes.
- **Stock and delivery** (new, instead of "Number of parts"): parts over 60 days without a minimum stock, per machine; delivery time with and
  without a minimum stock; where the money of the minimum stock is.
- **Savings** (was "Prices"): extra costs through the MOQ per part; the same part at different prices with the possible saving; price went up.
- **Speed and data quality** (was "Time per part"): days per step, accepted by SAP at the first try, complete records, empty fields.
- The columns of a chart can be clicked too; with the keyboard: the buttons in its table view. Old links open the new tabs.
- Checked with the user's sample of 100 rows against a separate calculation: 24 of 98 parts make 80 % of the costs, 16 risk parts
  (EUR 27,768; 14 for Hakuto), EUR 9,096 through the MOQ, the biggest supplier has 54.1 %. Not tried in a browser; the browser tests are adapted, not run.
- Tests: `list-tab.test.tsx` opens every tab and fails when a tile or panel is on two of them; `spare-list.test.ts`, `m15-2.test.ts`,
  `dashboard.test.ts`.

## Dashboard: all tabs count the same parts (2026-12-29)

- Reported by the user: "All parts and costs" showed 6 suppliers, "Suppliers" only 3. The first tab read the master list, the others only
  what was quoted or made in the app (decision 128).
- Now **Suppliers, Number of parts, Prices and Time per part** count the same parts as "All parts and costs": the loaded list and what was
  created in P50. One filter for all of them, **Year** and **Parts**; it stays when the tab changes. A click on a figure shows its parts.
- C48 test parts count only with **With C48 tests**; a line under the filter says how many are left out.
- Suppliers: costs, parts, share, delivery time and quotes in one table. A quote gets the official SAP name of its supplier (number, alias or
  supplier list), so one supplier is not two rows.
- Prices: average and highest price, parts without a price; the price comparison uses the prices of the list as well as the quotes.
- Time per part: delivery time of all parts by steps and per supplier; the days from quote to SAP are only known for parts made in the app.
- **Today** stays the open work in the app. Its panels "manufacturer" and "line" count open parts only.
- The panels use the full width: at most two next to each other. Not tried in a browser.
- Tests: `m15-2.test.ts`, `spare-list.test.ts`, `list-tab.test.tsx` (every tab, same figures).

## Dashboard: all parts and costs, from the old spare part list too (2026-12-29)

- Asked by the user: costs and parts per supplier and other KPIs, over **all** parts, old ones too; new parts count by themselves
  (decision 127). Real spend per supplier is wanted too, but needs orders from SAP (ME2L), which the user cannot open yet.
- **Load spare part list** (dashboard tab, and the Master list page): reads the Excel people kept, shows what is new, changed or strange,
  then saves into the master list. It can be loaded again: found by SAP number, else supplier + part number + description. Nothing is
  deleted, an empty cell changes nothing, rows the app created stay as they are.
- Strange cells are named with their Excel row: an SAP number in the quantity, `1.226 €` (= 1,226), an unknown currency or date, one
  SAP number twice. Rows struck through or with "gelöscht" are kept, not counted.
- New dashboard tab **All parts and costs**: costs, parts, share and delivery time per supplier, minimum stock, delivery over 60 days, MOQ
  above the quantity, costs per machine manufacturer and type, new parts per year or month, missing data, most expensive parts. A
  click on a figure shows its parts; Tables to Excel. Costs = quantity x price in EUR with the rates of the reference data.
- No new SharePoint column. The rows of the spare part list are written five at a time: about 1 minute for 1,000 parts by calculation, not measured
  on SharePoint.
- Duplicate check: the supplier part number of the master list counts when there is no manufacturer part number. Before, a part
  created in P50 was not found again by its number.
- Checked with the user's sample of 100 rows (read from its PDF): the figures are those worked out by hand. Not tried in a browser.
- Tests: `spare-list.test.ts`, `list-tab.test.tsx`.

## SAP script 2026-12-29: PO texts are kept - to be tried in C48 (2026-12-29)

- Reported by the user: no PO text is saved in SAP.
- Cause: SAP takes the text only when it checks the screen ("Check Screen Data" or Enter). The Python tool did that; its note of a C48
  test on 2026-10-16 says that "new language" pressed right after writing loses the text. Our script did it until 2026-12-17 (the five
  parts of 2026-12-15 have a text), later not any more.
- Now: write, let SAP check the screen, read back what SAP shows (once more if it is not the text), save. English and German are
  saved one after the other: on 2026-12-15 the German text had replaced the English one in 3 of 5 parts. About 5 to 10 seconds more per part.
- The script must be replaced on the PC (SAP Monitor, tile SAP script). **Proven only by a run in C48.**

## SAP robot through a synced folder (2026-12-29)

- The company's DLP policy blocks the connection "Desktop flows": a cloud flow cannot start PAD. New setting **How the SAP robot
  gets the text file**: **Cloud flow** (as before) or **Synced folder** (decision 126).
- Synced folder: the app puts the text file into `SAP_Documents/Robot`, OneDrive brings it to the PC, PAD runs the script and puts the
  results back; SAP Monitor saves them and empties the folder. File gone = working. Late results are saved too.
- C48 only: the app refuses P50 this way, and the PAD flow does not confirm it.
- Listing the folder uses two SharePoint actions the app did not call before (`GetFolderMetadataByPath`, `ListFolder`). **Proven
  by the user on 2026-12-29** in Power Apps (Local Play) with a C48 run, from the app to SAP and back. PAD steps: `docs/SAP_ROBOT.md`, part E.
- Tests: `sap-robot-folder.test.ts`.

## Faster delete and text file (2026-12-23)

- Reported by the user: deleting a quote and getting the text file take long. The app worked one row after the other and asked
  SharePoint 5 to 9 times for each. Measured for a quote with 10 lines and parts, calls in a row: delete 124, now 24; text file
  111, now 35.
- Five rows at the same time (`at-once.ts`): delete a quote, clean up, text file for SAP, saving the fill table, parts from
  lines. Parts still go before lines, lines before the quote; the text file is still kept last.
- Fewer reads: a record is not read twice for the audit log, a delete does not download the PDF, and the whole list is only read for
  duplicate numbers when such a number changes. The version checks stay as they were.
- `tests/scale/calls.test.ts` counts the calls, so it cannot get slow again unseen.

## Start data can be loaded again (2026-12-23)

- Reported by the user: no SAP profile in the app. The page said "Import the Defaults sheet", which does not exist; and when
  **Load start data** had stopped half way, it could not be started again, because some lists had rows already.
- **Load start data** now fills only the lists that are still empty and names them. The SAP profile comes right after the
  roles, the long supplier list last. The empty SAP profile page leads to it.
- Not solved by it: a list that was filled only in part. It counts as filled; import it in Reference data.

## M15.3 Files in the SharePoint library (2026-12-23)

- The trial in the real Power Apps worked (all six steps, 1.5 MB in 1.3 seconds). Quote PDFs, spare part lists and attachments can now be real files in the library `SAP_Documents`, in the folders Quotes and Attachments, under their own name with the date.
- **An admin switches it on**: Settings > Data > **Files in SharePoint** > **Use the library**. The app tries it with a test file first; if a step fails, nothing changes. **Move ... file(s)** then moves the files saved before. Each one is read back and compared before the old one goes. It can stop and go on later. New files can go to the list again at any time; both places are always read.
- **Open in SharePoint** at the PDF of a quote and at each attachment.
- **Text files for SAP stay in `SAP_Files`**: the cloud flow of the SAP robot reads them there, and nobody can change them by opening them.
- A file deleted or changed in SharePoint is not shown as the original. A later save of the quote does not lose the link, so a file from the recycle bin is found again. If SharePoint makes no folder by itself, files go right into the library.
- No schema change. The site comes from `power.config.json`, where the lists are connected.
- Tests: `library.test.ts`, the storage contract a third time with the library, `library-panel.test.tsx`.

## M15.1 Check against SAP (2026-12-23)

- **SAP Monitor, Check against SAP**: drop the list from MB52 (Excel, or the text file SAP saves). The app compares it with the parts for P50 and the master list and shows four lists: created here but not in SAP (or marked for deletion there), not created here but in SAP (results file never dropped), different (description, material group), only in SAP. **Lists to Excel** saves all of them, and the stock of the app's parts.
- **It changes nothing**, neither in SAP nor in the parts.
- The columns are found by their names in English and German. If the material number or the description is not found, the page asks once and remembers the answer. Built without a real MB52 file: see `docs/OPEN_QUESTIONS.md`, 26.
- If more than half of the created parts are missing, the page says that the list was probably cut by its selection.
- The figures of the last 60 checks are in one row of `SAP_Settings` (no new list). The dashboard says how long ago the last check was.
- New right **Check the parts against a list from SAP** (`sap.check`): Admin has it, new installations also give it to Key user. Existing roles: tick it in Settings > Roles.
- 50,000 materials: about 2 seconds to read the Excel, well below 5 seconds to compare.
- Tests: `sap-check.test.ts`, `scale.test.ts`, `sap-check.e2e.ts`, accessibility.

## M15.4 Training app (2026-12-23)

- `npm run dev:training` / `build:training`: the app with data in the browser and made-up parts and quotes, to practise the whole way. A banner on every page says that nothing goes to SharePoint or SAP, with **Load training data**, **Reset training** and the exercise in 10 steps (Help).
- **Nothing reaches SAP:** the text file is only shown, not saved; its first line makes the script refuse it, should somebody copy it; no script to download, no robot. **Simulate SAP results** answers for SAP: most parts created (made-up numbers 999...), one with "please check", one refused.
- **Nothing gets into the real app:** a backup from training is refused there, its master list is called `TRAINING_...`, its data is in a browser database of its own.
- **Publishing:** `npm run publish:training` only to an app with "Training" in its name, `npm run publish` never to that one. The sample data is only in the training build (decision 94). Steps: `docs/GO_LIVE.md`, The training app.
- Tests: `training.test.ts`, `publish-check.test.ts`, `npm run e2e:training`.

## M15.2 Business figures on the dashboard (2026-12-23)

- Four new tabs next to **Today**: **Time per part** (days from quote to SAP, per step and month, slowest step, open parts that wait more than 5 days), **Suppliers** (quotes, new parts, share, quoted value, new this year), **Number of parts** (created in SAP per month, year, tool line, type, manufacturer) and **Prices** (quoted value per month and supplier; the same part number offered more than once, lowest and highest price).
- One year and one SAP system at a time; P50 counts as soon as a part was created there. **Tables to Excel** saves every table of the tab, whole.
- No new fields: the figures are pure functions over parts, quotes, quote lines and SAP runs (`src/domain/analytics.ts`). Prices are the EUR prices written when the quote was read, so an old figure never changes with a new exchange rate.
- Tests: `m15-2.test.ts`, the size test at 20,000 parts, `dashboard.e2e.ts`, accessibility on all four tabs.

## M14.1 to M14.5 Simpler app (2026-12-23)

- **Settings** (M14.1): one tab **General** with 5 settings instead of five tabs with 19. The others are constants in `fixed-values.ts`; what an old SAP profile, `SAP_Settings` or a backup still says about them is not used. Links to the old tabs open General. A part can be cancelled without a reason.
- **Machine manufacturers** (M14.2): a list in Reference data (`SAP_MachineNames`) instead of one long text; import and export like the other lists. While the list is empty or not made yet, the names of before count. One button takes them over.
- **No Korean** (M14.3): the text file for SAP has the description in English and German only. The SAP script is not changed: it writes the languages it finds in the file.
- **Reorder point = MOQ** (M14.4): the field is gone from the part form, the fill table and the Excel. It is set on every save and again when the text file is made, so parts filled before are right too. Parts SAP already has keep their value. A missing MOQ counts as a missing field now, not as a mistake.
- **No ids** (M14.5): quotes are named by supplier and quote number, without a number by the file; also in the remarks of new parts and in the audit log. The search in the audit log still finds ids.
- Tests: `m14.test.ts`, `settings.e2e.ts`.
- To be proven in C48: Korean and reorder point, see `docs/OPEN_QUESTIONS.md`, 24.

## M13.3 Tests, M13.4 Stricter checks, M13.6 Runbooks (2026-12-23)

- **Tests** (M13.3): `npm test` now measures `domain/` and `services/` and fails below 90 % of lines, statements, functions and branches. New tests are about empty, unusual and refused values, where the gaps were: `edge-cases.test.ts` (unit and data), `edge-cases-2.test.ts`.
- **No failure stays silent** (F-23): the new lint rule for forgotten promises led to 11 places where a network error was not shown: saving a part, reading a quote, files of a part, exporting the master list, deleting a role, opening five settings pages. Each says what happened now, and a page that cannot load offers **Try again**. As a safety net, an error no page handled is shown as a message too (`Uncaught` in `App.tsx`). Tests: `no-silent-failure.test.tsx`.
- **Stricter lint** (M13.4), one rule per commit: forgotten promises, forgotten cases of a choice, accessibility (`jsx-a11y`).
- **Runbooks** (M13.6): `docs/RUNBOOKS.md`, what to do when something breaks. An app one version older no longer refuses to save a record of a newer version; it keeps the field it does not know (F-24).
- **Cleanup** (M13.5): how to update packages is in `react-app/README.md`; the licences of all packages that reach the app were checked. The `!` in the code were all read: each stands right after the check that makes it safe, so they stay.

## M12.1 to M12.6 Ready to support (2026-12-23)

- **Error log** (M12.1): every error a person sees, and every one nobody caught, goes to the new list `SAP_ErrorLog` (when, who, page, message, technical detail, app and script version). Settings > **Error log** shows it, newest first. Offline: it is written with the next one. Nothing leaves the site.
- People read what happened and what to do, never the raw text of SharePoint (`ui/errors.ts`, one place).
- New lists are **optional**: without `SAP_ErrorLog` and `SAP_MachineNames` the app starts and works, and says what is missing. Steps: `docs/GO_LIVE.md`, step 2.
- **Version** (M12.2): Help shows app version, commit, day of the build and script version; the text file for SAP has them too (a line the script does not read).
- **Start fresh** (M12.3): Settings > Data, admin only, on both storages; replaces "Delete all parts and quotes". Saves a backup first, asks to type START FRESH, deletes work, files, change history and error log, starts part numbers again. Refused as soon as a part went to P50. Stopped half way, it can be done again (tested before every single write).
- **Changes made outside the app** (M12.4): every record carries a checksum. Settings > Data > Check now lists rows changed, damaged, added or doubled by hand in SharePoint, with who and when, also in the audit log. It finds edits by hand; somebody who works out the checksum again is not found.
- **Two storages** (M12.5): `npm run dev:local`, `dev:sharepoint`, `build:local`, `build:sharepoint`; `npm run publish` refuses a build that keeps data in the browser or has changes not committed. A backup goes from one storage to the other (test). The SAP robot is refused in local mode, where no flow can see the run.
- **SAP robot without an answer** (M12.6): after 15 minutes of waiting, or 30 minutes + 5 per part of working, the run says so and can be taken back for the script by hand. Results that come later are still taken, once.
- Tests: `error-log.test.tsx`, `m12-4.test.ts`, contract tests for Start fresh on all storages, `sap-robot.test.ts`, `backup.test.ts`, `publish-check.test.ts`.
- Not proven: the check for outside changes on real SharePoint rows, see `docs/OPEN_QUESTIONS.md`.

## M13.1 20,000 parts (2026-12-23)

- **Audit log and error log** read the newest 500 entries, older ones with a button; never the whole list (F-18).
- **Large lists on SharePoint:** the pages of a list are read 5 at a time instead of one after the other. A list with 1,000 rows and more is then kept up to date with the changed rows only (one call instead of 20) and read whole every 15 minutes, because deleted rows are only noticed then. This needs an index on the SharePoint column **Modified** of the large lists (`docs/GO_LIVE.md`); without it the whole list is read as before.
- `repo.all()` sorted and copied a list of 20,000 rows four times; now once.
- **Scale test** (`tests/scale/`): 20,000 parts, 2,500 quotes, 20,000 lines, 100,000 history entries. Time of the app itself, without the network: parts list 0.8 s, duplicate check 0.02 s, dashboard 1.6 s, SAP Monitor 0.2 s.
- **Fixed on the way (F-22):** two people who saved the same file within a second of its last save could both lose it (same revision number). A save now removes only the revision it replaced and only its own pieces.

## M12.7 SAP script review, M12.9 Document library trial (2026-12-23)

- The whole SAP script was read; **nothing in it was changed**. 11 risky spots with line, what could end up in SAP and a proposed fix: `docs/HARDENING_REPORT.md`, section 4. The user decides which to fix (open question 21).
- New text checks (`tests/data/m12-7.test.ts`): errors are swallowed only in known places, nothing touches P50 before the confirmation, no value of a part can add a line or a field to the text file.
- Document library: the SharePoint connector has the actions and the SDK (1.6.0) sends and reads real bytes. Settings > Data gets a trial panel as soon as the actions are connected (`services/library-trial.ts`); until it worked in Power Apps the files stay in `SAP_Files` (open question 22).

## M12.8 Input files (2026-12-23)

- `pdfjs-dist` 5.7 -> 6.5: closes a hole through which a manipulated PDF could run its own code in the app. All frozen reader answers are the same (907 tests).
- `npm audit --omit=dev`: 3 high and 1 moderate -> **0**. `unzipper` and `uuid` below `exceljs` are raised with `overrides`; `webpack-dev-server` 6 (only for development). What is left is in the build tools only and never reaches the app.
- Limits: a PDF with more than 200 pages and an Excel that unpacks to more than 400 MB are refused with the reason.
- Text that starts like a formula (`=1+1`) stays text in the Excel files of the app (test).

## M11.3 No lost changes, M11.4 Repeatable steps, M11.6 Retries (2026-12-23)

- **Critical, found on the way:** on SharePoint the app read only the **first page** of every list. The Power Apps SDK (1.6.0) ignores the page size for SharePoint and gives no sign that more rows follow, so most of the 3,552 suppliers would have been missing, later also parts. Now read page by page with SharePoint's ID until nothing follows.
- Every save on SharePoint carries a mark and is read back. If someone else's save won, or was written over in the same second, the person is told. File pieces of two saves no longer mix. A new record never replaces one with the same id.
- A row whose `data_json` was damaged by hand is not written over any more (message says what to do); a restore repairs it.
- What the robot wrote stays when the app saves something else on the run.
- SharePoint busy or network gone: up to 4 more tries with growing waits (0.5 to 10 seconds). A new row is looked for first, so it is never added twice.
- Text file for SAP: the file is kept **last**. Closed on the way, there is no file yet, and the parts come back by themselves when SAP Monitor opens or the next file is made (after 30 minutes).
- Rename a role: nobody is without their role in between. Delete: file pieces first. Settings > Data > Clean up also removes file pieces that belong to nothing.
- Tests: `m11-3.test.ts`; `m11-4.test.ts` stops each step before every single write and does it again. All 111 browser tests pass (on the state after M11.2).
- Not proven: the paging and the read-back in the real SharePoint, see `docs/OPEN_QUESTIONS.md`.

## M11.1 Sign-in and M11.2 Rights (2026-12-23)

- On SharePoint the app no longer goes on as the local user when the Microsoft sign-in fails or is slow (10 seconds): message and **Try again**. Acting as another user exists only in local mode.
- First-time setup (all rights) only while `SAP_Users` is empty. Before, it opened again for everybody when no admin was left or the roles were missing. `docs/GO_LIVE.md` says how the site owner gets in again.
- Restoring a backup keeps the person who restores it as admin. A backup from local mode would have locked everybody out.
- Rights: the data service refuses every write without a right for its list (`domain/write-rights.ts`), also when a page or service forgets to ask. Users, roles, settings, SAP profile, reference data, import, part form, backup and restore ask for their exact right too.
- Part form: the list of classes no longer covers "Did you mean" when nothing fits.
- 8 browser tests failed before this work (never run in the last milestones); reasons and corrections in `docs/HARDENING_REPORT.md`.
- Tests: `tests/unit/sign-in.test.tsx`, `tests/data/m11-2.test.ts`, `tests/unit/access.test.ts`.

## M11.5 A results file only counts for its own run (2026-12-23)

- Risk removed: SAP refuses a part, it is corrected and sent again, and the old results file is dropped once more: the part went back to Ready for SAP although SAP was creating it, so it could be created twice.
- A row is taken only from the run the part is in now: by the text file named in the log, else by the file name (also "... (1).txt"), else by the time. A file of C48 never counts for a part in P50. The other rows are listed as not taken with the reason, and the SAP number if the file has one (`wrongRun` in `domain/sap-results.ts`).
- A second SAP number for a created part is said instead of being ignored. The same file again also finishes a glossary entry that could not be written.
- Every part is checked again with all rules before the text file for SAP is made, so a part edited directly in the SharePoint list cannot reach SAP unchecked.
- Tests: `tests/data/m11-5.test.ts` (failed before). One time in `m5-3.test.ts` was impossible (SAP was done before the part was sent) and is corrected.

## M9.26 Save and start SAP robot on the Parts page (2026-12-22)

- With the SAP robot switched on, the fill table and the filled Excel get **Save and start SAP robot** next to "Save and get text file" (user): it saves, makes the run and hands it to the robot, nothing is downloaded. A run the robot cannot take is saved on the PC instead and the result says why. P50 asks first.
- `startRobotFor` in `services/sap-robot-service.ts`. Tests: `tests/data/sap-robot.test.ts`, `tests/unit/fill-table.test.tsx`. Browser tests not run.

## M9.25 SAP robot in the app - built, the flows are set up by the user (2026-12-22)

- SAP Monitor: **Start SAP robot** on a run (Settings > Workflow > SAP robot, off by default), Cancel while it waits; the run shows waiting, working since, done or failed with the reason. P50 asks first. Archive is hidden while the robot works (the service refuses it too).
- While SAP Monitor is open it looks every 20 seconds; done results are saved like a dropped results file, once (`services/sap-robot-service.ts`). A failed run with a results file (script stopped half way) is taken too.
- SharePoint: fields marked `flow` in the schema are read from their columns, not from `data_json`; a long results text comes in pieces in SAP_Files and is joined by `get` (decision 115). No new list or column.
- Guide for the PC, the desktop flow and the cloud flow: `docs/SAP_ROBOT.md`. Tests: `tests/data/sap-robot.test.ts`, SAP Monitor screen tests. Browser tests not run.

## M9.24 SAP script 2026-12-22: PO texts English first - to be tried in C48 (2026-12-22)

- First run in C48 (part 6020450): main record, NEW and UNV were created, but both PO texts were lost. SAP said "Blank Texts Exist" and "No changes made".
- Changed as the user's recording in MM02: English is written first, then German is added copied from English and gets its German text. After writing, the script no longer switches to the other language and back (that did not keep the text); SAP takes it with the next button or Save.
- The log now says whether the German copy had the English text, so the next run shows where it stops.
- Script version 2026-12-22: the script must be downloaded again from SAP Monitor. Proven only by a run in C48.

## M9.23 Robot columns prepared, before the SharePoint lists are created (2026-12-22)

- SAP_Handovers gets four columns for the coming SAP robot (cloud flow + Power Automate Desktop): robot status (waiting, running, done, failed), start, end, results text (decision 114). Nothing uses them yet; empty = the script was started by hand.
- `sharepoint/sap-lists.json` and the blueprint are regenerated: the lists can now be created once on https://ats.sharepoint.com/sites/SAP_PARTS.
- Results are seen in the app only (no Teams message). Analytics (stock, prices) later.

## M9.22 SSQ is the MOQ in AT&S spare part lists - built, to be checked in the browser (2026-12-22)

- In an AT&S spare part list the MOQ is in the column SSQ (user, decision 113). Where the MOQ cell is empty, the app takes the SSQ of the row; a filled MOQ stays. Without a MOQ column the SSQ is used.
- Done in `services/quote-service.ts` (`ssqAsMoq`) before the list is read; the reader stays the Python tool's.
- SPL-DPM: all 81 lines get their MOQ. Tests: `tests/data/excel-read.test.ts`. Browser tests not run.

## M9.21 Excel spare part lists with drop-downs over whole columns - fixed (2026-12-22)

- The AT&S spare part list SPL-DPM was not taken in step 1: it has drop-downs from row 6 down to the last Excel row. The Excel library worked through a million cells per column and never finished.
- Drop-down rules are now taken out before an Excel is read (`services/excel-read.ts`); the values stay the same. The list is read in under a second.
- Test: `tests/data/excel-read.test.ts` (without the fix it does not finish). Browser tests not run.

## M9.20 MOQ is required - built, to be checked in the browser (2026-12-22)

- A part needs an MOQ before it goes to SAP (user). The fill table shows the MOQ cell when it is empty, the part page marks it with *, the Excel to fill marks the column as required (decision 112).
- Setting "MOQ is required" (Settings > Checks), on by default. Enter 1 if the supplier has none. The Python rules stay unchanged: the rule is off there.
- Tests: `tests/unit/part-checks.test.ts`, `tests/unit/fill-table.test.tsx`. Browser tests not run.

## M9.19 Delete a quote, clean up, honest counts - built, to be checked in the browser (2026-12-22)

- **Delete** stands on every quote in "Quotes in work" (Parts page) and in the Quotes list, in work and archived (decisions 109 to 111).
- It deletes every part made from the quote that is **not created in SAP** (to fill, ready for SAP, waiting in an SAP run, cancelled), with attachments. They are taken out of their SAP runs; a run left without parts is deleted.
- Without parts created in SAP the PDF and the lines go too. **With parts created in SAP the quote stays, archived**, so those parts keep their PDF; lines of deleted parts are free again.
- **Steps 2 and 3 on the Parts page count only the parts of the quotes in work**, so the numbers match the list below.
- **Settings > Data > Clean up**: deletes parts without a quote (left from earlier deletes). Parts created in SAP stay. Right "settings.edit".
- Rights for Delete: "quotes.upload"; with parts to delete also "parts.cancel".
- Tests: `tests/data/m4-4.test.ts`, `tests/data/clean-up.test.ts`, `tests/unit/parts-home-delete.test.tsx`. Browser tests not run.

## M9.18 Simpler code, faster loading on SharePoint - built, screens to be checked in the browser (2026-12-21)

- **Smaller code** (decision 108): type casts and copied helpers removed, about 1,500 lines of unused styles deleted, seven fields that were never filled removed from the lists. Old records and backups still open.
- **One window for "Excel to fill":** the quote page now uses the same window as the Parts page.
- **Quote page and SAP Monitor** are split into small files. Their HTML is the same as before.
- **A failed delete of a quote** now shows a message.
- **SharePoint reads less:** the lines of one quote and the files of one part are asked by an indexed column, not by reading the whole list. Two reads of a list at the same time are one. Reference lists (classes, suppliers, glossary and so on) are kept 5 minutes; a change by another person can show that much later. The check for double values does not use the 5 minutes. Local mode is unchanged.
- Duplicates, dashboard and lists still need all parts, so they still read the whole list.
- Tests: `tests/unit/quote-and-monitor-pages.test.tsx`, `tests/data/sharepoint.test.ts`. Browser tests are adjusted but **not run**; not tried on a real SharePoint site.

## M9.17 Only what is needed - done (2026-12-21)

- **The Python tool is not used any more** (decision 106). SAP Monitor takes only the results file of the SAP script (.txt), matched by the part itself. An Excel there gives a clear message.
- **The Excel way stays** (decision 107): "After the PDF" > "Fill in Excel".
- **Deleted:** 48 screenshots and the 19 tests that made them, `tools/python-parity/`, PLAN, CODE_REVIEW, TEST_STRATEGY (its table is in `CLAUDE.md`), unused and double test files, the placeholder page nobody could open.
- **SAP profile:** ten values that only the Python tool read (file names, local AI) are not shown any more; they stay in the data. The rest of that group is now "Duplicate search in SAP and SAP Logon", because the SAP script uses it.
- Texts in Help, the Admin guide and the IT requirements no longer say that the Python tool is needed.

## M9.16 Fill table easier to read, class list by description - built, to be checked in the browser (2026-12-21)

- **One part at a time** with Back, Next part and a number per part, instead of one very wide table (user: "very dense"). First row: the fields up to Class. Second row: everything else. The widths follow the window.
- A field to fill has an orange frame, a wrong one a red frame. "Same for all" stands next to a filled field.
- **Class:** the list opens with the classes that fit the description (at most 8). Typing a word searches all 289 classes, the fitting ones first. Also on the part page (`pages/parts/ClassPicker.tsx`).
- The function that builds the Excel to fill was split into small ones; the Excel is the same, byte for byte.
- Tests: `tests/unit/fill-table.test.tsx`. Browser tests not run.

## M9.15 Clean-up - done (2026-12-21)

- **Demo users are gone** (user: no demo data), with the menu "Act as (test users)". A new start has only Local Admin; a browser that has the old users keeps them until they are deleted in Settings > Users. The tests get their users from `tests/sample/test-users.ts`.
- **Unused code removed**, with the tests that only tested it: quick duplicate flags for the old parts list, reset of a setting, "open at a field", 13 type names and some small helpers.
- **One helper instead of copies:** `services/base64.ts` (was 3 times), `problemText` in `ui/useLoad.tsx` (was 2 times).
- **Files deleted:** screenshots before M9.8 and the unused `package.json` in the main folder.
- Browser tests are adjusted to this but **not run** yet.

## M9.14 Fill in the app instead of an Excel - built, to be checked in the browser (2026-12-21)

- **After the PDF a table opens** on the Parts page (`pages/parts/FillTable.tsx`). It has one row per part and only the cells that are empty, wrong or only suggested. "Show all cells" shows the rest.
- **One screen:** untick lines, choose P50 or C48, fill, "Save and get text file". Only complete parts go into the text file; the others stay under their quote ("Fill in").
- **Same for all** puts the first value of a column into its empty cells. Not offered for descriptions, part numbers and prices.
- **Suggestions:** a German text counts only after OK, a class only after a click.
- **Doubts of the PDF reader** stand under the part name ("Check in the PDF: ...").
- **Nothing is saved before Save.** Closing, or a click on the menu, asks first when something was typed.
- **Setting "After the PDF"** (Settings > Workflow): "Fill in the app" (default) or "Fill in Excel" (as before). A filled Excel can be dropped in both cases.
- The page of a quote sends its ticked lines to the same table.
- Tests: `tests/data/m9-14.test.ts`, `tests/unit/fill-table.test.tsx`. **Browser tests were not run** (user checks the browser); the old ones use the Excel setting.

## M9.13 Seven faults corrected - done (2026-12-21)

- A part in C48 no longer blocks its SAP number in P50.
- One refused row no longer stops the rest of a results file.
- A missing master list row comes when the same results file is dropped again.
- A quote saved only half gets its missing lines when the PDF is dropped again.
- A SharePoint backup has the files (PDF, text files, attachments).
- A restore that stops half way leaves no empty lists.
- Class suggestions take the part created last, not the highest SAP number.
- Tests: `tests/data/m9-13.test.ts`.

## M9.12 Class suggestions, faster SAP script, Admin has all rights - built, script to be tried in C48 (2026-12-18)

- **Class in the Excel to fill:** the best guess stands in the cell. New column **Class OK? (Y)**: Y takes it, another class from the list counts as checked. Without one of the two the part stays open, and the preview says "Suggested, not checked". Other possible classes are in the note of the cell. No guess: empty cell, normal list.
- **Where the guess comes from** (`domain/class-suggest.ts`): first the parts created in SAP with the app (same or nearly the same description, newest first, so a corrected class is suggested the next time), then the words of the description ("Bush" finds SLEEVE, BUSHING; a gear motor finds GEAR MOTOR before GEAR). A part SAP refused teaches nothing.
- **Part page:** up to three classes as buttons while the field is empty.
- The old "Class hint" line in the remarks is gone.
- **SAP script 2026-12-18:** (1) one wide search by part number first, the exact ones only if it finds something: 3 searches instead of 6 for a new part; every spelling is still found. (2) No PO text in MM01, SAP did not keep it; German first, then English in MM02. (3) The class of each part is in the log. Estimate for the part of the last C48 run: about 105 s instead of 130 s.
- **Not tried in SAP yet.** The tests only read the script text. First run in C48.
- **Material, Material Group, Material Number** (class fields): empty in all C48 runs and "left empty (agreed)" in the Python tool. They no longer make a part "please check"; other missing class values still do.
- **E23** is confirmed: all C48 runs used it and SAP took it. The "check!" flag is gone for the three E23 values; `unv_price_control` keeps it.
- **Admin** always has every right, also new ones; fixed on the page Roles & rights, no rename or delete.
- `open-app.bat` is in the repository: starts the app on a Windows PC.
- Tests: `tests/data/m9-12.test.ts`, browser tests.

## M9.11 SAP script: PO text in English and German, one file after a run - built, to be tried in C48 (2026-12-15)

- **Cause** (user's screenshot of 6020438 in MM03): only German was there, English was missing. The script added German while the new material was not saved yet, and SAP kept only one language. The old check read the German text and called it English.
- **Now:** MM01 writes the first language. After NEW and UNV the script opens **MM02** (as in the user's recording), reads "Langs maintained", adds the missing language, corrects a wrong text and saves. Then it compares **both** texts as a whole in MM03; a second try if one is wrong.
- A text still missing, wrong or not checked: PARTIAL, in the app **Created, please check**. Before, such a part was "OK".
- **One file after a run:** the separate `SAP_log_....txt` is deleted when the log is in the results file. It stays when the run stopped.
- SAP script version **2026-12-17**.
- **Not tried in SAP yet.** The tests here only read the script text; nothing ran it. First run in C48, not in P50.
- Tests: `tests/data/m9-11.test.ts`.

## M9.10 Japanese, Chinese and Korean part numbers go to SAP as they are - done (2026-12-15)

- **No error and no warning** for such a part number, in C48 and in P50 (user). The rule came from the Python tool and was never tested in SAP. The user reports if SAP does not take them.
- Quotes read before: the old finding is not shown any more, on the quote page and in the list.
- A part that was stopped by the rule: drop the same filled Excel again, or Save and get text file on its page.
- **Duplicate check, app and SAP script:** these characters now count like letters. Before, C-185-B and its antistatic version counted as the same part number and the script would not have created the second one. Now it is only a "similar" note.
- SAP script version **2026-12-16** (download again; the app asks for it).
- **Tried by the user in C48** (2026-12-15, script 2026-12-16): both parts created with NEW and UNV; SAP gives the Japanese characters back in the PO text. The manufacturer part number in MM03 is correct too (user, 2026-12-18).
- Seen in that run, not corrected yet: SAP says the German PO text is empty ("Blank texts exist: German"), and the script does not report it; the separate `SAP_log_....txt` is still written although the results file has the log.
- Check: unit 1585, browser tests of the pages concerned 37, smoke 7 passed.
- Tests: `tests/data/m9-10.test.ts`.

## M9.9 SAP Monitor: two tiles, one file with results and log, one list per run - done (2026-12-15)

- **Two tiles:** Drop the SAP results file, and SAP script. The four number tiles, the filters, the table of reasons, the table of files and the preview window are gone (user).
- **One file:** the script (version **2026-12-15**) writes its log into the results file, line `SAP-PARTS-LOG` (`domain/sap-log.ts` reads it). Files of an older script: drop the results file and `SAP_log_....txt` together, or the log later.
- **Saved at once.** Rows that cannot be taken, and wrong files, are named in a box on the page. The same file again changes nothing.
- **One panel per run** (= per text file): parts, created, to check, failed, waiting, minutes. One line per part: description, part number, SAP number, NEW, UNV, time, status. NEW / UNV: Created, Already there, Failed, Not done.
- **Click a part:** what to check in SAP in simple words, what SAP said, the duplicate search with its hits, the seconds per step. A waiting part has Values for SAP, Enter SAP number and Not created there.
- **Created, please check:** class values missing, or the PO text check shows another text than the English one. SAP's standard messages (moving average price, purchasing value key) are only notes.
- A run that stopped says at which part and why.
- **Archive** per run, and Bring back. With waiting parts it asks first. New results bring an archived run back by themselves.
- Found in the user's C48 run of 2026-12-15 (5 parts, all "OK"): 4 have missing class values, and for 3 the check of the English PO text shows the German text. **The script itself is not corrected for this yet**; it needs a look in MM03 first.
- Quotes and the quote page fit at 1195 px: check chip under the quote name, EUR price under the price, Delete on the line of the other buttons; dates and part numbers do not break.
- Dashboard: "Waiting for SAP" counts only parts sent to SAP; before, failed parts counted too.
- New test: every icon name used in the app exists.
- SharePoint list of the runs: new columns `log_info`, `archived_at`, `archived_by`.
- Not tested here: the new script in real SAP.
- A quote whose file is missing says so; before, it showed "Loading" for ever.
- Check: lint and build clean, unit 1576, smoke 7, screenshots 54 passed. Browser tests: 102 of 109 passed in the full run; the other 7 (6 outdated tests, 1 the "Loading" fault) passed after the correction.
- Tests: `tests/data/m9-9.test.ts` (12, with the user's run as fixture, names changed), `e2e/sap-monitor.e2e.ts`. Screenshots in `docs/screenshots/M9.8/` (07 to 09b).

## M9.8 One way of working, archive, no test data - done (2026-12-15)

- **PDF, Excel to fill, filled Excel, text file, SAP Monitor.** The old workflow (form list, approval, SAP hand-over, Export for SAP, New part, the switch) is removed from the code.
- **Parts** has the three steps, then the preview of the filled Excel on the page (no window), then one line per quote: where it stands, Excel again or Text file again, Archive. Tabs, big table, search, filters and columns are gone.
- **English OK? (Y):** a suggested English text is confirmed in the Excel with a Y, or replaced there. Before, such a part could not become complete through the Excel.
- **Archive a quote** on Parts, Quotes, the quote page, and on SAP Monitor when its last part is in SAP. The same PDF dropped again offers to bring it back.
- **No test data:** the app starts empty. User menu: **Delete all parts and quotes** (no backup; classes, suppliers, glossary, users and settings stay). It has to be clicked once in a browser that still holds old data.
- Limit: a wrong value typed in the Excel is saved and its cell is locked in the next Excel; correct it on the part page.
- Tests use sample parts of their own (`tests/sample/`); screenshots `docs/screenshots/M9.8/`.

## Before M9.8 (2026-12-02 to 2026-12-15)

The entries of M0.1 to M9.7 were taken out on 2026-12-21; the full text is in the git history:
`git show da124fe:docs/PROGRESS.md`. What was decided then is in [APP_DECISIONS.md](APP_DECISIONS.md).
