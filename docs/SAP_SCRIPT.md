# Create in SAP with the SAP script (create_in_sap.vbs)

Until Power Automate Desktop is installed, parts are created in SAP by a small script on your PC. It does what
the Python Spare Part Creator did, but takes everything from the app. Later the Power Automate robot will run
the same script, so nothing tested now is lost.

Use **Create in SAP** (a .txt request file). The Excel button _Export for SAP_ (SP_input .xlsx for the old
Python tool) is hidden since M8.2c; the app still reads old Python results files.

## What you need

- SAP GUI installed. SAP does not need to be open; the script opens it with single sign-on.
  - Check the version: **SAP Logon > top-left menu > About SAP Logon**. With **7.70 patch level 3 or newer** the
    script reads each SAP screen in one step (fast). Older versions work too, only slower.
- The right **Create in SAP** in the app (Settings > Roles).
- The script: in the app, **SAP hand-over > SAP script**. Save `create_in_sap.vbs` once, for
  example on your desktop. In the Excel workflow the script is on **SAP Monitor**.

## Steps

**Excel workflow:** the app saves the SAP file (`SAP_request_....txt`) by itself after you drop the filled Excel on
**Parts > 2 Return filled Excel**. Start at step 3 below and drop the results file on **SAP Monitor**, also when the
script's last message still says "Waiting for SAP number".

1. In the app, open **SAP hand-over > To export** and click **Create in SAP**.
2. Pick the system and the parts. **C48 = test**, **P50 = real**. Click **Create n part(s) in SAP**.
   - The app downloads `SAP_request_<date>_<time>_<system>.txt`.
   - The parts move to **Waiting for SAP number**.
3. Drag the request file onto `create_in_sap.vbs`. You can also double-click the script: it offers the newest
   request file in your Downloads folder.
   - **Keep one copy** of the script, e.g. on your desktop. The parts are in the request file, not in the script.
     The button **SAP script (version)** shows the current version. If your copy is too old for a request file,
     it stops before SAP is touched and asks you to download it once again.
   - **Start it once.** Only one copy runs at a time on a PC. A second start (a double click, another request
     file) says "already running" and ends. If a copy crashed, the block ends by itself 15 minutes later.
4. The script opens the SAP system of the file and, for every part:
   1. **Duplicate check in MM03.** It searches by manufacturer part number, then by description. If the same
      part is already in SAP, nothing is created and the result is "Already in SAP: <number>".
   2. **MM01:**
      - views and org. levels (plant 0230, storage location 023E, warehouse 200, storage type E23)
      - all screens
      - descriptions DE / KO
      - class and characteristics
      - PO text EN / DE
      - save; the SAP number is read from the status bar
   3. **Valuation types NEW and UNV** (Accounting 1).
   4. **PO text check in MM03** (display only).
5. At the end a message shows how many parts were created. The script writes the results file next to the request
   file: `SAP_results_<date>_<time>_<system>.txt` (the same date, time and system as the request file). It also
   writes `SAP_log_....txt` with the seconds per step.
   - **If the script stops halfway** (PC locked, SAP closed): start it again with the same request file. Parts
     already finished are skipped. Parts with an error are tried again.
6. In the app, open **Waiting for SAP number** and drop the results file on the box. Check the preview and click
   **Take n result(s)**.
   - **Created:** the part gets its SAP number and goes to the master list.
   - **Already in SAP / SAP error:** the part goes back to **To export** with the message. Correct the part and
     click **Create in SAP** again.

While the script runs, do not work in that SAP window. It types into the screens like a person, so keep the PC
unlocked.

## First test in C48 (checklist)

1. Pick **one** part in **C48** and run the steps above.
2. Open the new material in **MM03** and compare it with the part's copy view in the app:
   - Basic data 1
   - descriptions
   - classification
   - Purchasing
   - PO text
   - MRP 1-3
   - Accounting 1 (NEW and UNV)
3. Try one part that is already in C48. It must come back as "Already in SAP".
4. Then a few parts at once. Use P50 only when C48 is right.

## If something goes wrong

