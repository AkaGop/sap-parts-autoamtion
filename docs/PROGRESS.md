# Progress

Screenshots, screenshot tests, PLAN, CODE_REVIEW and TEST_STRATEGY named below were deleted on 2026-12-21; they are in
the git history.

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

## M9.7 Files save by themselves, and the new page SAP Monitor - done (2026-12-15)

- **Parts has three steps** (Excel workflow): **1 Add supplier quote** (the Excel to fill is saved after the lines are picked), **2 Return filled Excel** (the SAP file .txt is saved after the preview), **3 Run in SAP**. The download tile is gone; **Download Excel again** is a small button above the To fill list.
- **SAP file:** one per SAP system of the parts (`requestFilesFor`). The preview names the system and shows the P50 warning. Without the right Create in SAP there is no file and the dialog says why. Parts that are Ready for SAP without a file: **Create SAP file** in step 3.
- **No approval in the Excel workflow** (user): the setting Approval step is ignored there and the tab Ready for check is gone. Parts still waiting there from before go on when Parts is opened: complete ones to Ready for SAP, the others to To fill.
- Two SAP files in the same minute get different names (`..._0930-2_P50.txt`), so the script does not mix up their results.
- Several filled Excel files dropped together are shown one after the other (before, only the last one was).
- **SAP Monitor** (new in the menu of the Excel workflow): results drop, SAP script, tiles Waiting / Created / Already in SAP / Failed, reasons, parts list, one line per SAP file with the seconds per part. Enter SAP number and Not created are there for waiting parts.
- Results are kept per SAP file (`handovers.result_rows`, new column in the SharePoint list). Files from before have no seconds.
- In the Excel workflow the dashboard tiles Waiting for SAP and Created this month open SAP Monitor.
- The SAP script did not change (version 2026-12-14). Its last message still names the old place for the results file; that goes into the next script change.
- **The same PDF dropped again** (found by the user): the Excel to fill comes again with the parts that are not filled yet; the quote is not saved twice; no internal ids in the messages.
- Check: unit 1606, build, screenshots 87 and smoke 7 passed. Browser tests: 119 of 125 passed; the menu test was outdated and is corrected, not run again; "Add 3 test parts" (removed in M9.8) failed; accessibility in 2 to 3 themes and the speed test stopped because the test machine ran out of memory.
- Tests: `tests/data/m9-7.test.ts` (12), `e2e/sap-monitor.e2e.ts`, `e2e/to-fill.e2e.ts`. Screenshots `docs/screenshots/M9.7/`.

## M9.6 Small things: pop-ups close, tabs visible, texts up to date - done (2026-12-15)

- **Filters, Columns and More** (part page) close with a click elsewhere, Escape (focus back to the button) or Tab out; only one is open at a time (`ui/Popover.tsx`). A box that would end below the window is scrolled into view. The chosen filter stays on.
- Columns: one choice per line. Choosing a saved view or Save this view closes the box.
- Tab rows with more tabs than fit (Settings) show the chosen tab, e.g. Roles & rights.
- Step 2 is called **Download Excel** so it fits on one line; space before "characters" in Settings; dashboard numbers start at the same height.
- Texts that named old places (Parts > With SAP, the hidden export, an internal note) corrected; unused texts removed.
- Checked: all pages at 1195 and 1856 px in both workflows (overflow, cut texts, tiny scroll bars, browser errors).
- Tests: `e2e/popover.e2e.ts` (9), `tests/style/css-names.test.ts` (every colour name used exists).

## M9.5 Excel steps on Parts: one calm panel - done (2026-12-15)

- The four tiles are one panel with four equal steps: round step number, title, short text and a box that start at the same height. Below 1100 px two per row, on a phone one.
- Only **Create in SAP** is a filled button. A click anywhere in a box opens the file choice or downloads the Excel.
- Step 4: Create in SAP, the results file, and the link **SAP script (version)**.
- A step without its right says which right is missing and where to turn it on (it was empty before).
- Fixed on the way: grey outline (a colour name that did not exist in the theme), and the small scroll arrows at the right of every tab row on Windows.
- Tests: equal boxes, click anywhere, accessibility in dark / light / high contrast, missing right. Screenshots `docs/screenshots/M9.5/`.

## M9.4 "Already maintained" for NEW / UNV: no stop, a note in the app - done (2026-12-14)

- SAP script (version 2026-12-14): when NEW or UNV is in SAP already, the step counts as done and the script goes on, whether SAP says it in a popup or in the status bar. Before, a status bar message after the Org. Levels box had closed gave the error "Accounting 1 not reached".
- It counts only after the script typed the valuation type on the Org. Levels box. The same message earlier is still an error, because it says nothing about NEW / UNV.
- The results file carries the note "NEW was already in SAP, not changed". The app shows it as **SAP note** in the results preview, on SAP hand-over > Done and on the created part.
- Not checked yet: whether the price and valuation class of the existing NEW / UNV are the same as in the part (needs the MM03 Accounting 1 screen from the user).
- Tests read the script text and the app side; the script itself still has to be tried in C48.
- Screenshots: `docs/screenshots/M9.4/` (results preview, Done tab, part page).

## M9.3 Excel workflow: only the missing columns, four steps on Parts, Download To-fill Excel on quotes - done (2026-12-11)

- To-fill Excel has only the columns still missing for its parts (plus Still missing, Description EN, Supplier part no., Filled by, Remarks, hidden App ID). Source, Description as quoted and Manufacturer name are gone. German OK? only while a German text is not confirmed.
- Filled cells are grey and locked (sheet protection without password), empty ones yellow and open; dropdowns and Still missing stay. The file is read back by its headers, so any column set works.
- Parts page (Excel workflow on): four step cards above the list - 1. drop supplier PDF / spare part list, 2. download the To-fill Excel (all To fill parts matching the search), 3. drop the filled Excel, 4. Create in SAP, SAP script, results file. The list is read-only there (no New part, no ticking); a part can still be opened and filled in the app.
- Quote page (Excel workflow on): "Download To-fill Excel (n)" instead of "Create parts (n)" - the ticked lines are kept as parts in To fill and their Excel downloads.
- Tests: m9-1 unit (columns, locks, protection), e2e to-fill (6), screenshots `docs/screenshots/M9.3/` (replace the M9.1 shots).

## M9.2 Excel workflow: PDF on Parts, file names, smaller menu, Reference data in Settings - done (2026-12-11)

- **Two ways of working:** the switch is now called **Excel workflow (To-fill Excel)** (Settings > Workflow).
  Off = app form as before.
- **PDF on Parts:** in the Excel workflow the To fill tab has one drop box for a supplier PDF, an AT&S spare part
  list or a filled To-fill Excel. A PDF or list opens **Lines of <supplier>**: all lines are ticked, untick or
  Select all, choose C48/P50, then **Create n part(s) and download To-fill Excel**. Lines already in SAP or already
  made into a part cannot be ticked. The quote is also on the Quotes page.
- **File names:** `To_fill_<Supplier>_<Quote no>_<date>.xlsx` (one quote), `To_fill_<Supplier>_<n>_quotes_<date>.xlsx`,
  else `To_fill_<n>_parts_<date>.xlsx`.
- **Create in SAP on Parts:** after the filled Excel, the result offers **Create in SAP** (request .txt for the script);
  Parts > With SAP has Create in SAP, the SAP script and the results file drop.
- **Menu in the Excel workflow:** Dashboard, Quotes, Parts, Settings (SAP hand-over and Master list still open by link).
- **Reference data is a tab of Settings** (`#/settings/reference/<list>`); old links go there.

## M9.1 To-fill Excel - done (2026-12-11)

Like the Python "To fill" file: the missing fields of many parts are filled in Excel and dropped back.
Switch: **Settings > Workflow > To-fill Excel**, off at first. Filling in the app form works as before.

- **Download:** in Parts > To fill, tick parts and click **To-fill Excel (n)**. After creating parts from a quote,
  the result offers **Download To-fill Excel for these n part(s)**. `To_fill_<date>_<time>.xlsx` has one row per part
  with the Python columns: known values grey, required cells yellow while empty, a **Still missing** column that
  updates while typing, and dropdowns for class, material group, Use for, part category and SAP supplier. The App
  ID column is hidden.
- **Upload:** drop the filled file on **Drop filled To-fill Excel**. The preview shows per part what changes:
  - empty app fields take the Excel value;
  - where the app already has another value, both are shown and the app value stays unless ticked;
  - "German OK? = Y" or a typed German text confirms the German description;
  - the optional Filled by / Remarks go into the part's remarks.
- **Save:** complete parts are **submitted**; partly filled parts are saved and stay in To fill (finish them in the
  app or in the file again). Parts no longer in To fill, unknown or repeated App IDs are skipped.

Screenshots: `docs/screenshots/M9.1/` (setting, To fill tab, preview, result).

## M8.2f One copy of the SAP script, one run at a time - done (2026-12-11)

The C48 run of 2026-12-07 17:52 was started twice: two copies typed into the same SAP window and all 4 parts
failed ("Object required", "field not found in the search help").

- **One run at a time:** the script holds `%TEMP%\create_in_sap.running` while it works and writes into it before each
  part. A second copy says "already running" (with the request file and part) and ends. After a crash the block
  ends 15 minutes after the last part.
- **One copy of the script:** each request file names the script version it needs (line `script`, a date). An older
  copy stops before SAP is touched and asks to download the script again. The button shows **SAP script (2026-12-11)**.
- "Material already maintained" for NEW/UNV after the org. levels are filled already counts as done (M8.2e).

## M8.2e NEW/UNV fixed, lost SAP connection, 3 test parts - done (2026-12-07)

From the C48 run of 2026-12-07 16:42: 100 parts in the request ("Add 50" pressed twice), 20 materials created
(6020406-6020425) but **no NEW/UNV**, then SAP went away at part 21 and the other 80 failed in 1 s each.

