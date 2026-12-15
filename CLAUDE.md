# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Crypto portfolio monitor: tracks spot purchases, buy-range targets and PnL against live Binance prices. Two modes, chosen by `isCloud` in `cloud.js`:

- **Local** (default): no login, data in a local JSON file.
- **Online** (`SUPABASE_URL` and `SUPABASE_KEY` set, meant for Cloudflare Workers): Supabase login, one `portfolio` row per user. On Cloudflare (`HOSTED` in `wrangler.jsonc`) without these variables every API route returns a 500 instead of running open.

The interface is in English, by the owner's choice.

## Commands

- `npm install`, then `npm start` (`npm run dev` is identical). Serves http://localhost:3000; override with `PORT`.
- `launch.ps1` (Windows) starts the server in a minimized "Token Monitoring" console window if nothing answers on the port yet, then opens the browser. The owner's desktop shortcut opens the website instead: https://token-monitoring.gambitokgd.workers.dev holds the live data, and the local file is an old copy.
- There are no tests, linter or build step. Verify changes by running the app.
- No auto-reload: restart after changing `server.js`. Files in `public/` only need a browser refresh.
- The browser needs access to `api.binance.com`.
- `npx wrangler dev` runs the Cloudflare version locally, `npx wrangler deploy` publishes it.

## Architecture

Express (ESM) in `server.js` plus a vanilla JS frontend in `public/` with no framework or bundler. `express` is the only dependency; Supabase is called over plain REST.

**Login (`cloud.js`):** `setupAuth` guards every `/api` route registered after it, so keep it above them. Tokens are in HttpOnly cookies and the access token is refreshed on the server. Supabase row level security (`supabase/schema.sql`) limits each user to their own row. It uses its own Supabase project: by the owner's rule, apps never share one. The repository is public: never commit keys.

**The server only stores data.** The browser loads prices straight from Binance (`public/binance.js`), because Binance answers 403 to Cloudflare servers. All financial calculations (average entry, PnL, buy signals, profitable positions) also run in the browser, in the `calculate*` functions in `public/app.js`. Fees are not included.

**Storage (local mode):** `data/assets.json`, gitignored and holding the user's real data, so never overwrite or delete it. Each request does a full read-modify-write through `readData(req)`/`writeData(req, data)`, which switch to Supabase in online mode. There a database trigger keeps the previous version in `prev_data`.

```
{ assets: [{ id, baseSymbol, quoteSymbol, symbol, provider, purchases: [{ id, amount, price, date, exchange }] }],
  buyTargets: [{ id, baseSymbol, quoteSymbol, symbol, provider, buyFrom, buyTo }] }
```

`writeData` persists only `assets` and `buyTargets`, so a new top-level key must be added there and in `migrateData` and `readData`. `migrateData` also upgrades the legacy array format on read.

**Identity and upserts:** `symbol` is `baseSymbol + "USDT"`. `POST /api/assets` appends to the existing asset for that symbol, and `POST /api/buy-targets` replaces the existing target (one per token). Input is validated by `cleanPurchase` and `cleanBuyTarget`.

**Binance (`public/binance.js`):** `fetchPrices` (assets and targets) and `fetchPriceStats` (low/high from klines, buy targets only) send one request per symbol; `findSymbols` is the autocomplete, cached for 1 hour per page. Nothing caches prices or stats. A per-symbol Binance error gives `{ price: null, error }`; a network failure throws. Use `api.binance.com`: `data-api.binance.vision` sends no CORS header on a 400.

**Import/export:** `/api/export` and `/api/import`. Import replaces everything and rebuilds it through `cleanImport`. This is how data moves between the local file and the online account; they do not sync.

**Phone layout (`max-width: 760px`):** the `.tabs` nav becomes a burger drawer, `.bottom-nav` holds the main buttons, and tables become lists through CSS grid on the same cells (`cell-*` classes, labels from `data-label`). `data-list-view` on `#appShell` switches compact/detailed, remembered in `localStorage`. A new table column needs a `cell-*` class and a `data-label`.

**Display settings:** theme, list view and Show Active Buy Targets are stored per device in `localStorage` through `readSetting`/`saveSetting` (`public/theme.js`, which loads before the page is drawn). Use the color variables in `:root` and give every new one a light value too.

**Frontend flow:** global `state` and cached DOM references in `els`. `loadAll()` refetches everything, then `render()` rebuilds all sections with `innerHTML`, and every mutation handler calls `loadAll()`. Prices refresh only on page load, on a mutation, or via the Refresh button (no polling).

Number display: use `formatPrice` for prices and `formatMoney` for sums and PnL. `formatNumber` collapses 3+ leading decimal zeros into a subscript (`0.00000507` becomes `0.0₅507`), by the owner's choice. Do not use `e` notation. The Assets table uses `compactCell`: `M`/`B` from one million, no `USDT` per cell, and the full value in a tooltip via `data-full` (shown by the single `#numberTooltip`, which is `position: fixed` because `.table-wrap` clips overflow).

Assets with no price (a token missing from Binance gives `price: null`): read API numbers through `parseApiNumber`, since `Number(null)` is 0. Such assets show `-`, count in `Invested` but not in `Current Value` or `Total PnL`, and stay at the bottom of the table in stored order under any sort.

Tabs are matched by convention: `data-tab="x"` on any button maps to `#xPanel`. Portfolio sort keys in `data-sort` must exist in `getAssetSortValue`. The Sell Now tab lists each profitable purchase separately, not aggregated per token.

## Gotchas

- `readData` throws on invalid JSON or an unknown shape, and must never fall back to empty data, because the next write would wipe the file. Every API route returns a 500 until the file is fixed.
- `writeData` copies the current file to `data/assets.json.bak` first. Only one previous version is kept.
- Wrap every new route in `route()`. Express must stay on version 5: version 4 does not start on Cloudflare Workers.
- Writes are not atomic or locked, so concurrent mutating requests can lose updates.
- `render()` destroys and recreates form inputs, so unsaved edits are lost on any re-render. Keep this in mind before adding polling.
- Templates build `innerHTML` from stored values: pass free text such as `exchange` through `escapeHtml`.
- The default stats period `1w` is set in two places: `state.statsPeriod` and the `selected` option in `index.html`.

## Constraints

- Binance Spot and USDT only. The `provider` and `quoteSymbol` fields exist for future expansion but are effectively constants.
- Deployment is Cloudflare Workers plus Supabase (steps in README). `worker.js` runs the same Express app through `httpServerHandler`; Cloudflare serves `public/` itself. There is no file system there.
- `TODO.md` (gitignored, written in Ukrainian) holds the owner's backlog. Open items: free deployment, auto-deploy on push to `main`, and a product version in the site footer.
