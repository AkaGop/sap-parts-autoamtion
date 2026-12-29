# Admin guide

For the people who set up and look after SAP Parts Automation. Users: see [HOW_TO_USE.md](HOW_TO_USE.md).
Why things are the way they are: [APP_DECISIONS.md](APP_DECISIONS.md).

## 1. Where the data lives

| Mode                  | Where                                                                                                                             | When                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Local (test data)** | IndexedDB of the browser. It starts empty (no test data).                                                                         | now: development, demo, user test           |
| **SharePoint**        | SharePoint lists `SAP_*` (see [SAP_LIST_BLUEPRINT.md](../sharepoint/SAP_LIST_BLUEPRINT.md)), files in the list `SAP_Files` or the library `SAP_Documents` | after go-live, see [GO_LIVE.md](GO_LIVE.md) |

In local mode every browser has its own data. Move data between browsers or PCs with a backup (section 6).

## 2. First setup

On SharePoint, first follow [GO_LIVE.md](GO_LIVE.md) (lists, connect, publish, **Load start data**). Then:

1. Settings -> **Users**: add every person with their e-mail address and give them one or more roles.
2. Settings -> **SAP profile**: check plant, storage location, MRP values and the other default values the text file for SAP carries.
3. **Reference data**: import the current Excel files (section 4).
4. Settings -> **General**: check the settings (section 5). There is no approval step.
5. Settings -> **Reference data** -> **Machine manufacturers**: click **Add the names used until now** once.

## 3. Roles and rights

| Role      | Can                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| Requester | upload quotes, create and edit parts, submit                                                                              |
| Manager   | send back, cancel; decide about risk parts; read the audit log                                                            |
| Key user  | everything a requester and a manager can, plus text file, results and SAP numbers, check against SAP, master list, reference data |
| Admin     | everything, including settings, roles and users                                                                           |

Settings -> **Roles** changes the rights of a role or adds a new role. A user with several roles has the rights of all of them.
Rights added later are not in roles saved before: Admin has them at once, for the others tick them once. New since 2026-12-29: **Decide about
risk parts** (dashboard, Risks).
Settings -> **Users**: deactivate people who leave instead of deleting them - their name stays on the records they touched.

## 4. Reference data

| Tab                                | Import from (Excel file)                                 |
| ---------------------------------- | -------------------------------------------------------- |
| Classes                            | `Material_Code.xlsx` (Keyword, Language, Ty., Class)     |
| Tool lines (Use for)               | `Tool_lines.xlsx`                                        |
| Material groups                    | `SP_input_template.xlsx`, sheet Material groups          |
| CharMap (SAP characteristics)      | `SP_input_template.xlsx`, sheet CharMap                  |
| Suppliers                          | `Supplier_Master_List.xlsx`, sheet Supplier_Master_Clean |
| Supplier aliases (names in quotes) | `Suppliers.xlsx`, sheet Suppliers                        |
| Glossary EN-DE                     | `Glossary_EN_DE.xlsx`, sheets Glossary and Learned       |
| Exchange rates                     | `exchange_rates.txt`                                     |

Import always shows a preview (new / changed / unchanged / problems) before anything is saved.
**Export** writes the same layout back.
Rows that parts use are deactivated instead of deleted. German texts confirmed in SAP are learned into the glossary automatically.

## 5. Settings

Settings -> **General** has these choices (decisions 123 and 130):

| Setting                               | What it controls                                                   |
| ------------------------------------- | ------------------------------------------------------------------ |
| After the PDF                         | fill the missing values in the app or in an Excel                  |
| SAP robot                             | the button Start SAP robot in SAP Monitor (`docs/SAP_ROBOT.md`)    |
| Supplier must be in the supplier list | on: an unknown supplier number is an error; off: a warning         |
| Allowed SAP systems                   | the systems a text file can be made for; none ticked = C48 and P50 |
| SAP systems for the master list       | created parts of these systems get a row in the master list        |
| Long delivery                         | from how many days on a part without a minimum stock is a risk     |

Fixed in the app: MOQ and "Use for" are required, "Use for" has at most 30 characters, material groups are 3601-3608,
duplicates are a warning (same part number, or the same first two words), translations are suggested, SAP gets the
description in English and German, and the reorder point in SAP is the MOQ.

Every change is in the audit log with old and new value.

## Files in SharePoint (library `SAP_Documents`)

Settings -> Data -> **Files in SharePoint** (only when the library is connected, [GO_LIVE.md](GO_LIVE.md) step 2).

- **Use the library** tries a test file, then new quote files and attachments go to the library.
- **Move ... file(s)** moves the older ones. Leave the page open. If it stops, press it again.
- People may open the files there, but should not change, rename or delete them: the app shows a changed file as missing. The version
  history or the recycle bin of the site brings the original back, and the app finds it again.
- **Save new files in the list again** is the way back. What is in the library stays there and stays readable.
- Text files for SAP stay in the list `SAP_Files`.

## 6. Backup and restore

Settings -> **Data**:

- **Download backup** writes one JSON file with all lists (parts, quotes and their files, reference data, settings, users, audit log).
- **Replace all data with this backup** checks the file first and lists every problem; a good file replaces **all** data (in local mode the browser, with SharePoint the lists). Download a backup before you restore. On SharePoint a restore writes every row and takes a few minutes.
- **Load start data** (SharePoint only): reference data, roles and SAP profile from the reference Excel files. Only lists that are still empty are filled, so it can be started again when it stopped. On a new site you become the first admin.

Make a backup before big imports and before every update of the app.

## 7. Audit log

Settings -> **Audit log** shows every create, change, status change, import, export and restore: who, when, what (old -> new).
Filter by person, list, action, date and text.

## 8. Creating the parts in SAP

1. The app writes a text file (`SAP_request_....txt`) with the parts of one SAP system.
2. `create_in_sap.vbs` on the user's PC types them into SAP and writes `SAP_results_....txt`.
3. Drop the results file on SAP Monitor: created parts get their number, are locked and go to the master list.

How to run the script and what it checks: [SAP_SCRIPT.md](SAP_SCRIPT.md).

Once a month: SAP Monitor -> **Check against SAP**. Drop the MB52 list of P50; the app shows what does not match and changes
nothing. The steps are in Help. Roles made before this was built need the right **Check the parts against a list from SAP**
(Settings -> Roles); Admin has it.

To practise without SharePoint and SAP there is a training app: [GO_LIVE.md](GO_LIVE.md), The training app.

## 9. Quality checks built into the app

- Every page is checked for accessibility (axe) in all four themes; keyboard use is tested.
- With 3,000 parts and 2,000 master list rows every main page opens in under 3 s (tested).
- If the data source does not answer, pages say so and offer **Try again**.

## 10. Trouble

| Message                                                 | What to do                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The data could not be loaded                            | network / SharePoint did not answer. Try again; check the connection; check the user still has access to the SharePoint site. |
| These SharePoint lists are not connected to the app yet | a list is missing in the app: [GO_LIVE.md](GO_LIVE.md) step 3, then publish again.                                            |
| A quote or attachment shows no file                     | deleted or changed in the library `SAP_Documents` (recycle bin of the site), or a save stopped half way - upload it again. |
| Someone else saved in the meantime                      | two people edited the same record. The newest values are loaded - check and save again.                                       |
| ... cannot be restored                                  | the backup file is not complete or not from this app - the list says what is wrong.                                           |
| Used by n part(s) - deactivate it instead               | a reference row is still used; deactivate it.                                                                                 |
