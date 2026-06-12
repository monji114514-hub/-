const STORAGE_KEY = 'fetalMovementRecords.v1';
const SETTINGS_KEY = 'fetalMovementSettings.v1';
const BACKUP_VERSION = 1;
const RECORD_COOLDOWN_MS = 900;

const els = {
  todayDate: document.getElementById('todayDate'),
  todayCount: document.getElementById('todayCount'),
  pregnancyWeek: document.getElementById('pregnancyWeek'),
  recordButton: document.getElementById('recordButton'),
  quickUndoButton: document.getElementById('quickUndoButton'),
  lastRecordedText: document.getElementById('lastRecordedText'),
  recordList: document.getElementById('recordList'),
  undoButton: document.getElementById('undoButton'),
  rangeSelect: document.getElementById('rangeSelect'),
  chart: document.getElementById('chart'),
  summaryTable: document.getElementById('summaryTable'),
  userNameInput: document.getElementById('userNameInput'),
  dueDateInput: document.getElementById('dueDateInput'),
  saveSettingsButton: document.getElementById('saveSettingsButton'),
  exportCsvButton: document.getElementById('exportCsvButton'),
  exportJsonButton: document.getElementById('exportJsonButton'),
  importJsonButton: document.getElementById('importJsonButton'),
  importJsonInput: document.getElementById('importJsonInput'),
  clearAllButton: document.getElementById('clearAllButton'),
  toast: document.getElementById('toast'),
  installButton: document.getElementById('installButton'),
};

let records = normalizeRecords(loadJson(STORAGE_KEY, []));
let settings = normalizeSettings(loadJson(SETTINGS_KEY, { userName: '本人', dueDate: '' }));
let deferredInstallPrompt = null;
let canRecord = true;

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.error(error);
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(error);
    showToast('保存できませんでした。端末の空き容量やブラウザ設定を確認してください。');
    return false;
  }
}

function normalizeRecords(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((record) => {
      if (!record || typeof record !== 'object') return null;
      const recordedAt = typeof record.recordedAt === 'string' ? record.recordedAt : '';
      const date = typeof record.date === 'string' ? record.date : '';
      const parsedDate = recordedAt ? new Date(recordedAt) : null;
      if (!date || !recordedAt || Number.isNaN(parsedDate.getTime())) return null;
      return {
        id: typeof record.id === 'string' && record.id ? record.id : createId(),
        recordedAt,
        date,
        time: typeof record.time === 'string' && record.time ? record.time : formatTime(parsedDate),
        createdBy: typeof record.createdBy === 'string' && record.createdBy ? record.createdBy : '本人',
        createdAt: typeof record.createdAt === 'string' && record.createdAt ? record.createdAt : recordedAt,
      };
    })
    .filter(Boolean);
}

function normalizeSettings(value) {
  const input = value && typeof value === 'object' ? value : {};
  return {
    userName: typeof input.userName === 'string' && input.userName.trim() ? input.userName.trim() : '本人',
    dueDate: isDateKey(input.dueDate) ? input.dueDate : '',
  };
}

function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseLocalDate(value);
  return toDateKey(date) === value;
}

function createId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateJa(date) {
  return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(date);
}

function formatTime(date) {
  return new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit' }).format(date);
}

function parseLocalDate(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date, amount) {
  const copied = new Date(date);
  copied.setDate(copied.getDate() + amount);
  return copied;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  window.setTimeout(() => els.toast.classList.remove('show'), 1800);
}

function replaceRecords(nextRecords, message) {
  const normalized = normalizeRecords(nextRecords);
  if (!saveJson(STORAGE_KEY, normalized)) return false;
  records = normalized;
  render();
  if (message) showToast(message);
  return true;
}

function recordMovement() {
  if (!canRecord) {
    showToast('少し待ってからもう一度記録してください');
    return;
  }

  const now = new Date();
  const record = {
    id: createId(),
    recordedAt: now.toISOString(),
    date: toDateKey(now),
    time: formatTime(now),
    createdBy: settings.userName || '本人',
    createdAt: now.toISOString(),
  };

  if (!replaceRecords([...records, record], `${record.time} に記録しました`)) return;
  canRecord = false;
  els.recordButton.disabled = true;
  window.setTimeout(() => {
    canRecord = true;
    els.recordButton.disabled = false;
  }, RECORD_COOLDOWN_MS);
}

