import { ALL_IDS, GROUPS, PRESETS, fmtBytes, isItemAvailable, renderCanvas } from '/renderer.js';

const STORAGE_KEY = 'gg_explored_web_exporter_v1';
const USER_ID_RE = /^[a-f0-9]{24}$/i;

const formEl = document.getElementById('lookup-form');
const inputEl = document.getElementById('explored-input');
const fetchBtn = document.getElementById('fetch-btn');
const errorEl = document.getElementById('error-msg');
const checklistEl = document.getElementById('checklist');
const stageEl = document.getElementById('stage');
const dimsEl = document.getElementById('dims-label');
const shareBtn = document.getElementById('share-btn');
const copyBtn = document.getElementById('copy-btn');
const dlBtn = document.getElementById('download-btn');

const imgCache = new Map();
const canvas = document.createElement('canvas');
const selected = loadSelected();
let currentBundle = null;
let currentUserId = null;
let lastBlob = null;
let renderSeq = 0;

function loadSelected() {
  const defaults = Object.fromEntries(ALL_IDS.map((id) => [id, true]));
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return saved && typeof saved === 'object' ? { ...defaults, ...saved } : defaults;
  } catch {
    return defaults;
  }
}

function saveSelected() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
  } catch { /* ignore */ }
}

function extractUserId(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (USER_ID_RE.test(trimmed)) return trimmed.toLowerCase();
  const match = trimmed.match(/geoguessr\.com\/(?:explored|user)\/([a-f0-9]{24})(?:[/?#]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (imgCache.has(url)) return imgCache.get(url);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  imgCache.set(url, p);
  return p;
}

function showError(msg) {
  if (!msg) {
    errorEl.hidden = true;
    errorEl.textContent = '';
    return;
  }
  errorEl.hidden = false;
  errorEl.textContent = msg;
}

function rerenderCanvas() {
  if (!currentBundle) return;
  const meta = renderCanvas(canvas, currentBundle, selected);
  const seq = ++renderSeq;
  lastBlob = null;
  dimsEl.textContent = `${meta.width} × ${meta.height} px`;
  canvas.toBlob((blob) => {
    if (seq !== renderSeq || !blob) return;
    lastBlob = blob;
    dimsEl.textContent = `${meta.width} × ${meta.height} px  ·  ${fmtBytes(blob.size)} PNG`;
  }, 'image/png');
}

function renderChecklist() {
  checklistEl.innerHTML = '';
  const w = currentBundle?.wrapped;
  GROUPS.forEach((group) => {
    const box = document.createElement('div');
    box.className = 'group';

    const availItems = w ? group.items.filter((i) => isItemAvailable(i.id, w)) : group.items;
    const allChecked = availItems.length > 0 && availItems.every((i) => selected[i.id]);

    const head = document.createElement('div');
    head.className = 'group-head';
    head.innerHTML = `<span class="group-title">${group.title}</span><button type="button" class="group-toggle">${allChecked ? 'Uncheck' : 'Check all'}</button>`;
    head.querySelector('button').addEventListener('click', () => {
      group.items.forEach((i) => { selected[i.id] = !allChecked; });
      saveSelected();
      renderChecklist();
      rerenderCanvas();
    });
    box.appendChild(head);

    group.items.forEach((item) => {
      const avail = !w || isItemAvailable(item.id, w);
      const lbl = document.createElement('label');
      lbl.className = `item${avail ? '' : ' disabled'}`;
      lbl.innerHTML = `
        <input type="checkbox" ${selected[item.id] && avail ? 'checked' : ''} ${avail ? '' : 'disabled'} />
        <span class="item-text">
          <span class="item-label">${item.label}</span>
          <span class="item-hint">${avail ? item.hint : 'No 2026 data for this player'}</span>
        </span>
      `;
      lbl.querySelector('input').addEventListener('change', (e) => {
        selected[item.id] = e.target.checked;
        saveSelected();
        renderChecklist();
        rerenderCanvas();
      });
      box.appendChild(lbl);
    });

    checklistEl.appendChild(box);
  });
}

async function loadPlayer(rawInput, pushHistory = true) {
  const userId = extractUserId(rawInput);
  if (!userId) {
    showError('Please paste a valid GeoGuessr Explored link (e.g. https://www.geoguessr.com/explored/<id>) or 24-character user ID.');
    return;
  }

  showError('');
  fetchBtn.disabled = true;
  fetchBtn.textContent = 'Loading…';
  dimsEl.textContent = 'Fetching Explored 2026 stats…';
  stageEl.innerHTML = '<div class="empty-state"><p class="empty-title">Loading Explored 2026 stats…</p><p class="empty-sub">Fetching data, avatars, and flags.</p></div>';
  shareBtn.disabled = true;
  copyBtn.disabled = true;
  dlBtn.disabled = true;

  try {
    const res = await fetch(`/api/explored?id=${encodeURIComponent(userId)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load Explored data (HTTP ${res.status}).`);
    }

    const { wrapped, user } = data;
    const codes = new Set([
      user?.countryCode,
      wrapped.overallBestCountry,
      wrapped.overallWorstCountry,
      wrapped.classicBestCountry,
      wrapped.classicWorstCountry,
      wrapped.classicMostPlayedCountry,
      wrapped.duelsBestCountry,
      wrapped.duelsWorstCountry,
      wrapped.duelsNemesis?.countryCode,
      wrapped.duelsTeammate?.countryCode,
    ].filter(Boolean).map((c) => c.toUpperCase()));

    const assets = { userAvatar: null, nemesisAvatar: null, teammateAvatar: null, flags: {} };
    const proxyAvatar = (pin) => (pin ? `/api/avatar?pin=${encodeURIComponent(pin)}` : null);

    await Promise.all([
      loadImage(proxyAvatar(user?.pin?.url)).then((img) => { assets.userAvatar = img; }),
      loadImage(proxyAvatar(wrapped.duelsNemesis?.pin?.url)).then((img) => { assets.nemesisAvatar = img; }),
      loadImage(proxyAvatar(wrapped.duelsTeammate?.pin?.url)).then((img) => { assets.teammateAvatar = img; }),
      ...[...codes].map((cc) =>
        loadImage(`/api/flag/${cc}.svg`).then((img) => { if (img) assets.flags[cc] = img; })
      ),
    ]);

    currentBundle = { wrapped, user, assets };
    currentUserId = userId;
    stageEl.innerHTML = '';
    stageEl.appendChild(canvas);
    shareBtn.disabled = false;
    copyBtn.disabled = false;
    dlBtn.disabled = false;

    if (pushHistory) {
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.set('id', userId);
      history.replaceState(null, '', nextUrl.toString());
    }

    renderChecklist();
    rerenderCanvas();
  } catch (err) {
    currentBundle = null;
    dimsEl.textContent = 'Could not load Explored data';
    const msg = err.message || 'Failed to fetch Explored data.';
    showError(msg);
    const box = document.createElement('div');
    box.className = 'empty-state';
    const title = document.createElement('p');
    title.className = 'empty-title';
    title.textContent = "Couldn't load that Explored recap";
    const sub = document.createElement('p');
    sub.className = 'empty-sub';
    sub.textContent = msg;
    box.append(title, sub);
    stageEl.innerHTML = '';
    stageEl.appendChild(box);
  } finally {
    fetchBtn.disabled = false;
    fetchBtn.textContent = 'Generate';
  }
}

formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  loadPlayer(inputEl.value);
});

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const set = new Set(PRESETS[btn.dataset.preset] || ALL_IDS);
    ALL_IDS.forEach((id) => { selected[id] = set.has(id); });
    saveSelected();
    renderChecklist();
    rerenderCanvas();
  });
});

