const state = {
  assets: [],
  buyTargets: [],
  prices: {},
  priceStats: {},
  statsPeriod: '1w',
  openAssetId: null,
  activeTab: 'portfolio',
  listView: 'compact',
  assetSort: {
    key: 'currentValue',
    direction: 'desc'
  }
};

const els = {
  assetForm: document.querySelector('#assetForm'),
  assetFormTotal: document.querySelector('#assetFormTotal'),
  targetForm: document.querySelector('#targetForm'),
  activeTargetsSection: document.querySelector('#activeTargetsSection'),
  activeTargetsGrid: document.querySelector('#activeTargetsGrid'),
  assetsBody: document.querySelector('#assetsBody'),
  targetsGrid: document.querySelector('#targetsGrid'),
  sellPositionsBody: document.querySelector('#sellPositionsBody'),
  emptyAssets: document.querySelector('#emptyAssets'),
  emptyTargets: document.querySelector('#emptyTargets'),
  emptySellPositions: document.querySelector('#emptySellPositions'),
  message: document.querySelector('#message'),
  refreshPrices: document.querySelector('#refreshPrices'),
  totalInvested: document.querySelector('#totalInvested'),
  totalValue: document.querySelector('#totalValue'),
  totalPnl: document.querySelector('#totalPnl'),
  lastUpdated: document.querySelector('#lastUpdated'),
  statsPeriod: document.querySelector('#statsPeriod'),
  detailsTemplate: document.querySelector('#detailsTemplate'),
  tokenSuggestions: document.querySelector('#tokenSuggestions'),
  exchangeSuggestions: document.querySelector('#exchangeSuggestions'),
  targetTokenSuggestions: document.querySelector('#targetTokenSuggestions'),
  sortButtons: document.querySelectorAll('.sort-button'),
  tabs: document.querySelectorAll('button[data-tab]'),
  tabPanels: document.querySelectorAll('.tab-panel'),
  numberTooltip: document.querySelector('#numberTooltip'),
  loginView: document.querySelector('#loginView'),
  loginForm: document.querySelector('#loginForm'),
  loginMessage: document.querySelector('#loginMessage'),
  appShell: document.querySelector('#appShell'),
  menuButton: document.querySelector('#menuButton'),
  menuBackdrop: document.querySelector('#menuBackdrop'),
  mainMenu: document.querySelector('#mainMenu'),
  formToggles: document.querySelectorAll('.form-toggle'),
  viewButtons: document.querySelectorAll('[data-view]'),
  sortSelect: document.querySelector('#sortSelect'),
  sortDirection: document.querySelector('#sortDirection'),
  accountSection: document.querySelector('#accountSection'),
  accountEmail: document.querySelector('#accountEmail'),
  signOut: document.querySelector('#signOut'),
  importButton: document.querySelector('#importButton'),
  importFile: document.querySelector('#importFile'),
  showActiveTargets: document.querySelector('#showActiveTargets'),
  lightTheme: document.querySelector('#lightTheme'),
  themeButton: document.querySelector('#themeButton'),
  addButton: document.querySelector('#addButton')
};

let symbolSearchTimer = null;
let targetSymbolSearchTimer = null;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) {
    return '-';
  }

  const abs = Math.abs(value);

  if (abs > 0 && abs < 1) {
    const [mantissa, exponent] = abs.toExponential(3).split('e');
    const leadingZeros = -Number(exponent) - 1;

    // 0.00000507 -> 0.0₅507: collapse long runs of zeros after the decimal point.
    if (leadingZeros >= 3) {
      const significant = mantissa.replace('.', '').replace(/0+$/, '');
      const subscript = String(leadingZeros).replace(/[0-9]/g, (digit) => '₀₁₂₃₄₅₆₇₈₉'[digit]);
      return `${value < 0 ? '-' : ''}0.0${subscript}${significant}`;
    }
  }

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: abs < 1 ? Math.max(digits, 4) : digits
  }).format(value);
}

function formatMoney(value) {
  return `${formatNumber(value, 2)} USDT`;
}

function formatPrice(value) {
  return `${formatNumber(value, 8)} USDT`;
}

function formatCompact(value) {
  const abs = Math.abs(value);

  if (abs >= 1e9) {
    return `${formatNumber(value / 1e9, 2)}B`;
  }

  if (abs >= 1e6) {
    return `${formatNumber(value / 1e6, 2)}M`;
  }

  if (abs >= 0.001 && abs < 1) {
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 }).format(value);
  }

  return formatNumber(value, 2);
}

function formatFull(value) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: Math.abs(value) < 1 ? 12 : 8
  }).format(value);
}

