# Create in SAP with the SAP script (create_in_sap.vbs)

Until Power Automate Desktop is installed, parts are created in SAP by a small script on your PC. It does what
the Python Spare Part Creator did, but takes everything from the app. Later the Power Automate robot will run
the same script, so nothing tested now is lost.

## What you need

- SAP GUI installed. SAP does not need to be open; the script opens it with single sign-on.
- The right **Create in SAP** in the app (Settings > Roles).
- The script: in the app, **SAP hand-over > SAP script**. Save `create_in_sap.vbs` once, for
  example on your desktop.

## Steps

1. In the app, open **SAP hand-over > To export** and click **Create in SAP**.
2. Pick the system and the parts. **C48 = test**, **P50 = real**. Click **Create n part(s) in SAP**.
   - The app downloads `SAP_request_<date>_<time>_<system>.txt`.
   - The parts move to **Waiting for SAP number**.
3. Drag the request file onto `create_in_sap.vbs`. You can also double-click the script: it offers the newest
   request file in your Downloads folder.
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
5. At the end a message shows how many parts were created. The script writes `SAP_results_<date>_<time>_<system>.txt`
   and `SAP_log_....txt` next to the request file.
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

| What you see | What it means / what to do |
|---|---|
| Windows does not run the script, or says it is blocked | Running `.vbs` files may be blocked by AT&S policy. **Stop here.** Do not work around it. Tell me, and create the parts with the copy view in the meantime. |
| "SAP GUI scripting is not available" | Scripting must be allowed for your SAP user and in SAP GUI options (Accessibility & Scripting). It worked for the Python tool, so ask IT if it was switched off. |
| "SAP asks for a password" | Single sign-on did not work. Log on to the system by hand, then start the script again. It uses the open session. |
| "Connected to X, but the file is for Y" | Another system was open. Nothing was done. Close it or open the right one. |
| A part shows ERROR | The message says where (e.g. `[SP09] ...` = Purchasing screen) and SAP's own text. The log file lists every screen element at that moment. |
| PARTIAL | The material was created (it has an SAP number), but a later step failed, e.g. valuation type UNV or the PO text. Finish that step in MM01 / MM02 by hand. |

**What to send me when a part fails:** the results file and the log file (`SAP_log_....txt`). They contain the
part's description and SAP messages, but no passwords.

## Safety

- No password is asked for or stored. The script only uses an SAP session opened with single sign-on.
- A P50 file asks "Continue?" before anything is created.
- The script works only in the system named in the file, and only if the SAP profile allows it.