- **NEW/UNV:** SAP opened the Org. Levels box before the view list, so the script stopped ("View selection table
  not found"). It now handles both orders and opens the view list from the box (Select View(s)).
- **Locked after saving:** waits 2 s and tries again (up to 10 s) instead of failing NEW.
- **Lost SAP connection:** one reconnect, else STOP; the parts not done stay in To export (no ERROR lines).
- **Second run finishes NEW/UNV** for parts that already have an SAP number (no second material).
- **Add 3 test parts for C48** (was 50); earlier unsent test parts are removed first.
- **UNV: price control V with moving price 0** (as done by hand, decision 82); no more SAP warning.
- **MM03 PO text check** handles the Org. Levels box too (it said "PO text view not found").
- C48 run 17:38: 6020426 and 6020427 created with **NEW and UNV OK**; part 3 stopped because SAP was closed by hand, the script noticed and tried to reconnect.
- Tests: script checks for the view order, lock wait, STOP and resume; 3 test parts with removal; e2e menu.
- Open: German PO text ("Blank Texts Exist: German" still logged; the MM03 check will now run and show it),
  mandatory class characteristics, purchasing value key, speed (duplicate check ~31 s, main record ~50 s).

## M8.2d Speed test: 50 test parts and a speed summary - done (2026-12-07)

**What changed** (decision 80, the user's request)

- **Add 50 test parts for C48** in the user menu (test data only). Copies of the Ready for SAP parts with a new test code in the description and Mfr part number, so C48 sees new parts every time. The app then opens SAP hand-over with them.
- **Speed summary** at the end of SAP_log_....txt: whole run, seconds per part, parts per hour, per step average / slowest / share, the 5 slowest parts. Written after a stop too.
- How to run the test: [SAP_SCRIPT.md](SAP_SCRIPT.md#test-run-with-3-parts-c48-only).
- New script test: no Sub or Function defined twice.

## M8.2c Excel button hidden - done (2026-12-07)

**What changed** (decision 79, the user's choice)

- SAP hand-over no longer shows **Export for SAP** (the .xlsx for the old Python tool). Only **SAP script** and **Create in SAP** stay, so the .txt request file for create_in_sap.vbs is the one way to SAP.
- Help texts and HOW_TO_USE describe Create in SAP only. Old Python results files can still be dropped on the Waiting tab.
- The Excel code stays (tested), so the button can come back if ever needed.
- e2e tests now create the request file with Create in SAP and answer with a results .txt as the script writes it; a test checks the Excel button is gone.

## M8.2b Faster SAP script - done (2026-12-07)

**What changed** (decision 78, plan approved by the user after checking SAP's and Microsoft's documentation)

- **One call per SAP screen** instead of hundreds: with SAP GUI 7.70 patch level 3 or newer the script asks SAP GUI for the whole screen at once (`GetObjectTree`) and remembers it until SAP answers again. Older SAP GUI: element by element as before. The log says which way was used.
- **SAP GUI input history and system messages off** while the script runs (SAP: "significantly improve the performance"), always set back at the end, also after an error. Table columns are read once per table instead of three times per row.
- **Seconds per step** in the log (duplicate check, main record, NEW, UNV, PO text check), plus a _Seconds_ column in the results file.
- **Resume:** the results file now has the request file's name (`SAP_results_<date>_<time>_<system>.txt`). Starting the script again with the same request skips finished parts and retries the failed ones. After an error the script closes popups and goes back to MM01 before the next part.
- **Ready for Power Automate Desktop:** `cscript //nologo create_in_sap.vbs "<request>" /quiet [/confirm-p50]`. No message boxes, the SAP session is locked while the script works, exit code 0/1, and the results file path is the output.
- **Kept on purpose:** the 1.5 s PO text pause (SAP GUI gives no "done" signal) and the duplicate / PO text checks (business checks that can be switched off later in the SAP profile).
- **SAP ERP connector** documented as the later, screen-free route. It is available in the environment, but there is no gateway yet. What IT must provide and a ready email are in [SAP_SCRIPT.md](SAP_SCRIPT.md).

**Tests:** the script reads screens through the cached records only, restores SAP GUI after errors, resumes and runs quietly. Result columns and format are still checked against the app. Script checks: blocks, undeclared variables, argument counts, ASCII / CRLF.
**Not testable here:** the speed itself. The first C48 run's log shows the seconds per step and which screen reading was used.

## M8.2 Create in SAP with the SAP script - done (2026-12-07)

**What changed** (decision 77, approved by the user)

- **Create in SAP** on SAP hand-over (own right _Create in SAP_): pick C48 (test) or P50 (real, with a warning) and the parts. The app downloads `SAP_request_<date>_<time>_<system>.txt` with every MM01 value already worked out (the same code as the copy view) and the parts move to _Waiting for SAP number_.
- **`create_in_sap.vbs`** (button _SAP script_): drag the request file onto it. It opens the SAP system with single sign-on, checks in MM03 that the part is not in SAP yet (part number, then description), creates it in MM01 (views, org. levels, all screens, descriptions, class and characteristics, PO texts), adds valuation types NEW and UNV, checks the PO text in MM03 and writes `SAP_results_....txt` and a log. It follows the Python Spare_Part_Creator step by step. Guide: [SAP_SCRIPT.md](SAP_SCRIPT.md).
- The results file is dropped on _Waiting for SAP number_ like the Excel file. It is matched by the part itself, not by description. Created parts get their number and go to the master list. _Already in SAP_ and SAP errors go back to _To export_ with the message and can be sent again.
- Next step on To export and in the Parts list says _Create in SAP_.

**Tests:** request and results format, script constants checked against the app, the round trip (created, already in SAP, SAP error, sent again, partly created), the right, e2e Create in SAP with the script's results file, screens docs/screenshots/M8.2.
**Not testable here:** the script itself needs Windows and SAP. Checked for VBScript mistakes (blocks, undeclared variables, argument counts, ASCII only). First real run: one part in C48 (checklist in SAP_SCRIPT.md).

## M8.1 SAP hand-over without hand-over numbers - done (2026-12-04)

**What changed** (decision 76, approved by the user one point at a time)

- **No hand-over numbers.** The HO-... number and the hand-over page are gone. Results files are matched to parts by **Description EN + Mfr part number**, so any results file from the SAP tool can be dropped.
- **One list with three tabs:** _To export_ · _Waiting for SAP number_ · _Done (30 days)_, with All / C48 / P50. The whole row opens the part. The drop box for the results file sits on the Waiting tab; each waiting row shows when, by whom and in which file it was sent (click to download), plus _Enter SAP number_ / _Not created_. A part that failed in SAP shows "Last SAP try: ..." on To export.
- **Better copy view for MM01 by hand:** _Copy all_ per screen, the SAP number box at the bottom (type, Save), and "Already created - SAP 6024242" instead of the values once the part is created.
- Export file name gets the time: `SP_input_2026-12-04_0948_P50.xlsx`. Status _In hand-over_ is now called _Sent to SAP_.
- **No Chinese description:** extra description languages are only KO now (setting default, Defaults sheet, test data).
- Reusable drop box (`ui/DropZone.tsx`) shared with Quotes. Files dropped while the previous ones are still being read now wait and are read afterwards (before, the new box ignored them).
- Tests: Playwright starts Chromium with `--disable-dev-shm-usage` (the Codespace has only 64 MB shared memory). No internal part ids in SAP messages, dialogs or the dashboard's waiting list.

**Tests:** results matching (case, spaces, row order, twins, created parts read twice), export without batch, SAP e2e rewritten (tabs, copy all, number box, drop file), user flow and smoke updated. Screens: docs/screenshots/M8.1.

## M8.0 Code health - done (2026-12-03)

**What was changed** (decision 75, details in CODE_REVIEW.md, questions in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md))

- **Faster master list:** only the rows in view are drawn and the search text is built once - opening 2,000 rows went from 2-6 s to 0.3 s, searching from up to 1 s to 0.04 s.
- **Parts list reads the parts once** (the duplicate check reuses them).
- **The app's own "Please confirm" dialog** instead of the browser pop-up (delete quote, reset test data, delete role, load start data, restore backup, remove attachment) - pop-ups may be blocked inside Power Apps.
- **Shared building blocks instead of copies:** safe browser storage (`ui/storage.ts`), the empty rows of long lists (`ui/SpacerRow.tsx`), "value as text" (`domain/text.ts`), `useLoad` for the master list.
- **Smaller files:** Parts list toolbar -> `PartsToolbar.tsx`, part form boxes -> `PartFormPanels.tsx`.
- **Removed** the M0 spike code and its hidden `#/checks` page; `components/` merged into `ui/`; the folder map in ARCHITECTURE.md shows the real structure.
- A damaged stored list setting no longer breaks the Parts page; informing dialogs have one Close button.

**Tests:** all unit, data, e2e, screenshot and smoke tests; tests that accepted the browser pop-up now click the app's dialog (`e2e/confirm.ts`).

## M7.6 Parts streamlined - done (2026-12-03)

**What was changed** (decision 74, answers given one by one)

- **Fewer tabs:** To fill · With SAP · Created · All (Ready for check only with the approval step on). Cancelled parts only in All with Show cancelled. The list opens on To fill.
- **Calm toolbar:** search, All parts / My parts, Filters (n) (SAP system, material group, Show cancelled), Columns with saved views.
- **Preview panel:** click a row - key facts, missing fields in amber, Edit / Open; Esc closes. The pencil opens the form.
- **Next step column:** "3 field(s) missing", "Ready - submit", "Waiting for SAP number", "Done · SAP ..."; click opens the form at the first missing field.
- **Friendlier form:** "8 of 12 required fields filled" with a bar; empty required fields amber, real mistakes red; sticky bar with Save, Save and next, Submit and why Submit is not possible yet; More menu with Duplicate part and Cancel part; "Part 3 of 9" with arrows.
- **Submit selected** in To fill: complete parts go on, the others stay with the reason.
- **No internal ID on the screen:** parts are named by their description (also Quotes "Created as", toasts, dialogs); the ID is only shown small at the bottom of the preview.
- Statuses in the data are unchanged, so SAP hand-over, dashboard and SharePoint lists are not affected. No "Delete draft" (decision 25).

**Fixed after the code review** (before this commit)

- Submit with unsaved changes failed with "someone else saved" (the old version was submitted) - the saved version is submitted now.
- Cancel / Send back / Duplicate with unsaved changes would have thrown the edits away - they wait until you save or discard ("Save or discard your changes first").
- The duplicate warning showed "(same Mfr Part Number)" without the part's name - it names the part now.
- Moving to another part (← / →, Save and next) showed the old part for a moment - it shows "Loading" now; Save and next skips parts that were submitted in the meantime.
- A saved view on a tab that is not shown (Ready for check with approval off) showed To fill highlighted but other rows - it goes to To fill.
- Errors from Duplicate, Submit selected and saving before Submit are shown instead of being lost; the quote page opens even when part names cannot be read; a duplicate no longer copies the quote source fields.
- Dialogs that only inform show one **Close** button (no Cancel next to Close).

**Tests:** unit (tabs, old views mapped, progress, next step, Submit selected, Duplicate), component (tabs, preview, Filters badge, My parts, no ID in list and form head), e2e flows updated; screenshots in docs/screenshots/M7.6.

## M7.5 Quotes polish - done (2026-12-03)

**What was changed** (decision 73, answers given one by one)

- **Words:** rows read from a quote are **parts** ("Parts (9)", "Tick all parts not created yet"); the column with the app part is **Created as**.
- **Search** by part no. or description inside a quote and in the quotes list (also finds parts inside quotes).
- **Result buttons with counts** (All / OK / Check / Error / In SAP / Note) and a **summary line** ("9 parts · 9 OK · 0 to check · 1 already created"); the list has a **Progress** column ("1 of 9 created") and **Open / Done** buttons.
- **Alignment:** Pos., Qty, Result, Created as centred; part no. and description left; prices right.
- **Qty** shows "1 PCS", "6 PCS"; price lists without a quantity (Hirata) show their MOQ there, as in the PDF; a value not read shows a dash ("not read - check the PDF").
- **Tidy text when read:** "BOTTOM FRAME" -> "Bottom Frame", codes stay (RFID, SUS, M8, 24V ...), German texts stay as written; the German suggestion starts with a capital.
- **Unit PCS everywhere** (the Python master list uses PCS); PC / ST / STK / EA from quotes become PCS; the unit list offers PCS instead of PC and ST. The Python-ported readers are unchanged. Quotes uploaded before keep their old text and units.
- **Fixed on the way:** an e2e helper wrote a fixed SAP processing time (2026-12-03 09:15), which made the dashboard lead-time check fail from that day on; it now writes the current time.

**Screenshots** (`docs/screenshots/M7.5`): 01 quote parts with summary and result buttons, 02 search "frame", 03 quotes list with progress (light and dark).

**Milestone gate**

| Check                 | Result                                         |
| --------------------- | ---------------------------------------------- |
| `npm run lint`        | passed                                         |
| `npm test`            | 1534 passed (62 files)                         |
| `npm run build`       | passed                                         |
| `npm run e2e`         | 92 passed (the flow test after the helper fix) |
| `npm run screenshots` | 75 passed                                      |
| `npm run smoke:dist`  | 7 passed (production build)                    |

## Phase 7 done (2026-12-02)

The app is ready for go-live on SharePoint: the same repository runs on one `SAP_*` list per record type (decision 71) and passes the same contract tests as local mode; files go to `SAP_Files` in parts; parallel edits and parallel part creation are safe; the lists are created by a Power Automate flow from `sharepoint/sap-lists.json` and connected with `connect-lists.ps1`; `docs/GO_LIVE.md` and `docs/IT_REQUIREMENTS.md` describe every step; an empty site gets its first data with **Load start data** (decision 72). Open: the site (open question 5), a run on the real tenant, and the user test with real data (open question 16).

## M7.1-M7.4 SharePoint go-live - done (2026-12-02)

**What was built** (decisions 71, 72)

- **SharePoint storage** (`src/repositories/sharepoint/`): `SharePointDriver` under the existing `LocalRepository`; item layout `Title`/`app_id` + typed mirror columns + `data_json`; files in `SAP_Files` (60,000-character parts, new revision before the old one is removed, unchanged files not rewritten, incomplete files reported as "no file"); version check on every save; readable ids by claims in `SAP_Counters`; list reads reused for 10 s. Connector client with paging and filters (`PowerAppsListClient`), in-memory client for tests.
- **List definitions** generated from the schema (`npm run lists` -> `sharepoint/sap-lists.json`, 21 lists, no Required columns, max. 11 indexes), `sharepoint/CREATE_LISTS.md` (Power Automate flow), `sharepoint/connect-lists.ps1` (pac or pa); the blueprint lists the two support lists.
- **Go-live**: `docs/GO_LIVE.md`, `docs/IT_REQUIREMENTS.md`, admin guide and help updated; Settings > Data > **Load start data** on an empty site (reference data, roles, SAP profile; the person loading it is the first admin); restore works on SharePoint too; a list not connected stops the start with its name; the menu shows "SharePoint lists".
- **Fixed on the way**: decisions 67-70 had been added to the SharePoint lists table of APP_DECISIONS - moved back under "Agreed".

**Screenshots**: none new - in local mode the screens are unchanged, and the SharePoint-only panel and start message need a SharePoint data source; they are covered by component tests (`tests/unit/sharepoint-start.test.tsx`). Screenshots on the real tenant follow at go-live.

**Milestone gate**

| Check                 | Result                      |
| --------------------- | --------------------------- |
| `npm run lint`        | passed                      |
| `npm test`            | 1518 passed (61 files)      |
| `npm run build`       | passed                      |
| `npm run e2e`         | 91 passed                   |
| `npm run screenshots` | 73 passed                   |
| `npm run smoke:dist`  | 7 passed (production build) |

## Phase 6 done (2026-12-02)

Dashboard, quality pass, help and the user test are done: the dashboard shows status, throughput, waiting parts and quote-to-SAP lead time; every page passes axe in four themes and works by keyboard; pages say when data cannot be loaded and offer Try again; 3,000 parts stay within the performance budget; Help in the app and HOW_TO_USE come from one source, the admin guide is written; the whole way quote -> master list runs through every role as a test, also on the production build (smoke "phase 6"). Open: user test with real data (open question 16). Next: Phase 7, SharePoint go-live.

## M6.4 User test - done (2026-12-02)

**What was built** (decision 70)

- **Full flow test** (`e2e/user-flow.ts`, `e2e/user-flow.e2e.ts`): Admin -> Requester -> Manager -> Key user, from the Stepan PDF to the master list row and the dashboard; the same steps run in the production smoke test (phase 6).
- **Fix:** after a page change the keyboard focus stayed in the removed page; now the new page starts at its content (keyboard test and smoke test check it).
- **Final screenshot set**: the flow step by step (light) and every main page (dark).

**Screenshots** (`docs/screenshots/M6.4`): 01 quote read, 02 part prefilled (8 checks open), 03 approved, 04 export of this part, 05 results preview, 06 master list, 07 dashboard (light); 10-17 dashboard, quotes, parts, SAP hand-over, master list, reference data, settings, help (dark).

**Milestone gate**

| Check                    | Result                                                                          |
| ------------------------ | ------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                          |
| `npm test`               | 1461 passed (57 files)                                                          |
| `npm run build`          | passed                                                                          |
| `npm run e2e`            | 91 passed: + quote to master list through every role, focus after a page change |
| `npm run screenshots`    | 73 passed                                                                       |
| smoke (production build) | 7 passed (new block "phase 6": full flow, help, keyboard)                       |

## M6.3 Help + docs - done (2026-12-02)

**What was built** (decision 69)

- **Help page** (`src/pages/help/HelpPage.tsx`): 11 topics with search and contents; each topic links to its page; the **?** button opens the topic of the current page.
- **docs/HOW_TO_USE.md**: generated from the help topics (`npm run docs`), checked by a test.
- **docs/ADMIN_GUIDE.md**: data location, first setup, roles, reference data files, settings, backup / restore, audit log, the Python tool, trouble.
- README lists both documents; every relative link and anchor in the markdown files is checked by a test.

**Screenshots** (`docs/screenshots/M6.3`): 01 help opened from the SAP page (light), 02 help search on a phone (dark).

**Milestone gate**

| Check                    | Result                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                      |
| `npm test`               | 1461 passed (57 files): + help topics cover every page, HOW_TO_USE up to date, doc links (all markdown files), Help page (? button, search) |
| `npm run build`          | passed                                                                                                                                      |
| `npm run e2e`            | 90 passed (the axe sweep now covers the real Help page)                                                                                     |
| `npm run screenshots`    | 71 passed                                                                                                                                   |
| smoke (production build) | 6 passed                                                                                                                                    |

## M6.2 Quality pass - done (2026-12-02)

**What was built** (decision 68)

- **Accessibility sweep** (`e2e/quality.e2e.ts`): axe on all 26 pages in light, dark, copper and high contrast: no serious or critical findings.
- **Keyboard** (`e2e/keyboard.e2e.ts`): skip link, menu, focus ring, dialogs, dashboard switch and table. Two bugs fixed: the skip link opened "Unknown page main" (it changed the hash route) and peeked out at the top of the page; dialogs did not give focus back to the button that opened them.
- **Load errors** (`src/ui/useLoad.tsx`): dashboard, parts, part detail, quotes, quote detail, SAP queue, hand-over, copy view, master list and audit show "The data could not be loaded" with the reason and **Try again** (unit test with a failing data source on 5 pages).
- **Performance budget** (`e2e/performance.e2e.ts`): 3,000 parts and 2,000 master list rows through the normal backup restore. Measured: parts 0.8-1.4 s, dashboard 0.3 s, master list 1.3 s, SAP queue 0.5 s to open; searches under 0.5 s (budget 3 s / 1 s).

**Screenshots** (`docs/screenshots/M6.2`): 01 load failed (light), 02 skip link (dark), 03 focus ring (dark), 04 dashboard in high contrast.

**Milestone gate**

| Check                    | Result                                                              |
| ------------------------ | ------------------------------------------------------------------- |
| `npm run lint`           | passed                                                              |
| `npm test`               | 1447 passed (56 files): + load failure and Try again on 5 pages     |
| `npm run build`          | passed                                                              |
| `npm run e2e`            | 90 passed: + axe sweep (4 themes), keyboard (3), performance budget |
| `npm run screenshots`    | 69 passed                                                           |
| smoke (production build) | 6 passed                                                            |

## M6.1 Dashboard - done (2026-12-02)

**What was built**

- **Figures** (`src/domain/dashboard.ts`, decision 67): parts per status, new / created in SAP per week or month, top manufacturers and lines (rest as Other), missing and waiting, quote-to-SAP lead time (median, average, max, buckets), quotes with lines to check. All pure functions with unit tests.
- **Charts** (`src/ui/charts.tsx`): bar list and grouped column chart in plain SVG, round axis ticks, validated series colours (light and dark), legend, hover tooltip kept inside the chart, Show table view.
- **Dashboard page**: 4 KPI tiles that link to their pages, Weeks / Months switch, waiting table with links to the parts. The page heading shows while the data loads.

**Screenshots** (`docs/screenshots/M6.1`): 01 dashboard (light), 02 dashboard (dark), 03 chart tooltip.

**Milestone gate**

| Check                    | Result                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                               |
| `npm test`               | 1442 passed (55 files): + dashboard figures (status, periods, top lists with Other, waiting, lead time, quotes to check, earliest start, axis ticks) |
| `npm run build`          | passed                                                                                                                                               |
| `npm run e2e`            | 82 passed: + dashboard (KPI tiles, weeks / months, table view, link to a part)                                                                       |
| `npm run screenshots`    | 66 passed                                                                                                                                            |
| smoke (production build) | 6 passed                                                                                                                                             |

## Phase 5 done (2026-12-02)

The SAP hand-over works end to end: Ready-for-SAP queue and MM01 copy view, Export for SAP on the real template (the Python tool validates it), results back from the filled file or by hand, parts locked as Created, the master spare part list filled automatically with Export to Excel. Smoke test block "phase 5" added (production build: copy view, export on the shipped template, import, master list, export) - 6 passed.

## M5.4 Master list - done (2026-12-02)

**What was built**

- **Entry** (`src/domain/master-list.ts`, decision 66): port of Python `build_entry`, `_num`, `manufacturer_from_use_for` and the master file layout; parity test (38 cases incl. edge cases, real supplier list, `tools/python-parity/gen_master_list.py`).
- **Automatic row** when a part becomes Created (`src/services/masterlist-service.ts`), only for "Master list systems" (P50), once per SAP number, next item no.; the note goes into the part's audit entry.
- **Master list page**: table with search, people columns editable, **Export to Excel** (master layout + "Columns (tool)", versioned file name). Python `append_to_excel` keeps adding to the exported file (compat test).

**Screenshots** (`docs/screenshots/M5.4`): 01 master list (light), 02 master list (dark).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                        |
| `npm test`               | 1433 passed (54 files): + build_entry / _num / machine manufacturer parity (Python), automatic row (systems setting, once, item no.), people columns, export (layout, versioned name, sample unchanged), Python append_to_excel on the export |
| `npm run build`          | passed                                                                                                                                                                                                                                        |
| `npm run e2e`            | 81 passed: + created parts in the master list, search, edit comment, Export to Excel                                                                                                                                                          |
| `npm run screenshots`    | 64 passed                                                                                                                                                                                                                                     |
| smoke (production build) | 6 passed (new block "phase 5")                                                                                                                                                                                                                |

## M5.3 SAP results back - done (2026-12-02)

**What was built**

- **Import** (`src/domain/sap-results.ts`, `src/services/sap-results-service.ts`, decision 65): the file filled by the Python tool, matched by batch (file Subject) + row, changed rows not taken; OK / PARTIAL with number -> Created (locked, glossary learned), ERROR / DUPLICATE -> back to Ready for SAP with the message, not processed -> stays In hand-over. Preview before anything changes; repeat import is harmless.
- **By hand**: Enter SAP number (hand-over page and copy view) and Not created with a reason.
- **Hand-over page**: parts with status, SAP number and message; batch result summary.
- **Fix**: Excel files saved by openpyxl (every file the Python tool writes back) could not be read - links and cell-note parts are now normalised before reading (`normalizeXlsx`).
- **Python-written test files**: `tools/python-parity/gen_sap_results.py` writes the results with the real `Workbook.write` into the M5.2 sample (all created, mixed, already in SAP).

**Screenshots** (`docs/screenshots/M5.3`): 01 import preview, 02 hand-over with results (dark), 03 SAP number by hand.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                   |
| `npm test`               | 1388 passed (53 files): + result rules (status mapping, numbers, time), import of the Python-written files (all created, partial, already in SAP / not processed, wrong file, changed rows, right), by hand (number, used / invalid number, not created) |
| `npm run build`          | passed                                                                                                                                                                                                                                                   |
| `npm run e2e`            | 80 passed: + import filled file (created + back to Ready for SAP), wrong file refused, number by hand                                                                                                                                                    |
| `npm run screenshots`    | 62 passed                                                                                                                                                                                                                                                |
| smoke (production build) | 5 passed                                                                                                                                                                                                                                                 |

## M5.2 Export for SAP - done (2026-12-02)

**What was built**

- **Export** (`src/domain/sap-export.ts`, `src/services/sap-export-service.ts`, decision 64): ticked Ready-for-SAP parts of one SAP system go into a copy of the real `SP_input_template.xlsx` (formatting, help sheet, formula, dropdowns kept), Defaults from the SAP profile (`allowed_systems` = batch system), CharMap / Classes / Material groups / Use for list from the reference data. The hand-over batch keeps the file; parts move to **In hand-over** with an audit entry; all or nothing.
- **UI**: "Export for SAP" button and dialog (system, parts, file name), file download, hand-over page with the facts, download and a preview of the Parts rows; hand-overs list on the SAP page.
- **Compatibility with Python**: committed sample export (`tests/fixtures/export/SP_input_sample.xlsx`) + `tools/python-parity/gen_sap_export.py`: the Python `--validate` reads the exported file and accepts every row (3 runs: with the reference files, alone, sheets only); same header row as the template.

**Screenshots** (`docs/screenshots/M5.2`): 01 export dialog, 02 hand-over file preview, 03 queue with a hand-over (dark).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                          |
| `npm test`               | 1378 passed (52 files): + export rules, batch and status change, filled template (sheets, Defaults, dropdowns, formula), refusals, roll-back, sample file unchanged, Python `--validate` result |
| `npm run build`          | passed (template shipped as `templates/SP_input_template.xlsx`)                                                                                                                                 |
| `npm run e2e`            | 78 passed: + export P50, download, preview, queue and hand-over list                                                                                                                            |
| `npm run screenshots`    | 59 passed                                                                                                                                                                                       |
| smoke (production build) | 5 passed                                                                                                                                                                                        |

## M5.1 Ready-for-SAP queue + copy view - done (2026-12-02)

**What was built**

- **MM01 values** (`src/domain/sap-values.ts`, decision 63): port of the Python `main_values`, `valuation_values`, `po_text_en` / `po_text_de` and `char_values` (number format with the profile's decimal separator, date format, MOQ use, PO text templates, CharMap + Use for + extra characteristics, material group rule) and the **copy view** in MM01 order (18 screens incl. valuation types NEW / UNV).
- **SAP hand-over page**: queue of Ready-for-SAP parts with tabs per SAP system and the "SAP systems allowed for export" rule; copy view per part with a copy button per value.

**Screenshots** (`docs/screenshots/M5.1`): 01 queue, 02 copy view.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | passed                                                                                                                                                                                                 |
| `npm test`               | 1368 passed (51 files): + **parity with Python** for the MM01 values (72 cases: 18 parts x 4 Defaults variants, `tools/python-parity/gen_sap_values.py`), queue, system rules, screen order and values |
| `npm run build`          | passed                                                                                                                                                                                                 |
| `npm run e2e`            | 77 passed: + queue per system, copy buttons put the value on the clipboard                                                                                                                             |
| `npm run screenshots`    | 57 passed                                                                                                                                                                                              |
| smoke (production build) | 5 passed                                                                                                                                                                                               |

## Phase 4 done (2026-12-02)

Quotes work end to end: upload a supplier PDF or an AT&S spare part list, read in the browser with the Python readers ported 1:1, checks, review with the PDF line highlighted, ticked lines -> prefilled parts in To fill. Smoke test block "phase 4" added (production build: pdf.js worker, checks, highlight, line -> part, spare part list) - 5 passed.

## M4.5 Lines -> parts - done (2026-12-02)

**What was built**

- **Transfer** (`src/domain/quotes/transfer.ts`, decision 62) = Python `quote_transfer.export_to_fill`: description, German suggestion, unit -> PCS, moving price in EUR (list price / price unit - discount x rate), MOQ, lead time, country, HS code, supplier number and manufacturer name (aliases, then supplier list), class hint (port of `ClassHints`), the Python notes; skips lines already in SAP, already a part, a part number already in parts or twice in the batch. App additions: English suggestion for German-only texts, 40-character shortening with a remark.
- **Create parts**: tick lines on the quote (or all without a part), dialog with SAP system and the lines, result with links to the new parts and the skipped lines with reasons; lines show their part.
- **Fix**: `pyRound` now rounds like Python `round()` exactly (binary value: 11.685 -> 11.69, 2.675 -> 2.67, halves to even).

**Screenshots** (`docs/screenshots/M4.5`): 01 create-parts dialog, 02 lines with created parts and skipped line, 03 new part from the Stepan line (EN suggestion, DE shortened, PCS, price, supplier), 04 parts list with the new part.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                          |
| `npm test`               | 1293 passed (49 files): + **parity with Python export_to_fill** on all 23 sample lines (`tools/python-parity/gen_quote_transfer.py`), create parts (Stepan, Hirata JPY, SCHMID with a line in SAP, again -> skipped, rights), pyRound vs Python |
| `npm run build`          | passed                                                                                                                                                                                                                                          |
| `npm run e2e`            | 76 passed: + quote -> 2 parts in To fill (C48), part form prefilled                                                                                                                                                                             |
| `npm run screenshots`    | 55 passed                                                                                                                                                                                                                                       |
| smoke (production build) | 5 passed (+ phase 4)                                                                                                                                                                                                                            |

## M4.4 Validation + review screen - done (2026-12-02)

**What was built**

- **Validation** (`src/domain/quotes/validate.ts`, decision 61): document checks (sum of lines, net + VAT, VAT rate, validity, age, currency and exchange rate, minimum order, same quote uploaded before, new layout, nothing read) and line checks (description, 40 characters, German text, part numbers, SAP unit, price, qty x price, price unit, merged, kit, Japanese model number, already in SAP, part number already in the master list / parts). Levels Error / Check / Note; line result OK / Note / Check / Error / In SAP. Net price in EUR per unit.
- **Quote service** (`src/services/quote-service.ts`): reads a PDF (pdf.js) or an AT&S spare part list, keeps the quote with its file, header (incl. VAT, validity text, inquiry), document checks and lines (checks, EUR price, where the line is in the PDF); SAP supplier number from the supplier aliases, then the supplier list; list, file, delete. Schema: new quote / line fields, blueprint regenerated.
- **Quotes page**: drop zone + "Choose files" (PDF, .xlsx, max. 15 MB, right "Upload quotes"), refused files with the reason, list with checks; **quote detail** with header, checks, reader notes, lines with coloured results and reasons, and the **PDF page with the selected line highlighted** (several pages: pager).

**Screenshots** (`docs/screenshots/M4.4`): 01 upload (empty), 02 quotes list, 03 quote detail (Hirata, JPY -> EUR), 04 Stepan lines + PDF highlight.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                     |
| `npm test`               | 1252 passed (46 files): + validation rules, quote service with the Stepan offer (1 line, checks, PDF position), Hirata (alias -> 467470, JPY), spare part list, scanned PDF, refused files, rights, delete |
| `npm run build`          | passed                                                                                                                                                                                                     |
| `npm run e2e`            | 75 passed: + drop the Stepan PDF -> 1 line, notes and checks shown, highlight in the PDF; wrong file refused; spare part list -> one quote per supplier                                                    |
| `npm run screenshots`    | 53 passed                                                                                                                                                                                                  |
| smoke (production build) | 4 passed                                                                                                                                                                                                   |

## M4.3 SCHMID, Hirata, general reader, spare part list - done (2026-12-02)

**What was built**

- **SCHMID** template (text lines: item, quantity / price line, customer material number, discount, totals) and **Hirata** template (price list read by word positions: category, number, name / model split at the widest gap, MOQ with the manufacturer star).
- **General reader** (`src/domain/quotes/generic.ts`) for unknown suppliers: document fields by German / English labels (supplier, quote number, date, validity, delivery, currency, total), then two ways to read the lines - **table columns** and **item blocks** - and the one whose numbers add up best wins; country of origin, HS code, manufacturer part number, delivery per line; discounts per line; the same part quoted twice is merged.
- **AT&S spare part list** (Excel): one quote per supplier + currency, lines with an SAP number marked, kits (several part numbers), duplicate descriptions made unique.
- **Synthetic samples** (`samples/quotes/synthetic/`, made by `tools/python-parity/make_sample_pdfs.py`): SCHMID, Hirata (2 pages), a German table layout like SAT (built from the raw text the Python tool saved), an English block layout, a letter without a table, a scanned page, a spare part list.
- Fix: bulk edit clicked before the check rules were loaded showed "Loading…" as an error - it now waits.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                          |
| `npm test`               | 1241 passed (44 files): + **end-to-end parity**: each sample PDF read by pdf.js + TypeScript gives exactly the result of pdfplumber + Python (6 synthetic + Stepan), the spare part list read by exceljs = Python with openpyxl |
| `npm run build`          | passed                                                                                                                                                                                                                          |
| `npm run e2e`            | 72 passed                                                                                                                                                                                                                       |
| `npm run screenshots`    | 50 passed (no new screens in M4.3, as planned)                                                                                                                                                                                  |
| smoke (production build) | 4 passed                                                                                                                                                                                                                        |

**New open question:** 15 real sample quotes (only Stepan is real).

## M4.2 Classify + Stepan template - done (2026-12-02)

**What was built**

- **Pipeline** (`src/domain/quotes/extract.ts`): text + words -> classify (supplier fingerprint) -> supplier template or general reader -> checks. Without the local AI step of the Python tool (decision 60).
- **Stepan template** (`src/domain/quotes/templates.ts`): document fields as a table of patterns + the Python line reader (item line, continuation lines, manufacturer part number under the description, validity "30 Days" -> date).
- **Checks** (`check.ts`) = Python `check`: no part number / price, qty x price = line value, description > 40 characters, sum of lines = document total, quote older than a year, validity expired.
- **Normalise** (`header.ts`): ISO dates, ISO 4217 currency, validity text, plus payment terms, Incoterms, minimum order amount, VAT rate / amount, inquiry reference (not read by the Python tool).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm test`               | 1234 passed (44 files): + **golden** Stepan PDF read by pdf.js -> result equal to `samples/quotes/Stepan offer 16621-1.python.json` and to the Python run; **parity** 6 text cases (two lines + manufacturer part, wrong total, old quote without validity + delivery weeks, qty x price mismatch, USD + validity in weeks, too little text); header: Stepan values, German texts, nothing found |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run e2e`            | 72 passed                                                                                                                                                                                                                                                                                                                                                                                        |
| `npm run screenshots`    | 50 passed (no new screens in M4.2, as planned)                                                                                                                                                                                                                                                                                                                                                   |
| smoke (production build) | 4 passed                                                                                                                                                                                                                                                                                                                                                                                         |

## M4.1 Extract layer - done (2026-12-02)

**What was built**

- **PDF reader** (`src/services/pdf-reader.ts` + `src/domain/quotes/pdf-words.ts`): pdf.js text runs -> characters -> words -> lines, built the way pdfplumber does it (same x / y tolerance 3, same line clustering), so the readers ported from Python get the same input. pdf.js gives text runs, not single characters: positions inside a run are estimated from glyph widths.
- **Columns** (`src/domain/quotes/columns.ts`): rows, table header detection (German / English column names) and column assignment of each word = the Python general reader (`_rows`, `_header`, `_assign`).
- **Normalisers** (`src/domain/quotes/normalise.ts`): numbers in German / English format (`1.155,48`, `1,002.00`, `1'002.00`), units (`pcs.` -> PC), delivery / validity texts (`30 Days`, `2-3 Wochen`, `15 working days`), dates.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm test`               | 1225 passed (42 files): + **golden** Stepan PDF: 37 of 38 text lines exactly equal to pdfplumber (1 line differs only by spaces pdf.js adds: "Mr. Gopal" vs "Mr.Gopal"), page size equal, words at the same place (median < 0.5 pt, table words < 2 pt, all < 6 pt), empty PDF; **parity** with the Python helpers: 31 numbers x 3 formats, number tokens, 12 delivery texts, 18 units, 6 dates, rows / header / column assignment on the Stepan words, 5 synthetic header rows |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run e2e`            | 72 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `npm run screenshots`    | 50 passed (no new screens in M4.1, as planned)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| smoke (production build) | 4 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Phase 3 smoke test - passed (2026-12-02)

On the production build: create a part, live checks, use the German suggestion, duplicate warning, save, add a remark and a file, approve a complete part, duplicate flag in the list, bulk edit two parts. Phase 0-2 smoke tests still pass (4 passed). **Phase 3 is done.**

## M3.6 Duplicate warning - done (2026-12-02)

**What was built**

- **Duplicate check** (`src/domain/duplicates.ts`): the Python `DuplicateChecker` rules and messages, run over the master list and the other parts instead of the SAP F4 search (decision 58): same manufacturer part number (also written with other separators, + same supplier), part number inside a longer one, part number in an old description, same description, similar description (first N words, max. 5 listed).
- **Form:** an orange "Possible duplicates (n)" box under the checks, updated while typing, with links to the other parts. It does not block submit.
- **List:** a warning sign next to the part id when another part or master-list row has the same part number or the same description (tooltip names them).
- **Settings:** "Duplicate check part number" / "description" WARN / OFF and "similar words" are used.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                   |
| `npm test`               | 1213 passed (41 files): + **parity** 80 cases (20 parts x 4 mode sets) give exactly the Python STOP / warning lists, helper functions equal; F4 match, norm, words setting, list flags; service: master list + parts, the part itself / cancelled parts left out, a part in the master list counted once, settings OFF and similar words |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                   |
| `npm run e2e`            | 72 passed: + live duplicate warning with link, saved, both parts flagged in the list (axe clean)                                                                                                                                                                                                                                         |
| `npm run screenshots`    | 50 passed                                                                                                                                                                                                                                                                                                                                |
| smoke (production build) | 4 passed (+ phase 3)                                                                                                                                                                                                                                                                                                                     |

**Screenshots** (`docs/screenshots/M3.6/`): `01-form-duplicates`, `02-list-flags`.

## M3.5 Remarks, attachments, bulk edit - done (2026-12-02)

**What was built**

- **Remarks log** under the part form: every remark with date and name, newest last; "Add remark" appends a line (max. 500 characters) in every status - old remarks cannot be changed. Send back reasons show up here. The Remarks field left the form.
- **Attachments** under the part form: add files (datasheet, photo, drawing, quote, other), download, remove. Allowed: PDF, pictures, DWG / DXF / STEP / IGES, Office, text; max. 10 MB each, 20 per part; bad types are refused with a message per file. New list `SAP_Attachments` (blueprint updated); the audit log records the file but not its content.
- **Bulk edit** in the parts list: row check boxes and "select all shown" (right parts.bulk_edit), "Edit selected (n)", pick one of 17 fields and a value; each part is cleaned and saved like the form, locked parts are skipped with the reason, the result is shown as "x changed, y unchanged, z skipped" (decision 57).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                         |
| `npm test`               | 1125 passed (39 files): + remarks parse / add / empty / too long / no right / any status; attachments type, size, count, file name cleaning, no content in list or audit, cancelled part refused, remove; bulk edit right, field list, number probe, skipped statuses, one summary audit entry |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                         |
| `npm run e2e`            | 71 passed: + remark appended; upload / bad type refused / download / remove; bulk edit with a bad number, 2 changed + 1 skipped, value saved; Manager sees no selection                                                                                                                        |
| `npm run screenshots`    | 48 passed                                                                                                                                                                                                                                                                                      |
| smoke (production build) | 3 passed                                                                                                                                                                                                                                                                                       |

**Screenshots** (`docs/screenshots/M3.5/`): `01-remarks-attachments`, `02-list-selection`, `03-bulk-dialog`, `04-bulk-result`.

## M3.4 Workflow - done (2026-12-02)

**What was built**

- **Status machine** (`src/domain/workflow.ts`): submit, approve, send back, cancel, reopen - each with its status, right, check and reason rules (decision 56). Approval on/off from Settings (off: To fill -> Ready for SAP).
- **Status bar** on the part: the actions the person may do in this status; Submit / Approve stay disabled while checks fail or changes are unsaved (with the reason shown); Send back / Cancel ask for a reason (minimum length setting); who submitted / approved / cancelled (with reason) is shown.
- **Lock:** only To fill and Ready for check can be edited; Created parts only through **Correct (admin)** with a reason, logged in the audit log. Cancelled parts show no checks (history).
- **Audit:** one "Status" entry per change (`submit: to_fill -> ready_for_sap`, with reason), plus the normal field changes.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                               |
| `npm test`               | 1117 passed (38 files): + every action x every status (allowed / blocked), right missing, checks failing, reason too short; service: submit blocked -> allowed, approval on/off, approve right, send back with remarks, cancel / reopen, Created cannot be cancelled, old version refused, admin correction (right + reason + audit) |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                               |
| `npm run e2e`            | 67 passed: + submit after confirming / saving, send back with reason check, cancel, reopen; Manager sees Approve but no edit / submit / admin correction; admin correction with reason                                                                                                                                               |
| `npm run screenshots`    | 45 passed                                                                                                                                                                                                                                                                                                                            |
| smoke (production build) | 3 passed                                                                                                                                                                                                                                                                                                                             |

**Screenshots** (`docs/screenshots/M3.4/`): `01-to-fill-blocked`, `02-ready-for-check-manager`, `03-cancel-dialog`, `04-cancelled`, `05-admin-correction`.

**New open question:** 14 four-eyes rule for approval.

## M3.3 German + English suggestions - done (2026-12-02)

**What was built**

- **German suggestion** under Description DE when it is empty: the Python de_translator glossary part ported to TypeScript (`src/domain/translator.ts`): learned pairs 1:1, longest glossary phrase first, codes / numbers / abbreviations kept, position words at the end, German nouns joined with "-", capitals like the source, shortened to 40 characters (Temp., VA, kpl., u.).
- **English suggestion** under Description EN when it is empty, from the German text or the supplier text: glossary reversed, compounds split ("Lüftergehäuse" -> "Fan housing"), position words first. Stepan quote text "Edelstahl-Einschraubwinkel 360° schwenkbar" -> "Stainless steel male elbow 360° swivel".
- **Suggested / confirmed state:** "Use suggestion" fills the field and marks it "not confirmed" (error in the checks, as in Python); "Confirm" or typing it yourself confirms it. The state is saved with the part.
- **Learned pairs:** service `learnPair` (adds / updates a learned glossary row with the SAP number), to be called when the part is created in SAP (M5, as in Python).
- Glossary: the 46 terms built into the Python tool + 5 terms for German supplier texts added as normal rows (decision 55); a learned pair and a glossary term may share the English text.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm test`               | 1078 passed (36 files): + **parity** 73 descriptions and 23 is_code cases give exactly the Python result (text, source, note, unknown words) - with the Python glossary and with the app's own seed glossary; DE -> EN cases incl. Stepan text, learned reverse, unknown / too long, round trip; suggestion state errors; learnPair add / update / no change; import keeps built-in terms |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run e2e`            | 64 passed: + use German suggestion -> not confirmed -> confirm; English from German -> save -> state kept after reload -> typing confirms                                                                                                                                                                                                                                                 |
| `npm run screenshots`    | 40 passed                                                                                                                                                                                                                                                                                                                                                                                 |
| smoke (production build) | 3 passed                                                                                                                                                                                                                                                                                                                                                                                  |

**Screenshots** (`docs/screenshots/M3.3/`): `01-de-suggestion`, `02-de-pending`, `03-en-suggestion`.

**Parity fixture:** `python -I tools/python-parity/gen_translate.py <SAP_Projects>` writes `react-app/tests/fixtures/python/translate.json`.

## M3.2 Part form + live checks - done (2026-12-02)

**What was built**

- **Part form** (`#/parts/<id>`) grouped like the SAP views: Basic data, Classification, Purchasing, Foreign trade, MRP, Remarks. Changed fields are marked; sticky Save / Discard bar; one audit entry per save; parallel edits are refused.
- **Pickers:** unit (common SAP units), material group (allowed by the setting, with meaning), part category, class (list with keyword + "did you mean" buttons), Use for ("Add a line or name" list + SAP text with length counter), supplier (suppliers that fit the manufacturer name).
- **Live checks** on every key stroke = TypeScript port of the Python `validate_row` with `ClassList.resolve`, `check_lines`, `check_supplier` and `difflib.get_close_matches` (`src/domain/part-checks.ts`, `src/domain/difflib.ts`). Summary bar at the top (click jumps to the field), messages under each field, notes ("supplier 360286 = ...", "ECL_B_... = keyword", "SAP gets: ...").
- Settings used: Use for required, Use for max. length, supplier master strict, allowed material groups. Deactivated reference rows give warnings (decision 54).
- Parts in hand-over, Created or Cancelled are shown **locked**; users without `parts.edit` see the form read-only.
- Demo parts past To fill are now complete (they pass the checks).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm test`               | 965 passed (34 files): + **parity** 89 rows of good/bad parts give the same errors, messages, cleaned values and supplier notes as Python `validate_row`; 31 difflib cases + 7 ratios equal Python; unit tests for the app additions (inactive = warning, cleaning, 0 is a value, emoji length, not strict), number reading, form <-> record, save (only changed fields, one audit entry, text in number field, old version, locked status) |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run e2e`            | 63 passed: + live checks, class suggestion click, Use for picker + SAP text, save + reload, locked created part; axe on the form                                                                                                                                                                                                                                                                                                            |
| `npm run screenshots`    | 37 passed                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| smoke (production build) | 3 passed                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**Screenshots** (`docs/screenshots/M3.2/`): `01-form-errors`, `02-form-clean`, `03-live-checks`, `04-locked`.

**Parity fixture:** `python -I tools/python-parity/gen_validate_row.py <SAP_Projects>` writes `react-app/tests/fixtures/python/validate_row.json`.

## M3.1 Parts list - done (2026-12-02)

**What was built**

- **Parts page** (`#/parts`): status tabs with counts (All, To fill, Ready for check, Ready for SAP, In hand-over, Created, Cancelled); the counts follow the other filters.
- **Search** (every word, any order: text, part no., SAP no., ID, class, Use for), filters **SAP system**, **material group**, **Only mine**; **click-to-sort** columns (numbers numeric, empty values last, status in workflow order).
- **Column choice** (22 columns, default 10) and **saved views** (tab + filters + sort + columns, by name); both remembered per person in this browser (decision 53). Stored views are checked when read back - broken or old values fall back to the defaults.
- Rows drawn only when in view (shared `useVirtualRows` hook, now also used by the reference lists).
- **New part** (right `parts.create`): English description (max. 40) + SAP system -> part in **To fill** with id `SP-2026-000NN` and the profile's plant -> opens the part. The part page is read-only until the form arrives in M3.2.
- **16 demo parts** in the local test data, in every status, built from the real reference data (decision 52).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | passed                                                                                                                                                                                                                                           |
| `npm test`               | 825 passed (32 files): + list query (tabs, counts, search words, filters, mine, sort incl. empty last and status order), saved views (cleaning untrusted values, broken JSON, duplicates, limits), create part (id, plant, audit, refused input) |
| `npm run build`          | passed                                                                                                                                                                                                                                           |
| `npm run e2e`            | 62 passed: + tabs / search / filters / sort, column choice + saved view after reload + delete view, create -> open -> find, Manager has no New part, unknown id, axe on list and part                                                            |
| `npm run screenshots`    | 33 passed                                                                                                                                                                                                                                        |
| smoke (production build) | 3 passed                                                                                                                                                                                                                                         |

**Screenshots** (`docs/screenshots/M3.1/`): `01-parts-list`, `02-columns`, `03-new-part`.

**Fixed on the way:** toolbar selects were unstyled (now the ABF input style); the reference e2e now uses a line not used by demo parts for the group guard, and checks that DSM (used by parts) offers Deactivate.

## Open questions 12 + 13 answered - done (2026-12-02)

**12 - rows that parts use are deactivated, not deleted (decision 50)**

- Delete on a class, material group, tool line or supplier first counts the parts that use it (class, material group, supplier no., the lines in "Use for"). Used -> the dialog says "used by N part(s)" and offers **Deactivate**; already inactive -> it only explains. Unused rows are still deleted.
- Import: rows missing from the file that parts use are **deactivated instead of deleted** (shown in the preview, counted in the result and the audit entry); importing again does not touch them again.
- Suppliers got an **Active** field (column in the table, `Active (Y/N)` in the export); deactivated suppliers are not offered by the supplier search.

**13 - the 161 supplier numbers with unreadable names are imported (decision 51)**

- Read from sheet `Removed_PDF_Artifacts` by the supplier parser, named "(name unreadable in the SAP export)": suppliers now **3,552** (seed rebuilt). They exist (search by number), but the name search never offers them - as in the Python tool. Supplier parity still 434 / 434.

**Gate:** lint passed; 815 unit tests (+ usage counts, delete refused / deactivate audited, import deactivates used rows, unreadable numbers, deactivated supplier not searched, jsdom delete-vs-deactivate flow); build; 57 e2e (+ unreadable number found by number, not by name); 30 screenshots; smoke 3 passed. SharePoint blueprint regenerated (new supplier field).

## Phase 2 smoke test - passed (2026-12-02)

`e2e/main-flow.smoke.ts` on the **production build**, now with a Phase 2 pass: edit a material group, Try Use for (`dsm; Manual Basket Loader, ecp` -> `DSM, ECP, ELP, ENY`), 3,391 suppliers + clear match for Hirata, export material groups and import the same file -> nothing to import; no console errors. Phase 0 and 1 passes still green. `npm run check` (lint, 810 unit, build, 56 e2e, 30 screenshots, 3 smoke) all passed.

## M2.4 Export to Excel - done (2026-12-02)

**What was built**

- **Export to Excel** on every reference list (everybody who can see it): the file has the **layout of the file the list is imported from** (sheet names, headings), a styled header, frozen first row and filter; exchange rates as `exchange_rates.txt`. One audit entry per export.
- **Round trip = no changes** for all 8 lists, also after setting rows inactive, changing a line's kind, adding glossary notes / SAP numbers, a valid-from date and special characters: the importer now reads the optional columns `Active (Y/N)`, `Kind`, glossary `SAP number` / `Note` and `CUR=rate @date` when present (decision 49). The real files and the seed are unchanged by this (seed test).
- An export edited in Excel (changed text, deleted row, new row) imports exactly those edits.
- Fixed on the way: a header row with an empty cell made column search fail (`Array.from` instead of `map` over sparse rows); icons of Export / Import swapped (found in the screenshot).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                  |
| `npm test`               | 810 passed (29 files): + round trip per list (8), round trip with app-only fields, Excel edits imported, header style / frozen row / filter / leading zeros kept, text and group layout |
| `npm run build`          | passed                                                                                                                                                                                  |
| `npm run e2e`            | 56 passed: + export -> import same file = nothing to import (tool lines, 3,391 suppliers, exchange rates), Requester can export                                                         |
| `npm run screenshots`    | 30 passed                                                                                                                                                                               |
| smoke (production build) | 3 passed (Phase 0, 1, 2)                                                                                                                                                                |

**Screenshots** (`docs/screenshots/M2.4/`): `01-export`.

**Phase 2 open questions** (APP_DECISIONS.md): 12 (delete vs. deactivate rows that parts use), 13 (161 supplier numbers with unreadable names). Decisions 44-49 taken with my judgement - please review.

## M2.3 Import from Excel - done (2026-12-02)

**What was built**

- **Import from Excel** button on every reference list (right `ref.import`): choose the file -> **preview** with counts (new / changed / not in the file / unchanged), each changed row field by field (`1 unit = x EUR: 0.92 -> 0.95`), the new and missing keys -> **Import N change(s)**.
- Rows **missing from the file are deleted** (decision 19), with a tick box to keep them.
- **Row problems with the line in the file** (schema, list rules, duplicate keys, alias numbers not in the master list): a file with any problem imports nothing. The wrong file is named ("Tool_lines.xlsx cannot be read as Material_Code.xlsx").
- **Audit:** one entry per changed / deleted row, one for all new rows, and one import entry with file name, size and **SHA-256** (decisions 47, 48). A conflict stops the import; running it again finishes it.
- Inner spaces in texts are now kept as in the files (only trimmed) - found by the round-trip test (a glossary text has a double space).
- `.chip.info` was used (role chips, list entries) but never styled - fixed.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                                                         |
| `npm test`               | 798 passed (28 files): + **every real file imported on top of the seed changes nothing (8 lists)**, **every real file imported into an empty list gives exactly the seed rows (8 lists)**, compare by key (any case), problems with line numbers and duplicates, apply with audit and SHA-256, keep / delete missing rows, wrong file, conflict then re-import |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                                                         |
| `npm run e2e`            | 52 passed: + real Material_Code.xlsx -> nothing to import, exchange rates preview -> keep missing -> import -> audit entry, problems block the import, wrong file named, Key user has no Import, axe on the dialog                                                                                                                                             |
| `npm run screenshots`    | 29 passed                                                                                                                                                                                                                                                                                                                                                      |
| smoke (production build) | 2 passed                                                                                                                                                                                                                                                                                                                                                       |

**Screenshots** (`docs/screenshots/M2.3/`): `01-import-preview`, `02-import-problems`, `03-import-unchanged`.

## M2.2 Suppliers, aliases, glossary - done (2026-12-02)

**What was built**

- **Big lists draw only the rows in view** (suppliers 3,391, glossary 271): measured row height, spacer rows, `aria-rowcount` / `aria-rowindex`; search and sort run on every row.
- **Supplier search** (`domain/supplier-match.ts`): port of Python `SupplierMaster.find / best` and `_name_tokens`. The suppliers tab has a **"Find a supplier"** box that shows the clear match or the candidates with their scores (e.g. `omron` -> OMRON JP 100 and OMRON AT 80 -> no automatic choice, as in Python).
- **Python parity:** `tools/python-parity/gen_supplier_match.py` runs the real Python code on the real master list; **all 434 cases match** (same candidates, same score order, same clear match). Ties: decision 46.
- **More rules:** an alias's supplier number must be in the master list (or empty = "enter later"); supplier number 4-10 digits (as Python); a glossary term only once (any case).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                 |
| `npm test`               | 776 passed (27 files): + supplier parity (437), **5,000-supplier test** (fewer than 40 rows drawn, scroll to row 2,000, search all rows; index build < 500 ms, search < 50 ms), visible-range maths, alias / supplier / glossary rules |
| `npm run build`          | passed                                                                                                                                                                                                                                 |
| `npm run e2e`            | 47 passed: + 3,391 suppliers drawn < 60 rows, scroll to end, search < 2 s; find a supplier (clear match / no clear match); alias with unknown number refused; axe on suppliers, glossary, aliases                                      |
| `npm run screenshots`    | 26 passed                                                                                                                                                                                                                              |
| smoke (production build) | 2 passed                                                                                                                                                                                                                               |

**Screenshots** (`docs/screenshots/M2.2/`): `01-suppliers-find`, `02-glossary` (scrolled), `03-aliases`.

**Fixed on the way** (found in the screenshots): the scroller assumed 41 px rows but the rows are taller -> now measured; the country box overflowed its column; cell text centred next to the buttons; `visibleRange` past the end (unit test).

**Open question added:** 13 (161 supplier numbers with unreadable names).

## M2.1 Reference data: classes, tool lines, material groups, exchange rates, CharMap - done (2026-12-02)

**What was built**

- New page **Reference data** (`#/reference/<list>`): one tab per list (classes, tool lines, material groups, exchange rates, CharMap; suppliers, aliases and glossary are visible too and get the virtual table in M2.2).
- One **generic table** for all lists, configured in `domain/reference-config.ts`: search, click-to-sort columns (`aria-sort`), count, add / edit dialog built from the schema fields (fixed lists as drop-downs, numbers accept `1,05`), delete with confirm. Right `ref.edit`; everybody else sees the lists read-only.
- **List rules** on top of the schema (decision 45); every row from the real Excel files passes them. Saves are normalised (trim, single spaces, upper case where needed, lists de-duplicated), version-checked and audited. A tool line used by a group cannot be deleted.
- **"Use for" port** (`domain/use-for.ts`) of Python `ToolLines` / `expand_lines`, with a **"Try Use for" box** on the tool lines tab that shows the SAP text and the problems (unknown line, N/A not alone).
- **Python parity**: `tools/python-parity/gen_use_for.py` runs the real Python code on the real Tool_lines.xlsx and writes 90 cases; the TypeScript port gives the same result for all of them except the one deliberate difference (decision 44: `Buffer (DFX,UBY)` is recognised as a group).

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                 |
| `npm test`               | 334 passed (25 files): + use-for parity (92), reference-config rules (every seed row passes, per-list cases), reference service (create / update / delete audited per list, refused rows save nothing, group checks, duplicates, conflict, delete guard), form helpers |
| `npm run build`          | passed                                                                                                                                                                                                                                                                 |
| `npm run e2e`            | 43 passed: + classes search / add (with error) / edit / delete, sort on click, Try Use for + group delete guard, Requester read-only, axe on 3 tabs and the dialog                                                                                                     |
| `npm run screenshots`    | 23 passed                                                                                                                                                                                                                                                              |
| smoke (production build) | 2 passed                                                                                                                                                                                                                                                               |

**Screenshots** (`docs/screenshots/M2.1/`): `01-classes`, `02-edit-class`, `03-tool-lines` (Try Use for), `04-charmap-read-only`.

**Open question added:** 12 (delete vs. deactivate reference rows that parts use).

## Phase 1 smoke test - passed (2026-12-02)

`e2e/main-flow.smoke.ts` on the **production build**, now with a Phase 1 pass: save a setting, change an SAP profile value, give a role a right, see it in the audit log, download a backup - no console errors. Phase 0 pass still green. `npm run check` (lint, 221 unit, build, 38 e2e, 20 screenshots, 2 smoke) all passed.

## M1.4 Audit log + backup - done (2026-12-02)

**What was built**

- Settings tab **Audit log** (right `audit.view`): newest first, filters who / what / action / from-to date / text, "show more" paging, each entry with its field changes (before in red, after in green).
- **Audit entries now show the real change inside JSON values**: `values.storage_type.value: E23 -> E20` instead of the whole SAP profile before/after (found in the M1.4 screenshot - the old log was unreadable for profile changes).
- Settings tab **Data**: **Download backup** (one JSON file, every list incl. users and audit log; works on every backend). **Restore** (local mode): the file is checked completely first - format, version, known lists, every row valid against the schema, ids unique, dates, versions; up to 20 problems shown with list + row number. Then a preview (records now vs. in the backup), a confirm, replace all, one "Restore" audit entry.
- Readable ids (SP-2026-00001) skip ids that already exist, so numbering continues safely after a restore.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                 |
| `npm test`               | 221 passed (21 files): + backup (**round trip: restore = backup exactly**, 4 bad-file cases, broken rows with row numbers, failed check changes nothing, ids after restore), audit diff (leaf changes inside JSON, added/removed keys, arrays, new records), profile audit entry exact |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                 |
| `npm run e2e`            | 38 passed: + saved setting visible in the log with old/new value and filters, Requester sees no log, backup -> change -> restore undoes the change, broken file refused with reasons, axe dark + light                                                                                 |
| `npm run screenshots`    | 20 passed                                                                                                                                                                                                                                                                              |
| smoke (production build) | 2 passed (Phase 0 + Phase 1)                                                                                                                                                                                                                                                           |

**Screenshots** (`docs/screenshots/M1.4/`): `01-audit-log` (profile change opened), `02-backup-restore-preview`.

**Note for Phase 7 (SharePoint):** the audit viewer loads the whole log; with SharePoint it must filter on the indexed `at` / `by` / `entity` columns on the server. Added to the risks in ARCHITECTURE.md.

## M1.3 Roles, rights, users - done (2026-12-02)

**What was built**

- `src/domain/access-rules.ts`: rights grouped in 5 areas for the matrix (Quotes, Parts, SAP hand-over, Master list + reference data, Administration), user checks (name, email format, duplicate email ignoring case, known roles), role name checks.
- **Lockout guard** (my judgement): once someone can manage users, no change - deactivating, removing a role, unticking "Manage users and roles" - may leave nobody who can. During first-time setup (nobody can yet) everyone has every right, as in ABF.
- `src/services/users-service.ts`: add/change users (email lower-cased, role names matched), save rights for several roles at once, add a role (optionally copying rights), **rename a role and its users** (roles are stored by name), delete a role only when no user has it. All version-checked and audited.
- Settings tabs **Roles & rights** (matrix: rights x roles, changed cells highlighted, save bar, add/rename/delete role) and **Users** (search, roles as chips, active/deactivated, "you", add/edit dialog, first-time setup banner, safety rule shown). Field rights per role: shown as off (decision 21).
- Read-only for people without `users.manage`: no Add/Edit buttons, disabled checkboxes. The act-as list and the current rights refresh right after a change.
- Shared `Dialog` + `Field` (ABF port).

**Found and fixed during the gate**

- The read-only notice on Users / Roles named the settings right instead of "Manage users and roles".

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                |
| `npm test`               | 208 passed (19 files): + access rules (every right in one area; **each of the 18 rights given only by a role that has it**; lockout cases; first-time setup; user/role checks), users service (add, refusals, last manager protected, rights save + conflict, copy role, rename updates users, delete in use refused) |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                |
| `npm run e2e`            | 32 passed: + add user shows in act-as list, last admin cannot drop Admin, give Requester a right then acting as Requester can edit settings, Requester sees no Add/Edit, add/rename/delete role, axe dark + light                                                                                                     |
| `npm run screenshots`    | 18 passed                                                                                                                                                                                                                                                                                                             |
| smoke (production build) | passed                                                                                                                                                                                                                                                                                                                |

**Screenshots** (`docs/screenshots/M1.3/`): `01-rights-matrix`, `02-users`, `03-user-dialog`, `04-users-read-only`.

## M1.2 SAP profile editor - done (2026-12-02)

**What was built**

- `src/domain/sap-profile.ts`: the 81 Defaults values arranged in **MM01 order** (initial screen, org. levels, basic data, classification, purchasing, MRP, forecasting, plant/WM, accounting/costing, valuation NEW/UNV, user settings + views, Python-tool-only). 12 of them are edited on the Settings tabs (decision 41); a test makes sure every key is in exactly one place.
- SAP field rules: lengths/patterns of codes (plant 4, storage type 3, valuation class 4 digits ...), Y/N flags, S/V price control, number ranges, date format and decimal separator choices. Codes are upper-cased like in SAP.
- **Required SAP values cannot be emptied** (the 47 `REQUIRED_DEFAULTS` of the Python tool); a missing one is reported too.
- Editor tab "SAP profile" (first Settings tab): SAP field, value (select for Y/N and choices), editable note; **"check!" notes flagged** with an "Only values to check (4)" filter; search over key/value/note; inline errors; save bar; parallel-edit check; every save audited; the plant column follows the `plant` value.
- Shared `SaveBar` used by settings and profile.

**Found and fixed during the gate**

- Table headers upper-cased the SAP field names (they are case-sensitive keys) - fixed.
- The error border also coloured the note field of an invalid row - now only the value.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`           | passed                                                                                                                                                                                                                                                        |
| `npm test`               | 175 passed (17 files): + profile (seed = Defaults sheet and valid, every key placed once, 47 required keys, 10 refusal cases, normalising, the 4 "check!" values), profile service (save + notes + audit, plant column, refusals save nothing, parallel edit) |
| `npm run build`          | passed                                                                                                                                                                                                                                                        |
| `npm run e2e`            | 25 passed: + edit/save/reload (check count drops to 3), required value blocks Save, search + check filter, axe dark + light                                                                                                                                   |
| `npm run screenshots`    | 15 passed                                                                                                                                                                                                                                                     |
| smoke (production build) | passed                                                                                                                                                                                                                                                        |

**Screenshots** (`docs/screenshots/M1.2/`): `01-sap-profile`, `02-sap-profile-full` (all sections), `03-check-filter-invalid-light`.

**Open question added:** 11 (confirm the 4 "check!" SAP values).

## M1.1 Settings registry + screen - done (2026-12-02)

**What was built**

- `src/domain/settings-registry.ts`: **every setting described once** - key, group, type (switch, number, choice, text, template, list), default, limits, validation. 18 settings in 5 groups: Workflow, Checks, Texts, Master list, Export for SAP.
- Where values live (decision 41): rules the Python tool also reads stay in the **SAP profile** (Defaults sheet keys, e.g. `use_for_required`, `moq_use`, `po_text_en_template`) and are converted Y/N <-> on/off etc. App-only settings are rows in `SAP_Settings`. Round trip tested against the real Defaults sheet: decode -> encode gives the same text.
- `src/services/settings-service.ts`: load (defaults when nothing is stored; invalid stored values flagged and replaced by the default), save (validated, version-checked, audited), reset to default. A parallel edit - also two people creating the same new setting - gives the "someone else saved" message, never a confusing error.
- Settings screen (`#/settings/<group>`, ABF tabs): help text and default for each setting, inline validation while typing, changed rows marked, sticky **save bar** (Save / Discard), "Use default", read-only view without the right `settings.edit`.
- PO text templates: real line breaks in the editor (stored as `\n` like the Python tool), placeholder chips, **live preview** with an example part; unknown placeholders / unbalanced braces refused (same rules as Python `str.format`).
- Shared UI: Tabs (ABF port), Toasts (ABF markup), generic ABF screen styles (`abf-screens.css`); routes now support a second part (`#/settings/checks`).

**Found and fixed during the gate**

- Switches were announced as "On/Off" instead of their setting name (screen readers) - now labelled by the setting.
- Placeholder chips showed upper case (`{MFR_PART_NO}`) though placeholders are case-sensitive - fixed.

**Milestone gate**

| Check                    | Result                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | passed                                                                                                                                                                                                                                                                                                                   |
| `npm test`               | 155 passed (15 files): + registry (every setting: valid default, texts exist, profile key exists in the real Defaults sheet, round trip; 18 refusal cases), settings service (defaults, save + reload + audit, profile save keeps notes/other values, refusals save nothing, parallel edit, reset, invalid stored value) |
| `npm run build`          | passed                                                                                                                                                                                                                                                                                                                   |
| `npm run e2e`            | 20 passed: + save and reload, profile value written, invalid value blocks Save / Discard restores, template chips + preview, read-only for Requester, axe dark + light on all 5 tabs                                                                                                                                     |
| `npm run screenshots`    | 13 passed                                                                                                                                                                                                                                                                                                                |
| smoke (production build) | passed                                                                                                                                                                                                                                                                                                                   |

**Screenshots** (`docs/screenshots/M1.1/`): `01-settings-workflow` ... `05-settings-export`, `06-unsaved-invalid-light` (unsaved changes, inline error, save bar).

**Open questions added:** 9 (can the app also _stop_ duplicates?), 10 (cancel reason minimum length).

## Phase 0 smoke test - passed (2026-12-02)

New: `npm run smoke` builds the **production bundle** and runs `e2e/*.smoke.ts` against `dist/` (served by `tools/serve-dist.ts`), i.e. what Power Apps will host. The smoke test is part of `npm run check` and grows every phase.

- Phase 0 pass: app starts, loads the test data, every menu page opens, act-as works, **no console errors**.
- **Found a real bug:** the production bundle did not start (`jsxDEV is not a function`) - Babel 8 emitted development JSX in production builds. Fixed in `webpack.config.cjs` (`development` follows the webpack mode). Dev server and unit tests could not see this; the smoke test now guards it.

| Check           | Result                                                             |
| --------------- | ------------------------------------------------------------------ |
| `npm run check` | lint, 106 unit, build, 13 e2e, 7 screenshots, 1 smoke - all passed |

## M0.4 Seed data + identity - done (2026-12-02)

**What was built**

- **Test data from the real Excel files** (decision 35): `npm run seed` reads `samples/reference/` and writes `public/seed/seed.json` - 289 classes, 115 tool lines (110 lines + 5 groups, same result as the Python `load_tool_lines`), 3,391 suppliers, 4 aliases, 271 glossary terms, 8 material groups, 9 CharMap rows, 1 SAP profile, 3 exchange rates, 4 roles, 4 test users. A test fails if `seed.json` is out of date with the Excel files.
- Parsers for every reference file in `src/domain/reference-parsers.ts` (same rules as the Python tool), reused later by Import from Excel (M2.3).
- First start in local mode loads the test data into the browser (start screen shown); later starts skip it.
- Data layer: `bulkCreate` (all-or-nothing, issues named by row, one audit entry "Added N ...") and wipe for reset.
- **Identity + rights**: signed-in user from Power Apps (falls back to the local test user `local.admin@example.invalid`), roles -> permission keys (`src/domain/permissions.ts`, 18 keys, seed roles Admin / Key user / Manager / Requester). First-setup rule: while no active user holds `users.manage`, everyone has all rights.
- User menu: name, e-mail, roles; **Act as (test users)** to try the app as another role (kept for the browser tab, audit entries name that user); **Reset test data** (asks first).

**Found and fixed during the gate**

- The browser build failed on TypeScript generics in `.ts` files because the JSX parser was applied to them. Webpack now uses the React preset for `.tsx`/`.jsx` only. The new e2e test caught this; unit tests (Vitest) could not.
- User menu header: e-mail and roles ran into one line - each now on its own line.
- Act-as list sorted by name (was in random id order).

**Milestone gate**

| Check                 | Result                                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`        | passed                                                                                                                                                                                                                  |
| `npm test`            | 106 passed (13 files): + reference parsers, seed up to date / counts / load / idempotent / reset / bad file, access rules incl. first setup, act-as + audit user, reset, bulkCreate in the contract suite (x2 backends) |
| `npm run build`       | passed                                                                                                                                                                                                                  |
| `npm run e2e`         | 13 passed: + first start loads 3,391 suppliers / 289 classes / 115 tool lines into IndexedDB, act-as survives reload, reset asks and reloads                                                                            |
| `npm run screenshots` | 7 passed - `docs/screenshots/M0.4/`                                                                                                                                                                                     |

**Screenshots** (`docs/screenshots/M0.4/`)

- `01-user-menu-admin.png` - user menu with roles, themes, act-as list, reset
- `02-acting-as-requester.png` - acting as the Requester test user
- `03-start-loading.png` - start screen while the test data loads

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

| Check                 | Result                                                                                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`        | passed                                                                                                                                                                                                                                                                  |
| `npm test`            | 80 passed (10 files): **repository contract 15 tests x 2 backends** (memory, IndexedDB), IndexedDB persistence / parallel ids / clear (3), schema rules + blueprint up to date (5), field checks (18), record types (2, compile-time), config (2), plus M0.1/M0.2 tests |
| `npm run build`       | passed                                                                                                                                                                                                                                                                  |
| `npm run e2e`         | 10 passed (unchanged screens)                                                                                                                                                                                                                                           |
| `npm run screenshots` | no new screens in M0.3 (data layer only); M0.2 set re-taken unchanged                                                                                                                                                                                                   |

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

| Check                 | Result                                                                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`        | passed (incl. no-literal-text rule; checked that it catches a literal)                                                                                                                                                                                       |
| `npm test`            | 20 passed (6 files): shell (6), routes (5), text catalog (3), error boundary (1), pdf.js (4), exceljs (1)                                                                                                                                                    |
| `npm run build`       | passed                                                                                                                                                                                                                                                       |
| `npm run e2e`         | 10 passed: opens on dashboard, every menu entry opens its page, Help from top bar, theme survives reload, collapse survives reload, back/forward, **accessibility (axe) on every page in dark + light: no serious/critical issues**, pdf.js + exceljs checks |
| `npm run screenshots` | 13 saved                                                                                                                                                                                                                                                     |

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

| Check                 | Result                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run lint`        | passed (ESLint + Prettier)                                                                                   |
| `npm test`            | 6 passed (3 files): pdf.js on Stepan PDF (2), line grouping (2), exceljs round trip (1), app render (1)      |
| `npm run build`       | passed (type check + production build)                                                                       |
| `npm run e2e`         | 3 passed: app opens; pdf.js worker reads Stepan PDF in Chromium; styled Excel download keeps fill + dropdown |
| `npm run screenshots` | 4 saved                                                                                                      |

**Screenshots** (`docs/screenshots/M0.1/`)

- `01-start-light.png`, `01-start-dark.png` - start page
- `02-checks-done-light.png`, `02-checks-done-dark.png` - Stepan PDF read (1 page, 40 lines), Excel created

**Findings / open points**

- pdf.js groups some lines differently from pdfplumber (e.g. `AUSTRIA E-Mail: ...` is one line in pdf.js, two in pdfplumber; a few lines come in a different order). Expected: M4.1 builds a proper words -> lines -> columns layer and compares against pdfplumber output.
- **Not yet checked inside Power Apps** (`pa app run` / `pa app push` need your Microsoft sign-in and an environment). The build is self-contained (worker file shipped next to the app), so no CDN is needed; please try once when convenient: `npm run build`, then `npx pa app run` in `react-app/`.
- `power.config.json` is not created yet: it is written by `npx pa app init` in your environment (never by hand, as in ABF).