| What you see                                           | What it means / what to do                                                                                                                                          |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows does not run the script, or says it is blocked | Running `.vbs` files may be blocked by AT&S policy. **Stop here.** Do not work around it. Tell me, and create the parts with the copy view in the meantime.         |
| "SAP GUI scripting is not available"                   | Scripting must be allowed for your SAP user and in SAP GUI options (Accessibility & Scripting). It worked for the Python tool, so ask IT if it was switched off.    |
| "SAP asks for a password"                              | Single sign-on did not work. Log on to the system by hand, then start the script again. It uses the open session.                                                   |
| "Connected to X, but the file is for Y"                | Another system was open. Nothing was done. Close it or open the right one.                                                                                          |
| A part shows ERROR                                     | The message says where (e.g. `[SP09] ...` = Purchasing screen) and SAP's own text. The log file lists every screen element at that moment.                          |
| PARTIAL                                                | The material was created (it has an SAP number), but a later step failed, e.g. valuation type UNV or the PO text. Finish that step in MM01 / MM02 by hand.          |
| SAP note "NEW was already in SAP, not changed"         | The valuation type was saved before, e.g. in a run that stopped halfway. The script went on. It did not compare the values: check the price in MM03 (Accounting 1). |
| "already running on this PC"                           | Another copy of the script is still working. Wait for its Done box. After a crash the block ends 15 minutes after its last part.                                    |
| "needs the SAP script of ... or newer"                 | Your copy is too old. Download it again (button SAP script), replace your copy, start again. Nothing was done in SAP.                                               |

**What to send me when a part fails:** the results file and the log file (`SAP_log_....txt`). They contain the
part's description and SAP messages, but no passwords.

## Speed