function compactCell(value, unit = 'USDT') {
  return `<span data-full="${formatFull(value)} ${unit}">${formatCompact(value)}</span>`;
}

function updateAssetFormTotal() {
  const { baseSymbol, amount, price } = els.assetForm.elements;
  const amountValue = parseFloat(amount.value);
  const priceValue = parseFloat(price.value);

  if (!Number.isFinite(amountValue) || !Number.isFinite(priceValue)) {
    els.assetFormTotal.textContent = 'Total: -';
    return;
  }

  const token = baseSymbol.value.trim().toUpperCase();
  const total = document.createElement('strong');
  total.textContent = formatMoney(amountValue * priceValue);
  const detail = `${formatNumber(amountValue, 8)}${token ? ` ${token}` : ''} × ${formatNumber(priceValue, 8)}`;
  els.assetFormTotal.replaceChildren('Total: ', total, ` (${detail})`);
}

// Fills an empty Entry Price with the token's current Binance price.
async function prefillEntryPrice() {
  const { baseSymbol, price } = els.assetForm.elements;
  const token = baseSymbol.value.trim().toUpperCase();

  if (!token || price.value.trim()) {
    return;
  }

  try {
    const symbol = `${normalizeToken(token)}USDT`;
    const current = parseApiNumber((await fetchPrices([symbol]))[symbol].price);

    // Skip if the user typed a price or switched token while the request was running.
    if (!Number.isFinite(current) || price.value.trim() || baseSymbol.value.trim().toUpperCase() !== token) {
      return;
    }

    price.value = String(current);
    updateAssetFormTotal();
  } catch {
    // No prefill when the price cannot be loaded; the field stays editable.
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function getFormPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

let messageTimer;

function setMessage(text, tone = 'neutral') {
  // On phones the message floats over the page, so it has to go away by itself.
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    els.message.textContent = '';
  }, tone === 'negative' ? 12000 : 4000);
  els.message.textContent = text || '';
  els.message.className = `message ${tone}`;
}

function fillPurchaseForm(form, purchase) {
  form.elements.amount.value = purchase.amount ?? '';
  form.elements.price.value = purchase.price ?? '';
  form.elements.date.value = purchase.date || today();
  form.elements.exchange.value = purchase.exchange || '';
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));

  if (response.status === 401) {
    showLogin();
  }

  if (!response.ok) {
    throw new Error(data.error || 'Request failed.');
  }

  return data;
}

// Number(null) is 0, which would turn a missing price into a real price of zero.
function parseApiNumber(value) {
  return value === null || value === undefined ? NaN : Number(value);
}

function calculateAsset(asset) {
  const purchases = Array.isArray(asset.purchases) ? asset.purchases : [];
  const totalAmount = purchases.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalInvested = purchases.reduce((sum, item) => sum + Number(item.amount || 0) * Number(item.price || 0), 0);
  const averageEntryPrice = totalAmount > 0 ? totalInvested / totalAmount : 0;
  const priceInfo = state.prices[asset.symbol] || {};
  const currentPrice = parseApiNumber(priceInfo.price);
  const hasPrice = Number.isFinite(currentPrice);
  const currentValue = hasPrice ? totalAmount * currentPrice : null;
  const pnl = hasPrice ? currentValue - totalInvested : null;
  const pnlPercent = hasPrice && totalInvested > 0 ? (pnl / totalInvested) * 100 : null;

  return {
    totalAmount,
    totalInvested,
    averageEntryPrice,
    currentPrice,
    hasPrice,
    currentValue,
    pnl,
    pnlPercent,
    priceError: priceInfo.error
  };
}

function calculateTarget(target) {
  const priceInfo = state.prices[target.symbol] || {};
  const statsInfo = state.priceStats[target.symbol] || {};
  const currentPrice = parseApiNumber(priceInfo.price);
  const hasPrice = Number.isFinite(currentPrice);
  const low = parseApiNumber(statsInfo.low);
  const high = parseApiNumber(statsInfo.high);
  const hasStats = Number.isFinite(low) && Number.isFinite(high);
  const canBuy = hasPrice && currentPrice >= Number(target.buyFrom) && currentPrice <= Number(target.buyTo);

  return {
    currentPrice,
    hasPrice,
    low,
    high,
    hasStats,
    canBuy,
    priceError: priceInfo.error,
    statsError: statsInfo.error
  };
}

