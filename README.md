# Tip Tracker

Mobile-first tip and tipshare tracker for restaurant servers. Log shifts with tips and hours, use a configurable tipshare formula, and review Wednesday–Tuesday pay weeks with an hours flag. Pay stub figures override estimates. Data stays in the browser's local storage.

This app was built with Grok Build cloud agents steered by a Grok Bot project manager.

Every shift, stub, and dollar amount in the app is fake sample data.

## Run locally

```bash
npm install
npm test
npm run dev
npm run build
```

`npm run dev` starts the app for local development. `npm test` runs the pay-rule tests. `npm run build` writes a static build to `apps/web/dist`.
