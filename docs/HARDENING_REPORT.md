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

| No.  | Severity | What can happen                                                                                                                      | Where                                                | Milestone | State |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | --------- | ----- |
| F-01 | Critical | The old results file of a first run, dropped again, sets a part back although SAP is creating it: it can be created twice            | `services/sap-results-service.ts`                    | M11.5     | Fixed |
| F-02 | Critical | Sign-in fails or takes over 1.5 s: the app goes on as the local developer user, and a value in the browser can choose any other user | `identity/current-user.ts`, `app/AppRoot.tsx`        | M11.1     | Fixed |
| F-03 | Critical | No admin row left, or the roles missing: everybody gets every right ("first-time setup")                                             | `identity/access.ts`                                 | M11.1     | Fixed |
| F-04 | High     | A manipulated PDF can run its own code in the app (known hole in `pdfjs-dist` 5.7)                                                   | `package.json`                                       | M12.8     | Fixed |
| F-05 | High     | Users, roles, settings, SAP profile, reference data and restore are saved without checking the right again                           | `services/users-service.ts` and 6 more               | M11.2     | Fixed |
| F-06 | High     | Two people save the same record in the same second: the second one wins, nobody is told                                              | `repositories/sharepoint/sharepoint-driver.ts` `put` | M11.3     | Fixed |
| F-07 | High     | A new record with an id that exists already overwrites the old one                                                                   | same                                                 | M11.3     | Fixed |
| F-08 | High     | A row whose `data_json` was damaged in SharePoint disappears without a word                                                          | `repositories/sharepoint/mapping.ts` `fromItem`      | M11.3     | Fixed |
| F-09 | High     | A part edited directly in the SharePoint list goes to SAP unchecked                                                                  | `services/sap-export-service.ts`                     | M11.5     | Fixed |
| F-10 | High     | The browser is closed while a text file is made: a run stays that has no parts or only some of them                                  | same                                                 | M11.4     | Fixed |
| F-11 | High     | SharePoint is busy for a moment: the step fails, and long steps stop half way                                                        | `repositories/sharepoint/list-client.ts`             | M11.6     | Fixed |
| F-12 | High     | Restoring a backup from local mode on SharePoint locks everybody out (only the test admin is in it)                                  | `services/backup-service.ts`                         | M11.1     | Fixed |
| F-13 | High     | A list that is added later stops the whole app until it is made in SharePoint                                                        | `sharepoint-driver.ts` `ensureLists`                 | M12.1     | Fixed |
| F-14 | Medium   | The robot never answers: the run waits for ever, and cannot be cancelled once it is "running"                                        | `services/sap-robot-service.ts`                      | M12.6     | Fixed |
| F-15 | Medium   | In local mode "Start SAP robot" waits for a robot that cannot see the run                                                            | same                                                 | M12.5     | Fixed |
| F-16 | Medium   | Changes made directly in SharePoint, also in the audit log, are not noticed                                                          | none yet                                             | M12.4     | Fixed |
| F-17 | Medium   | An error is a short message that is gone; nobody can look it up later                                                                | `ui/useLoad.ts`, `ErrorBoundary`                     | M12.1     | Fixed |
| F-18 | Medium   | The Audit tab reads the whole log; slow after some months                                                                            | `pages/settings/AuditTab.tsx`                        | M13.1     | Open  |
| F-19 | Medium   | Nobody can tell which version of the app or script a person uses                                                                     | none yet                                             | M12.2     | Fixed |
| F-20 | Medium   | The list of classes covered the "Did you mean" buttons when nothing fits                                                             | `pages/parts/ClassPicker.tsx`                        | M10.1     | Fixed |
| F-21 | Critical | On SharePoint only the first page of every list is read: most suppliers and later most parts would be missing, without any message   | `repositories/sharepoint/list-client.ts` `read`      | M11.3     | Fixed |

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

Only read, nothing changed. Each fix needs your OK and a run in C48. The full list comes with M12.7.

| No.  | Risk                                                                                                                                                                                                         | Proposed fix                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| S-01 | SAP saves the material, but its number cannot be read (another message, or the connection drops in that second). The part counts as "not created" and is made **again**, unless the duplicate check finds it | Say "saved, number unknown" as its own result. The app then keeps the part waiting and asks for the number |
| S-02 | The results file is written only **after** a part is finished. If the PC stops between "material created" and the end of the part, the number is only in SAP                                                 | Write the results file once more right after the material is created                                       |
