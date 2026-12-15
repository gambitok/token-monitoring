// Binance Spot prices, loaded by the browser itself: Binance refuses requests from Cloudflare servers.
// Use api.binance.com here. data-api.binance.vision sends no CORS header with a 400,
// so an unknown token would look like a network failure.
const BINANCE_API = 'https://api.binance.com/api/v3';
const SYMBOLS_TTL_MS = 60 * 60 * 1000;
const STATS_PERIODS = {
  '1d': { interval: '1h', limit: 24 },
  '1w': { interval: '4h', limit: 42 },
  '1m': { interval: '1d', limit: 30 },
  '1y': { interval: '1w', limit: 52 }
};

let symbolCache = { loadedAt: 0, symbols: [] };

// Returns { data } or { error } for a Binance error response. A network failure throws.
async function binanceGet(path, params) {
  let response;

  try {
    response = await fetch(`${BINANCE_API}/${path}?${new URLSearchParams(params)}`);
  } catch {
    throw new Error('Could not load prices from Binance.');
  }

  if (!response.ok) {
    return {
      error: response.status === 400
        ? 'Token not found on Binance Spot.'
        : `Binance API error: ${response.status}`
    };
  }

  return { data: await response.json() };
}

// Runs one request per unique symbol and returns { symbol: result }.
async function forEachSymbol(symbols, load) {
  const unique = [...new Set(symbols.filter(Boolean))];
  return Object.fromEntries(await Promise.all(unique.map(async (symbol) => [symbol, await load(symbol)])));
}

function fetchPrices(symbols) {
  return forEachSymbol(symbols, async (symbol) => {
    const { data, error } = await binanceGet('ticker/price', { symbol });
    const price = error ? NaN : Number(data.price);

    return Number.isFinite(price)
      ? { price, error: null }
      : { price: null, error: error || 'Token not found on Binance Spot.' };
  });
}

function fetchPriceStats(symbols, period) {
  const config = STATS_PERIODS[period];

  return forEachSymbol(symbols, async (symbol) => {
    const { data, error } = await binanceGet('klines', { symbol, ...config });
    const highs = (data || []).map((kline) => Number(kline[2])).filter(Number.isFinite);
    const lows = (data || []).map((kline) => Number(kline[3])).filter(Number.isFinite);

    return highs.length && lows.length
      ? { low: Math.min(...lows), high: Math.max(...highs), error: null }
      : { low: null, high: null, error: error || 'Price range is not available.' };
  });
}

async function findSymbols(query) {
  if (Date.now() - symbolCache.loadedAt > SYMBOLS_TTL_MS) {
    const { data, error } = await binanceGet('exchangeInfo', {
      permissions: 'SPOT',
      symbolStatus: 'TRADING',
      showPermissionSets: 'false'
    });

    if (error) {
      throw new Error(error);
    }

    symbolCache = {
      loadedAt: Date.now(),
      symbols: data.symbols
        .filter((item) => item.quoteAsset === 'USDT')
        .map((item) => ({ baseSymbol: item.baseAsset, symbol: item.symbol }))
        .sort((a, b) => a.baseSymbol.localeCompare(b.baseSymbol))
    };
  }

  const text = normalizeToken(query);
  return symbolCache.symbols.filter((item) => item.symbol.includes(text)).slice(0, 20);
}

function normalizeToken(value) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