function calculatePurchasePosition(asset, purchase) {
  const priceInfo = state.prices[asset.symbol] || {};
  const currentPrice = parseApiNumber(priceInfo.price);
  const entryPrice = Number(purchase.price);
  const amount = Number(purchase.amount);
  const hasPrice = Number.isFinite(currentPrice);
  const hasPosition = Number.isFinite(entryPrice) && entryPrice > 0 && Number.isFinite(amount) && amount > 0;
  const entryValue = hasPosition ? amount * entryPrice : null;
  const currentValue = hasPrice && hasPosition ? amount * currentPrice : null;
  const profit = currentValue === null || entryValue === null ? null : currentValue - entryValue;
  const profitPercent = profit === null || entryValue === 0 ? null : (profit / entryValue) * 100;

  return {
    amount,
    entryPrice,
    currentPrice,
    entryValue,
    currentValue,
    profit,
    profitPercent,
    hasPrice,
    hasPosition
  };
}

function getProfitablePositions() {
  const positions = [];

  for (const asset of state.assets) {
    for (const purchase of asset.purchases || []) {
      const calc = calculatePurchasePosition(asset, purchase);

      if (calc.profit > 0) {
        positions.push({ asset, purchase, calc });
      }
    }
  }

  return positions.sort((a, b) => b.calc.profit - a.calc.profit);
}

function getAssetSortValue(asset, calc, key) {
  const values = {
    token: asset.baseSymbol,
    amount: calc.totalAmount,
    averageEntry: calc.averageEntryPrice,
    currentPrice: calc.hasPrice ? calc.currentPrice : null,
    invested: calc.totalInvested,
    currentValue: calc.currentValue,
    pnl: calc.pnl
  };

  return values[key];
}

function compareAssetValues(aValue, bValue) {
  if (typeof aValue === 'string' || typeof bValue === 'string') {
    return String(aValue || '').localeCompare(String(bValue || ''), 'en');
  }

  const aMissing = aValue === null || aValue === undefined || Number.isNaN(aValue);
  const bMissing = bValue === null || bValue === undefined || Number.isNaN(bValue);

  if (aMissing && bMissing) {
    return 0;
  }

  if (aMissing) {
    return 1;
  }

  if (bMissing) {
    return -1;
  }

  return Number(aValue) - Number(bValue);
}

function getSortedAssets() {
  const { key, direction } = state.assetSort;
  const multiplier = direction === 'asc' ? 1 : -1;

  return state.assets
    .map((asset, index) => ({
      asset,
      index,
      calc: calculateAsset(asset)
    }))
    .sort((a, b) => {
      // Assets without a price stay at the bottom in a fixed order, whatever the sort.
      if (!a.calc.hasPrice || !b.calc.hasPrice) {
        return b.calc.hasPrice - a.calc.hasPrice || a.index - b.index;
      }

      const result = compareAssetValues(
        getAssetSortValue(a.asset, a.calc, key),
        getAssetSortValue(b.asset, b.calc, key)
      );

      return result === 0 ? a.index - b.index : result * multiplier;
    });
}

function renderSortButtons() {
  for (const button of els.sortButtons) {
    const isActive = button.dataset.sort === state.assetSort.key;
    const indicator = button.querySelector('span');

    button.classList.toggle('active', isActive);
    indicator.textContent = isActive
      ? state.assetSort.direction === 'asc' ? 'ASC' : 'DESC'
      : '';
  }

  const ascending = state.assetSort.direction === 'asc';
  els.sortSelect.value = state.assetSort.key;
  els.sortDirection.textContent = ascending ? '↑' : '↓';
  els.sortDirection.setAttribute('aria-label', ascending ? 'Sorted ascending' : 'Sorted descending');
}

function renderSummary() {
  const totals = state.assets.reduce((acc, asset) => {
    const calc = calculateAsset(asset);
    acc.invested += calc.totalInvested;
    if (calc.hasPrice) {
      acc.value += calc.currentValue;
      acc.pricedInvested += calc.totalInvested;
    }
    return acc;
  }, { invested: 0, pricedInvested: 0, value: 0 });

  // Assets without a price are left out of PnL instead of counting as a full loss.
  const pnl = totals.value - totals.pricedInvested;
  const pnlPercent = totals.pricedInvested > 0 ? (pnl / totals.pricedInvested) * 100 : 0;

  els.totalInvested.textContent = formatMoney(totals.invested);
  els.totalValue.textContent = formatMoney(totals.value);
  els.totalPnl.textContent = `${formatMoney(pnl)} (${formatNumber(pnlPercent, 2)}%)`;
  els.totalPnl.className = pnl >= 0 ? 'positive' : 'negative';
}

