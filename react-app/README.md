# react-app

The Power Apps code app. Needs Node.js 20 or newer.

```
npm install
npm run dev        # http://127.0.0.1:5175, local mode (no .env needed)
```

| Command               | What it does                                                           |
| --------------------- | ---------------------------------------------------------------------- |
| `npm test`            | unit + component tests (Vitest)                                        |
| `npm run e2e`         | end-to-end tests in Chromium (Playwright)                              |
| `npm run screenshots` | screenshots for the current milestone into `../docs/screenshots/`      |
| `npm run build`       | type check + production build into `dist/` (what Power Apps publishes) |
| `npm run lint`        | ESLint + Prettier check                                                |
| `npm run check`       | all of the above - the milestone gate                                  |
