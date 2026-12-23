# Hardening report (2026-12-23)

What was checked, what is wrong, how bad it is, and whether it is fixed. Written for the user; the plan is
[HARDENING_PROMPT.md](HARDENING_PROMPT.md).

**In one paragraph:** the code is well built: clear layers, 1,688 automatic tests, no careless code. The real risks were
at the edges: an old results file could undo a new SAP run, a slow sign-in could make somebody the wrong person, the
right to change something was checked by the page and not always by the code that saves, and two people saving at the
same moment could overwrite each other. These come first.

## 1. State before any change (M10.1)

Commit `b9b4361`, Node 22, 4 processors.

| Check                    | Result                                                       |
| ------------------------ | ------------------------------------------------------------ |
| Clean install (`npm ci`) | OK, 881 packages                                             |
| `npm run lint`           | OK                                                           |
| `npm run typecheck`      | OK                                                           |
| `npm test`               | 1,688 of 1,688 passed, 31 s                                  |
| `npm run build`          | OK, `dist` 11 MB                                             |
| Browser tests            | **103 of 111 passed, 8 failed** (section 3)                  |
| Smoke test on the build  | OK                                                           |
| `npm audit --omit=dev`   | **3 high, 1 moderate** (F-04)                                |
| Speed, 3,000 parts       | Parts 0.9 s, dashboard 0.4 s, master list 0.3 s, monitor 1 s |

Not checked, because it needs the real environment: Power Apps, SharePoint, SAP, the robot.

## 2. Findings

Severity: **Critical** = can create a wrong or second part in SAP, or give somebody else's rights. **High** = can lose or
change data, or stop the app. **Medium** = support, size, comfort. "You" = a step only you can do.

| No.  | Severity | What can happen                                                                                                                                                                             | Where                                                                | Milestone | State |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------- | ----- |
| F-01 | Critical | The old results file of a first run, dropped again, sets a part back although SAP is creating it: it can be created twice                                                                   | `services/sap-results-service.ts`                                    | M11.5     | Fixed |
| F-02 | Critical | Sign-in fails or takes over 1.5 s: the app goes on as the local developer user, and a value in the browser can choose any other user                                                        | `identity/current-user.ts`, `app/AppRoot.tsx`                        | M11.1     | Fixed |
| F-03 | Critical | No admin row left, or the roles missing: everybody gets every right ("first-time setup")                                                                                                    | `identity/access.ts`                                                 | M11.1     | Fixed |
| F-04 | High     | A manipulated PDF can run its own code in the app (known hole in `pdfjs-dist` 5.7)                                                                                                          | `package.json`                                                       | M12.8     | Fixed |
| F-05 | High     | Users, roles, settings, SAP profile, reference data and restore are saved without checking the right again                                                                                  | `services/users-service.ts` and 6 more                               | M11.2     | Fixed |
| F-06 | High     | Two people save the same record in the same second: the second one wins, nobody is told                                                                                                     | `repositories/sharepoint/sharepoint-driver.ts` `put`                 | M11.3     | Fixed |
| F-07 | High     | A new record with an id that exists already overwrites the old one                                                                                                                          | same                                                                 | M11.3     | Fixed |
| F-08 | High     | A row whose `data_json` was damaged in SharePoint disappears without a word                                                                                                                 | `repositories/sharepoint/mapping.ts` `fromItem`                      | M11.3     | Fixed |
| F-09 | High     | A part edited directly in the SharePoint list goes to SAP unchecked                                                                                                                         | `services/sap-export-service.ts`                                     | M11.5     | Fixed |
| F-10 | High     | The browser is closed while a text file is made: a run stays that has no parts or only some of them                                                                                         | same                                                                 | M11.4     | Fixed |
| F-11 | High     | SharePoint is busy for a moment: the step fails, and long steps stop half way                                                                                                               | `repositories/sharepoint/list-client.ts`                             | M11.6     | Fixed |
| F-12 | High     | Restoring a backup from local mode on SharePoint locks everybody out (only the test admin is in it)                                                                                         | `services/backup-service.ts`                                         | M11.1     | Fixed |
| F-13 | High     | A list that is added later stops the whole app until it is made in SharePoint                                                                                                               | `sharepoint-driver.ts` `ensureLists`                                 | M12.1     | Fixed |
| F-14 | Medium   | The robot never answers: the run waits for ever, and cannot be cancelled once it is "running"                                                                                               | `services/sap-robot-service.ts`                                      | M12.6     | Fixed |
| F-15 | Medium   | In local mode "Start SAP robot" waits for a robot that cannot see the run                                                                                                                   | same                                                                 | M12.5     | Fixed |
| F-16 | Medium   | Changes made directly in SharePoint, also in the audit log, are not noticed                                                                                                                 | none yet                                                             | M12.4     | Fixed |
| F-17 | Medium   | An error is a short message that is gone; nobody can look it up later                                                                                                                       | `ui/useLoad.ts`, `ErrorBoundary`                                     | M12.1     | Fixed |
| F-18 | Medium   | The Audit tab reads the whole log; slow after some months                                                                                                                                   | `pages/settings/AuditTab.tsx`                                        | M13.1     | Fixed |
| F-19 | Medium   | Nobody can tell which version of the app or script a person uses                                                                                                                            | none yet                                                             | M12.2     | Fixed |
| F-20 | Medium   | The list of classes covered the "Did you mean" buttons when nothing fits                                                                                                                    | `pages/parts/ClassPicker.tsx`                                        | M10.1     | Fixed |
| F-21 | Critical | On SharePoint only the first page of every list is read: most suppliers and later most parts would be missing, without any message                                                          | `repositories/sharepoint/list-client.ts` `read`                      | M11.3     | Fixed |
| F-22 | High     | Two people who save the same file within a second of its last save can both lose the file (same revision number)                                                                            | `repositories/sharepoint/sharepoint-driver.ts` `writeFiles`          | M13.1     | Fixed |
| F-23 | High     | A network error while saving a part, reading a quote, adding a file, exporting the master list or opening five settings pages was not shown; the page stayed on "Loading..." or did nothing | `pages/parts/PartForm.tsx`, `pages/quotes/QuotesList.tsx` and 9 more | M13.4     | Fixed |
| F-24 | Low      | An app one version older refuses to save a record that has a field of a newer version                                                                                                       | `repositories/local/local-repository.ts`                             | M13.6     | Fixed |