function renderAssets() {
  els.assetsBody.innerHTML = '';
  els.emptyAssets.style.display = state.assets.length ? 'none' : 'block';
  renderSortButtons();

  for (const item of getSortedAssets()) {
    const { asset, calc } = item;
    const row = document.createElement('tr');
    const pnlClass = calc.pnl === null || calc.pnl >= 0 ? 'positive' : 'negative';

    const isOpen = state.openAssetId === asset.id;

    row.className = `asset-row${isOpen ? ' open' : ''}`;
    row.innerHTML = `
      <td class="cell-token">
        <div class="symbol">${asset.baseSymbol}</div>
        <div class="subtle">${asset.symbol}</div>
      </td>
      <td class="cell-amount" data-label="Amount">${compactCell(calc.totalAmount, asset.baseSymbol)}</td>
      <td class="cell-extra" data-label="Average Entry">${compactCell(calc.averageEntryPrice)}</td>
      <td class="cell-price" data-label="Current Price">${calc.hasPrice ? compactCell(calc.currentPrice) : '-'}</td>
      <td class="cell-extra" data-label="Invested">${compactCell(calc.totalInvested)}</td>
      <td class="cell-value" data-label="Current Value">${calc.currentValue === null ? '-' : compactCell(calc.currentValue)}</td>
      <td class="cell-pnl ${pnlClass}" data-label="PnL">
        ${calc.pnl === null ? '-' : `<span data-full="${formatFull(calc.pnl)} USDT (${formatNumber(calc.pnlPercent, 2)}%)">${formatCompact(calc.pnl)} (${formatNumber(Math.round(calc.pnlPercent) + 0, 0)}%)</span>`}
      </td>
      <td class="cell-toggle"><button class="button small details-toggle" type="button" aria-expanded="${isOpen}" aria-label="${asset.baseSymbol} details">${isOpen ? 'Hide' : 'Details'}</button></td>
    `;

    row.querySelector('.details-toggle').addEventListener('click', () => {
      state.openAssetId = state.openAssetId === asset.id ? null : asset.id;
      render();
    });

    els.assetsBody.append(row);

    if (state.openAssetId === asset.id) {
      els.assetsBody.append(renderDetails(asset));
    }
  }
}

function renderDetails(asset) {
  const fragment = els.detailsTemplate.content.cloneNode(true);
  const row = fragment.querySelector('.details-row');
  const purchaseForm = fragment.querySelector('.purchase-form');
  const purchases = fragment.querySelector('.purchases');

  purchaseForm.elements.date.value = today();

  purchaseForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    try {
      await api(`/api/assets/${asset.id}/purchases`, {
        method: 'POST',
        body: JSON.stringify(getFormPayload(purchaseForm))
      });
      purchaseForm.reset();
      purchaseForm.elements.date.value = today();
      setMessage('Purchase added.');
      await loadAll();
    } catch (error) {
      setMessage(error.message, 'negative');
    }
  });

  fragment.querySelector('.delete-asset').addEventListener('click', async () => {
    if (!confirm(`Delete ${asset.symbol} and all its purchases?`)) {
      return;
    }

    try {
      await api(`/api/assets/${asset.id}`, { method: 'DELETE' });
      state.openAssetId = null;
      setMessage('Asset deleted.');
      await loadAll();
    } catch (error) {
      setMessage(error.message, 'negative');
    }
  });

  for (const purchase of asset.purchases) {
    const calc = calculatePurchasePosition(asset, purchase);
    const pnlClass = calc.profit === null || calc.profit >= 0 ? 'positive' : 'negative';
    const pnlText = calc.profit === null
      ? '-'
      : `${formatMoney(calc.profit)} (${formatNumber(calc.profitPercent, 2)}%)`;
    const item = document.createElement('div');
    item.className = 'purchase-item';
    item.innerHTML = `
      <form class="purchase-edit">
        <label>
          <span>Amount</span>
          <input name="amount" type="number" inputmode="decimal" min="0" step="any" required>
        </label>
        <label>
          <span>Entry Price</span>
          <input name="price" type="number" inputmode="decimal" min="0" step="any" required>
        </label>
        <label>
          <span>Date</span>
          <input name="date" type="date" required>
        </label>
        <label>
          <span>Exchange</span>
          <input name="exchange" placeholder="Binance" autocomplete="off" list="exchangeSuggestions">
        </label>
        <button class="button small" type="submit">Save</button>
        <button class="button danger small delete-purchase" type="button">Delete</button>
      </form>
      <div class="purchase-pnl-row">
        <div>
          <span>Entry Value</span>
          <strong>${calc.entryValue === null ? '-' : formatMoney(calc.entryValue)}</strong>
        </div>
        <div>
          <span>Current Value</span>
          <strong>${calc.currentValue === null ? '-' : formatMoney(calc.currentValue)}</strong>
        </div>
        <div>
          <span>Purchase PnL</span>
          <strong class="${pnlClass}">${pnlText}</strong>
        </div>
      </div>
    `;

    const editForm = item.querySelector('.purchase-edit');
    fillPurchaseForm(editForm, purchase);

    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      try {
        await api(`/api/assets/${asset.id}/purchases/${purchase.id}`, {
          method: 'PUT',
          body: JSON.stringify(getFormPayload(editForm))
        });
        setMessage('Purchase updated.');
        await loadAll();
      } catch (error) {
        setMessage(error.message, 'negative');
      }
    });

    item.querySelector('.delete-purchase').addEventListener('click', async () => {
      if (!confirm('Delete this purchase?')) {
        return;
      }

      try {
        await api(`/api/assets/${asset.id}/purchases/${purchase.id}`, { method: 'DELETE' });
        setMessage('Purchase deleted.');
        await loadAll();
      } catch (error) {
        setMessage(error.message, 'negative');
      }
    });

    purchases.append(item);
  }

  return row;
}

