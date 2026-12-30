# SAP Parts Automation in Power Apps - go-live guide

Step by step, from an empty SharePoint site to people using the app.
Every step says **who** does it. "You" = the owner of the SharePoint site (open question 5: which site).
How the data is kept in the lists and why: [APP_DECISIONS.md](APP_DECISIONS.md), decisions 71 and 72.

---

## 0. Before you start

| What                                      | Who | How to check                                                    |
| ----------------------------------------- | --- | --------------------------------------------------------------- |
| Code apps switched on in the environment  | IT  | make.powerapps.com shows the app after `pac code push` (step 4) |
| Power Apps Premium licence for every user | IT  | portal.office.com > My account > Subscriptions                  |
| You own the SharePoint site               | you | Site > Settings > Site contents > + New > List is available     |
| On your PC: Node.js 20+, git, pac CLI     | you | `node -v`, `git --version`, `pac --version`                     |

What to send IT: [IT_REQUIREMENTS.md](IT_REQUIREMENTS.md).

---

## 1. Try it first in local mode (optional, ~10 min)

Without a `.env` file the app keeps its data in the browser.
Use it to show the app to the users and to check the reference data. Nothing of it goes to SharePoint.

---

## 2. Create the SharePoint lists (you, once, ~20 min)

Follow [sharepoint/CREATE_LISTS.md](../sharepoint/CREATE_LISTS.md) (one Power Automate flow).
It creates the 25 lists from `sharepoint/sap-lists.json`: one `SAP_*` list per kind of record, plus
`SAP_Files` (file content of quotes, attachments and hand-over files) and `SAP_Counters` (readable part ids).

Check: Site contents shows `SAP_Parts` ... `SAP_Files`, `SAP_Counters` (25 lists).
Every column is listed in [SAP_LIST_BLUEPRINT.md](../sharepoint/SAP_LIST_BLUEPRINT.md).

**Lists made before 2026-12-29?** New since then: `SAP_RiskDecisions` (dashboard, Risks) and `SAP_MissingParts`
(dashboard, Missing parts). New since 2026-12-23: `SAP_ErrorLog` (errors, for support) and `SAP_MachineNames` (machine manufacturers of the master list). The app also runs without them; the page says what is
missing.

1. Open the flow **SAP Create Lists**, paste the new `sharepoint/sap-lists.json` into **Compose**, save, run it once
   more. Lists that exist stay as they are; only the new ones are added.
2. Do step 3 (connect) again: the script asks only for the new lists. Commit what it changed (`power.config.json`, `.power`, `src/generated`).
3. Do step 4 (publish) again.

---

**Library for the files (once, ~5 min, can also be done later).** Quote PDFs and attachments can be real files in SharePoint.
Without the library they are kept in the list `SAP_Files`; everything works.

1. Site > **+ New** > **Document library**, name `SAP_Documents`. The folders (`Quotes`, `Attachments`) are made by the app.
2. Library > gear > **Library settings** > **Versioning settings**: **Create major versions**. Everybody who has Edit on the
   lists needs Edit here too (normally the library takes it over from the site).
3. After step 3 (connect), in `react-app`:
   `npm run pa -- app add data-source --connector shared_sharepointonline --as action`. Then publish (step 4).
4. Everybody reloads the app: a version opened before does not know files in the library.
5. In the app: Settings > Data > **Files in SharePoint** > **Use the library**. It tries a test file first. Then **Move ...
   file(s)** for what was saved before.

---

**Index for speed (once, ~3 min).** In each of the lists `SAP_Parts`, `SAP_QuoteLines` and `SAP_Quotes`: gear > **List
settings** > **Indexed columns** > **Create a new index** > primary column **Modified** > **Create**. Do it while the lists are
small; above 20,000 rows SharePoint may refuse. With it the app asks a large list only for what changed. Without it
everything works, but large lists open more slowly.

## 3. Connect the lists to the app (you, once, ~5 min)

In PowerShell:

