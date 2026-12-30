# Open questions and things to check (2026-12-03, updated 2026-12-23)

Collected during the code review of 2026-12-03. I went with my recommendation where I could;
these are the points I cannot decide or verify from the code alone. **Critical** = could stop the app from working
after go-live.

## Critical - must be checked in the real environment

1. **Pop-ups, downloads and file pickers inside Power Apps** (critical).
   A Power Apps code app runs inside an iframe. I could not test this here (sign-in is blocked by the AT&S policy).
   - `window.confirm` is replaced by the app's own dialog, so that risk is gone.
   - Still to check in Power Apps: **file downloads** (Export for SAP, master list, backups - done with a link
     click), **file uploads** (quotes, results, attachments - `<input type="file">`) and **printing**.
   - How: after the first `pac code push`, try one export, one upload and one attachment download. If downloads
     are blocked, the fallback is saving the file to SharePoint and opening its link.

2. **How many parts per year, and how long are they kept?** (critical for scalability) - **answered 2026-12-04:**
   50-500 parts per month; a part stays until it is taken out of inventory (weekly LS24 stock). The parts list
   will ask SharePoint per tab, planned with the SharePoint lists.
   The parts list, the duplicate check and the dashboard read all parts and filter in the browser. Tested: 3,000
   parts and 2,000 master list rows are fast. If you expect much more (e.g. 10,000+ parts or many years without
   archiving), the parts list should ask SharePoint only for one tab (status).
   **Please give a rough number** (parts per month, years to keep).

3. ~~The audit log grows forever~~ **Answered 2026-12-23: 2 years**, older entries go to a file (M15.5, not needed
   before the end of 2028).

4. ~~A real results file from the Python tool~~ **Not needed:** the Python tool is not used any more (decision 106).

## Hardening: please check in the real SharePoint (needs you)

17. **All rows of a list are read** (critical, F-21). Before this fix only the first page came back.
    - How: after the next `npm run publish`, open Settings > Reference data > Suppliers. It must show about
      **3,500** suppliers, not 100 or 1,000. Search one near the end of the list, for example a name with Z.
    - If the page shows an error with "ID gt": send me the text. The connector then wants another way of paging.
18. **Two people save the same part.** Open one part on two PCs. Save on the first, then on the second.
    The second must say that someone else saved. Then both press Save at the same moment: at least one is told.
19. **Two new lists** (you, once): run the flow SAP Create Lists again with the new `sap-lists.json`, connect and publish
    (`docs/GO_LIVE.md`, step 2). Then Settings > Error log must not say that the list is missing.
20. **Changes made outside the app on real lists:** Settings > Data > **Check now** on the real SharePoint. It must say that
    nothing was changed. If it names rows nobody touched, send a screenshot: then SharePoint gives a column back in a form
    I could not see here. Then change one test supplier by hand in the list and check that it is named with your name.
21. **Which fixes of the SAP script do you want?** The list with 11 risky spots is in `docs/HARDENING_REPORT.md`,
    section 4. Nothing is changed yet. My recommendation: S-02 and S-03 first. Each fix is one new script version and one
    run in C48.
22. **Switch the document library on** (you, once, 5 minutes). The trial worked on 2026-12-23. After the next
    `npm run publish`:
    1. Everybody reloads the app: a version opened before does not know files in the library.
    2. Settings > Data > **Files in SharePoint** > **Use the library**, then **Move ... file(s)**.
    3. Drop one quote, open it, click **Open in SharePoint**. Look at the library: are there the folders Quotes and
       Attachments, or are the files right in the library? Both work; tell me if you want it differently.
23. **Index on Modified** (you, once, 3 minutes): the step is in `docs/GO_LIVE.md`, end of section 2. It keeps the app fast
    when there are thousands of parts.
24. **One run in C48 for the two changes in SAP** (you, once, 10 minutes). Make one test part with MOQ **7** and create it in
    C48 with the script. Then look at it in MM03:
    - MRP 1, **Reorder Point** is 7.
    - Additional data, **Descriptions**: English and German, no Korean.
    - If one is different: send me the results file. Create nothing in P50 with this version before that.
25. **When does a part wait too long?** The dashboard (Today) counts open parts that are more than **5 days** in the
    same step. Is 5 right? It is one number in `react-app/src/domain/dashboard.ts` (`WAIT_LIMIT_DAYS`).
26. **Try the check against SAP with a real MB52 file** (you, 10 minutes). It is built (SAP Monitor, Check against SAP), but
    only tested with files I made. In P50: `/nMB52`, plant 0230, material groups 3601 to 3608, untick **No zero stock
    lines**, run it, save the list as Excel and drop it in the app. If the figures look wrong or it asks for a column,
    tell me the headers of the file. Key users need the right **Check the parts against a list from SAP** (Settings, Roles).