const getPngBlob = () => (lastBlob ? Promise.resolve(lastBlob) : new Promise((res) => canvas.toBlob(res, 'image/png')));

dlBtn.addEventListener('click', async () => {
  if (!currentBundle) return;
  const blob = await getPngBlob();
  if (!blob) return;
  const safeNick = (currentBundle.user?.nick || 'player').replace(/[^a-zA-Z0-9_-]/g, '_');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `geoguessr-explored-2026-${safeNick}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
});

copyBtn.addEventListener('click', async () => {
  if (!currentBundle) return;
  const orig = copyBtn.textContent;
  try {
    const blob = await getPngBlob();
    if (!blob || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      throw new Error('Clipboard image copy unavailable');
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    copyBtn.textContent = `Copied (${fmtBytes(blob.size)})`;
    setTimeout(() => { copyBtn.textContent = orig; }, 1600);
  } catch {
    copyBtn.textContent = 'Use Download';
    setTimeout(() => { copyBtn.textContent = orig; }, 1800);
  }
});

shareBtn.addEventListener('click', async () => {
  if (!currentUserId) return;
  const orig = shareBtn.textContent;
  const shareUrl = `${location.origin}/?id=${currentUserId}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    shareBtn.textContent = 'Link Copied';
    setTimeout(() => { shareBtn.textContent = orig; }, 1600);
  } catch {
    shareBtn.textContent = 'Copy Failed';
    setTimeout(() => { shareBtn.textContent = orig; }, 1600);
  }
});

renderChecklist();

// Auto-load if ?id= is present in URL
const initialId = new URLSearchParams(location.search).get('id');
if (initialId) {
  inputEl.value = `https://www.geoguessr.com/explored/${initialId}`;
  loadPlayer(initialId, false);
}