```powershell
cd sap-parts-autoamtion
git pull
cd react-app
npm install
pac auth list                                   # the right environment marked with *? If not:
pac auth create --environment <environment-id>
pac code init --environment <environment-id>    # only the first time; creates power.config.json
..\sharepoint\connect-lists.ps1 -Site https://<tenant>.sharepoint.com/sites/<site>
```

After `pac code init`, open `power.config.json` and check `buildPath` is `./dist` (where `npm run build`
puts the app) and the display name is "SAP Parts Automation".
The script connects every list in `sharepoint/sap-lists.json` and must end with "All 25 lists connected." Lists that are connected already are
skipped; after a new column in a list start it with `-All`.

**With the `pa` CLI instead of `pac`** (it comes with `npm install`): `npm run pa -- auth login`,
`npm run pa -- app init ...`, then `..\sharepoint\connect-lists.ps1 -Site <url> -Tool pa` and
`npm run pa -- app push`. Use `npm run pa --`, not `npx pa`: without the project's package `npx` fetches an unrelated
package called "pa". Both tools write the same `power.config.json` and `.power` folder; pick one and stay with it.

---

## 4. Switch the app to SharePoint and publish (you; publish again every time the app changes)

1. Copy `react-app/.env.example` to `react-app/.env` and set:

   ```
   APP_DATA_BACKEND=sharepoint
   ```

2. Build and publish:

   ```powershell
   npm run publish
   ```

   It always builds for SharePoint and stops when something is not committed. (With `pac` instead:
   `npm run build:sharepoint`, then `pac code push`.)

3. Open make.powerapps.com > Apps > SAP Parts Automation > Play.
   The menu now shows "SharePoint lists" instead of "Test data (this browser)".

If the app says **"These SharePoint lists are not connected to the app yet: ..."**, run step 3 again for
the named lists, then step 4.

---

## 5. First start: fill the data (you, once)

1. Open the app. While the list `SAP_Users` is empty, **everyone counts as admin** ("First-time setup" in the user
   menu) - do the next step straight away.
2. Settings > **Data** > **Load start data**. It loads the reference data made from the reference
   Excel files (classes, tool lines, material groups, CharMap, 3,552 suppliers, supplier aliases, glossary,
   exchange rates), the four roles and the SAP profile. No parts, no test users. **You become the first
   admin**, which ends the first-time setup. Takes a few minutes; keep the app open. If it
   stops, press it again: it fills only the lists that are still empty.
   - Instead, you can **restore a backup** made in local mode (Settings > Data > Restore a backup) - for
     example after checking and correcting the reference data there. A restore replaces everything, users too; you stay
     admin also when the backup does not know you.
   - Newer Excel files than the ones in the start data: import them afterwards in Reference data
     (each import shows a preview first, see [ADMIN_GUIDE.md](ADMIN_GUIDE.md) section 4).
3. Settings > **Users**: add the other people with their Microsoft e-mail address and their roles.
4. Settings > **General** and **SAP profile**: check the values. Settings > **Reference data** > **Machine
   manufacturers**: click **Add the names used until now** once.
5. Test with a colleague: one part from a real quote through every role (open question 16), and two people
   editing the same part (the second is told "Someone else saved in the meantime" and sees the newest values).

---

## 6. Before go-live: start fresh (you, once)

While you test, let the app create parts only in C48. When testing is over:

1. Settings > Data > **Start fresh**. It saves a full backup on your PC, then you type `START FRESH`.
2. All test parts, quotes, SAP runs, their files, the change history and the error log are gone. Reference data,
   suppliers, settings, SAP profile, users and imported master list rows stay. The SharePoint lists themselves stay, you
   make nothing new.
3. Parts created in C48 stay in C48. That is fine, C48 is the test system.
4. Only now create the first part in P50. From then on Start fresh is not possible any more.

If it stops half way (network, closed browser): press Start fresh again, it finishes the job.

Also switch on **version history** for every `SAP_*` list (list > Settings > Versioning settings > Create a version each
time: Yes). It is the way back when a row was changed by hand.