function deleteRecord(id) {
  const target = records.find((record) => record.id === id);
  if (!target) return;
  if (!confirm(`${target.time} の記録を削除しますか？`)) return;
  replaceRecords(records.filter((record) => record.id !== id), '記録を削除しました');
}

function undoLastToday() {
  const todayKey = toDateKey(new Date());
  const todaysRecords = records
    .filter((record) => record.date === todayKey)
    .sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));
  if (!todaysRecords.length) return;
  const latest = todaysRecords[0];
  replaceRecords(records.filter((record) => record.id !== latest.id), `${latest.time} の記録を削除しました`);
}

function getSummary() {
  const map = new Map();
  for (const record of records) {
    if (!map.has(record.date)) {
      map.set(record.date, { date: record.date, count: 0, first: record.recordedAt, last: record.recordedAt });
    }
    const item = map.get(record.date);
    item.count += 1;
    if (new Date(record.recordedAt) < new Date(item.first)) item.first = record.recordedAt;
    if (new Date(record.recordedAt) > new Date(item.last)) item.last = record.recordedAt;
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function fillSummaryRange(start, end, summaryMap) {
  const result = [];
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const key = toDateKey(d);
    result.push(summaryMap.get(key) || { date: key, count: 0, first: null, last: null });
  }
  return result;
}

function getSummaryForRange() {
  const range = els.rangeSelect.value;
  const summary = getSummary();
  const summaryMap = new Map(summary.map((item) => [item.date, item]));
  const today = new Date();

  if (range === 'all') {
    if (!summary.length) return [];
    const firstDate = parseLocalDate(summary[0].date);
    return fillSummaryRange(firstDate, today, summaryMap);
  }

  const days = Number(range);
  const start = addDays(today, -(days - 1));
  return fillSummaryRange(start, today, summaryMap);
}

function renderHome() {
  const today = new Date();
  const todayKey = toDateKey(today);
  const todaysRecords = records
    .filter((record) => record.date === todayKey)
    .sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));

  els.todayDate.textContent = formatDateJa(today);
  els.todayCount.textContent = String(todaysRecords.length);
  els.undoButton.disabled = todaysRecords.length === 0;
  els.quickUndoButton.classList.toggle('hidden', todaysRecords.length === 0);

  if (todaysRecords.length) {
    els.lastRecordedText.textContent = `直近の記録：${todaysRecords[0].time}`;
  } else {
    els.lastRecordedText.textContent = 'まだ記録がありません';
  }

  renderPregnancyWeek(today);
}

function renderPregnancyWeek(today) {
  if (!settings.dueDate) {
    els.pregnancyWeek.classList.add('hidden');
    return;
  }

  const due = parseLocalDate(settings.dueDate);
  const daysFromDue = Math.floor((today - due) / (1000 * 60 * 60 * 24));
  if (daysFromDue > 0) {
    els.pregnancyWeek.textContent = `予定日から${daysFromDue}日`;
    els.pregnancyWeek.classList.remove('hidden');
    return;
  }

  const conceptionStart = addDays(due, -280);
  const diffDays = Math.floor((today - conceptionStart) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    els.pregnancyWeek.classList.add('hidden');
    return;
  }
  const weeks = Math.floor(diffDays / 7);
  const days = diffDays % 7;
  els.pregnancyWeek.textContent = `${weeks}週${days}日`;
  els.pregnancyWeek.classList.remove('hidden');
}

function renderRecords() {
  const todayKey = toDateKey(new Date());
  const todaysRecords = records
    .filter((record) => record.date === todayKey)
    .sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));

  if (!todaysRecords.length) {
    els.recordList.innerHTML = '<li class="muted">今日の記録はまだありません。</li>';
    return;
  }

  els.recordList.innerHTML = todaysRecords.map((record) => `
    <li class="record-item">
      <div>
        <div class="record-time">${record.time}</div>
        <div class="record-meta">記録者：${escapeHtml(record.createdBy || '本人')}</div>
      </div>
      <button class="delete-button" type="button" data-id="${escapeHtml(record.id)}">削除</button>
    </li>
  `).join('');
}