function renderTargets() {
  els.targetsGrid.innerHTML = '';
  els.emptyTargets.style.display = state.buyTargets.length ? 'none' : 'block';

  for (const target of state.buyTargets) {
    const calc = calculateTarget(target);
    const card = document.createElement('article');
    const statusClass = calc.priceError ? 'error' : calc.canBuy ? 'buy' : 'wait';
    const statusText = calc.priceError || (calc.canBuy ? 'BUY ALLOWED' : 'DO NOT BUY');

    card.className = 'target-card';
    card.innerHTML = `
      <div class="target-head">
        <div>
          <div class="symbol">${target.baseSymbol}</div>
          <div class="subtle">${target.symbol}</div>
        </div>
        <span class="badge ${statusClass}">${statusText}</span>
      </div>
      <div class="target-price">
        <span>Current Price</span>
        <strong>${calc.hasPrice ? formatPrice(calc.currentPrice) : '-'}</strong>
      </div>
      <form class="target-edit">
        <label>
          <span>Buy From</span>
          <input name="buyFrom" type="number" inputmode="decimal" min="0" step="any" required>
        </label>
        <label>
          <span>Buy To</span>
          <input name="buyTo" type="number" inputmode="decimal" min="0" step="any" required>
        </label>
        <button class="button small" type="submit">Save</button>
        <button class="button danger small delete-target" type="button">Delete</button>
      </form>
      <div class="target-stats-row">
        <div class="target-range-stat">
          <span>${state.statsPeriod.toUpperCase()} Low</span>
          <strong>${calc.hasStats ? formatPrice(calc.low) : '-'}</strong>
        </div>
        <div class="target-range-stat">
          <span>${state.statsPeriod.toUpperCase()} High</span>
          <strong>${calc.hasStats ? formatPrice(calc.high) : '-'}</strong>
        </div>
      </div>
    `;

    const editForm = card.querySelector('.target-edit');
    editForm.elements.buyFrom.value = target.buyFrom;
    editForm.elements.buyTo.value = target.buyTo;

    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      try {
        await api(`/api/buy-targets/${target.id}`, {
          method: 'PUT',
          body: JSON.stringify(getFormPayload(editForm))
        });
        setMessage('Buy target updated.');
        await loadAll();
      } catch (error) {
        setMessage(error.message, 'negative');
      }
    });

    card.querySelector('.delete-target').addEventListener('click', async () => {
      if (!confirm(`Delete buy target for ${target.symbol}?`)) {
        return;
      }

      try {
        await api(`/api/buy-targets/${target.id}`, { method: 'DELETE' });
        setMessage('Buy target deleted.');
        await loadAll();
      } catch (error) {
        setMessage(error.message, 'negative');
      }
    });

    els.targetsGrid.append(card);
  }
}

function renderActiveTargets() {
  const activeTargets = state.buyTargets
    .map((target) => ({
      target,
      calc: calculateTarget(target)
    }))
    .filter((item) => item.calc.canBuy);

  els.activeTargetsGrid.innerHTML = '';
  els.activeTargetsSection.style.display = activeTargets.length ? 'block' : 'none';

  for (const { target, calc } of activeTargets) {
    const card = document.createElement('article');
    card.className = 'active-target-card';
    card.innerHTML = `
      <div class="active-target-row">
        <span class="symbol">${target.baseSymbol}</span>
        <strong>${formatPrice(calc.currentPrice)}</strong>
      </div>
      <div class="active-target-row subtle">
        <span>Range</span>
        <span>${formatNumber(Number(target.buyFrom), 8)} - ${formatPrice(Number(target.buyTo))}</span>
      </div>
    `;
    els.activeTargetsGrid.append(card);
  }
}

