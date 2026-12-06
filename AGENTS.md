# Agent notes

Tip Tracker is a sample app. The shifts and pay stubs in the repo are made up.

## Rules

- Tipshare has one function, `tipshareCents`. The default is 13.5% of card tips plus transfer tips. Cash is off. The rate and which tip types it includes are settings.
- When a pay week has a stub, that stub's tipshare, non-cash tips, and hours are the week totals. The formula estimate stays visible beside the stub. Per-shift card entries are not rewritten.
- Weeks without a stub stay labeled as an estimate.
- New shifts require hours. Pay weeks are Wednesday–Tuesday. The weekly hours target defaults to 35 and is a setting. A finished week under the target is flagged with the shortfall. The open week shows hours so far and is not flagged.
- Direct deposit is Thursday about 5:30 PM America/Chicago. Stub pickup is that same Thursday, with no time. A Monday printed on a stub is an advice date, not payday.
- Do not build a nightly estimate-versus-actual comparison. Stubs only give a weekly card-tip total.

## Code map

- `packages/domain` — pay rules. No React, no DOM, no `localStorage`.
- `apps/web` — the installable web app. Thin screens over the domain package.
- Tests live in `packages/domain/test` and run with `npm test`.

Money is integer cents. Hours are integer hundredths. Dates are civil `YYYY-MM-DD`.
