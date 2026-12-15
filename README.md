# Token Monitoring

Minimal portfolio monitor for spot tokens. It uses Binance Spot prices for USDT pairs.

It runs in one of two modes:

- **Local**: no login, data in `data/assets.json`.
- **Online** (Vercel): sign in with email and password, data in Supabase. Works on a phone.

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

Buy Signal cards also show the selected period low/high price. The default period is `Day`; available options are `Day`, `Week`, `Month`, and `Year`.

## Deployment

The online version runs on Vercel. Login and data use the same Supabase project as PDR tests, so the account is the same too.

1. Supabase → project `pdr-tests` → SQL Editor → paste `supabase/schema.sql` → Run.
2. vercel.com → Add New → Project → import the GitHub repository. Leave the build settings as they are.
3. In the same form add two Environment Variables. The values are in `app/config.js` of the PDR project:
   - `SUPABASE_URL`: the `supabaseUrl` value
   - `SUPABASE_KEY`: the `supabaseKey` value (publishable key, never the secret one)
4. Deploy. Every later push to `main` deploys automatically.
5. Move the data: in the local app `Account` → `Export`, then on the website `Account` → `Import`.

The local file and the online account are separate copies and do not sync. There is no sign-up form: anyone with an account in that Supabase project can sign in, but sees only their own portfolio.

To run the online mode on the PC, set the same two variables before `npm start`.

## Notes

- Pricing source is currently Binance Spot only.
- Quote currency is currently USDT only.
- The data model keeps `provider` and `quoteSymbol` fields so more sources or currencies can be added later.
- Fees are not included in calculations.
- Before each write, the previous version of the data is copied to `data/assets.json.bak`. If `data/assets.json` is corrupted, the API returns an error instead of overwriting it; restore it from the backup.