## 3. The 8 browser tests that failed before

They were not run in the last milestones ("Browser tests not run" in PROGRESS.md), so nobody saw it.

| Test                                    | Reason                                                             | Done                         |
| --------------------------------------- | ------------------------------------------------------------------ | ---------------------------- |
| Part form: checks, pickers, save        | **A real fault**, F-20                                             | App corrected                |
| Accessibility on every page (4 colours) | The test waits for the word "Loading"; a class is called "LOADING" | Test corrected               |
| Audit log filters                       | The test data has one more entry now                               | Test corrected               |
| A suggested class without its Y         | Only sure classes are put into the Excel now                       | Test uses a line with one    |
| Import dialog passes the colour check   | Measured while the window was still fading in                      | Test waits until it is there |

## 4. SAP script: risky spots

The whole script (version 2026-12-22, 3,359 lines) was read on 2026-12-23. **Nothing was changed.** Each fix needs your OK,
a new script version and a run in C48. The most important first.

| No.  | Risk   | Where (line)                                           | What can end up in SAP                                                                                                                                                                                                              | Proposed fix                                                                                                                     |
| ---- | ------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| S-01 | High   | `CreateMain`, 2560-2572                                | SAP saves the part, but the script cannot read its number (another message, or the connection drops in that second). The part counts as "not created" and is made **again**, unless the duplicate check finds it                    | Say "saved, number unknown" as its own result. The app keeps the part waiting and asks for the number                            |
| S-02 | High   | `RunAll`, 180-196                                      | The results file is written only **after** a part is finished. If the PC stops between "material created" and the end of the part, the number is only in SAP, and the next run makes the part again                                 | Write the results file once more right after the material is created                                                             |
| S-03 | High   | `CreateValuationType`, 2643-2647                       | No Save button found, or SAP answers with a warning or nothing: NEW or UNV counts as **OK** although nothing was saved                                                                                                              | OK only when SAP says "saved" (message type S); else "to check"                                                                  |
| S-04 | High   | `FillMainFields`, 2042-2056, and `SetValue`, 1431-1441 | A value of the text file whose field is not on the screen, or is locked, is left out **without a word**: SAP keeps its own proposal or an empty field (price, MRP values, material group ...). The same for NEW and UNV (2631-2636) | Remember every value that was typed. At the end one line in the log for each, and "CHECK IN MM02: not written: ..." for the rest |
| S-05 | High   | `ReadHits`, 3122-3190                                  | The duplicate check reads only the hits on the screen: a long list is not scrolled. And "the search did not work" looks the same as "nothing found". An existing part can be missed and made twice                                  | Scroll the list; when the search box stays open with a message, stop the part and show the message                               |
| S-06 | Medium | `ReadDoneParts`, 626-628                               | The results file cannot be read (open in another program, still syncing): the script thinks nothing is done and starts from the first part. The duplicate check should stop them                                                    | Stop with "close the results file and start again"                                                                               |
| S-07 | Medium | `ConnectSap`, 1736-1746                                | The script takes the first open window of C48 or P50, also one you are working in. What you typed there and did not save is lost                                                                                                    | Open a new window for the script, or ask before it takes a window with an open transaction                                       |
| S-08 | Medium | `CreateMain`, 2500-2515                                | An unknown SAP question is answered with Enter. It is in the log and in the message of the part, but SAP has already got the answer                                                                                                 | A list of known questions; an unknown one stops the part                                                                         |
| S-09 | Low    | `MaintainDescriptions`, 2069                           | "Additional Data" button not found: the German text is missing, and the part still counts as OK with a note                                                                                                                         | Count the part as "to check"                                                                                                     |
| S-10 | Low    | `CreateMain`, 2564                                     | The first number with 5 to 18 digits in the SAP message is taken as the SAP number                                                                                                                                                  | Take it only from the message "Material ... created"                                                                             |
| S-11 | Low    | `TakeRunLock`, 504                                     | One part hangs for more than 15 minutes: a second start on the same PC is allowed, both type into the same window                                                                                                                   | Renew the sign of life after every step, not only for every part                                                                 |

