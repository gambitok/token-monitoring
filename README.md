# Token Monitoring

Minimal portfolio monitor for spot tokens. It uses Binance Spot prices for USDT pairs.

It runs in one of two modes:

- **Local**: no login, data in `data/assets.json`.
- **Online** (Cloudflare): sign in with email and password, data in Supabase. Works on a phone.

## Features

- Portfolio tracking by token purchases
- Average entry price calculation
- Current value and PnL calculation
- Purchase exchange field per transaction
- Editable purchase history per token
- Separate buy target tab
- Active buy targets shown on the main screen
- Buy target low/high price range for day, week, month, or year
- Binance USDT token autocomplete
- JSON file storage locally, Supabase storage online
- Phone layout with a menu and a compact or detailed token list
- Export and import of all data (`Account` tab)

## Requirements

- Node.js
- npm

## Install

```bash
npm install
```

## Run

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## Data Storage

All user data is stored locally in:

```text
data/assets.json
```

Current format:

```json
{
  "assets": [],
  "buyTargets": []
}
```

## Portfolio

Use the `Portfolio` tab to add purchases. Enter:

- token, for example `BTC`
- amount
- entry price
- purchase date
- exchange text, for example `Binance`, `Bybit`, or `Telegram`

The app automatically converts `BTC` to the Binance pair `BTCUSDT`.

## Buy Targets

Use the `Buy Targets` tab to save one buy range per token.

Example:

```text
ETH
Buy From: 1600
Buy To: 1850
```

If the current Binance Spot price is inside the range, the app shows `BUY ALLOWED`. Otherwise it shows `DO NOT BUY`.

All active `BUY ALLOWED` targets are also shown on the main screen.

Buy Signal cards also show the selected period low/high price. The default period is `Week`; available options are `Day`, `Week`, `Month`, and `Year`.

## Deployment

The online version runs on Cloudflare Workers, with login and data in its own Supabase project.

First time:

1. supabase.com → New project → name `token-monitoring`.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Authentication → Users → Add user → your email and a password, with "Auto Confirm User" on.
4. Authentication → Sign In / Providers → turn off "Allow new users to sign up".
5. `npx wrangler deploy --var SUPABASE_URL:<url> --var SUPABASE_KEY:<key>`. Both values are in Supabase → Project Settings → API Keys (publishable key, never the secret one). Cloudflare remembers them.
6. Move the data: in the local app `Account` → `Export`, then on the website `Account` → `Import`.

Publish a new version later:

```bash
npx wrangler deploy
```

The local file and the online account are separate copies and do not sync. There is no sign-up form: users are added in Supabase, and each one sees only their own portfolio.

To run the online mode on the PC, set the same two variables before `npm start`.

## Notes

- Pricing source is currently Binance Spot only.
- Quote currency is currently USDT only.
- The data model keeps `provider` and `quoteSymbol` fields so more sources or currencies can be added later.
- Fees are not included in calculations.
- Before each write, the previous version of the data is copied to `data/assets.json.bak`. If `data/assets.json` is corrupted, the API returns an error instead of overwriting it; restore it from the backup.
