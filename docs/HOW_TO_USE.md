# How to use SAP Parts Automation

<!-- Generated from react-app/src/i18n/help.en.ts by `npm run docs` - edit the topics there. -->

SAP Parts Automation takes supplier quotes to SAP spare parts in one way: drop the supplier PDF, fill the Excel you get, drop it back, run the SAP script with the text file you get, drop the results file. Then archive the quote.

The same text is in the app under **Help** (the ? button in the top bar opens the topic of the page you are on).
Admins: see also [ADMIN_GUIDE.md](ADMIN_GUIDE.md).

## Contents

- [Getting started](#start) - The one way from a supplier quote to an SAP number.
- [Quotes: look at a quote, archive it](#quotes) - All supplier quotes, in work and archived.
- [Parts: the three steps](#parts) - PDF in, fill what is missing, text file out.
- [Fill in Excel instead](#parts-excel) - For filling outside the app: an admin chooses it in Settings > General, After the PDF.
- [One part: fill or correct it in the app](#workflow) - When you do not want to use the Excel for a single part.
- [SAP Monitor](#sap-monitor) - The results of the SAP script: SAP numbers, NEW, UNV, time and what to check.
- [Check against SAP](#sap-check) - Once a month: are the parts here and in SAP the same? The app only shows it and changes nothing.
- [Values for SAP: create a part by hand](#sap) - The way out when the SAP script cannot run.
- [Master spare part list](#master-list) - One row per spare part: your old list and every part created in SAP.
- [Dashboard](#dashboard) - For management: are we safe, and what is it worth. For the team: what to do.
- [Reference data](#reference) - Classes, material groups, suppliers, glossary, lines, exchange rates.
- [Settings (Admin)](#settings) - General, SAP profile, reference data, roles, users, audit log, error log, data.
- [Keyboard and accessibility](#keyboard) - Everything works without a mouse.
- [Practise in training](#training) - The app SAP Parts - Training works like the real one, with made-up data. Nothing goes to SharePoint or SAP.
- [When something goes wrong](#trouble) - Messages you may see and what to do.

<a id="start"></a>

## Getting started

_The one way from a supplier quote to an SAP number._

1. Parts, step 1: drop the supplier PDF or the AT&S spare part list. Tick the lines you need, choose P50 (real) or C48 (test). The Excel to fill is saved on your PC.
2. Fill the yellow cells in Excel and save the file.
3. Parts, step 2: drop the filled Excel. Its preview opens on the same page. Click Save and get text file: the parts are saved and the text file for the SAP script is saved on your PC.
4. Drag the text file onto the SAP script (create_in_sap.vbs). It creates the parts in SAP and writes a results file next to the text file.
5. SAP Monitor: drop the results file. You see what was created, what failed and why.
6. When all parts of a quote are in SAP the quote is Done: click Archive.

**Good to know**

- The list below the three steps on Parts has one line per quote: where it stands and what to do next.
- To start with an empty app after testing: Settings > Data > Start fresh (admin). It saves a backup first. Classes, suppliers, settings and users stay. Possible only until the first part goes to P50.
- Parts left without a quote (from older deletes) are not counted on the Parts page. Settings > Data > Clean up deletes them; parts created in SAP stay.

<a id="quotes"></a>

## Quotes: look at a quote, archive it

_All supplier quotes, in work and archived._

1. In work shows the quotes you are working on, Archived the finished ones. The search also finds part numbers and descriptions inside the quotes.
2. Open a quote to see its parts next to the PDF. The Result column says OK, Note, Check (numbers do not add up), Error or In SAP. Click a part to see it highlighted in the PDF.
3. Need more parts of the quote? Tick them and click Save Excel to fill. Parts already taken into an Excel show where they stand; click one to open it.
4. Archive puts the quote away with its PDF, lines and parts. If parts are still open, the app says so first. Bring back returns it to In work.
5. Delete removes a quote you do not need: its PDF, its lines and every part made from it that is not created in SAP, also parts waiting in an SAP run. If parts are created in SAP, they stay and the quote stays archived with its PDF. It cannot be undone.

**Good to know**

- The same PDF dropped again opens the quote you have already; an archived one can be brought back.
- Known layouts: SCHMID, Stepan, Hirata and the AT&S spare part list. Other suppliers come in as UNKNOWN - check them by hand.
- Prices are shown in EUR. Exchange rates (e.g. JPY) are in Settings -> Reference data -> Exchange rates.
- Price lists without a quantity (Hirata) show their minimum order quantity as Qty. A dash means the value was not read - check the PDF.

<a id="parts"></a>

## Parts: the three steps

_PDF in, fill what is missing, text file out._

1. Step 1, Add supplier quote: drop the PDF or spare part list. The parts open below the steps, one at a time.
2. Next part and Back go through the parts, or click a number: green is complete, orange still has something to fill, grey is not taken.
3. Untick the parts you do not need and choose the SAP system: C48 (test) or P50 (real).
4. Step 2, Fill the missing cells: only empty, wrong or suggested cells can be typed. Show all fields also opens what was read from the PDF.
5. Class: click the suggested class, or click into the field: the list shows the classes that fit the description. Type a word to search all classes. The app learns from the parts created in SAP.
6. Suggested: click OK when the German or English text is right, or correct it.
7. Same for all, next to a filled field, puts its value into the other parts where the field is still empty.
8. Check in the PDF: the reader was not sure about this line. Compare it with the PDF.
9. Save and get text file saves the ticked parts. The complete ones go into the text file (SAP_request_..., one per SAP system). The others stay open: click Fill in on the line of the quote.
10. Save keeps your work without a text file. Before you save, nothing is stored.
11. Step 3, Run in SAP: drag the text file onto the SAP script, then open SAP Monitor.

**Good to know**

- Lost the text file? Text file again is on the line of the quote.
- Use for: line abbreviations separated by ; (DSM; ECP), a group name, one name for several lines (HIRATA, TCM ...) or N/A on purpose.
- Descriptions are max. 40 characters - they cannot be changed in SAP later.

<a id="parts-excel"></a>

## Fill in Excel instead

_For filling outside the app: an admin chooses it in Settings > General, After the PDF._

1. Step 1: drop the PDF, tick the lines and choose the SAP system. The Excel is named after supplier and quote number.
2. The Excel has only the columns with something missing, plus the description and part number. Filled cells are grey and locked, empty ones are yellow. Still missing in column A says what is open.
3. Class: the best guess is in the cell. Put Y in Class OK? when it is right, or pick another class from the list. Other possible classes are in the note of the cell.
4. Put Y in German OK? when the suggested German text is right, or correct the text. English OK? is there only when the app translated the English text.
5. Step 2, Return filled Excel: drop it. The preview shows the whole file: new values are green, missing ones are marked. Nothing is saved yet.
6. If the app has another value than the Excel, both are shown and you choose.
7. Save and get text file works as above. Excel again on the line of the quote gives the Excel with what is still open.

<a id="workflow"></a>

## One part: fill or correct it in the app

_When you do not want to use the Excel for a single part._

1. Open the part from its quote, from the preview or from SAP Monitor.
2. Empty required fields are amber, real mistakes are red; the message under the field says what is wrong.
3. Save and get text file is in the bar at the bottom. If something is missing, the bar says how many fields - click it to go to the first.
4. SAP did not create the part? Open it, click Change this part, correct it and click Save and get text file.
5. Cancel part is in the More menu and needs a reason. A cancelled part can be reopened.

**Good to know**

- A value typed wrong in the Excel is corrected here: once saved, its cell is locked in the next Excel.
- A part with the same supplier part number or a very similar description is shown as a warning.
- Created parts are locked. Remarks and attachments are at the bottom of the part.
- Every change is written to the audit log (Settings -> Audit log).

<a id="sap-monitor"></a>

## SAP Monitor

_The results of the SAP script: SAP numbers, NEW, UNV, time and what to check._

1. Drop the results file (SAP_results_....txt, next to your text file) on the box. The SAP numbers are saved at once.
2. Each text file is one run with its parts: description, part number, SAP number, NEW, UNV, time and status. Click a run to open or close it.
3. Click a part for the details: what to check in SAP, what was searched before it was created, and the seconds per step.
4. Created, please check: the part has an SAP number, but something is missing or looks wrong, for example empty class values or a German purchase order text in the place of the English one. Correct it in MM02.
5. Failed: correct what SAP complains about, then click New text file on the run. To change a part, click Open the part, then Change this part.
6. Waiting for SAP: run the script. Without it, click the part, then Values for SAP, Enter SAP number or Not created.
7. SAP robot (when it is switched on in Settings): on the Parts page click Save and start SAP robot, or click Start SAP robot on the run here. Keep your PC on and unlocked. The run shows waiting, working, then done, and the results are saved by themselves. Failed: the run says why; correct it and start the robot again. No answer for a long time: Take the run back, then run the script by hand.
8. Archive takes a run off the page. You find it under Archived and can bring it back. The parts do not change.
9. When the last part of a quote is in SAP, the app says so and offers to archive the quote too.

**Good to know**

- The SAP script is the second tile. Keep one copy on your desktop; download it again only when it asks you to.
- The script of 2026-12-15 and newer writes the log into the results file. With files from an older one, drop the results file and SAP_log_....txt together.
- NEW or UNV Already there: it was in SAP before and was not changed.
- Already in SAP: the script found the same part number or description and created nothing. The message has the SAP number.
- The script stopped? The run says at which part and why. Start it again with the same text file; it goes on with the parts not done.
- Try new kinds of parts in C48 first.

<a id="sap-check"></a>

## Check against SAP

_Once a month: are the parts here and in SAP the same? The app only shows it and changes nothing._

1. In SAP P50 open MB52. Plant 0230, material groups 3601 to 3608. Untick No zero stock lines, or parts without stock are missing.
2. Run it and export the list as an Excel file (.xlsx). Save the selection as a variant for the next time.
3. In the app open SAP Monitor, Check against SAP, and drop the file.
4. If the app asks which column is which, choose the material number and the description. It remembers them.
5. Look at the four lists. Click a part to open it. Lists to Excel saves all of them, and the stock of your parts.

**Good to know**

- Not created here, but in SAP: the results file of the script was probably never dropped.
- Only parts for P50 count; C48 is for tests.
- The dashboard says how many days ago the last check was.

<a id="sap"></a>

## Values for SAP: create a part by hand

_The way out when the SAP script cannot run._

1. SAP Monitor: click the waiting part, then Values for SAP.
2. The values are shown screen by screen in MM01 order, with a copy button per value and Copy all per screen.
3. Type the number MM01 gave into SAP number at the bottom and click Save. The part is Created.

**Good to know**

- Script files (.vbs) can be blocked by your company. Do not work around it - use this page.

<a id="master-list"></a>

## Master spare part list

_One row per spare part: your old list and every part created in SAP._

1. The list is filled in the background and used to find duplicates. It is not in the menu; the Open button of this topic opens it.
2. A row is added automatically when a part of a master list system (P50) gets its SAP number.
3. Load spare part list: choose your Excel list. You see what is new, changed or strange before you save. Load it again when it has new rows; nothing is deleted.
4. Search the list; people fill Standard designation, storage conditions, comments and the transfer flag (Edit).
5. Export to Excel writes the layout of Spare_Part_Master_List_HTB3.xlsx with a versioned name (..._v3.xlsx).

<a id="dashboard"></a>

## Dashboard

_For management: are we safe, and what is it worth. For the team: what to do._

1. Choose Management or Team at the top. Management is for a look once a month, Team for every week. Every tab answers one question, and a figure is on one tab only. Click a tile, a bar or a column: its parts are shown at the end of the page.
2. All tabs but Today count the same parts: your old spare part list and every part created in P50. First click Load spare part list and choose your Excel list. New parts are added by themselves.
3. Year and Parts above the figures count for all these tabs. Choose With C48 tests to see your test parts too. Tables to Excel saves the tables of the tab.
4. Management, Overview: four figures with a target. Good, Watch or Act says how far away it is. How many long-delivery parts are covered, the longest wait if a part breaks today, the money to close the open risks, and how much of the minimum stock money is in parts that arrive fast anyway. Next to them: the days since a missing part last stopped a machine. The first look of an Admin or Key user each month keeps the values, so you see what they were before.
5. Management, Money: number of parts, total costs, the few parts that make 80 % of the costs, the value of the minimum stock, what you pay extra because of the MOQ, and part numbers with different prices.
6. Management, Suppliers: the biggest and the slowest supplier, costs and parts per supplier, and the parts where a second supplier is possible because the manufacturer and its part number are known.
7. Team, Today: what do I have to do now? Parts to fill, ready and waiting for SAP, parts that wait more than 5 days, quotes to check, and the fields the open parts still need. Tests in C48 count too.
8. Team, Risks: parts with a long delivery and no minimum stock. Click a part and answer: does it stop a machine? What do we do: keep it in stock, order early, find a second supplier, repair, or accept the risk? Who, and until when? Tick Done when it is done. A part is closed when it stops no machine or its work is done; an accepted risk stays open for management.
9. Team, Missing parts: click A part was missing each time a part was needed and was not there. Choose the part and the machine, write how many hours it stood (0 = it did not stop), why it was missing, and how you solved it. The tab shows the hours per machine, the most frequent reason, and the parts that were missing more than once. Click a case to change or delete it.
10. Team, Speed and data quality: days from the quote to the SAP number and per step, how many parts SAP accepts at the first try, and the empty fields in your spare part data.

**Good to know**

- What a long delivery is (30, 45, 60 or 90 days) is in Settings, General. 60 days is the start value.
- A minimum stock is a plan. What is really on the shelf is only known in SAP.
- To decide about risk parts you need the right Decide about risk parts (Settings, Roles). To record a missing part you need Create parts.

<a id="reference"></a>

## Reference data

_Classes, material groups, suppliers, glossary, lines, exchange rates._

1. Open Settings -> Reference data and pick a list. Search, add, edit or deactivate rows (Key user / Admin). Old links to the Reference data page open this tab.
2. Import: choose the Excel file of the list (e.g. Material_Code.xlsx, Supplier_Master_List.xlsx). The preview shows new, changed and unchanged rows before anything is saved.
3. Export writes the table back to Excel in the same layout.

**Good to know**

- Rows used by parts are deactivated instead of deleted.

<a id="settings"></a>

## Settings (Admin)

_General, SAP profile, reference data, roles, users, audit log, error log, data._

1. SAP profile: the SAP defaults written into the text file (plant, storage location, MRP values ...).
2. General: fill in the app or in Excel, SAP robot, supplier check, SAP systems allowed and those that go to the master list, and what a long delivery is on the dashboard.
3. Reference data > Machine manufacturers: the manufacturer the master list writes for a Use for name.
4. Roles and Users: who may do what. Audit log: every change, with filters.
5. Data: download a backup (JSON) and restore it. Restore replaces all data. On a new SharePoint site: Load start data (reference data and roles; you become the first admin).
6. Data > Files in SharePoint: keep quote files and attachments in the library SAP_Documents, and move the older ones there. Open in SharePoint then shows next to each file. Do not change or delete files there: the app shows a changed file as missing.

**Good to know**

- See docs/ADMIN_GUIDE.md for the full admin guide.

<a id="keyboard"></a>

## Keyboard and accessibility

_Everything works without a mouse._

1. Tab moves through the page; the first Tab shows Skip to content.
2. Enter opens links and buttons, Space ticks boxes, arrow keys switch Weeks / Months.
3. Dialogs: Escape closes, the focus goes back to the button you came from.
4. The theme button in the top bar switches light, dark, copper and high contrast.

<a id="training"></a>

## Practise in training

_The app SAP Parts - Training works like the real one, with made-up data. Nothing goes to SharePoint or SAP._

1. Open SAP Parts - Training. The yellow banner on every page says that you are in training. Click Load training data.
2. Parts: find the quote Sample Pneumatics, TR-300 in the list. It is new: nothing was picked yet. Click Fill in.
3. Choose C48 (test) as SAP system. Untick the last two parts: the seal kit is not needed now, and freight is no spare part. The numbers below the part take you there.
4. Back on part 1: click OK for the German description, SAP supplier no. 465520, material group 3602, click the suggested class, use for DSM, country of origin DE. Click Same for all next to supplier no., material group, use for and country.
5. Parts 2 and 3: only the German description and the class are left. Then click Save and get text file. In training the text file is shown, not saved on your PC. Look at it and close it.
6. Open SAP Monitor. Your run is at the top, its parts wait for SAP. Click Simulate SAP results: the app plays SAP.
7. Read the results: one part is created, one is created but asks you to check something, one was refused with a reason.
8. Click New text file for the refused part, then Simulate SAP results again. Now it is created too.
9. Open the Dashboard and look at the tabs: your parts are counted.
10. Click Reset training in the banner to start again as often as you like.

**Good to know**

- Different in the real app: the text file is saved on your PC, you drag it onto the SAP script, SAP takes minutes, and you drop the results file on SAP Monitor.
- Made-up SAP numbers start with 999. They are in no SAP system.
- Your training data is only in your own browser. You can drop your own PDF there; it stays on your PC.

<a id="trouble"></a>

## When something goes wrong

_Messages you may see and what to do._

1. The data could not be loaded: the data source did not answer. Click Try again; if it keeps failing, tell your admin.
2. Someone else saved in the meantime: the newest values are loaded - check them and save again.
3. A check is red: the message under the field says what is missing or wrong.
4. Data in this browser in the menu means local mode - data stays in this browser only.
