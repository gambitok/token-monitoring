# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Crypto portfolio monitor: tracks spot purchases, buy-range targets and PnL against live Binance prices. Two modes, chosen by `isCloud` in `cloud.js`:

- **Local** (default): no login, data in a local JSON file.
- **Online** (`SUPABASE_URL` and `SUPABASE_KEY` set, meant for Vercel): Supabase login, one `portfolio` row per user. On Vercel without these variables every API route returns a 500 instead of running open.

The interface is in English, by the owner's choice.

## Commands

- `npm install`, then `npm start` (`npm run dev` is identical). Serves http://localhost:3000; override with `PORT`.
- `launch.ps1` (Windows) starts the server in a minimized "Token Monitoring" console window if nothing answers on the port yet, then opens the browser. The owner's desktop shortcut "Token Monitoring" runs it.
- There are no tests, linter or build step. Verify changes by running the app.
- No auto-reload: restart after changing `server.js`. Files in `public/` only need a browser refresh.
- Requires outbound access to `api.binance.com`.

## Architecture

Express (ESM) in `server.js` plus a vanilla JS frontend in `public/` with no framework or bundler. `express` is the only dependency; Supabase is called over plain REST.

**Login (`cloud.js`):** `setupAuth` guards every `/api` route registered after it, so keep it above them. Tokens are in HttpOnly cookies and the access token is refreshed on the server. Supabase row level security (`supabase/schema.sql`) limits each user to their own row. It is the same Supabase project and accounts as the owner's `pdr-tests`. The repository is public: never commit keys.

**The server only stores data and proxies Binance.** All financial calculations (average entry, PnL, buy signals, profitable positions) run in the browser, in the `calculate*` functions in `public/app.js`. Fees are not included.

**Storage (local mode):** `data/assets.json`, gitignored and holding the user's real data, so never overwrite or delete it. Each request does a full read-modify-write through `readData(req)`/`writeData(req, data)`, which switch to Supabase in online mode. There a database trigger keeps the previous version in `prev_data`.

```
{ assets: [{ id, baseSymbol, quoteSymbol, symbol, provider, purchases: [{ id, amount, price, date, exchange }] }],
  buyTargets: [{ id, baseSymbol, quoteSymbol, symbol, provider, buyFrom, buyTo }] }
```

`writeData` persists only `assets` and `buyTargets`, so a new top-level key must be added there and in `migrateData` and `readData`. `migrateData` also upgrades the legacy array format on read.

**Identity and upserts:** `symbol` is `baseSymbol + "USDT"`. `POST /api/assets` appends to the existing asset for that symbol, and `POST /api/buy-targets` replaces the existing target (one per token). Input is validated by `cleanPurchase` and `cleanBuyTarget`.

**Binance endpoints:**
- `/api/prices`: ticker price for every asset and target symbol, one request per symbol.
- `/api/price-stats?period=1d|1w|1m|1y`: low/high from klines (`STATS_PERIODS`), for buy targets only.
- `/api/symbols?q=`: autocomplete from `exchangeInfo`, cached in memory for 1 hour.

Nothing caches prices or stats. A per-symbol Binance error response comes back as `{ price: null, error }`; a network failure fails the whole request with a 502.

**Import/export:** `/api/export` and `/api/import`. Import replaces everything and rebuilds it through `cleanImport`. This is how data moves between the local file and the online account; they do not sync.

**Phone layout (`max-width: 760px`):** the `.tabs` nav becomes a burger drawer, and tables become lists through CSS grid on the same cells (`cell-*` classes, labels from `data-label`). `data-list-view` on `#appShell` switches compact/detailed, remembered in `localStorage`. A new table column needs a `cell-*` class and a `data-label`.

**Frontend flow:** global `state` and cached DOM references in `els`. `loadAll()` refetches everything, then `render()` rebuilds all sections with `innerHTML`, and every mutation handler calls `loadAll()`. Prices refresh only on page load, on a mutation, or via the Refresh button (no polling).

Number display: use `formatPrice` for prices and `formatMoney` for sums and PnL. `formatNumber` collapses 3+ leading decimal zeros into a subscript (`0.00000507` becomes `0.0₅507`), by the owner's choice. Do not use `e` notation. The Assets table uses `compactCell`: `M`/`B` from one million, no `USDT` per cell, and the full value in a tooltip via `data-full` (shown by the single `#numberTooltip`, which is `position: fixed` because `.table-wrap` clips overflow).

Assets with no price (a token missing from Binance gives `price: null`): read API numbers through `parseApiNumber`, since `Number(null)` is 0. Such assets show `-`, count in `Invested` but not in `Current Value` or `Total PnL`, and stay at the bottom of the table in stored order under any sort.

Tabs are matched by convention: `data-tab="x"` on the button maps to `#xPanel`. Portfolio sort keys in `data-sort` must exist in `getAssetSortValue`. The Sell Now tab lists each profitable purchase separately, not aggregated per token.

## Gotchas

- `readData` throws on invalid JSON or an unknown shape, and must never fall back to empty data, because the next write would wipe the file. Every API route returns a 500 until the file is fixed.
- `writeData` copies the current file to `data/assets.json.bak` first. Only one previous version is kept.
- Express 4 does not catch rejected async handlers, so wrap every new route in `route()`, or a rejection crashes the process.
- Writes are not atomic or locked, so concurrent mutating requests can lose updates.
- `render()` destroys and recreates form inputs, so unsaved edits are lost on any re-render. Keep this in mind before adding polling.
- Templates build `innerHTML` from stored values: pass free text such as `exchange` through `escapeHtml`.
- Stats period defaults differ: the UI uses `1w` (`state.statsPeriod` and the `selected` option in `index.html`), the server falls back to `1d`, and the README says Day.

## Constraints

- Binance Spot and USDT only. The `provider` and `quoteSymbol` fields exist for future expansion but are effectively constants.
- Deployment is Vercel plus Supabase (steps in README). `vercel.json` pins the region to `fra1`, because Binance blocks requests from US servers.
- `TODO.md` (gitignored, written in Ukrainian) holds the owner's backlog. Open items: free deployment, auto-deploy on push to `main`, and a product version in the site footer.
