# What to ask IT for

SAP Parts Automation runs as a **Power Apps code app** and stores its data in **SharePoint lists**.
Sign-in comes from Power Apps itself: **no Entra app registration, no Microsoft Graph permissions,
no client secrets and no data gateway are needed.** The app does not talk to SAP; the SAP GUI step is done
by a script (`create_in_sap.vbs`, Windows Script Host) on the key user's PC, see [SAP_SCRIPT.md](SAP_SCRIPT.md).

## 1. Code apps in the environment (needed before go-live)

- Code apps switched on in the target environment
  (Power Platform admin center > Environments > the environment > Settings > Product > Features).
- Maker rights in that environment for whoever publishes the app (`pac code push`).

## 2. Licences

- **Power Apps Premium** (per user, or per app) for **every person who opens the app**,
  including people who only look. Code apps are a premium feature even with SharePoint as the data source.

## 3. SharePoint

- One site for the app (open question 5) with the 21 `SAP_*` lists, created once by the site owner with
  the Power Automate flow in [sharepoint/CREATE_LISTS.md](../sharepoint/CREATE_LISTS.md).
- **Edit** rights on the site for app users (the site's Members group). Not Owner.
- Expected size: ~10 users, a few thousand parts and master list rows, 3,552 suppliers - well inside
  SharePoint list limits (indexed columns are set by the flow).

## 4. Downloads

- The app downloads Excel files (Excel to fill, exports, master list), text files for the SAP script and JSON backups in the browser.
  Downloads from Power Apps must not be blocked for app users.

## 5. Later (optional)

- Power Automate flows for notifications or for starting the SAP step (open questions 2 and 3).
- A Dataverse environment, if the data moves to Dataverse.