function renderSellPositions() {
  const positions = getProfitablePositions();
  els.sellPositionsBody.innerHTML = '';
  els.emptySellPositions.style.display = positions.length ? 'none' : 'block';

  for (const { asset, purchase, calc } of positions) {
    const row = document.createElement('tr');
    row.className = 'sell-position-row';
    row.innerHTML = `
      <td class="cell-token">
        <div class="symbol">${asset.baseSymbol}</div>
        <div class="subtle">${asset.symbol}</div>
      </td>
      <td class="cell-amount" data-label="Amount">${formatNumber(calc.amount, 8)}</td>
      <td class="cell-price" data-label="Entry Price">${formatPrice(calc.entryPrice)}</td>
      <td class="cell-extra" data-label="Current Price">${formatPrice(calc.currentPrice)}</td>
      <td class="cell-extra" data-label="Entry Value">${formatMoney(calc.entryValue)}</td>
      <td class="cell-extra" data-label="Current Value">${formatMoney(calc.currentValue)}</td>
      <td class="cell-pnl positive" data-label="Profit Now">${formatMoney(calc.profit)} (${formatNumber(calc.profitPercent, 2)}%)</td>
      <td class="cell-exchange" data-label="Exchange">${escapeHtml(purchase.exchange || '-')}</td>
      <td class="cell-extra" data-label="Date">${escapeHtml(purchase.date || '-')}</td>
    `;
    els.sellPositionsBody.append(row);
  }
}

function showNumberTooltip(target) {
  const { numberTooltip } = els;
  numberTooltip.textContent = target.dataset.full;
  numberTooltip.hidden = false;

  const rect = target.getBoundingClientRect();
  const box = numberTooltip.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - box.width - 8);
  const top = rect.top - box.height - 6;

  numberTooltip.style.left = `${Math.max(left, 8)}px`;
  numberTooltip.style.top = `${top < 8 ? rect.bottom + 6 : top}px`;
}

function updateNumberTooltip(event) {
  const target = event.target.closest('[data-full]');

  if (target) {
    showNumberTooltip(target);
  } else {
    els.numberTooltip.hidden = true;
  }
}

function renderExchangeSuggestions() {
  // One entry per exchange, case-insensitive, keeping the first spelling seen.
  const exchanges = new Map();

  for (const asset of state.assets) {
    for (const purchase of asset.purchases) {
      const name = (purchase.exchange || '').trim();

      if (name && !exchanges.has(name.toLowerCase())) {
        exchanges.set(name.toLowerCase(), name);
      }
    }
  }

  els.exchangeSuggestions.replaceChildren(...[...exchanges.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      const option = document.createElement('option');
      option.value = name;
      return option;
    }));
}

function render() {
  els.numberTooltip.hidden = true;
  renderExchangeSuggestions();
  renderSummary();
  renderActiveTargets();
  renderAssets();
  renderTargets();
  renderSellPositions();
}

async function loadAssets() {
  const data = await api('/api/assets');
  state.assets = data.assets || [];
}

async function loadBuyTargets() {
  const data = await api('/api/buy-targets');
  state.buyTargets = data.buyTargets || [];
}

async function loadPrices() {
  state.prices = await fetchPrices([...state.assets, ...state.buyTargets].map((item) => item.symbol));
  els.lastUpdated.textContent = `Updated: ${new Date().toLocaleTimeString('en-US')}`;
}

async function loadPriceStats() {
  state.priceStats = await fetchPriceStats(state.buyTargets.map((target) => target.symbol), state.statsPeriod);
}

async function loadAll() {
  try {
    await loadAssets();
    await loadBuyTargets();
    await loadPrices();
    await loadPriceStats();
    render();
  } catch (error) {
    setMessage(error.message, 'negative');
    render();
  }
}

// Offered in the Token fields while they are empty.
const DEFAULT_TOKENS = ['BTC', 'ETH', 'LINK', 'SOL'];

function showDefaultTokens(datalist) {
  datalist.replaceChildren(...DEFAULT_TOKENS.map((baseSymbol) => {
    const option = document.createElement('option');
    option.value = baseSymbol;
    option.label = `${baseSymbol}USDT`;
    return option;
  }));
}

