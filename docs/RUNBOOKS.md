# What to do when ...

Short steps for the person who looks after the app. Nothing here needs code, except "Go back to an older version".
Messages of the app and what they mean: [GO_LIVE.md](GO_LIVE.md), "If something goes wrong".

## 1. An SAP run stopped half way

**Do not simply run the same text file again.** First let the app know what SAP already created.

1. Take the results file (`SAP_results_....txt`). It is next to the text file, also after a stop: the script writes it
   after every part.
2. App > **SAP Monitor** > drop the file in. Created parts are finished now. The others show what SAP said.
3. Look at the parts that say **Created, please check** in SAP (MM03).
4. A part still says **Waiting for SAP**, but the script had started with it: search it in SAP (MM03 or MB52, by the
   manufacturer part number).
   - It is there: open the part in SAP Monitor and enter its SAP number.
   - It is not there: choose **Not created**.
5. The run shows **New text file**. It holds only the parts that are not created. Run that one.

There is no results file: do step 4 for every part of the run.

The **SAP robot** stopped: the same. When the app says that the robot has not answered, look in Power Automate first. Only when
nothing runs there any more: **Take the run back**.

## 2. SharePoint is slow or does not answer

The app tries again by itself, up to four times, before it shows "SharePoint is busy".

1. Wait two minutes, then press **Try again**. Your open form keeps its text.
2. Open the SharePoint site in the browser. It is slow too: it is not the app. Look at the Microsoft 365 status page or ask IT.
3. Only the app is slow, always on the same page: check the index on **Modified** (GO_LIVE, end of section 2).
4. Still slow: Settings > **Error log**, take a screenshot for support.

Saved, but not sure? Open the record again. What you see there is what is stored.

## 3. Bring back a backup

A restore **replaces everything** in the app. Nobody else may work in the app meanwhile.

1. Tell the others to close the app.
2. Settings > Data > **Download backup**. This is your way back, also when the data looks wrong.
3. Settings > Data > **Choose backup file**, compare the numbers "Now" and "In the backup", then restore.
4. Leave the page open until it says "Backup restored". With many parts this takes a long time.
5. It stopped on the way: run the same restore again. It carries on, nothing is doubled.
6. Parts that were created in SAP after the backup are missing now. Drop their results files into SAP Monitor again, or
   enter their SAP numbers.

Only one record is wrong: SharePoint > the list > the row > **Version history** > restore that version. Then Settings > Data

> **Check now**: the row must not be named there.

## 4. Go back to an older version of the app

1. Settings > Data > **Download backup**.
2. Which version did people use before? `docs/PROGRESS.md`, the Help page (it shows the version), or:

   ```bash
   git log --oneline -20
   ```

3. Get that version and publish it (write its short name for `abc1234`):

   ```bash
   git checkout abc1234
   ```

   ```bash
   cd react-app
   ```

   ```bash
   npm ci
   ```

   ```bash
   npm run publish
   ```

4. Go back to the newest code on your PC afterwards:

   ```bash
   git checkout power-app-migration
   ```

The data stays as it is. A field that only the newer version knows stays in the record, the older app does not touch it
(versions from 2026-12-23 on).

## 5. Go back to an older version of the SAP script

The app and the script belong together: the script refuses a text file that was made for a newer script. So go back with the
app (section 4), then download the script again: SAP Monitor > **SAP script**. Delete the other copies of `create_in_sap.vbs`
on your PC.

After every change of the script: one run in **C48** before the next one in P50.

## 6. Something looks wrong and nobody knows why

| Where                                   | What it tells                                                     |
| --------------------------------------- | ----------------------------------------------------------------- |
| Settings > **Error log**                | what went wrong, for whom, on which page, with which version      |
| Settings > **Audit log**                | who changed which field and when, the old and the new value       |
| Settings > Data > **Check now**         | rows that somebody changed directly in SharePoint, and who it was |
| SharePoint > list > **Version history** | every stored state of one row                                     |

A row that was changed directly in SharePoint: open the record in the app, correct it and save. Then the row is right again.