27. **Publish the training app?** (you, about 15 minutes, only if you want it): `docs/GO_LIVE.md`, The training app. To look at
    it on your PC: `npm run dev:training`.
28. **Archive of the audit log**: the library works now, so it can be built. It is not needed before the end of 2028: only then the
    first entries are 2 years old.

## Decisions I took (tell me if you want them differently)

5. **Spikes removed.** The hidden `#/checks` page (M0 technical test for PDF and Excel) is gone; the real PDF and
   Excel code is tested through the Quotes and export tests.
6. **Confirm dialog** wording: title "Please confirm", the button says what happens ("Delete", "Restore", "Remove",
   "Reset test data", "Load start data").
7. **"Test data loaded again"** is now a toast instead of a line inside the user menu.
8. ~~`package-lock.json`~~ **Done:** it is committed and `npm ci` installs from it (checked 2026-12-23).

## For the next page reviews (one at a time, as agreed)

9. ~~Quote ids on screen~~ **Answered 2026-12-23: hide them** like the part id; a quote is named by supplier and the
   supplier's own quote number ("Stepan GmbH · 16621-1"). In the hardening plan (`HARDENING_PROMPT.md`, section Q).
10. **SAP hand-over**: done (M8.1, M8.2).

## For the SAP robot (Power Automate)

11. ~~Power Automate Desktop is not installed yet~~ **Answered 2026-12-07:** PAD is installed on the user's PC. Next: M8.3 robot guide (PAD starts SAP and runs the script). Until that is built, the script is started by hand.
12. **Environment:** test in _AT&S Personal Productivity (Default)_. Before go-live ask IT for its own environment
    (Premium connectors, desktop flows, code apps switched on).
13. **First C48 run of create_in_sap.vbs** - the script could not be run here (needs Windows and SAP). Please send
    the results and log file of the first run. Access checked on 2026-12-07, all fine:
    - SAP GUI scripting allowed on the server and in SAP Logon
    - `.vbs` files run from Downloads
    - MM01 / MM02 / MM03 open in C48
    - screens in English
14. ~~SAP GUI version~~ **Answered 2026-12-07:** SAP GUI 8.00 patch level 16 (32-bit), so the fast screen reading (GetObjectTree, from 7.70 PL3) is available.
15. ~~Gateway for the SAP ERP connector~~ **Dropped 2026-12-23:** no SAP connector (decision 120).
16. **Access to MM60 in P50** (the user asks IT; 2026-12-23). MB52 works already and is used for the check against SAP for now.
    - **How to check access:** `/nMM60` in P50. If it says "not authorized", run `/nSU53` straight after and send the
      screenshot to IT: it names the missing authorization (transaction, or plant 0230).
    - **What MM60 adds over MB52:** **created on / created by** for every material, so the check against SAP can show
      spare parts made outside the app (who and when). Also material type, material group, base unit and SAP's price
      (standard or moving average) even for parts without stock.
    - **What we would do with it:**
      1. Add MM60 as a second source for the check against SAP (same comparison, more columns). Selection: plant 0230,
         material groups 3601-3608, saved as a variant, exported to Excel once a month.
      2. Later, once the manual run is routine (2-3 months): a **read-only** script (`read_from_sap.vbs`) that the SAP robot
         (PAD) starts once a month. It opens MM60 (and MB52) with the saved variant, exports the list and hands the file to
         the app. **It never saves anything in SAP.** Written and tested in C48 first.
    - **Still missing even with MM60:** the manufacturer part number, class values and PO texts. If the duplicate check
      should also know parts made outside the app, a further export is needed (SQVI or SE16N on table MARA, field MFRPN).

## After the first robot run (2026-12-29)

29. **Purchase order text was not saved** (user, 2026-12-29). Corrected in script 2026-12-29. Please try **one new part in C48** and send
    the results file: its log says for English and German whether SAP took the text.
30. **SAP robot through the synced folder: IT should know and agree** before it is used for more than C48 (decision 126).
31. **Money spent per supplier** (user, 2026-12-29): the spare part list has no orders. Needed: an SAP export of the purchase orders (ME2L:
    supplier, material, date, quantity, price, currency). The user has no access yet; perhaps purchasing can export it.
32. **Targets of the dashboard for management** (decision 130): the limits are a proposal. Good / Watch: covered from 95 / 80 %, longest wait
    up to the long delivery / one and a half times that, open risks 0 / 10,000 EUR, fast parts up to 40 / 60 % of the minimum stock money. Is
    60 days the right long delivery? The limits are in `targetsOf` (`react-app/src/domain/management.ts`), the days in Settings, General.
