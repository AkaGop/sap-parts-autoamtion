# Create the SAP lists (21) with Power Automate

One flow, run once. It creates every list from `sap-lists.json` with its columns
and indexes. You need: owner rights on the SharePoint site for the app and Power Automate
(standard licence, no premium). This is the same flow that created the ABF Tracker lists.

Time: about 15 minutes to build, 2–5 minutes to run.

---

## Step 1: New flow

1. https://make.powerautomate.com → **+ Create** → **Instant cloud flow**
2. Name: `SAP Create Lists`, trigger: **Manually trigger a flow** → **Create**

## Step 2: Paste the list definitions

1. **+** under the trigger → search **Compose** (Data Operation) → add it.
2. Open `sharepoint/sap-lists.json` from the repo, select all, copy.
3. Paste into the Compose **Inputs** box.
4. Leave the action name as **Compose**.

## Step 3: Loop over the lists

1. **+** under Compose → search **Apply to each** (Control) → add it.
2. **Select an output from previous steps**: click the box → **fx** (expression) → type
   `outputs('Compose')` → **Add**.
3. Leave its name as **Apply to each**.
4. Open its **Settings** tab → **Concurrency control** On → **Degree of parallelism** = `1`.

## Step 4: Create the list (inside "Apply to each")

**+** inside the loop → **Send an HTTP request to SharePoint**.

| Field | Value |
|---|---|
| Site Address | the site for the app (open question 5), e.g. `https://ats.sharepoint.com/sites/SAP-Parts` |
| Method | `POST` |
| Uri | `_api/web/lists` |
| Headers (Show all) | `Accept` = `application/json;odata=nometadata`<br>`Content-Type` = `application/json;odata=nometadata` |
| Body | see below |

Body: type the text, and where it says **[fx …]** click **fx**, type the expression, **Add**:

```
{ "Title": "[fx items('Apply_to_each')?['title']]", "Description": "[fx items('Apply_to_each')?['description']]", "BaseTemplate": 100 }
```

Rename this action (⋮ → Rename) to **Create list**.

## Step 5: Loop over the columns (still inside "Apply to each", under "Create list")

1. **+** under **Create list** → **Apply to each**.
2. Output: **fx** → `items('Apply_to_each')?['fields']` → **Add**.
3. Name stays **Apply to each 1**. Settings → **Concurrency control** On → `1`.
4. **Settings → Run after**: tick both **is successful** and **has failed**.
   (Running the flow a second time: the list already exists, "Create list" fails,
   and the columns are still checked.)

## Step 6: Create each column (inside "Apply to each 1")

**+** inside → **Send an HTTP request to SharePoint**.

| Field | Value |
|---|---|
| Site Address | same site |
| Method | `POST` |
| Uri | `_api/web/lists/getbytitle('` **[fx `items('Apply_to_each')?['title']`]** `')/fields/createfieldasxml` |
| Headers | `Accept` = `application/json;odata=verbose`<br>`Content-Type` = `application/json;odata=verbose` |
| Body | see below |

Note: these headers say **verbose**, not nometadata.

```
{ "parameters": { "__metadata": { "type": "SP.XmlSchemaFieldCreationInformation" }, "SchemaXml": "[fx item()]", "Options": 8 } }
```

Rename this action to **Create column**.

## Step 7: Save and run

**Save** → **Test** → **Manually** → **Run flow** → **Done**. Wait for it to finish.

## Step 8: Check

- **Site contents**: 21 lists `SAP_Parts` … `SAP_AuditLog`, `SAP_Files` and `SAP_Counters`.
- Open **SAP_Parts** → the columns `app_id`, `status`, `desc_en`, … `data_json` are there.
- Flow run: all steps green. If any **Create column** is red, open it and send a
  screenshot of the error.

Running the flow again is safe: existing lists and columns only produce red
"already exists" steps; nothing is deleted or duplicated.

---

### Notes

- The default **Title** column stays. The app fills it with the record ID (also in `app_id`).
- `data_json` holds the whole record - the app reads it back; the other columns are for views, filters and Power BI.
- File content (quote PDFs, hand-over files, attachments) is kept in `SAP_Files` in parts of 60,000 characters.
- Column names are the technical names the app uses. Do not rename columns in
  SharePoint after creation.
- Columns come from `react-app/src/domain/schema.ts`. After a change run `npm run lists` and `npm run blueprint`
  in `react-app`, and run the flow again with the new `sap-lists.json` (new columns are added, nothing is removed).
- Next: connect the lists to the app - `connect-lists.ps1`, see [GO_LIVE.md](../docs/GO_LIVE.md) step 3.
