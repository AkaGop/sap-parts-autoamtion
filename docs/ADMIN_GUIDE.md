# Admin guide

For the people who set up and look after SAP Parts Automation. Users: see [HOW_TO_USE.md](HOW_TO_USE.md).
Why things are the way they are: [APP_DECISIONS.md](APP_DECISIONS.md).

## 1. Where the data lives

| Mode                  | Where                                                                                                                             | When                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Local (test data)** | IndexedDB of the browser. It starts empty (no test data).                                                                         | now: development, demo, user test           |
| **SharePoint**        | SharePoint lists `SAP_*` (see [SAP_LIST_BLUEPRINT.md](../sharepoint/SAP_LIST_BLUEPRINT.md)), file content in the list `SAP_Files` | after go-live, see [GO_LIVE.md](GO_LIVE.md) |

In local mode every browser has its own data. Move data between browsers or PCs with a backup (section 6).

## 2. First setup

On SharePoint, first follow [GO_LIVE.md](GO_LIVE.md) (lists, connect, publish, **Load start data**). Then:

1. Settings -> **Users**: add every person with their e-mail address and give them one or more roles.
2. Settings -> **SAP profile**: check plant, storage location, MRP values and the other default values the text file for SAP carries.
3. **Reference data**: import the current Excel files (section 4).
4. Settings -> **Workflow**: check the minimum length of a cancel reason. There is no approval step.
5. Settings -> **Master list**: the SAP systems that go to the master list (default P50).

## 3. Roles and rights

| Role      | Can                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| Requester | upload quotes, create and edit parts, submit                                                                              |
| Manager   | send back, cancel; read the audit log                                                                                     |
| Key user  | everything a requester and a manager can, plus bulk edit, SAP export / results / SAP numbers, master list, reference data |
| Admin     | everything, including settings, roles and users                                                                           |

Settings -> **Roles** changes the rights of a role or adds a new role. A user with several roles has the rights of all of them.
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

| Group             | What it controls                                                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow          | minimum length of a cancel reason                                                                                                                                         |
| Checks            | duplicate part number / description: stop, warn or off; similar words; Use for required and max. length; supplier must be in the supplier master; allowed material groups |
| Texts             | German suggestion on / off; purchase order texts; extra languages; MOQ use                                                                                                |
| Master list       | SAP systems for the master list; "Use for" name -> machine manufacturer                                                                                                   |
| Text file for SAP | allowed SAP systems                                                                                                                                                       |

Every change is in the audit log with old and new value.

## 6. Backup and restore

Settings -> **Data**:

- **Download backup** writes one JSON file with all lists (parts, quotes and their files, reference data, settings, users, audit log).
- **Replace all data with this backup** checks the file first and lists every problem; a good file replaces **all** data (in local mode the browser, with SharePoint the lists). Download a backup before you restore. On SharePoint a restore writes every row and takes a few minutes.
- **Load start data** (SharePoint only, empty site): reference data, roles and SAP profile from the reference Excel files; you become the first admin.

Make a backup before big imports and before every update of the app.

## 7. Audit log

Settings -> **Audit log** shows every create, change, status change, import, export and restore: who, when, what (old -> new).
Filter by person, list, action, date and text.

## 8. Creating the parts in SAP

1. The app writes a text file (`SAP_request_....txt`) with the parts of one SAP system.
2. `create_in_sap.vbs` on the user's PC types them into SAP and writes `SAP_results_....txt`.
3. Drop the results file on SAP Monitor: created parts get their number, are locked and go to the master list.

How to run the script and what it checks: [SAP_SCRIPT.md](SAP_SCRIPT.md).

## 9. Quality checks built into the app

- Every page is checked for accessibility (axe) in all four themes; keyboard use is tested.
- With 3,000 parts and 2,000 master list rows every main page opens in under 3 s (tested).
- If the data source does not answer, pages say so and offer **Try again**.

## 10. Trouble

| Message                                                 | What to do                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The data could not be loaded                            | network / SharePoint did not answer. Try again; check the connection; check the user still has access to the SharePoint site. |
| These SharePoint lists are not connected to the app yet | a list is missing in the app: [GO_LIVE.md](GO_LIVE.md) step 3, then publish again.                                            |
| A quote or attachment shows no file                     | its content in `SAP_Files` is incomplete (a save stopped half way) - upload the file again.                                   |
| Someone else saved in the meantime                      | two people edited the same record. The newest values are loaded - check and save again.                                       |
| ... cannot be restored                                  | the backup file is not complete or not from this app - the list says what is wrong.                                           |
| Used by n part(s) - deactivate it instead               | a reference row is still used; deactivate it.                                                                                 |