async function searchSymbols(query, datalist) {
  if (!datalist) {
    return;
  }

  if (!query || query.trim().length < 1) {
    showDefaultTokens(datalist);
    return;
  }

  try {
    const symbols = await findSymbols(query);
    datalist.innerHTML = '';

    for (const item of symbols) {
      const option = document.createElement('option');
      option.value = item.baseSymbol;
      option.label = item.symbol;
      datalist.append(option);
    }
  } catch (error) {
    setMessage(error.message, 'negative');
  }
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  els.appShell.dataset.tab = tabName;
  setMenuOpen(false);

  for (const tab of els.tabs) {
    tab.classList.toggle('active', tab.dataset.tab === tabName);
  }

  for (const panel of els.tabPanels) {
    const isActive = panel.id === `${tabName}Panel`;
    panel.classList.toggle('active', isActive);
  }
}

els.assetForm.elements.date.value = today();
showDefaultTokens(els.tokenSuggestions);
showDefaultTokens(els.targetTokenSuggestions);

els.assetForm.elements.baseSymbol.addEventListener('input', (event) => {
  clearTimeout(symbolSearchTimer);
  symbolSearchTimer = setTimeout(() => searchSymbols(event.target.value, els.tokenSuggestions), 250);
});

els.targetForm.elements.baseSymbol.addEventListener('input', (event) => {
  clearTimeout(targetSymbolSearchTimer);
  targetSymbolSearchTimer = setTimeout(() => searchSymbols(event.target.value, els.targetTokenSuggestions), 250);
});

els.assetForm.addEventListener('input', updateAssetFormTotal);

// A pick from the suggestions arrives as a non-typing input event; blur arrives as change.
els.assetForm.elements.baseSymbol.addEventListener('input', (event) => {
  if (!(event instanceof InputEvent) || event.inputType === 'insertReplacementText') {
    prefillEntryPrice();
  }
});
els.assetForm.elements.baseSymbol.addEventListener('change', prefillEntryPrice);

