# react-app

The Power Apps code app. Needs Node.js 20 or newer.

```
npm install
npm run dev        # http://127.0.0.1:5175, local mode (no .env needed)
```

| Command                | What it does                                                           |
| ---------------------- | ---------------------------------------------------------------------- |
| `npm test`             | unit + component tests (Vitest), at least 90 % coverage                |
| `npm run e2e`          | end-to-end tests in Chromium (Playwright)                              |
| `npm run build`        | type check + production build into `dist/`                             |
| `npm run lint`         | ESLint + Prettier check                                                |
| `npm run check`        | all of the above - the milestone gate                                  |
| `npm run publish`      | builds for SharePoint, checks the build and publishes it to Power Apps |
| `npm run e2e:training` | the training app in Chromium                                           |

## Where the data is: two storages

| Storage      | Where the data is                | For                               | Commands                                             |
| ------------ | -------------------------------- | --------------------------------- | ---------------------------------------------------- |
| `local`      | in this browser only (IndexedDB) | development, tests, trying things | `npm run dev:local`, `npm run build:local`           |
| `sharepoint` | the `SAP_*` SharePoint lists     | real use, shared by everyone      | `npm run dev:sharepoint`, `npm run build:sharepoint` |

`npm run dev` and `npm run build` take `APP_DATA_BACKEND` from `.env`; without a `.env` it is `local`. The commands above
say it on purpose and win over `.env`. The storage is fixed when the app is built: after a change, start or build again.
The user menu shows which storage is used.

- `npm run publish` always builds with `sharepoint` and refuses a build with anything else, or with changes that are not
  committed. So nobody gets an app that keeps its data in their own browser.
- `npm run dev:sharepoint` works only inside the Power Apps player (open the link that the Power Apps CLI shows), because
  the connection to SharePoint comes from there. Only the owner of the SharePoint site can check this.
- A backup made with one storage can be restored with the other (Settings > Data).
- Only with SharePoint: the SAP robot, the check for changes made outside the app, Load start data.

## The training app

`npm run dev:training` / `npm run build:training`: local storage plus `APP_TRAINING=true`. A banner says so on every page,
text files for SAP are only shown, SAP Monitor plays SAP (**Simulate SAP results**), and the sample parts and quotes
(`training/training-data.json`, made by `npm run training-data`) are in this build only. Publishing it as an app of its own:
`docs/GO_LIVE.md`, The training app.

## Update the packages

Every few months, and at once when `npm audit --omit=dev` reports something (only these packages reach the app):

1. `npm outdated` shows what is old; `npm audit --omit=dev` what has a known hole.
2. Raise a few packages at a time: `npm install <name>@latest`. The Power Apps SDK and `pdfjs-dist` each on their own.
3. `npm run check` must be green. The frozen answers in `tests/parity/` show at once when a new `pdfjs-dist` reads a PDF
   differently: then go back to the old version, never change the frozen answers.
4. Commit `package.json` together with `package-lock.json`.

`overrides` in `package.json` raise packages that `exceljs` brings along; try to remove them when `exceljs` is updated.
The packages that reach the app have open licences (MIT, ISC, BSD, Apache-2.0, BlueOak); `@microsoft/power-apps` comes
with Microsoft's own licence text.
