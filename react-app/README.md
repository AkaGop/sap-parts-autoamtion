# react-app

The Power Apps code app. Needs Node.js 20 or newer.

```
npm install
npm run dev        # http://127.0.0.1:5175, local mode (no .env needed)
```

| Command           | What it does                                                           |
| ----------------- | ---------------------------------------------------------------------- |
| `npm test`        | unit + component tests (Vitest)                                        |
| `npm run e2e`     | end-to-end tests in Chromium (Playwright)                              |
| `npm run build`   | type check + production build into `dist/`                             |
| `npm run lint`    | ESLint + Prettier check                                                |
| `npm run check`   | all of the above - the milestone gate                                  |
| `npm run publish` | builds for SharePoint, checks the build and publishes it to Power Apps |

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