What makes the script faster than the Python tool (checked against SAP's _SAP GUI Scripting API_ and
Microsoft's _RPA SAP playbook_):

- **One call per screen.** Reading a screen element by element costs one call into SAP GUI for every property,
  and SAP calls that "very time consuming". With SAP GUI 7.70 PL3+ the script asks for the whole screen at once
  (`GetObjectTree`) and remembers it until SAP answers again. The log shows which way was used
  ("Screen reading: one call per screen" or "element by element").
- **SAP GUI input history off** while the script runs. SAP: this "will significantly improve the performance".
  It is set back at the end, also after an error. System messages of the SAP administrators are held back the
  same way.
- **Table columns** are read once per table, not again for every row.
- **Seconds per step** are in the log (duplicate check, main record, NEW, UNV, PO text check). The results file
  has a "Seconds" column too.

Kept on purpose:

- The **1.5 s pause after each PO text**. SAP GUI hands the text over in the background, and there is no signal
  for "done". Lowering it can lose the PO text, so it stays until the C48 runs show it is safe.
- The **duplicate check searches** (part number, then description) and the **PO text check in MM03**. These
  are business checks. They can be switched off later in the SAP profile (`duplicate_check_description`,
  `duplicate_check_similar_description`, `verify_po_text`). Each saves one SAP search or one MM03 per part.

## Test run with 3 parts (C48 only)

1. In the app (test data), open the menu at the top right and click **Add 3 test parts for C48**.
   Each batch gets its own code, like `T1A2B07`, in the description and the Mfr part number, so SAP sees new parts.
   Test parts of an earlier batch that were not sent yet are removed first, so a request never holds two batches.
2. **SAP hand-over > To export > C48 > Create in SAP**. Tick the 3 test parts and click Create. The request .txt downloads.
3. Drag it onto **create_in_sap.vbs**. Don't use the PC for SAP while it runs.
4. At the end, **SAP_log\_....txt** has a **Speed summary**: whole run, average seconds per part, parts per hour,
   and per step (open SAP, duplicate check, main record, NEW, UNV, PO text check) the average, the slowest and
   the share of the part's time, plus the 5 slowest parts. The summary is written after a stop too.
5. Send the log and the results file. The step with the biggest share is the one to make faster first.

Stopped in the middle? Start the script again with the **same** request file: finished parts are skipped.
Parts that got an SAP number but no NEW or UNV are **finished**: the script does only NEW, UNV and the PO text
check for them (no second material).

What the script handles by itself (M8.2e, from the C48 run of 2026-12-07):

- SAP shows the **Org. Levels** box before the view list (default views saved): the script opens the view list
  from that box (Select View(s)), so only Accounting 1 is used for NEW and UNV.
- "The group data for the material ... is **locked** by <you>" right after saving: it waits 2 s and tries again,
  up to 10 s. The log says how long it waited.
- **SAP closed or the connection lost**: it connects once more. If that fails it stops with
  "STOP: connection to SAP lost at part N". The parts not done stay in _To export_; start again with the same file.

## For Power Automate Desktop (later)

Microsoft's guidance: VBScript is faster to run and easier to maintain than single PAD SAP actions; combine both.
So PAD opens SAP and starts the script; the script fills MM01.

1. **Launch SAP** (single sign-on, C48 or P50 from the app).
2. **Run application:** `cscript //nologo "<folder>\create_in_sap.vbs" "<request file>" /quiet`
   - add `/confirm-p50` for P50 (without it, the script stops for P50 in quiet mode)
   - `/quiet` = no message boxes; nobody can click into the SAP session while it works
   - exit code **0** = all parts OK, **1** = something failed
   - the output is the path of the results file. PAD gives it back to the cloud flow, and the flow gives the
     SAP numbers to the app.

## Later: SAP ERP connector (no screens)

Power Automate also has a **SAP ERP** connector (Premium). It calls SAP's own functions directly, so there
are no screens at all.

|                                | SAP script / PAD (screens)  | SAP ERP connector       |
| ------------------------------ | --------------------------- | ----------------------- |
| Speed                          | seconds to minutes per part | about a second per part |
| Breaks when SAP screens change | yes                         | no                      |
| Needs a PC with SAP GUI        | yes                         | no, runs in the cloud   |
| Unattended, at night           | limited                     | yes                     |
| SAP number and errors          | read from the screen        | returned as data        |
| Ready                          | now (C48 test next)         | needs IT (below)        |

**Status (2026-12-07):** the connector is available in our environment, but it shows **"No gateways found"**.

**What IT has to provide:**

- An **on-premises data gateway** that can reach SAP, with **SAP NCo 3.1 (64-bit)** installed. It must be shared
  with the people who build the flow.
- An **SAP user** for the connector that may call these functions:
  - `BAPI_MATERIAL_SAVEDATA`: creates the material, descriptions, PO texts, valuation types NEW / UNV
  - `BAPI_OBJCL_CREATE`: class and characteristics
  - `BAPI_MATERIAL_GETLIST`: duplicate check
  - `BAPI_TRANSACTION_COMMIT`: save
- **Power Automate Premium** licences.

The SAP team should also confirm that AT&S's own checks (e.g. ZMDMVAL2CLASS) run for these functions too.

**When it is ready:** only the flow behind **Create in SAP** changes. The app stays the same.

**Email to IT (ready to send):**

> Subject: SAP ERP connector in Power Automate - gateway needed
>
> Hello,
>
> We would like to create spare parts in SAP (C48 for testing, P50 later) from a Power Automate flow with
> the Microsoft "SAP ERP" connector. The connector is available in our environment "AT&S Personal
> Productivity (Default)", but it shows "No gateways found".
>
> Could you tell us:
>
> 1. Do we have an on-premises data gateway that can reach SAP (with SAP NCo 3.1)? If yes, can it be shared
>    with me?
> 2. Can we get an SAP user for C48 that may call BAPI_MATERIAL_SAVEDATA, BAPI_OBJCL_CREATE,
>    BAPI_MATERIAL_GETLIST and BAPI_TRANSACTION_COMMIT?
> 3. Which licence do we need (Power Automate Premium)?
>
> Until then we use SAP GUI scripting in C48 with my own user.
>
> Thank you

Sources: [SAP GUI Scripting API](https://help.sap.com/doc/9215986e54174174854b0af6bb14305a/800.07/en-US/sap_gui_scripting_api.pdf) ·
[VBScript vs. PAD actions](https://learn.microsoft.com/en-us/power-automate/guidance/rpa-sap-playbook/feature-highlights-per-approach) ·
[PAD SAP actions](https://learn.microsoft.com/en-us/power-automate/desktop-flows/actions-reference/sap) ·
[SAP ERP connector](https://learn.microsoft.com/connectors/saperp/) ·
[Requirements](https://learn.microsoft.com/en-us/power-platform/sap/templates/sap-procurement/administer/requirements)

## Safety

- No password is asked for or stored. The script only uses an SAP session opened with single sign-on.
- A P50 file asks "Continue?" before anything is created. In quiet mode (robot) P50 needs `/confirm-p50`.
- The script works only in the system named in the file, and only if the SAP profile allows it.