function renderTrend() {
  const summary = getSummaryForRange();
  const maxCount = Math.max(1, ...summary.map((item) => item.count));

  if (!summary.length) {
    els.chart.innerHTML = '<p class="muted">記録がありません。</p>';
    els.summaryTable.innerHTML = '';
    return;
  }

  els.chart.innerHTML = summary.map((item) => {
    const height = Math.max(4, Math.round((item.count / maxCount) * 150));
    const date = parseLocalDate(item.date);
    const label = `${date.getMonth() + 1}/${date.getDate()}`;
    return `
      <div class="bar-wrap" title="${item.date}: ${item.count}回">
        <div class="bar-count">${item.count}</div>
        <div class="bar" style="height:${height}px"></div>
        <div class="bar-label">${label}</div>
      </div>
    `;
  }).join('');

  els.summaryTable.innerHTML = [...summary].reverse().map((item) => `
    <tr>
      <td>${item.date}</td>
      <td>${item.count}回</td>
      <td>${item.first ? formatTime(new Date(item.first)) : '-'}</td>
      <td>${item.last ? formatTime(new Date(item.last)) : '-'}</td>
    </tr>
  `).join('');
}

function renderSettings() {
  els.userNameInput.value = settings.userName || '';
  els.dueDateInput.value = settings.dueDate || '';
}

function saveSettings() {
  const nextSettings = normalizeSettings({
    userName: els.userNameInput.value,
    dueDate: els.dueDateInput.value,
  });
  if (!saveJson(SETTINGS_KEY, nextSettings)) return;
  settings = nextSettings;
  render();
  showToast('設定を保存しました');
}

function exportCsv() {
  const header = ['id', 'recordedAt', 'date', 'time', 'createdBy'];
  const rows = records
    .slice()
    .sort((a, b) => new Date(a.recordedAt) - new Date(b.recordedAt))
    .map((record) => header.map((key) => csvEscape(record[key] || '')).join(','));
  downloadBlob('\uFEFF' + [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8', `胎動ログ_${toDateKey(new Date())}.csv`);
  showToast('CSVを出力しました');
}

function exportJson() {
  const payload = {
    app: 'fetal-movement-log',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    records,
  };
  downloadBlob(JSON.stringify(payload, null, 2), 'application/json;charset=utf-8', `胎動ログ_backup_${toDateKey(new Date())}.json`);
  showToast('バックアップを出力しました');
}

function importJsonFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.addEventListener('load', () => {
    try {
      const payload = JSON.parse(String(reader.result || ''));
      const nextRecords = normalizeRecords(payload.records);
      const nextSettings = normalizeSettings(payload.settings);
      if (!Array.isArray(payload.records)) throw new Error('records is not an array');
      if (!confirm(`バックアップから${nextRecords.length}件の記録を復元します。現在の記録は置き換わります。`)) return;
      if (!saveJson(STORAGE_KEY, nextRecords)) return;
      if (!saveJson(SETTINGS_KEY, nextSettings)) return;
      records = nextRecords;
      settings = nextSettings;
      render();
      showToast('バックアップを復元しました');
    } catch (error) {
      console.error(error);
      showToast('バックアップファイルを読み込めませんでした');
    }
  });
  reader.readAsText(file);
}

function downloadBlob(content, type, filename) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(value) {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function clearAllRecords() {
  if (!records.length) {
    showToast('削除する記録がありません');
    return;
  }
  if (!confirm('すべての胎動記録を削除しますか？この操作は元に戻せません。')) return;
  replaceRecords([], '全記録を削除しました');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-button').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.remove('active'));
  document.getElementById(`${tabName}Tab`).classList.add('active');
}

function render() {
  renderHome();
  renderRecords();
  renderTrend();
  renderSettings();
}

function bindEvents() {
  els.recordButton.addEventListener('click', recordMovement);
  els.undoButton.addEventListener('click', undoLastToday);
  els.quickUndoButton.addEventListener('click', undoLastToday);
  els.rangeSelect.addEventListener('change', renderTrend);
  els.saveSettingsButton.addEventListener('click', saveSettings);
  els.exportCsvButton.addEventListener('click', exportCsv);
  els.exportJsonButton.addEventListener('click', exportJson);
  els.importJsonButton.addEventListener('click', () => els.importJsonInput.click());
  els.importJsonInput.addEventListener('change', importJsonFile);
  els.clearAllButton.addEventListener('click', clearAllRecords);

  els.recordList.addEventListener('click', (event) => {
    const button = event.target.closest('.delete-button');
    if (button) deleteRecord(button.dataset.id);
  });

  document.querySelectorAll('.tab-button').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    els.installButton.classList.remove('hidden');
  });

  els.installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    els.installButton.classList.add('hidden');
  });
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./service-worker.js');
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          showToast('新しいバージョンを準備しました。再読み込みで反映されます。');
        }
      });
    });
  } catch (error) {
    console.error('Service Worker registration failed', error);
  }
}

bindEvents();
render();
registerServiceWorker();