What is good: the P50 question comes before SAP is opened and is asked for the robot too; the script checks that it is
really the system of the file; no value of a part can add a line to the text file; only known places swallow errors.
New text checks (`tests/data/m12-7.test.ts`) keep it that way.

**My recommendation:** S-02 and S-03 first (small, they protect against a second material and a missing valuation type),
then S-04 and S-05, then S-01 together with the app.

## 5. State at the end (2026-12-23)

All 24 findings of section 2 are fixed.

| Phase                       | State                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| 1 Baseline, report (M10)    | Done                                                                                              |
| 2 Safety (M11)              | Done; three checks on the real SharePoint (OPEN_QUESTIONS 17, 18, 20)                             |
| 3 Ready to support (M12)    | Done; the two new lists have to be made once (19)                                                 |
| 4 Size and quality (M13)    | Done; one index in SharePoint (23)                                                                |
| 5 Simpler app (M14)         | Done; one run in C48 (24)                                                                         |
| 6 New features (M15)        | Business figures, training app, check against SAP done (try a real MB52 file, 26)                 |
| 6 Files in a library, M15.3 | Waits for the trial in Power Apps (22)                                                            |
| 6 Audit archive, M15.5      | Waits for the library; not needed before the end of 2028 (28)                                     |
| SAP script                  | Not changed; which of the 11 spots to fix is the user's decision (21)                             |

| Check                   | At the start           | Now                                |
| ----------------------- | ---------------------- | ---------------------------------- |
| `npm test`              | 1,688 passed           | 1,906 passed                       |
| Coverage, branches      | not enforced           | 90.48 %, limit 90 %                |
| Browser tests           | 103 of 111 passed      | 112 of 112 passed                  |
| Training app            | did not exist          | 2 of 2 passed                      |
| Smoke test on the build | OK                     | 7 of 7 passed (1)                  |
| `npm audit --omit=dev`  | 3 high, 1 moderate     | 0                                  |

(1) One of them failed at first: it chose a setting that was chosen already. The test was corrected, not the app, and it
passed on the same build.

Not checked, because it needs the real environment: Power Apps, SharePoint, SAP, the robot.
