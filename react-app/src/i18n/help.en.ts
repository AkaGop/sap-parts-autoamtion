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
  "SAP Parts Automation takes supplier quotes to SAP spare parts: upload the quote, turn its parts into app parts, " +
  "fill and check them, hand them over to SAP with the SAP Spare Part Creator, take the SAP numbers back. " +
  "Every created part lands in the master spare part list.";

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "start",
    title: "Getting started",
    page: "dashboard",
    summary: "The way of a spare part and who does what.",
    steps: [
      "Quotes: upload the supplier PDF or the AT&S spare part list. The app reads the parts and checks the numbers.",
      "Parts: tick the quote parts you need - each becomes a part in status To fill, already prefilled.",
      "Fill the red fields of the part (class, material group, German text, Use for ...) and Submit.",
      "With the approval step on, a manager approves (Ready for check -> Ready for SAP). Otherwise the part goes straight to Ready for SAP.",
      "SAP hand-over: Create in SAP makes the request file for the SAP script (create_in_sap.vbs). Drag it onto the script, then drop the results file it writes on the Waiting tab.",
      "Parts with an SAP number are Created and locked. P50 parts are added to the master list automatically.",
    ],
    tips: [
      "Roles: Requester (quotes, parts, submit), Manager (approve, send back, cancel), Key user (everything except settings), Admin (everything).",
      "The Dashboard shows what is open, what waits for SAP and how long the way from quote to SAP number takes.",
    ],
  },
  {
    id: "quotes",
    title: "Quotes: upload and review",
    page: "quotes",
    summary: "Read supplier quotes and turn their parts into app parts.",
    steps: [
      "Open Quotes and drop one or more PDF / Excel files on the box (or click it to choose files).",
      "The app reads the parts in the browser: part numbers, descriptions, quantities, prices in EUR, MOQ, delivery time. English descriptions are tidied (Bottom Frame, codes like RFID or M8 stay); German texts stay as written; the unit for pieces is PCS.",
      "Open a quote. The line above the table counts the parts, OK, to check and already created. The Result column says OK, Note, Check (numbers do not add up), Error or In SAP; the buttons All / OK / Check / ... show only those parts, and the search finds a part no. or description. Price lists without a quantity (Hirata) show their minimum order quantity as Qty. A dash means the value was not read - check the PDF. Click a part to see it highlighted in the PDF.",
      "Tick the parts you need and click Create parts (n). Parts already created show their part in Created as and cannot be ticked again. In the quotes list, Progress shows how many parts of each quote are created; Open / Done filter the list, and the search also finds part numbers and descriptions inside the quotes.",
    ],
    tips: [
      "Known layouts: SCHMID, Stepan, Hirata and the AT&S spare part list. Other suppliers come in as UNKNOWN - check them by hand.",
      "Exchange rates (e.g. JPY) are in Settings -> Reference data -> Exchange rates.",
    ],
  },
  {
    id: "parts",
    title: "Parts: fill and check",
    page: "parts",
    summary: "The part form, the checks and the suggestions.",
    steps: [
      "Open Parts. It opens on To fill. The tabs are To fill, With SAP (ready for and in hand-over), Created and All; Ready for check only while the approval step is on (never in the Excel workflow).",
      "Use the search, All parts / My parts and Filters (SAP system, material group, Show cancelled). Columns holds the column choice and your saved views.",
      "Click a row to see the part in the panel on the right; Edit (or the pencil) opens the form. Next step tells you what to do and opens the part at the first missing field.",
      "The form shows how many required fields are filled. Empty required fields are amber, real mistakes are red. The checks are the same as in the Python tool.",
      "Save and next saves and opens the next part to fill; the arrows next to Part 3 of 9 move through the list.",
      "Descriptions are max. 40 characters - they cannot be changed in SAP later.",
      "German text: the app suggests one from the glossary (yellow). Check it, change it or accept it.",
      "Use for: line abbreviations separated by ; (DSM; ECP), a group name, one name for several lines (HIRATA, TCM ...) or N/A on purpose.",
      "Class: pick it from the list - the meaning is shown next to it. Wrong classes are refused.",
    ],
    tips: [
      "Parts are named by their description; the internal ID is only shown small at the bottom of the preview.",
      "Duplicate warning: a part with the same supplier part number or a very similar description is shown before you save.",
      "Duplicate part (More menu) makes a new part to fill with the same data, without status and SAP results.",
      "Bulk edit (Key user): tick several parts in the list and set one field for all of them (submitted, created and cancelled parts are skipped).",
      "Remarks and attachments are at the bottom of the part.",
    ],
  },
  {
    id: "workflow",
    title: "Submit, approve, send back, cancel",
    page: "parts",
    summary: "The status of a part and who can change it.",
    steps: [
      "To fill -> Submit -> Ready for check (approval step on) or With SAP (approval step off). Submit sits in the bar at the bottom of the form; if fields are missing, the bar says how many - click it to go to the first.",
      "Submit selected: tick parts in To fill and submit them together. Complete parts go on; the others stay with the reason.",
      "To-fill Excel (Settings > Workflow, off at first): the file has only the columns that are still missing for its parts, plus Description EN and Supplier part no. to know the part. Filled cells are grey and locked, empty ones are yellow (dropdowns for class, material group, Use for, supplier). Put Y in German OK? when the German text is right. Empty fields take the Excel values; where the app already has another value you choose. Complete parts are submitted, the others are saved and stay in To fill - finish them in the app or in the file again.",
      "Excel workflow: the Parts page shows three steps. 1. Add supplier quote: drop a supplier PDF or spare part list and tick the lines (all are ticked) - the parts are made in To fill and To_fill_<Supplier>_<Quote no>_<date>.xlsx is saved on your PC. 2. Return filled Excel: drop it and check the preview - the parts are saved and the SAP file of the complete ones (SAP_request_<date>_<time>_<system>.txt, one per SAP system) is saved on your PC. 3. Run in SAP (there is no approval in between): drag the SAP file onto the SAP script; the results go to SAP Monitor. Lost the Excel? Download Excel again above the To fill list. Parts that are Ready for SAP without a file get one with Create SAP file in step 3. On a quote page the button is Save Excel to fill instead of Create parts. The list below is for reading (open a part to fill it in the app); the menu shows Dashboard, Quotes, Parts, SAP Monitor and Settings.",
      "Ready for check -> Approve -> Ready for SAP. The checks run again.",
      "Send back returns a part to To fill with a reason; the requester sees the reason on the part.",
      "Cancel part is in the More menu and needs a reason. A cancelled part can be reopened (All tab, Show cancelled).",
      "Sent to SAP and Created are set by the SAP hand-over, not by hand.",
    ],
    tips: ["Every change is written to the audit log (Settings -> Audit log)."],
  },
  {
    id: "sap-monitor",
    title: "SAP Monitor",
    page: "sap-monitor",
    summary: "Excel workflow: what the SAP script created, what failed and why.",
    steps: [
      "Drop the results file (SAP_results_....txt, next to your SAP file) on the box, check the preview and click Take n result(s).",
      "The four tiles count the parts: Waiting, Created, Already in SAP and Failed. Click a tile to see its parts. Every part counts once, with its last try.",
      "Why parts failed lists the SAP messages, the most frequent first. Click one to see its parts.",
      "Filter by SAP system or by one SAP file. SAP files at the bottom has one line per file with its figures and the average seconds per part; click the file name to download it again.",
      "Waiting parts without a results file: Enter SAP number or Not created on the row.",
      "Failed parts are Ready for SAP again: correct them, then Create SAP file on Parts, step 3.",
    ],
    tips: [
      "The SAP script is here too. Keep one copy on your desktop; download it again only when it asks you to.",
      "To check, under Created: the part has an SAP number, but a later step (NEW, UNV or PO text) failed - finish it in SAP by hand.",
      "SAP files from before December 2026 show no seconds, because the app did not keep them.",
    ],
  },
  {
    id: "sap",
    title: "SAP hand-over",
    page: "sap",
    summary: "From an approved part to an SAP number.",
    steps: [
      "Open SAP hand-over. One list in three tabs: To export (parts ready for SAP), Waiting for SAP number (sent to SAP) and Done (created in the last 30 days). Filter by SAP system with All / C48 / P50.",
      "Click a row to open its copy view: the values screen by screen in MM01 order, a copy button per value and Copy all per screen. Type the number MM01 gave into SAP number at the bottom and click Save.",
      "Create in SAP (needs the right Create in SAP): pick C48 (test) or P50 (real) and the parts, click Create. You get SAP_request_<date>_<time>_<system>.txt; the parts move to Waiting for SAP number.",
      "Drag that file onto create_in_sap.vbs (button SAP script, once). The script opens the SAP system with single sign-on, checks in MM03 that each part is not in SAP yet, creates it in MM01 with valuation types NEW and UNV and writes SAP_results_....txt next to the request file. Drop that file on the Waiting tab. When NEW or UNV was in SAP already, the script goes on and the part shows the SAP note NEW was already in SAP, not changed - check the price in MM03 then.",
      "Back in the app, open the Waiting tab and drop the SAP_results file on the box (or Choose file). Rows are matched to parts by Description EN and Mfr part number, so any results file works. The preview shows created, not created and already-in-SAP rows; click Take n result(s).",
      "No file? Use Enter SAP number or Not created (with a reason) on the row.",
    ],
    tips: [
      "Test new parts in C48 first. If the script stops, the results file and SAP_log_....txt next to it say where and why.",
      "Already in SAP: the script found the same Mfr part number or description in SAP and created nothing - the part is Ready for SAP again, with the SAP number it found.",
      "Parts that are not created are Ready for SAP again (To export) with the SAP message.",
      "If two waiting parts have the same description and part number, the row is not taken - enter those SAP numbers by hand.",
      "A part already created shows Already created - SAP <number> instead of the values.",
    ],
  },
  {
    id: "master-list",
    title: "Master spare part list",
    page: "master-list",
    summary: "One row per part created in SAP.",
    steps: [
      "A row is added automatically when a part of a master list system (P50) gets its SAP number.",
      "Search the list; people fill Standard designation, storage conditions, comments and the transfer flag (Edit).",
      "Export to Excel writes the layout of Spare_Part_Master_List_HTB3.xlsx with a versioned name (..._v3.xlsx).",
    ],
    tips: ["The Python tool can keep appending to the exported file."],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    page: "dashboard",
    summary: "What is open, what waits and how long it takes.",
    steps: [
      "Tiles: open parts (and how many still miss key fields), waiting for SAP, created this month, median days from quote to SAP number.",
      "New parts and created in SAP per week or month: switch Weeks / Months; Show table lists the numbers.",
      "Missing and waiting lists the open parts that wait longest, with the key fields still empty.",
      "Quotes with parts to check: quote parts with Check / Error that are not created yet.",
    ],
  },
  {
    id: "reference",
    title: "Reference data",
    page: "reference",
    summary: "Classes, material groups, suppliers, glossary, lines, exchange rates.",
    steps: [
      "Open Settings -> Reference data and pick a list. Search, add, edit or deactivate rows (Key user / Admin). Old links to the Reference data page open this tab.",
      "Import: choose the Excel file the Python tool uses (e.g. Material_Code.xlsx, Supplier_Master_List.xlsx). The preview shows new, changed and unchanged rows before anything is saved.",
      "Export writes the table back to Excel in the same layout.",
    ],
    tips: ["Rows used by parts are deactivated instead of deleted."],
  },
  {
    id: "settings",
    title: "Settings (Admin)",
    page: "settings",
    summary: "SAP profile, workflow, checks, texts, master list, export, roles, users, audit, backup.",
    steps: [
      "SAP profile: the SAP defaults written into the hand-over file (plant, storage location, MRP values ...).",
      "Workflow: the Excel workflow, the approval step (app form only) and the minimum length of a cancel reason.",
      "Checks: duplicate modes (stop / warn / off), Use for rules, allowed material groups.",
      "Master list: which SAP systems go to the master list and the line -> machine manufacturer names.",
      "Export: file name pattern and allowed SAP systems.",
      "Roles and Users: who may do what. Audit log: every change, with filters.",
      "Data: download a backup (JSON) and restore it. Restore replaces all data. On a new SharePoint site: Load start data (reference data and roles; you become the first admin).",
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
    id: "trouble",
    title: "When something goes wrong",
    summary: "Messages you may see and what to do.",
    steps: [
      "The data could not be loaded: the data source did not answer. Click Try again; if it keeps failing, tell your admin.",
      "Someone else saved in the meantime: the newest values are loaded - check them and save again.",
      "A check is red: the message under the field says what is missing or wrong.",
      "Test data (this browser) in the menu means local mode - data stays in this browser only.",
    ],
  },
];
