/**
 * Help topics (M6.3, decision 69). One source for the Help page in the app and docs/HOW_TO_USE.md
 * (`npm run docs`, a test keeps the file up to date). `page` = the route the topic is about: the "?" button in
 * the top bar opens the topic of the page you are on.
 */
export interface HelpTopic {
  id: string;
  title: string;
  /** route key of the page this topic explains (link "Open the page") */
  page?: string;
  summary: string;
  steps: string[];
  tips?: string[];
}

export const HELP_INTRO =
  "SAP Parts Automation takes supplier quotes to SAP spare parts in one way: drop the supplier PDF, fill the Excel " +
  "you get, drop it back, run the SAP script with the text file you get, drop the results file. " +
  "Then archive the quote.";

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "start",
    title: "Getting started",
    page: "parts",
    summary: "The one way from a supplier quote to an SAP number.",
    steps: [
      "Parts, step 1: drop the supplier PDF or the AT&S spare part list. Tick the lines you need, choose P50 (real) or C48 (test). The Excel to fill is saved on your PC.",
      "Fill the yellow cells in Excel and save the file.",
      "Parts, step 2: drop the filled Excel. Its preview opens on the same page. Click Save and get text file: the parts are saved and the text file for the SAP script is saved on your PC.",
      "Drag the text file onto the SAP script (create_in_sap.vbs). It creates the parts in SAP and writes a results file next to the text file.",
      "SAP Monitor: drop the results file. You see what was created, what failed and why.",
      "When all parts of a quote are in SAP the quote is Done: click Archive.",
    ],
    tips: [
      "The list below the three steps on Parts has one line per quote: where it stands and what to do next.",
      "To start with an empty app after testing: Settings > Data > Start fresh (admin). It saves a backup first. Classes, suppliers, settings and users stay. Possible only until the first part goes to P50.",
      "Parts left without a quote (from older deletes) are not counted on the Parts page. Settings > Data > Clean up deletes them; parts created in SAP stay.",
    ],
  },
  {
    id: "quotes",
    title: "Quotes: look at a quote, archive it",
    page: "quotes",
    summary: "All supplier quotes, in work and archived.",
    steps: [
      "In work shows the quotes you are working on, Archived the finished ones. The search also finds part numbers and descriptions inside the quotes.",
      "Open a quote to see its parts next to the PDF. The Result column says OK, Note, Check (numbers do not add up), Error or In SAP. Click a part to see it highlighted in the PDF.",
      "Need more parts of the quote? Tick them and click Save Excel to fill. Parts already taken into an Excel show where they stand; click one to open it.",
      "Archive puts the quote away with its PDF, lines and parts. If parts are still open, the app says so first. Bring back returns it to In work.",
      "Delete removes a quote you do not need: its PDF, its lines and every part made from it that is not created in SAP, also parts waiting in an SAP run. If parts are created in SAP, they stay and the quote stays archived with its PDF. It cannot be undone.",
    ],
    tips: [
      "The same PDF dropped again opens the quote you have already; an archived one can be brought back.",
      "Known layouts: SCHMID, Stepan, Hirata and the AT&S spare part list. Other suppliers come in as UNKNOWN - check them by hand.",
      "Prices are shown in EUR. Exchange rates (e.g. JPY) are in Settings -> Reference data -> Exchange rates.",
      "Price lists without a quantity (Hirata) show their minimum order quantity as Qty. A dash means the value was not read - check the PDF.",
    ],
  },
  {
    id: "parts",
    title: "Parts: the three steps",
    page: "parts",
    summary: "PDF in, fill what is missing, text file out.",
    steps: [
      "Step 1, Add supplier quote: drop the PDF or spare part list. The parts open below the steps, one at a time.",
      "Next part and Back go through the parts, or click a number: green is complete, orange still has something to fill, grey is not taken.",
      "Untick the parts you do not need and choose the SAP system: C48 (test) or P50 (real).",
      "Step 2, Fill the missing cells: only empty, wrong or suggested cells can be typed. Show all fields also opens what was read from the PDF.",
      "Class: click the suggested class, or click into the field: the list shows the classes that fit the description. Type a word to search all classes. The app learns from the parts created in SAP.",
      "Suggested: click OK when the German or English text is right, or correct it.",
      "Same for all, next to a filled field, puts its value into the other parts where the field is still empty.",
      "Check in the PDF: the reader was not sure about this line. Compare it with the PDF.",
      "Save and get text file saves the ticked parts. The complete ones go into the text file (SAP_request_..., one per SAP system). The others stay open: click Fill in on the line of the quote.",
      "Save keeps your work without a text file. Before you save, nothing is stored.",
      "Step 3, Run in SAP: drag the text file onto the SAP script, then open SAP Monitor.",
    ],
    tips: [
      "Lost the text file? Text file again is on the line of the quote.",
      "Use for: line abbreviations separated by ; (DSM; ECP), a group name, one name for several lines (HIRATA, TCM ...) or N/A on purpose.",
      "Descriptions are max. 40 characters - they cannot be changed in SAP later.",
    ],
  },
  {
    id: "parts-excel",
    title: "Fill in Excel instead",
    summary: "For filling outside the app: an admin chooses it in Settings > General, After the PDF.",
    steps: [
      "Step 1: drop the PDF, tick the lines and choose the SAP system. The Excel is named after supplier and quote number.",
      "The Excel has only the columns with something missing, plus the description and part number. Filled cells are grey and locked, empty ones are yellow. Still missing in column A says what is open.",
      "Class: the best guess is in the cell. Put Y in Class OK? when it is right, or pick another class from the list. Other possible classes are in the note of the cell.",
      "Put Y in German OK? when the suggested German text is right, or correct the text. English OK? is there only when the app translated the English text.",
      "Step 2, Return filled Excel: drop it. The preview shows the whole file: new values are green, missing ones are marked. Nothing is saved yet.",
      "If the app has another value than the Excel, both are shown and you choose.",
      "Save and get text file works as above. Excel again on the line of the quote gives the Excel with what is still open.",
    ],
  },
  {
    id: "workflow",
    title: "One part: fill or correct it in the app",
    page: "parts",
    summary: "When you do not want to use the Excel for a single part.",
    steps: [
      "Open the part from its quote, from the preview or from SAP Monitor.",
      "Empty required fields are amber, real mistakes are red; the message under the field says what is wrong.",
      "Save and get text file is in the bar at the bottom. If something is missing, the bar says how many fields - click it to go to the first.",
      "SAP did not create the part? Open it, click Change this part, correct it and click Save and get text file.",
      "Cancel part is in the More menu and needs a reason. A cancelled part can be reopened.",
    ],
    tips: [
      "A value typed wrong in the Excel is corrected here: once saved, its cell is locked in the next Excel.",
      "A part with the same supplier part number or a very similar description is shown as a warning.",
      "Created parts are locked. Remarks and attachments are at the bottom of the part.",
      "Every change is written to the audit log (Settings -> Audit log).",
    ],
  },
  {
    id: "sap-monitor",
    title: "SAP Monitor",
    page: "sap-monitor",
    summary: "The results of the SAP script: SAP numbers, NEW, UNV, time and what to check.",
    steps: [
      "Drop the results file (SAP_results_....txt, next to your text file) on the box. The SAP numbers are saved at once.",
      "Each text file is one run with its parts: description, part number, SAP number, NEW, UNV, time and status. Click a run to open or close it.",
      "Click a part for the details: what to check in SAP, what was searched before it was created, and the seconds per step.",
      "Created, please check: the part has an SAP number, but something is missing or looks wrong, for example empty class values or a German purchase order text in the place of the English one. Correct it in MM02.",
      "Failed: correct what SAP complains about, then click New text file on the run. To change a part, click Open the part, then Change this part.",
      "Waiting for SAP: run the script. Without it, click the part, then Values for SAP, Enter SAP number or Not created.",
      "SAP robot (when it is switched on in Settings): on the Parts page click Save and start SAP robot, or click Start SAP robot on the run here. Keep your PC on and unlocked. The run shows waiting, working, then done, and the results are saved by themselves. Failed: the run says why; correct it and start the robot again. No answer for a long time: Take the run back, then run the script by hand.",
      "Archive takes a run off the page. You find it under Archived and can bring it back. The parts do not change.",
      "When the last part of a quote is in SAP, the app says so and offers to archive the quote too.",
    ],
    tips: [
      "The SAP script is the second tile. Keep one copy on your desktop; download it again only when it asks you to.",
      "The script of 2026-12-15 and newer writes the log into the results file. With files from an older one, drop the results file and SAP_log_....txt together.",
      "NEW or UNV Already there: it was in SAP before and was not changed.",
      "Already in SAP: the script found the same part number or description and created nothing. The message has the SAP number.",
      "The script stopped? The run says at which part and why. Start it again with the same text file; it goes on with the parts not done.",
      "Try new kinds of parts in C48 first.",
    ],
  },
  {
    id: "sap-check",
    title: "Check against SAP",
    summary:
      "Once a month: are the parts here and in SAP the same? The app only shows it and changes nothing.",
    steps: [
      "In SAP P50 open MB52. Plant 0230, material groups 3601 to 3608. Untick No zero stock lines, or parts without stock are missing.",
      "Run it and export the list as an Excel file (.xlsx). Save the selection as a variant for the next time.",
      "In the app open SAP Monitor, Check against SAP, and drop the file.",
      "If the app asks which column is which, choose the material number and the description. It remembers them.",
      "Look at the four lists. Click a part to open it. Lists to Excel saves all of them, and the stock of your parts.",
    ],
    tips: [
      "Not created here, but in SAP: the results file of the script was probably never dropped.",
      "Only parts for P50 count; C48 is for tests.",
      "The dashboard says how many days ago the last check was.",
    ],
  },
  {
    id: "sap",
    title: "Values for SAP: create a part by hand",
    page: "sap",
    summary: "The way out when the SAP script cannot run.",
    steps: [
      "SAP Monitor: click the waiting part, then Values for SAP.",
      "The values are shown screen by screen in MM01 order, with a copy button per value and Copy all per screen.",
      "Type the number MM01 gave into SAP number at the bottom and click Save. The part is Created.",
    ],
    tips: ["Script files (.vbs) can be blocked by your company. Do not work around it - use this page."],
  },
  {
    id: "master-list",
    title: "Master spare part list",
    page: "master-list",
    summary: "One row per spare part: your old list and every part created in SAP.",
    steps: [
      "The list is filled in the background and used to find duplicates. It is not in the menu; the Open button of this topic opens it.",
      "A row is added automatically when a part of a master list system (P50) gets its SAP number.",
      "Load spare part list: choose your Excel list. You see what is new, changed or strange before you save. Load it again when it has new rows; nothing is deleted.",
      "Search the list; people fill Standard designation, storage conditions, comments and the transfer flag (Edit).",
      "Export to Excel writes the layout of Spare_Part_Master_List_HTB3.xlsx with a versioned name (..._v3.xlsx).",
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    page: "dashboard",
    summary: "For management: are we safe, and what is it worth. For the team: what to do.",
    steps: [
      "Choose Management or Team at the top. Management is for a look once a month, Team for every week. Every tab answers one question, and a figure is on one tab only. Click a tile, a bar or a column: its parts are shown at the end of the page.",
      "All tabs but Today count the same parts: your old spare part list and every part created in P50. First click Load spare part list and choose your Excel list. New parts are added by themselves.",
      "Year and Parts above the figures count for all these tabs. Choose With C48 tests to see your test parts too. Tables to Excel saves the tables of the tab.",
      "Management, Overview: four figures with a target. Good, Watch or Act says how far away it is. How many long-delivery parts are covered, the longest wait if a part breaks today, the money to close the open risks, and how much of the minimum stock money is in parts that arrive fast anyway. Next to them: the days since a missing part last stopped a machine. The first look of an Admin or Key user each month keeps the values, so you see what they were before.",
      "Management, Money: number of parts, total costs, the few parts that make 80 % of the costs, the value of the minimum stock, what you pay extra because of the MOQ, and part numbers with different prices.",
      "Management, Suppliers: the biggest and the slowest supplier, costs and parts per supplier, and the parts where a second supplier is possible because the manufacturer and its part number are known.",
      "Team, Today: what do I have to do now? Parts to fill, ready and waiting for SAP, parts that wait more than 5 days, quotes to check, and the fields the open parts still need. Tests in C48 count too.",
      "Team, Risks: parts with a long delivery and no minimum stock. Click a part and answer: does it stop a machine? What do we do: keep it in stock, order early, find a second supplier, repair, or accept the risk? Who, and until when? Tick Done when it is done. A part is closed when it stops no machine or its work is done; an accepted risk stays open for management.",
      "Team, Missing parts: click A part was missing each time a part was needed and was not there. Choose the part and the machine, write how many hours it stood (0 = it did not stop), why it was missing, and how you solved it. The tab shows the hours per machine, the most frequent reason, and the parts that were missing more than once. Click a case to change or delete it.",
      "Team, Speed and data quality: days from the quote to the SAP number and per step, how many parts SAP accepts at the first try, and the empty fields in your spare part data.",
    ],
    tips: [
      "What a long delivery is (30, 45, 60 or 90 days) is in Settings, General. 60 days is the start value.",
      "A minimum stock is a plan. What is really on the shelf is only known in SAP.",
      "To decide about risk parts you need the right Decide about risk parts (Settings, Roles). To record a missing part you need Create parts.",
    ],
  },
  {
    id: "reference",
    title: "Reference data",
    page: "reference",
    summary: "Classes, material groups, suppliers, glossary, lines, exchange rates.",
    steps: [
      "Open Settings -> Reference data and pick a list. Search, add, edit or deactivate rows (Key user / Admin). Old links to the Reference data page open this tab.",
      "Import: choose the Excel file of the list (e.g. Material_Code.xlsx, Supplier_Master_List.xlsx). The preview shows new, changed and unchanged rows before anything is saved.",
      "Export writes the table back to Excel in the same layout.",
    ],
    tips: ["Rows used by parts are deactivated instead of deleted."],
  },
  {
    id: "settings",
    title: "Settings (Admin)",
    page: "settings",
    summary: "General, SAP profile, reference data, roles, users, audit log, error log, data.",
    steps: [
      "SAP profile: the SAP defaults written into the text file (plant, storage location, MRP values ...).",
      "General: fill in the app or in Excel, SAP robot, supplier check, SAP systems allowed and those that go to the master list, and what a long delivery is on the dashboard.",
      "Reference data > Machine manufacturers: the manufacturer the master list writes for a Use for name.",
      "Roles and Users: who may do what. Audit log: every change, with filters.",
      "Data: download a backup (JSON) and restore it. Restore replaces all data. On a new SharePoint site: Load start data (reference data and roles; you become the first admin).",
      "Data > Files in SharePoint: keep quote files and attachments in the library SAP_Documents, and move the older ones there. Open in SharePoint then shows next to each file. Do not change or delete files there: the app shows a changed file as missing.",
    ],
    tips: ["See docs/ADMIN_GUIDE.md for the full admin guide."],
  },
  {
    id: "keyboard",
    title: "Keyboard and accessibility",
    summary: "Everything works without a mouse.",
    steps: [
      "Tab moves through the page; the first Tab shows Skip to content.",
      "Enter opens links and buttons, Space ticks boxes, arrow keys switch Weeks / Months.",
      "Dialogs: Escape closes, the focus goes back to the button you came from.",
      "The theme button in the top bar switches light, dark, copper and high contrast.",
    ],
  },
  {
    id: "training",
    title: "Practise in training",
    summary:
      "The app SAP Parts - Training works like the real one, with made-up data. Nothing goes to SharePoint or SAP.",
    steps: [
      "Open SAP Parts - Training. The yellow banner on every page says that you are in training. Click Load training data.",
      "Parts: find the quote Sample Pneumatics, TR-300 in the list. It is new: nothing was picked yet. Click Fill in.",
      "Choose C48 (test) as SAP system. Untick the last two parts: the seal kit is not needed now, and freight is no spare part. The numbers below the part take you there.",
      "Back on part 1: click OK for the German description, SAP supplier no. 465520, material group 3602, click the suggested class, use for DSM, country of origin DE. Click Same for all next to supplier no., material group, use for and country.",
      "Parts 2 and 3: only the German description and the class are left. Then click Save and get text file. In training the text file is shown, not saved on your PC. Look at it and close it.",
      "Open SAP Monitor. Your run is at the top, its parts wait for SAP. Click Simulate SAP results: the app plays SAP.",
      "Read the results: one part is created, one is created but asks you to check something, one was refused with a reason.",
      "Click New text file for the refused part, then Simulate SAP results again. Now it is created too.",
      "Open the Dashboard and look at the tabs: your parts are counted.",
      "Click Reset training in the banner to start again as often as you like.",
    ],
    tips: [
      "Different in the real app: the text file is saved on your PC, you drag it onto the SAP script, SAP takes minutes, and you drop the results file on SAP Monitor.",
      "Made-up SAP numbers start with 999. They are in no SAP system.",
      "Your training data is only in your own browser. You can drop your own PDF there; it stays on your PC.",
    ],
  },
  {
    id: "trouble",
    title: "When something goes wrong",
    summary: "Messages you may see and what to do.",
    steps: [
      "The data could not be loaded: the data source did not answer. Click Try again; if it keeps failing, tell your admin.",
      "Someone else saved in the meantime: the newest values are loaded - check them and save again.",
      "A check is red: the message under the field says what is missing or wrong.",
      "Data in this browser in the menu means local mode - data stays in this browser only.",
    ],
  },
];
