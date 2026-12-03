# Open questions and things to check (2026-12-03)

Collected during the code review ([CODE_REVIEW.md](CODE_REVIEW.md)). I went with my recommendation where I could;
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

2. **How many parts per year, and how long are they kept?** (critical for scalability)
   The parts list, the duplicate check and the dashboard read all parts and filter in the browser. Tested: 3,000
   parts and 2,000 master list rows are fast. If you expect much more (e.g. 10,000+ parts or many years without
   archiving), the parts list should ask SharePoint only for one tab (status) - recommendation E in the review.
   **Please give a rough number** (parts per month, years to keep).

3. **The audit log grows forever.** Every change is one entry in `SAP_Audit`. Is there a rule how long it must be
   kept (e.g. 2 years, or forever for SAP-relevant changes)? Without a rule I keep everything; an archive / clean-up
   step can be added to Settings > Data.

4. **A real results file from the SAP Spare Part Creator.** The repo has only the empty `SP_input_template.xlsx`.
   For the hand-over change (results matched by Mfr Part Number + Description EN, no hand-over number) I need one
   file the tool has filled, to confirm it keeps these two columns unchanged (e.g. no trimming or upper-casing).
   **Please put one (anonymised is fine) into `samples/reference/`.**

## Decisions I took (tell me if you want them differently)

5. **Spikes removed.** The hidden `#/checks` page (M0 technical test for PDF and Excel) is gone; the real PDF and
   Excel code is tested through the Quotes and export tests.
6. **Confirm dialog** wording: title "Please confirm", the button says what happens ("Delete", "Restore", "Remove",
   "Reset test data", "Load start data").
7. **"Test data loaded again"** is now a toast instead of a line inside the user menu.
8. **`package-lock.json`** has a local change from an `npm install` in the Codespace (it drops optional packages
   of `@napi-rs/canvas`). I did **not** commit it - it is not part of any change and would differ per machine.

## For the next page reviews (one at a time, as agreed)

9. **Quote ids on screen** (Q-2026-118 in the quote head, list and delete question): hide them like the part id?
   The supplier's own quote number ("Stepan GmbH · 16621-1") already names a quote.
10. **SAP hand-over**: approved - remove hand-overs (no HO number), one parts list with *To export · Waiting for
    SAP number · Done*, results dropped on the Waiting tab. Next: plan and build in that round.