els.assetForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  try {
    await api('/api/assets', {
      method: 'POST',
      body: JSON.stringify(getFormPayload(els.assetForm))
    });
    const date = els.assetForm.elements.date.value;
    els.assetForm.reset();
    els.assetForm.elements.date.value = date || today();
    updateAssetFormTotal();
    showDefaultTokens(els.tokenSuggestions);
    setMessage('Purchase saved.');
    await loadAll();
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

els.targetForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  try {
    await api('/api/buy-targets', {
      method: 'POST',
      body: JSON.stringify(getFormPayload(els.targetForm))
    });
    els.targetForm.reset();
    showDefaultTokens(els.targetTokenSuggestions);
    setMessage('Buy target saved.');
    await loadAll();
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

els.refreshPrices.addEventListener('click', async () => {
  try {
    await loadPrices();
    await loadPriceStats();
    render();
    setMessage('Prices refreshed.');
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

els.statsPeriod.addEventListener('change', async (event) => {
  state.statsPeriod = event.target.value;

  try {
    await loadPriceStats();
    render();
    setMessage('Price range updated.');
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

for (const tab of els.tabs) {
  tab.addEventListener('click', () => {
    setActiveTab(tab.dataset.tab);
    window.scrollTo(0, 0);
  });
}

for (const button of els.sortButtons) {
  button.addEventListener('click', () => {
    const key = button.dataset.sort;

    if (state.assetSort.key === key) {
      state.assetSort.direction = state.assetSort.direction === 'asc' ? 'desc' : 'asc';
    } else {
      state.assetSort.key = key;
      state.assetSort.direction = key === 'token' ? 'asc' : 'desc';
    }

    render();
  });
}

document.addEventListener('mouseover', updateNumberTooltip);
document.addEventListener('click', updateNumberTooltip);
window.addEventListener('scroll', () => {
  els.numberTooltip.hidden = true;
}, true);

// The menu is a slide-out drawer on phones and a plain tab row on wide screens.
function setMenuOpen(isOpen) {
  els.mainMenu.classList.toggle('open', isOpen);
  els.menuBackdrop.hidden = !isOpen;
  els.menuButton.setAttribute('aria-expanded', String(isOpen));
}

function setListView(view) {
  state.listView = view === 'detailed' ? 'detailed' : 'compact';
  els.appShell.dataset.listView = state.listView;

  for (const button of els.viewButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.view === state.listView));
  }
}

els.menuButton.addEventListener('click', () => {
  const isOpen = els.menuButton.getAttribute('aria-expanded') !== 'true';
  setMenuOpen(isOpen);

  if (isOpen) {
    els.mainMenu.querySelector('.tab.active').focus({ preventScroll: true });
  }
});
els.menuBackdrop.addEventListener('click', () => setMenuOpen(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && els.menuButton.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false);
    els.menuButton.focus();
  }
});

function setFormOpen(button, isOpen) {
  button.closest('.panel').classList.toggle('form-open', isOpen);
  button.textContent = isOpen ? 'Close' : 'Add';
  button.setAttribute('aria-expanded', String(isOpen));
}

for (const button of els.formToggles) {
  button.addEventListener('click', () => {
    setFormOpen(button, button.getAttribute('aria-expanded') !== 'true');
  });
}

// On the Buy screen it adds a target, everywhere else a purchase.
els.addButton.addEventListener('click', () => {
  const isTarget = state.activeTab === 'buyTargets';
  const form = isTarget ? els.targetForm : els.assetForm;

  if (!isTarget) {
    setActiveTab('portfolio');
  }

  const panel = form.closest('.panel');
  setFormOpen(panel.querySelector('.form-toggle'), true);
  panel.scrollIntoView();
  form.elements.baseSymbol.focus({ preventScroll: true });
});

for (const button of els.viewButtons) {
  button.addEventListener('click', () => {
    setListView(button.dataset.view);

    saveSetting('listView', state.listView);
  });
}

els.sortSelect.addEventListener('change', () => {
  state.assetSort.key = els.sortSelect.value;
  state.assetSort.direction = state.assetSort.key === 'token' ? 'asc' : 'desc';
  render();
});

els.sortDirection.addEventListener('click', () => {
  state.assetSort.direction = state.assetSort.direction === 'asc' ? 'desc' : 'asc';
  render();
});

els.importButton.addEventListener('click', () => els.importFile.click());

els.importFile.addEventListener('change', async () => {
  const [file] = els.importFile.files;
  els.importFile.value = '';

  if (!file || !confirm(`Replace ALL current purchases and buy targets with "${file.name}"?`)) {
    return;
  }

  try {
    const result = await api('/api/import', { method: 'POST', body: await file.text() });
    setMessage(`Imported ${result.assets} assets and ${result.buyTargets} buy targets.`);
    await loadAll();
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

function showLogin() {
  // Drop the portfolio from memory and from the page.
  Object.assign(state, { assets: [], buyTargets: [], prices: {}, priceStats: {}, openAssetId: null });
  render();
  els.appShell.hidden = true;
  els.loginView.hidden = false;
}

function showApp(email) {
  els.loginView.hidden = true;
  els.appShell.hidden = false;
  els.accountSection.hidden = !email;
  els.accountEmail.textContent = email || '';
  setMessage('');
  return loadAll();
}

els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = els.loginForm.querySelector('button');
  button.disabled = true;
  els.loginMessage.textContent = 'Signing in...';
  els.loginMessage.className = 'message';

  try {
    const { email } = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify(getFormPayload(els.loginForm))
    });
    els.loginForm.reset();
    els.loginMessage.textContent = '';
    setActiveTab('portfolio');
    await showApp(email);
  } catch (error) {
    els.loginMessage.textContent = error.message;
    els.loginMessage.className = 'message negative';
  } finally {
    button.disabled = false;
  }
});

els.signOut.addEventListener('click', async () => {
  try {
    await api('/api/logout', { method: 'POST' });
    showLogin();
  } catch (error) {
    setMessage(error.message, 'negative');
  }
});

async function start() {
  try {
    const session = await api('/api/session');

    if (session.loginRequired && !session.email) {
      showLogin();
    } else {
      await showApp(session.email);
    }
  } catch (error) {
    els.appShell.hidden = false;
    setMessage(error.message, 'negative');
  }
}

els.showActiveTargets.checked = readSetting('showActiveTargets') !== 'no';
els.activeTargetsSection.hidden = !els.showActiveTargets.checked;
els.showActiveTargets.addEventListener('change', () => {
  els.activeTargetsSection.hidden = !els.showActiveTargets.checked;
  saveSetting('showActiveTargets', els.showActiveTargets.checked ? 'yes' : 'no');
});

function setTheme(theme) {
  applyTheme(theme);
  saveSetting('theme', theme);
  els.lightTheme.checked = theme === 'light';
}

els.lightTheme.checked = document.documentElement.dataset.theme === 'light';
els.lightTheme.addEventListener('change', () => setTheme(els.lightTheme.checked ? 'light' : 'dark'));
els.themeButton.addEventListener('click', () => {
  setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
});

setListView(readSetting('listView'));
setActiveTab(state.activeTab);
start();