---

## 7. Go live (you)

1. Settings > Data > **Download backup** (keep it; repeat before every app update).
2. Give users access:
   - SharePoint: add them to the site's **Members** group (Edit rights, not Owner).
   - Power Apps: Apps > SAP Parts Automation > Share > add them (or a group).
3. Send them the app link. Help is in the app (? button); the same text is [HOW_TO_USE.md](HOW_TO_USE.md).
4. Creating the parts in SAP: the app gives a text file, `create_in_sap.vbs` creates the parts, the results file goes to SAP Monitor (docs/SAP_SCRIPT.md).

---

## The training app (optional, you, once, ~15 min)

An app of its own, "SAP Parts - Training": people practise the whole way with made-up data. It uses no SharePoint list, no
SAP and no robot; everyone has their own data in their own browser.

Try it on your PC first: `npm run dev:training`, then open <http://127.0.0.1:5175>.

To give it to others:

1. Make a **second copy** of the repository in another folder. Never do this in the folder of the real app: its
   `power.config.json` says which app is replaced when you publish.
2. In the second copy, in `react-app/`: delete `power.config.json`, run `npm install`, then `npm run pa -- app init` and
   name the app **SAP Parts - Training**. Connect no lists.
3. Commit the change in the second copy only (do not push it), then:

   ```powershell
   npm run publish:training
   ```

   It stops when the app in `power.config.json` has no "Training" in its name. The other way round, `npm run publish`
   refuses to publish to the training app.
4. Share the training app with the people who need it. Everyone clicks **Load training data** once.

Not tried yet with your Power Apps environment: tell me what step 2 shows if it is different.

## If something goes wrong

Step by step for the larger cases (half an SAP run, slow SharePoint, restore, older version): [RUNBOOKS.md](RUNBOOKS.md).

| Message                                                        | What to do                                                                                      |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `invalid_grant`, `AADSTS70043` in the command window | the sign-in is older than a day: `npm run pa -- auth login`, then the same command again |
| "These SharePoint lists are not connected to the app yet: ..." | Step 3 for the named lists, then step 4.                                                        |
| "The data could not be loaded" with Try again                  | SharePoint did not answer (network, throttling). Try again; check the person can open the site. |
| "Someone else saved in the meantime"                           | Two people edited the same record. The newest values are shown - check and save again.          |
| A quote or attachment shows no file                            | It was deleted or changed in the library `SAP_Documents` (look in the recycle bin of the site), or a save stopped half way. If it cannot be found, upload it again. |
| **SAP profile** is empty, or Load start data stopped           | Settings > Data > **Load start data** again: it fills the lists that are still empty.           |
| "SharePoint could not do this step"                             | Settings > **Error log** (admin) shows the technical detail, the page and the app version.      |
| Someone has no rights                                          | An admin adds them in Settings > Users with the e-mail they sign in with.                       |
| "Your Microsoft sign-in could not be read" with Try again      | Try again. Stays: close the app and open it from Power Apps, not from a saved page.             |
| No admin is left, nobody can open Settings                     | See "No admin left" below.                                                                      |

**Rows changed by hand** are found with Settings > Data > **Check now** (admin).

**Do not edit the `SAP_*` lists by hand** in SharePoint: the app keeps the whole record in the column
`data_json` and the other columns only mirror it for views and filters. Change data in the app.

### No admin left

The app never gives everybody all rights again on its own. The **site owner** does it:

1. SharePoint > list `SAP_Users` > Export > CSV (to have the names).
2. Delete all rows of `SAP_Users`. No other list.
3. Open the app straight away: you have all rights ("First-time setup").
4. Settings > Users: add yourself with the role **Admin** first, then the others from the CSV. Once the first user is
   saved, the setup is closed.

## Moving to Dataverse later

Same app, new storage: a Dataverse driver next to `src/repositories/sharepoint/`, `APP_DATA_BACKEND=dataverse`,
and the data moves with Download backup / Restore a backup.
