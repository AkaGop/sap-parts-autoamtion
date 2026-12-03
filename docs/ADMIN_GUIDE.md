# Admin guide

For the people who set up and look after SAP Parts Automation. Users: see [HOW_TO_USE.md](HOW_TO_USE.md).
Why things are the way they are: [APP_DECISIONS.md](APP_DECISIONS.md).

## 1. Where the data lives

| Mode | Where | When |
|---|---|---|
| **Local (test data)** | IndexedDB of the browser. The menu shows "Test data (this browser)". | now: development, demo, user test |
| **SharePoint** | SharePoint lists `SAP_*` (see [SAP_LIST_BLUEPRINT.md](../sharepoint/SAP_LIST_BLUEPRINT.md)), file content in the list `SAP_Files` | after go-live, see [GO_LIVE.md](GO_LIVE.md) |

In local mode every browser has its own data. Move data between browsers or PCs with a backup (section 6).

## 2. First setup

On SharePoint, first follow [GO_LIVE.md](GO_LIVE.md) (lists, connect, publish, **Load start data**). Then:

1. Settings -> **Users**: add every person with their e-mail address and give them one or more roles.
2. Settings -> **SAP profile**: check plant, storage location, MRP values and the other defaults the hand-over file carries
   (they are the Defaults sheet of `SP_input_template.xlsx`, so the app and the Python tool use the same values).
3. **Reference data**: import the current Excel files the Python tool uses (section 4).
4. Settings -> **Workflow**: switch the approval step on if a manager has to approve parts before SAP.
5. Settings -> **Master list**: the SAP systems that go to the master list (default P50).

## 3. Roles and rights

| Role | Can |
|---|---|
| Requester | upload quotes, create and edit parts, submit |
| Manager | approve, send back, cancel; read the audit log |
| Key user | everything a requester and a manager can, plus bulk edit, SAP export / results / SAP numbers, master list, reference data |
| Admin | everything, including settings, roles and users |

Settings -> **Roles** changes the rights of a role or adds a new role. A user with several roles has the rights of all of them.
Settings -> **Users**: deactivate people who leave instead of deleting them - their name stays on the records they touched.

## 4. Reference data

| Tab | Import from (Python tool file) |
|---|---|
| Classes | `Material_Code.xlsx` (Keyword, Language, Ty., Class) |
| Tool lines (Use for) | `Tool_lines.xlsx` |
| Material groups | `SP_input_template.xlsx`, sheet Material groups |
| CharMap (SAP characteristics) | `SP_input_template.xlsx`, sheet CharMap |
| Suppliers | `Supplier_Master_List.xlsx`, sheet Supplier_Master_Clean |
| Supplier aliases (names in quotes) | `Suppliers.xlsx`, sheet Suppliers |
| Glossary EN-DE | `Glossary_EN_DE.xlsx`, sheets Glossary and Learned |
| Exchange rates | `exchange_rates.txt` |

Import always shows a preview (new / changed / unchanged / problems) before anything is saved.
**Export** writes the same layout back, so the Python tool can keep using the file.
Rows that parts use are deactivated instead of deleted. German texts confirmed in SAP are learned into the glossary automatically.

## 5. Settings

| Group | What it controls |
|---|---|
| Workflow | approval step on / off; minimum length of a cancel reason |
| Checks | duplicate part number / description: stop, warn or off; similar words; Use for required and max. length; supplier must be in the supplier master; allowed material groups |
| Texts | German suggestion on / off; purchase order texts; extra languages; MOQ use |
| Master list | SAP systems for the master list; "Use for" name -> machine manufacturer |
| Export for SAP | file name pattern; allowed SAP systems |

Every change is in the audit log with old and new value.

## 6. Backup and restore

Settings -> **Data**:

- **Download backup** writes one JSON file with all lists (parts, quotes and their files, reference data, settings, users, audit log).
- **Replace all data with this backup** checks the file first and lists every problem; a good file replaces **all** data (in local mode the browser, with SharePoint the lists). Download a backup before you restore. On SharePoint a restore writes every row and takes a few minutes.
- **Load start data** (SharePoint only, empty site): reference data, roles and SAP profile from the Python tool's Excel files; you become the first admin.

Make a backup before big imports and before every update of the app.

## 7. Audit log

Settings -> **Audit log** shows every create, change, status change, import, export and restore: who, when, what (old -> new).
Filter by person, list, action, date and text.

## 8. The SAP Spare Part Creator (Python tool)

The app makes the hand-over file; the Python tool still does the SAP GUI work:

1. Export for SAP in the app -> `SP_input_<...>.xlsx` (layout of `SP_input_template.xlsx`, all reference sheets filled).
2. The tool checks and creates the parts in SAP and writes SAP numbers and messages into the same file.
3. Import SAP results in the app: created parts get their number, are locked and go to the master list.

Keep the Python tool's reference files and the app's reference data the same (import / export in section 4).

## 9. Quality checks built into the app

- Every page is checked for accessibility (axe) in all four themes; keyboard use is tested.
- With 3,000 parts and 2,000 master list rows every main page opens in under 3 s (tested).
- If the data source does not answer, pages say so and offer **Try again**.

## 10. Trouble

| Message | What to do |
|---|---|
| The data could not be loaded | network / SharePoint did not answer. Try again; check the connection; check the user still has access to the SharePoint site. |
| These SharePoint lists are not connected to the app yet | a list is missing in the app: [GO_LIVE.md](GO_LIVE.md) step 3, then publish again. |
| A quote or attachment shows no file | its content in `SAP_Files` is incomplete (a save stopped half way) - upload the file again. |
| Someone else saved in the meantime | two people edited the same record. The newest values are loaded - check and save again. |
| ... cannot be restored | the backup file is not complete or not from this app - the list says what is wrong. |
| Used by n part(s) - deactivate it instead | a reference row is still used; deactivate it. |
