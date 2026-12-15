// Runs before the page is drawn, so a saved light theme does not flash dark first.
// Display settings are kept per device.
function readSetting(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage is blocked: the choice lasts until reload.
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f3f5f4' : '#101214';
}

applyTheme(readSetting('theme') === 'light' ? 'light' : 'dark');
