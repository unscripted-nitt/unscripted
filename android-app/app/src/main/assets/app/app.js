// Unscripted app: the screens people see before they log in.
//
// These files ship inside the Android app and are served at the website's own
// address (https://unscripted-website.vercel.app), so a login made here is the
// same Firebase login the website's dashboards use. Public content is read
// live from the same Firestore database the website uses.

const API_KEY = 'AIzaSyD0XLC9q_H0R0oWbTntzB2uUv8Y8fog7LA';
const PROJECT = 'unscripted-website';
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH_KEY = `firebase:authUser:${API_KEY}:[DEFAULT]`;
const HOME_KEY = 'unscripted-app-home';
const EMAIL_KEY = 'unscripted-app-email';
const CACHE_PREFIX = 'unscripted-app-cache:';
const DASHBOARDS = ['/pages/dashboard.html', '/pages/admin-dashboard.html'];
const TABS = ['home', 'events', 'speeches', 'team', 'signin'];
const VIEWS = [...TABS, 'gallery'];
const WHATSAPP = 'https://chat.whatsapp.com/L7VeSvqUCQsJmsfdP9X7mF';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  view: null,
  session: null,
  data: {},
  fresh: {},
  failed: {},
  cat: 'all',
  videoQuery: '',
  batch: 'all',
  memberQuery: '',
  mode: 'member',
  overlay: null,
  waitingForNetwork: false,
};

/* ───────────────────────── helpers ───────────────────────── */

function post(msg) {
  try { if (window.UnscriptedApp) window.UnscriptedApp.postMessage(JSON.stringify(msg)); } catch (_) { /* not in the app */ }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function safeUrl(u) {
  try {
    const url = new URL(String(u || ''), location.href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch (_) { return ''; }
}

function toDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function initials(name) {
  return String(name || 'U').trim().split(/\s+/).map((w) => w[0] || '').join('').toUpperCase().slice(0, 2) || 'U';
}

const COLORS = ['#FF5722', '#E64A19', '#FF7043', '#F4511E', '#BF360C', '#D84315'];
function colorFor(seed, fallbackIdx = 0) {
  let h = 0;
  const s = String(seed || fallbackIdx);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

function safeColor(c, fallback) {
  return /^#[0-9a-fA-F]{3,8}$/.test(String(c || '')) ? c : fallback;
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

const ICON = {
  chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4.5M8.5 21.5h7"/></svg>',
  users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7.5" r="3.5"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0M16.5 4a3.5 3.5 0 0 1 0 7M18.5 14.3a6.5 6.5 0 0 1 3 6.2"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
  wifiOff: '<svg viewBox="0 0 24 24"><path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.6 5.2A15 15 0 0 1 22 8.8M5 12.5a10 10 0 0 1 3.4-2M12.9 10.1a10 10 0 0 1 6.1 2.4M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
};

function emptyState(icon, title, text, actionHtml = '') {
  return `<div class="empty"><div class="empty-ic">${ICON[icon] || ''}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml}</div>`;
}

/* ───────────────────────── session ───────────────────────── */

// Reads the login the Firebase SDK saved on this device, without loading the
// SDK, so the app can decide instantly (even offline) where to open.
function storedUserFromLocalStorage() {
  try { const raw = localStorage.getItem(AUTH_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}

function readStoredAuthUser() {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => finish(storedUserFromLocalStorage()), 1500);
    let req;
    try { req = indexedDB.open('firebaseLocalStorageDb'); } catch (_) { finish(storedUserFromLocalStorage()); return; }
    // The database doesn't exist yet: don't create it, Firebase will.
    req.onupgradeneeded = () => { try { req.transaction.abort(); } catch (_) { /* ignore */ } };
    req.onerror = () => finish(storedUserFromLocalStorage());
    req.onblocked = () => finish(storedUserFromLocalStorage());
    req.onsuccess = () => {
      const db = req.result;
      try {
        if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); finish(storedUserFromLocalStorage()); return; }
        const get = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').get(AUTH_KEY);
        get.onsuccess = () => { db.close(); finish(get.result && get.result.value ? get.result.value : storedUserFromLocalStorage()); };
        get.onerror = () => { db.close(); finish(storedUserFromLocalStorage()); };
      } catch (_) {
        try { db.close(); } catch (__) { /* ignore */ }
        finish(storedUserFromLocalStorage());
      }
    };
  });
}

async function readSession() {
  const user = await readStoredAuthUser();
  if (!user || !user.uid) return null;
  if (user.isAnonymous) {
    try {
      const g = JSON.parse(localStorage.getItem('guestSession') || 'null');
      if (g && new Date(g.expiresAt) > new Date()) return { kind: 'guest', name: g.guestName || 'Guest' };
    } catch (_) { /* ignore */ }
    return null;
  }
  return { kind: 'member', email: user.email || '' };
}

function dashboardFor(session) {
  if (session.kind === 'guest') return '/pages/guest-dashboard.html';
  let home = null;
  try { home = localStorage.getItem(HOME_KEY); } catch (_) { /* ignore */ }
  return DASHBOARDS.includes(home) ? home : '/pages/dashboard.html';
}

// Guards against bouncing between here and a dashboard that keeps sending
// people back (for example if an account was removed).
function redirectAllowed() {
  try {
    const now = Date.now();
    const recent = JSON.parse(sessionStorage.getItem('app-redirects') || '[]').filter((t) => now - t < 20000);
    if (recent.length >= 2) return false;
    recent.push(now);
    sessionStorage.setItem('app-redirects', JSON.stringify(recent));
  } catch (_) { /* ignore */ }
  return true;
}

function openDashboard(session = state.session) {
  if (!session) return;
  post({ type: 'clearHistoryAfterNextPage' });
  location.replace(dashboardFor(session));
}

/* ───────────────────────── data ───────────────────────── */

const QUERIES = {
  events: { from: [{ collectionId: 'events' }], orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }] },
  videos: { from: [{ collectionId: 'videos' }], orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }] },
  members: { from: [{ collectionId: 'members' }], orderBy: [{ field: { fieldPath: 'name' }, direction: 'ASCENDING' }] },
  pathways: { from: [{ collectionId: 'pathways' }] },
  // Visitors may only read public photos, so ask for exactly those.
  gallery: { from: [{ collectionId: 'gallery' }], where: { fieldFilter: { field: { fieldPath: 'visibility' }, op: 'EQUAL', value: { stringValue: 'public' } } } },
};

function decodeValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return decodeFields((v.mapValue && v.mapValue.fields) || {});
  if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(decodeValue);
  if ('referenceValue' in v) return v.referenceValue;
  return null;
}
function decodeFields(fields) {
  const out = {};
  for (const k of Object.keys(fields)) out[k] = decodeValue(fields[k]);
  return out;
}

const str = (v) => (v == null ? '' : String(v));
const SHAPE = {
  events: (rows) => rows.map((e) => ({
    id: e.id, title: str(e.title), description: str(e.description), date: e.date ?? null,
    type: str(e.type), isActive: e.isActive === true, venue: str(e.venue || e.location), time: str(e.time),
    rolesDisplay: Array.isArray(e.rolesDisplay)
      ? e.rolesDisplay.filter((r) => r && typeof r === 'object').map((r) => ({ role: str(r.role), name: str(r.name) })).filter((r) => r.role || r.name)
      : [],
  })),
  videos: (rows) => rows.map((v) => ({
    id: v.id, title: str(v.title), url: str(v.url), speaker: str(v.speaker), category: str(v.category),
    description: str(v.description), date: v.date ?? null,
  })),
  members: (rows) => rows.filter((m) => m.isActive !== false).map((m) => ({
    id: m.id, name: str(m.name), department: str(m.department || m.dept), batch: str(m.batch).trim(),
    degree: str(m.degree), role: str(m.role), photoUrl: str(m.photoUrl), avatarColor: str(m.avatarColor),
  })),
  pathways: (rows) => {
    const out = {};
    rows.forEach((p) => { out[p.id] = { name: str(p.name), description: str(p.description) }; });
    return out;
  },
  gallery: (rows) => {
    const ms = (d) => { const x = toDate(d); return x ? x.getTime() : 0; };
    return rows
      .filter((p) => safeUrl(p.url))
      .sort((a, b) => ms(b.date) - ms(a.date))
      .map((p) => ({ url: str(p.url), caption: str(p.caption || p.title) }));
  },
};

async function runQuery(name) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${FIRESTORE}:runQuery?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: QUERIES[name] }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : [])
      .filter((r) => r && r.document)
      .map((r) => ({ id: r.document.name.split('/').pop(), ...decodeFields(r.document.fields || {}) }));
  } finally {
    clearTimeout(timer);
  }
}

function cacheGet(name) {
  try { const raw = localStorage.getItem(CACHE_PREFIX + name); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}
function cacheSet(name, data) {
  try { localStorage.setItem(CACHE_PREFIX + name, JSON.stringify(data)); } catch (_) { /* storage full: cache is optional */ }
}

const inflight = {};
// Shows saved data instantly, then refreshes it from Firestore in the background.
function load(name, { force = false } = {}) {
  if (!force && state.fresh[name]) return Promise.resolve(state.data[name]);
  if (inflight[name]) return inflight[name];
  if (state.data[name] === undefined) {
    const cached = cacheGet(name);
    if (cached !== null) { state.data[name] = cached; render(name); }
  }
  inflight[name] = runQuery(name)
    .then((rows) => SHAPE[name](rows))
    .then((data) => {
      const changed = JSON.stringify(data) !== JSON.stringify(state.data[name]);
      state.data[name] = data;
      state.fresh[name] = true;
      state.failed[name] = false;
      cacheSet(name, data);
      if (changed) render(name);
      setOffline(false);
      return data;
    })
    .catch((err) => {
      if (state.data[name] === undefined) { state.failed[name] = true; render(name); }
      if (!navigator.onLine || err.name === 'AbortError' || err instanceof TypeError) setOffline(true);
      throw err;
    })
    .finally(() => { delete inflight[name]; });
  return inflight[name];
}

const VIEW_DATA = {
  home: ['events', 'pathways', 'gallery', 'videos'],
  events: ['events'],
  speeches: ['videos'],
  team: ['members'],
  gallery: ['gallery'],
  signin: [],
};

function ensureData(view) {
  (VIEW_DATA[view] || []).forEach((n) => load(n).catch(() => {}));
}

function refreshView(view) {
  const names = VIEW_DATA[view] || [];
  const minDelay = new Promise((r) => setTimeout(r, 650));
  return Promise.all([minDelay, ...names.map((n) => load(n, { force: true }).catch(() => {}))]);
}

function setOffline(on) {
  const pill = $('#offlinePill');
  if (pill) pill.hidden = !on;
}

function render(name) {
  if (name === 'events') { renderHomeNext(); renderEvents(); }
  if (name === 'videos') { renderHomeVideos(); renderVideos(); }
  if (name === 'members') renderMembers();
  if (name === 'pathways') renderPathways();
  if (name === 'gallery') { renderHomeGallery(); renderGallery(); }
}

/* ───────────────────────── events ───────────────────────── */

const IST_OFFSET = 5.5 * 60 * 60 * 1000;
// Same rule as the website: an event stays upcoming for its whole day (IST).
function eventEndMs(e) {
  const d = toDate(e.date);
  if (!d) return null;
  const ist = new Date(d.getTime() + IST_OFFSET);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_OFFSET;
}
const isPast = (e) => { const end = eventEndMs(e); return end !== null && Date.now() >= end; };
const isLive = (e) => e.isActive === true && !isPast(e);
const isUpcoming = (e) => !isPast(e) && (e.type === 'upcoming' || isLive(e));

function upcomingEvents() {
  const list = (state.data.events || []).filter(isUpcoming);
  const t = (e) => { const d = toDate(e.date); return d ? d.getTime() : Infinity; };
  return list.sort((a, b) => (isLive(b) - isLive(a)) || (t(a) - t(b)));
}

function dateTile(d) {
  if (!d) return `<div class="event-date"><span class="d">–</span><span class="m">TBA</span></div>`;
  return `<div class="event-date"><span class="d">${d.getDate()}</span><span class="m">${esc(d.toLocaleDateString('en-IN', { month: 'short' }))}</span><span class="w">${esc(d.toLocaleDateString('en-IN', { weekday: 'short' }))}</span></div>`;
}
const fullDate = (d) => d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function eventCard(e) {
  const d = toDate(e.date);
  const meta = [d ? fullDate(d) : 'Date to be announced', e.time, e.venue].filter(Boolean).map(esc).join(' · ');
  const roster = e.rolesDisplay.length
    ? `<div class="roster">${e.rolesDisplay.map((r) => `<div><small>${esc(r.role)}</small><b>${esc(r.name || '—')}</b></div>`).join('')}</div>`
    : '';
  return `<article class="card event">
    ${dateTile(d)}
    <div class="event-main">
      ${isLive(e) ? '<span class="badge badge-live">Live now</span>' : ''}
      <h3 class="event-title" ${isLive(e) ? 'style="margin-top:8px"' : ''}>${esc(e.title || 'Untitled event')}</h3>
      <div class="event-meta">${meta}</div>
      ${e.description ? `<p class="event-desc">${esc(e.description)}</p><div class="event-actions" hidden><button class="link" data-action="more">Read more</button></div>` : ''}
      ${roster}
    </div>
  </article>`;
}

function renderEvents() {
  const box = $('#eventsList');
  if (!box) return;
  if (state.data.events === undefined) {
    if (state.failed.events) box.innerHTML = emptyState('wifiOff', "Couldn't load events", 'Check your connection and pull down to try again.');
    return;
  }
  const list = upcomingEvents();
  if (!list.length) {
    box.innerHTML = emptyState('calendar', 'No upcoming events', "Nothing's scheduled right now. Join the WhatsApp community to hear about the next meet first.",
      `<a class="btn btn-primary" href="${WHATSAPP}">Join WhatsApp community</a>`);
    return;
  }
  box.innerHTML = `<div class="enter">${list.map(eventCard).join('')}</div>`;
  requestAnimationFrame(() => {
    $$('.event-desc', box).forEach((p) => {
      if (p.scrollHeight > p.clientHeight + 2) p.nextElementSibling.hidden = false;
    });
  });
}

function renderHomeNext() {
  const box = $('#homeNext');
  if (!box) return;
  if (state.data.events === undefined) {
    if (state.failed.events) box.innerHTML = `<div class="card">${emptyState('wifiOff', "You're offline", 'Events will appear once you are back online.')}</div>`;
    return;
  }
  const e = upcomingEvents()[0];
  if (!e) {
    box.innerHTML = `<div class="card">${emptyState('calendar', 'No events scheduled', 'The next meet will show up here as soon as it is announced.',
      `<a class="link" href="${WHATSAPP}">Get updates on WhatsApp</a>`)}</div>`;
    return;
  }
  const d = toDate(e.date);
  const n = e.rolesDisplay.length;
  box.innerHTML = `<button class="card event-feature pressable" data-go="events" style="width:100%;text-align:left">
    <div class="ef-top">
      ${isLive(e) ? '<span class="badge badge-live">Live now</span>' : '<span class="badge">Upcoming</span>'}
      <div class="ef-row">
        ${dateTile(d)}
        <div style="min-width:0">
          <h3 class="ef-title">${esc(e.title || 'Untitled event')}</h3>
          ${e.description ? `<p class="ef-desc">${esc(e.description)}</p>` : ''}
        </div>
      </div>
    </div>
    <div class="ef-foot"><span>${n ? `${n} role${n === 1 ? '' : 's'} assigned · see the roster` : 'See event details'}</span>${ICON.chevron}</div>
  </button>`;
}

/* ───────────────────────── pathways ───────────────────────── */

const PATH_FALLBACK = {
  L1: { name: 'Level 1: Foundation', description: 'Master the basics: structure, delivery, eye contact, and confidence.' },
  L2: { name: 'Level 2: Proficiency', description: 'Dive deeper: persuasion, storytelling, vocal variety, and audience mastery.' },
  L3K: { name: 'Level 3K: Keynote Specialization', description: 'Command the room: signature talks, TED-style delivery, and leadership narratives.' },
  L3H: { name: 'Level 3H: Humorous Specialization', description: 'Make them laugh: timing, wit, comedic structure, and the art of the punchline.' },
};

function renderPathways() {
  const box = $('#homePathways');
  if (!box) return;
  const data = state.data.pathways && Object.keys(state.data.pathways).length ? state.data.pathways : (state.failed.pathways || state.data.pathways ? PATH_FALLBACK : null);
  if (!data) return;
  const order = [['L1', '01', 'Beginner'], ['L2', '02', 'Intermediate'], ['L3K', 'L3K', 'Advanced'], ['L3H', 'L3H', 'Advanced']];
  const cards = order.filter(([id]) => data[id]).map(([id, num, label]) => `
    <div class="path">
      <div class="path-num">${esc(num)}</div>
      <h3>${esc(data[id].name || id)}</h3>
      <p>${esc(data[id].description || '')}</p>
      <span class="badge">${esc(label)}</span>
    </div>`).join('');
  const cta = state.session
    ? `<div class="path" style="justify-content:center;text-align:center;align-items:center"><div class="empty-ic" style="margin:0 0 12px">${ICON.grid}</div><h3 style="margin:0">Your materials</h3><p style="flex:0;margin:6px 0 14px">Speech guides and projects are in your dashboard.</p><button class="btn btn-primary" data-action="dashboard">Open dashboard</button></div>`
    : `<div class="path" style="justify-content:center;text-align:center;align-items:center"><div class="empty-ic" style="margin:0 0 12px">${ICON.lock}</div><h3 style="margin:0">Full speech guides</h3><p style="flex:0;margin:6px 0 14px">Members get every project, guide and resource.</p><button class="btn btn-primary" data-go="signin">Sign in</button></div>`;
  box.innerHTML = cards + cta;
}

/* ───────────────────────── gallery ───────────────────────── */

function photoTile(p, i, cls = 'ph') {
  return `<button class="${cls}" data-photo="${i}" aria-label="Open photo ${i + 1}"><img src="${esc(safeUrl(p.url))}" alt="${esc(p.caption)}" loading="lazy" decoding="async" /></button>`;
}

function renderHomeGallery() {
  const box = $('#homeGallery');
  if (!box) return;
  const list = state.data.gallery;
  if (list === undefined) {
    if (state.failed.gallery) box.innerHTML = `<div class="card" style="flex:1;margin-right:18px">${emptyState('wifiOff', 'Photos unavailable', 'They will load when you are back online.')}</div>`;
    return;
  }
  if (!list.length) { box.innerHTML = `<div class="card" style="flex:1;margin-right:18px">${emptyState('image', 'No photos yet', 'Moments from our meets will appear here.')}</div>`; return; }
  box.innerHTML = list.slice(0, 10).map((p, i) => photoTile(p, i)).join('');
}

function renderGallery() {
  const box = $('#galleryGrid');
  if (!box) return;
  const list = state.data.gallery;
  if (list === undefined) {
    box.innerHTML = state.failed.gallery
      ? `<div style="grid-column:1/-1">${emptyState('wifiOff', "Couldn't load photos", 'Check your connection and pull down to try again.')}</div>`
      : Array.from({ length: 9 }, () => '<div class="ph sk" style="border-radius:0"></div>').join('');
    return;
  }
  box.innerHTML = list.length
    ? list.map((p, i) => photoTile(p, i)).join('')
    : `<div style="grid-column:1/-1">${emptyState('image', 'No photos yet', 'Moments from our meets will appear here.')}</div>`;
}

/* ───────────────────────── videos ───────────────────────── */

function youtubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}
const CATS = { speech: 'Speech', debate: 'Debate', humor: 'Humorous', workshop: 'Workshop' };

function videoParts(v) {
  const id = youtubeId(v.url);
  const link = safeUrl(v.url);
  const d = toDate(v.date);
  return {
    link,
    thumb: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '',
    cat: CATS[v.category] || v.category || '',
    date: d ? d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '',
  };
}

function videoCard(v) {
  const p = videoParts(v);
  const tag = p.link ? `a href="${esc(p.link)}"` : 'div';
  const meta = [v.speaker ? `<b>${esc(v.speaker)}</b>` : '', esc(p.date)].filter(Boolean).join(' · ');
  return `<${tag} class="card video pressable">
    <div class="video-thumb">
      ${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async" />` : ''}
      ${p.cat ? `<span class="video-cat">${esc(p.cat)}</span>` : ''}
      ${p.link ? `<span class="video-play">${ICON.play}</span>` : ''}
    </div>
    <div class="video-info">
      <div class="video-title">${esc(v.title || 'Speech')}</div>
      ${meta ? `<div class="video-meta">${meta}</div>` : ''}
      ${v.description ? `<div class="video-desc">${esc(v.description)}</div>` : ''}
    </div>
  </${p.link ? 'a' : 'div'}>`;
}

function videoRow(v) {
  const p = videoParts(v);
  const tag = p.link ? `a href="${esc(p.link)}"` : 'div';
  return `<${tag} class="card video-row pressable">
    <div class="video-thumb">
      ${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async" />` : ''}
      ${p.link ? `<span class="video-play">${ICON.play}</span>` : ''}
    </div>
    <div style="min-width:0">
      <div class="video-title">${esc(v.title || 'Speech')}</div>
      <div class="video-meta">${v.speaker ? `<b>${esc(v.speaker)}</b>` : esc(p.cat || p.date)}</div>
    </div>
  </${p.link ? 'a' : 'div'}>`;
}

function renderVideos() {
  const box = $('#videosList');
  if (!box) return;
  if (state.data.videos === undefined) {
    if (state.failed.videos) box.innerHTML = emptyState('wifiOff', "Couldn't load speeches", 'Check your connection and pull down to try again.');
    return;
  }
  const q = state.videoQuery.trim().toLowerCase();
  let list = state.data.videos;
  if (state.cat !== 'all') list = list.filter((v) => v.category === state.cat);
  if (q) list = list.filter((v) => v.title.toLowerCase().includes(q) || v.speaker.toLowerCase().includes(q));
  if (!state.data.videos.length) { box.innerHTML = emptyState('mic', 'No speeches yet', 'Recorded speeches will appear here soon.'); return; }
  box.innerHTML = list.length
    ? `<div class="enter">${list.map(videoCard).join('')}</div>`
    : emptyState('mic', 'No matches', 'Try a different search or category.');
}

function renderHomeVideos() {
  const box = $('#homeVideos');
  if (!box) return;
  const list = state.data.videos;
  if (list === undefined) {
    if (state.failed.videos) box.innerHTML = `<div class="card">${emptyState('wifiOff', 'Speeches unavailable', 'They will load when you are back online.')}</div>`;
    return;
  }
  box.innerHTML = list.length
    ? list.slice(0, 3).map(videoRow).join('')
    : `<div class="card">${emptyState('mic', 'No speeches yet', 'Recorded speeches will appear here soon.')}</div>`;
}

/* ───────────────────────── members ───────────────────────── */

const ROLE_LABEL = { core: 'Core team', mentor: 'Mentor', admin: 'Admin' };

function batchSort(a, b) {
  const na = parseInt(a, 10) || 0;
  const nb = parseInt(b, 10) || 0;
  return nb !== na ? nb - na : b.localeCompare(a);
}

function memberPhoto(m, cls = 'member-photo') {
  const photo = safeUrl(m.photoUrl);
  const bg = safeColor(m.avatarColor, colorFor(m.name));
  return `<div class="${cls}">
    <span class="initials" style="background:${bg}">${esc(initials(m.name))}</span>
    ${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" decoding="async" style="position:relative" />` : ''}
  </div>`;
}

function memberCard(m) {
  const sub = [m.department, m.degree].filter(Boolean).join(' · ');
  return `<button class="member pressable" data-member="${esc(m.id)}">
    ${memberPhoto(m)}
    <div class="member-info">
      <div class="member-name">${esc(m.name || 'Member')}</div>
      <div class="member-dept">${esc(sub || ' ')}</div>
      ${ROLE_LABEL[m.role] ? `<span class="badge">${esc(ROLE_LABEL[m.role])}</span>` : ''}
    </div>
  </button>`;
}

let lastBatchKey = '';
function renderBatchChips(batches) {
  const key = batches.join('|');
  if (key === lastBatchKey) return;
  lastBatchKey = key;
  if (state.batch !== 'all' && !batches.includes(state.batch)) state.batch = 'all';
  $('#batchChips').innerHTML = ['all', ...batches].map((b) =>
    `<button class="chip ${state.batch === b ? 'on' : ''}" data-batch="${esc(b)}">${b === 'all' ? 'All' : 'Batch ' + esc(b)}</button>`).join('');
}

function renderMembers() {
  const box = $('#membersList');
  if (!box) return;
  const all = state.data.members;
  if (all === undefined) {
    if (state.failed.members) box.innerHTML = emptyState('wifiOff', "Couldn't load the team", 'Check your connection and pull down to try again.');
    return;
  }
  if (!all.length) { box.innerHTML = emptyState('users', 'Team list coming soon', 'Check back shortly.'); return; }
  const batches = [...new Set(all.map((m) => m.batch || 'Other'))].sort(batchSort);
  renderBatchChips(batches);

  const q = state.memberQuery.trim().toLowerCase();
  let list = all;
  if (state.batch !== 'all') list = list.filter((m) => (m.batch || 'Other') === state.batch);
  if (q) list = list.filter((m) => m.name.toLowerCase().includes(q) || m.department.toLowerCase().includes(q));
  if (!list.length) { box.innerHTML = emptyState('users', 'No matches', 'Try a different name or department.'); return; }

  if (state.batch === 'all' && !q) {
    box.innerHTML = batches.map((b) => {
      const group = list.filter((m) => (m.batch || 'Other') === b);
      if (!group.length) return '';
      return `<div class="batch-head"><h3>${b === 'Other' ? 'Other members' : 'Batch of ' + esc(b)}</h3><span>${group.length} member${group.length === 1 ? '' : 's'}</span></div>
        <div class="grid2 enter">${group.map(memberCard).join('')}</div>`;
    }).join('');
  } else {
    box.innerHTML = `<div class="grid2 enter" style="margin-top:4px">${list.map(memberCard).join('')}</div>`;
  }
}

function openMember(id) {
  const m = (state.data.members || []).find((x) => x.id === id);
  if (!m) return;
  const facts = [['Department', m.department], ['Degree', m.degree], ['Batch', m.batch]].filter(([, v]) => v);
  $('#sheetBody').innerHTML = `
    ${memberPhoto(m, 'sheet-photo')}
    <h2 class="sheet-name">${esc(m.name || 'Member')}</h2>
    <div class="sheet-sub"><span class="badge">${esc(ROLE_LABEL[m.role] || 'Member')}</span></div>
    ${facts.length ? `<div class="card list sheet-facts">${facts.map(([k, v]) => `<div class="row"><small>${esc(k)}</small><span>${esc(v)}</span></div>`).join('')}</div>` : ''}`;
  openOverlay('sheet');
}

/* ───────────────────────── overlays ───────────────────────── */

function openOverlay(kind) {
  state.overlay = kind;
  if (kind === 'sheet') { const w = $('#sheet'); w.classList.remove('closing'); w.hidden = false; $('.sheet', w).scrollTop = 0; }
  if (kind === 'viewer') $('#viewer').hidden = false;
  history.pushState({ ...(history.state || {}), overlay: kind }, '', location.href);
}

function requestCloseOverlay() {
  if (!state.overlay) return;
  if (history.state && history.state.overlay) history.back();
  else closeOverlay();
}

function closeOverlay() {
  const kind = state.overlay;
  if (!kind) return;
  state.overlay = null;
  if (kind === 'sheet') {
    const w = $('#sheet');
    $('.sheet', w).style.transform = '';
    w.classList.add('closing');
    setTimeout(() => { w.hidden = true; w.classList.remove('closing'); }, 210);
  }
  if (kind === 'viewer') { $('#viewer').hidden = true; $('#viewerTrack').innerHTML = ''; }
}

function openViewer(index) {
  const list = state.data.gallery || [];
  if (!list.length) return;
  const track = $('#viewerTrack');
  track.innerHTML = list.map((p, i) =>
    `<div class="viewer-slide"><img src="${esc(safeUrl(p.url))}" alt="${esc(p.caption)}" ${Math.abs(i - index) > 2 ? 'loading="lazy"' : ''} decoding="async" /></div>`).join('');
  openOverlay('viewer');
  const update = () => {
    const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
    $('#viewerCount').textContent = `${Math.min(i + 1, list.length)} / ${list.length}`;
  };
  requestAnimationFrame(() => { track.scrollLeft = index * track.clientWidth; update(); });
  track.onscroll = update;
}

// Drag the member sheet down to close it.
function setupSheetDrag() {
  const sheet = $('.sheet');
  let startY = null;
  let dy = 0;
  sheet.addEventListener('touchstart', (e) => { startY = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    sheet.style.transition = 'none';
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (startY === null) return;
    startY = null;
    sheet.style.transition = 'transform 0.2s ease';
    if (dy > 110) requestCloseOverlay();
    else sheet.style.transform = '';
  });
}

/* ───────────────────────── navigation ───────────────────────── */

function viewFromHistory(st) {
  if (st && VIEWS.includes(st.v)) return st.v;
  const h = location.hash.slice(1);
  return VIEWS.includes(h) ? h : 'home';
}

function show(view) {
  state.view = view;
  $$('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === view));
  const tab = view === 'gallery' ? 'home' : view;
  $$('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
  ensureData(view);
  if (view === 'signin') prepareSignin();
}

function navigate(view) {
  if (view === 'signin' && state.session) { openDashboard(); return; }
  if (view === state.view) {
    const el = $(`.view[data-view="${view}"]`);
    if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const st = history.state || {};
  if (view === 'gallery') {
    history.pushState({ v: 'gallery', pushed: true }, '', '#gallery');
  } else if (view === 'home') {
    // Going back to Home from a tab opened from Home: use real history so the
    // phone's back button stays in step.
    if (st.fromHome || st.pushed) { history.back(); return; }
    history.replaceState({ v: 'home' }, '', '#home');
  } else if (state.view === 'home' || state.view === 'gallery') {
    history.pushState({ v: view, fromHome: true }, '', '#' + view);
  } else {
    history.replaceState({ ...st, v: view }, '', '#' + view);
  }
  show(view);
}

window.addEventListener('popstate', (e) => {
  if (state.overlay && !(e.state && e.state.overlay)) closeOverlay();
  const v = viewFromHistory(e.state);
  if (v !== state.view) show(v);
});

function initialRoute() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const q = new URLSearchParams(location.search);
  const hash = location.hash.slice(1);
  if (/^\/pages\/login(\.html)?$/.test(path)) return { view: 'signin', admin: q.get('type') === 'admin' };
  if (/^\/pages\/members/.test(path)) return { view: 'team' };
  if (/^\/pages\/videos/.test(path)) return { view: 'speeches' };
  const anchors = { about: 'home', contact: 'home' };
  if (anchors[hash]) return { view: 'home', anchor: hash };
  return { view: VIEWS.includes(hash) ? hash : 'home' };
}

/* ───────────────────────── sign in ───────────────────────── */

let authModule = null;
function loadAuth() {
  if (!authModule) authModule = import('/app/auth.js').catch((err) => { authModule = null; throw err; });
  return authModule;
}

let signinPrepared = false;
function prepareSignin() {
  loadAuth().catch(() => {});
  if (signinPrepared) return;
  signinPrepared = true;
  try { const saved = localStorage.getItem(EMAIL_KEY); if (saved && !$('#email').value) $('#email').value = saved; } catch (_) { /* ignore */ }
}

function setMode(mode) {
  state.mode = mode;
  $('.seg').classList.toggle('admin', mode === 'admin');
  $$('.seg-btn').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('#signinTitle').textContent = mode === 'admin' ? 'Admin portal' : 'Welcome back';
  $('#signinSub').textContent = mode === 'admin'
    ? 'Authorised access only. Use your verified administrator credentials.'
    : "Sign in with your NIT Trichy webmail. You'll only need to do this once.";
  $('#loginBtn .btn-label').textContent = mode === 'admin' ? 'Enter admin portal' : 'Log in';
  $('#loginError').hidden = true;
}

function showError(el, msg) { el.textContent = msg; el.hidden = false; }

function offlineMessage(err) {
  return (!navigator.onLine || (err && /network|fetch|Failed to/i.test(String(err.message || err))))
    ? "You're offline. Connect to the internet and try again."
    : null;
}

async function submitLogin(e) {
  e.preventDefault();
  const email = $('#email').value.trim();
  const password = $('#password').value;
  const btn = $('#loginBtn');
  const err = $('#loginError');
  err.hidden = true;
  if (!email) { showError(err, 'Please enter your NITT webmail.'); $('#email').focus(); return; }
  if (!password) { showError(err, 'Please enter your password.'); $('#password').focus(); return; }
  btn.classList.add('loading'); btn.disabled = true;
  try {
    const { login } = await loadAuth();
    const target = await login(email, password, state.mode);
    try { localStorage.setItem(EMAIL_KEY, email); localStorage.setItem(HOME_KEY, target); } catch (_) { /* ignore */ }
    post({ type: 'clearHistoryAfterNextPage' });
    location.replace(target);
  } catch (ex) {
    showError(err, offlineMessage(ex) || (ex && ex.userMessage) || 'Login failed. Check your credentials.');
    btn.classList.remove('loading'); btn.disabled = false;
  }
}

function otpValue() { return $$('#otp input').map((i) => i.value).join(''); }

function setupOtp() {
  const boxes = $$('#otp input');
  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      const digits = box.value.replace(/\D/g, '');
      if (digits.length > 1) {
        // Pasted or auto-filled code: spread it across the boxes.
        digits.slice(0, 6 - i).split('').forEach((d, k) => { boxes[i + k].value = d; });
        boxes[Math.min(i + digits.length, 5)].focus();
      } else {
        box.value = digits;
        if (digits && i < 5) boxes[i + 1].focus();
      }
      if (otpValue().length === 6) $('#guestBtn').focus();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; }
    });
    box.addEventListener('focus', () => box.select());
  });
}

async function submitGuest(e) {
  e.preventDefault();
  const otp = otpValue();
  const btn = $('#guestBtn');
  const err = $('#guestError');
  err.hidden = true;
  if (!/^\d{6}$/.test(otp)) { showError(err, 'Please enter the full 6-digit code.'); return; }
  btn.classList.add('loading'); btn.disabled = true;
  try {
    const { guestLogin } = await loadAuth();
    const target = await guestLogin(otp);
    post({ type: 'clearHistoryAfterNextPage' });
    location.replace(target);
  } catch (ex) {
    showError(err, offlineMessage(ex) || (ex && ex.userMessage) || 'Login failed: please try again.');
    btn.classList.remove('loading'); btn.disabled = false;
  }
}

/* ───────────────────────── home extras ───────────────────────── */

function startMotto() {
  const words = $$('#motto .motto-w');
  let i = 0;
  setInterval(() => {
    if (document.hidden || state.view !== 'home') return;
    words[i].classList.remove('on');
    i = (i + 1) % words.length;
    words[i].classList.add('on');
  }, 1700);
}

function countUp() {
  const nums = $$('#stats [data-count]');
  const run = () => {
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / 1300, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      nums.forEach((n) => { n.textContent = Math.round(Number(n.dataset.count) * eased); });
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (!('IntersectionObserver' in window)) { run(); return; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((en) => en.isIntersecting)) { io.disconnect(); run(); }
  }, { threshold: 0.4 });
  io.observe($('#stats'));
}

function applySessionUI() {
  const s = state.session;
  $('#tabAccountLbl').textContent = s ? 'Dashboard' : 'Sign in';
  $('#heroPrimary').textContent = s ? 'Open my dashboard' : 'Member sign in';
  if (state.waitingForNetwork) {
    const note = document.createElement('div');
    note.className = 'card';
    note.style.cssText = 'margin:6px 0 14px;padding:14px 16px;display:flex;gap:12px;align-items:center';
    note.innerHTML = `<span class="empty-ic" style="width:40px;height:40px;margin:0;flex-shrink:0">${ICON.wifiOff}</span>
      <span style="flex:1;font-size:14px;color:var(--text-2)"><b style="color:var(--text);display:block">You're offline</b>Your dashboard will open as soon as you're back online.</span>`;
    $('.view[data-view="home"] .pad').prepend(note);
  }
}

function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('unscripted-theme', next); } catch (_) { /* ignore */ }
  decorateArt();
}

/* ───────────────────────── abstract art (orange, black, cream) ───────────────────────── */

// Each page gets its own small print next to its title; the same art in light
// and dark, on a cream or black ground.
const PAGE_ART = { events: ['arches', 3], speeches: ['waves', 5], team: ['grid', 2], gallery: ['cutout', 4] };
function decorateArt() {
  const A = window.UXArt;
  if (!A) return;
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  const tone = light ? 'paper' : 'ink';
  Object.entries(PAGE_ART).forEach(([view, [kind, seed]]) => {
    const head = $(`.view[data-view="${view}"] .large-title`);
    if (!head) return;
    let plate = $('.art-plate', head);
    if (!plate) { plate = document.createElement('span'); plate.className = 'art-plate'; plate.setAttribute('aria-hidden', 'true'); head.appendChild(plate); }
    plate.style.backgroundImage = A.url(kind, seed, { w: 200, h: 200, tone });
  });
  const root = document.documentElement.style;
  root.setProperty('--art-empty', A.url('orbit', 11, { w: 128, h: 128, tone, grain: false }));
  const card = $('#arenaCard .arena-art');
  if (card) card.style.backgroundImage = A.url('orbit', 21, { w: 420, h: 200, tone: 'clear', grain: false, quiet: true });
  const signin = $('.signin-art');
  if (signin) signin.style.backgroundImage = A.url('halo', 8, { w: 420, h: 300, tone: 'clear', quiet: true });
}

/* ───────────────────────── wiring ───────────────────────── */

function setupScrollBars() {
  $$('.view').forEach((view) => {
    view.addEventListener('scroll', () => {
      view.classList.toggle('scrolled', view.scrollTop > (view.dataset.view === 'home' ? 8 : 40));
    }, { passive: true });
  });
}

function setupPullToRefresh() {
  $$('.view').forEach((view) => {
    const ptr = $('.ptr', view);
    if (!ptr) return;
    const spin = $('.ptr-spin', ptr);
    let startY = null;
    let dist = 0;
    let busy = false;
    view.addEventListener('touchstart', (e) => {
      startY = (!busy && view.scrollTop <= 0 && !state.overlay) ? e.touches[0].clientY : null;
      dist = 0;
    }, { passive: true });
    view.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dist = e.touches[0].clientY - startY;
      if (dist <= 0 || view.scrollTop > 0) { ptr.classList.remove('pulling'); spin.style.transform = ''; return; }
      const d = Math.min(dist * 0.5, 96);
      ptr.classList.add('pulling');
      spin.style.transform = `translateY(${d - 46}px) rotate(${d * 4}deg) scale(${0.7 + Math.min(d / 70, 1) * 0.3})`;
    }, { passive: true });
    view.addEventListener('touchend', async () => {
      if (startY === null) return;
      startY = null;
      const pulled = dist * 0.5 >= 64;
      spin.style.transform = '';
      ptr.classList.remove('pulling');
      if (!pulled) return;
      busy = true;
      ptr.classList.add('refreshing');
      await refreshView(view.dataset.view);
      ptr.classList.remove('refreshing');
      busy = false;
    });
  });
}

function bindEvents() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-go],[data-action],[data-member],[data-photo],[data-cat],[data-batch],[data-mode]');
    if (!t) return;
    const d = t.dataset;
    if (d.tab) { navigate(d.tab); return; }
    if (d.go) { navigate(d.go); return; }
    if (d.member) { openMember(d.member); return; }
    if (d.photo !== undefined) { openViewer(Number(d.photo)); return; }
    if (d.cat) {
      state.cat = d.cat;
      $$('#videoChips .chip').forEach((c) => c.classList.toggle('on', c === t));
      renderVideos();
      return;
    }
    if (d.batch) {
      state.batch = d.batch;
      $$('#batchChips .chip').forEach((c) => c.classList.toggle('on', c === t));
      renderMembers();
      return;
    }
    if (d.mode) { setMode(d.mode); return; }
    switch (d.action) {
      case 'theme': toggleTheme(); break;
      case 'back': if (history.state && history.state.pushed) history.back(); else navigate('home'); break;
      case 'primary-cta': if (state.session) openDashboard(); else navigate('signin'); break;
      case 'dashboard': openDashboard(); break;
      case 'arena': openArena(); break;
      case 'story': {
        const open = $('#story').classList.toggle('open');
        t.textContent = open ? 'Show less' : 'Read more';
        break;
      }
      case 'more': {
        const p = t.closest('.event-main').querySelector('.event-desc');
        const open = p.classList.toggle('open');
        t.textContent = open ? 'Show less' : 'Read more';
        break;
      }
      case 'close-overlay': requestCloseOverlay(); break;
      case 'eye': {
        const pw = t.closest('.pw');
        const on = pw.classList.toggle('show');
        $('input', pw).type = on ? 'text' : 'password';
        t.setAttribute('aria-label', on ? 'Hide password' : 'Show password');
        break;
      }
      case 'guest-toggle': {
        const f = $('#guestForm');
        f.hidden = !f.hidden;
        if (!f.hidden) setTimeout(() => { $('#otp input').focus(); f.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
        break;
      }
      default: break;
    }
  });

  // Fade images in once loaded; drop broken ones so the placeholder shows.
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('loaded'); }, true);
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('.member-photo,.sheet-photo,.video-thumb,.ph')) e.target.remove(); }, true);

  let vt;
  $('#videoSearch').addEventListener('input', (e) => { clearTimeout(vt); vt = setTimeout(() => { state.videoQuery = e.target.value; renderVideos(); }, 120); });
  let mt;
  $('#memberSearch').addEventListener('input', (e) => { clearTimeout(mt); mt = setTimeout(() => { state.memberQuery = e.target.value; renderMembers(); }, 120); });

  $('#loginForm').addEventListener('submit', submitLogin);
  $('#guestForm').addEventListener('submit', submitGuest);
  setupOtp();

  // Keep focused fields visible above the keyboard.
  document.addEventListener('focusin', (e) => {
    if (e.target.matches('input')) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  });

  window.addEventListener('online', () => {
    if (state.waitingForNetwork && state.session) { openDashboard(); return; }
    setOffline(false);
    ensureData(state.view);
    Object.keys(state.failed).forEach((n) => { if (state.failed[n]) load(n, { force: true }).catch(() => {}); });
  });
  window.addEventListener('offline', () => setOffline(true));
}

/* ───────────────────────── Unscripted Arena entry ───────────────────────── */

// Only app builds with the Arena's microphone support say "Arena/1".
const HAS_ARENA = /\bArena\/\d/.test(navigator.userAgent);

function setupArena() {
  if (!HAS_ARENA) return;
  $$('[data-action="arena"]').forEach((b) => { b.hidden = false; });
  const chips = $('#arenaChips');
  if (!chips) return;
  let s = null;
  try { s = JSON.parse(localStorage.getItem('unscripted-arena:v1') || 'null'); } catch (_) { s = null; }
  const day = Math.floor((Date.now() + 5.5 * 3600e3) / 864e5); // India time, like the Arena
  const out = [];
  if (s && s.xp > 0) {
    let lvl = 1, left = s.xp, need = 80;
    while (left >= need && lvl < 60) { left -= need; lvl++; need = 80 + (lvl - 1) * 35; }
    const st = s.streak || {};
    if (st.count > 0 && st.last >= day - 1) out.push(`🔥 ${st.count}-day streak`);
    out.push(`⚡ Level ${lvl}`);
    $('#arenaSub').textContent = st.last === day ? 'Nice — you trained today. Keep the streak going!' : 'Your daily workout is waiting. Keep your streak alive!';
  }
  const key = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const doneDrop = s && s.micdrop && s.micdrop[key];
  out.push(doneDrop ? '🎤 Mic Drop done ✓' : `🎤 Mic Drop #${day - 20785} is live`);
  chips.innerHTML = out.map((t) => `<span>${esc(t)}</span>`).join('');
}

function openArena() {
  post({ type: 'haptic', kind: 'click' });
  location.href = '/app/arena/index.html';
}

function startApp(route) {
  const boot = $('#boot');
  $('#app').hidden = false;
  boot.style.transition = 'opacity 0.25s';
  boot.style.opacity = '0';
  setTimeout(() => boot.remove(), 260);

  // Always keep the address at "/" so a reload lands back here cleanly.
  history.replaceState({ v: route.view }, '', '/#' + route.view);

  applySessionUI();
  setupArena();
  window.addEventListener('pageshow', (e) => { if (e.persisted) setupArena(); });
  bindEvents();
  setupScrollBars();
  setupPullToRefresh();
  setupSheetDrag();
  show(route.view);
  if (route.admin) setMode('admin');
  if (route.anchor) {
    const target = route.anchor === 'about' ? $('#story') : $('.view[data-view="home"] .list');
    setTimeout(() => target && target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }
  if (!navigator.onLine) setOffline(true);
  startMotto();
  countUp();
  // Warm the other tabs' data so switching feels instant.
  setTimeout(() => { ['members', 'videos', 'events'].forEach((n) => load(n).catch(() => {})); }, 1200);
  post({ type: 'ready' });
}

// "Meet Echo": once, the first time the app opens after it's installed.
function maybeIntro() {
  try {
    if (localStorage.getItem('ux-intro-seen')) return false;
    localStorage.setItem('ux-intro-seen', String(Date.now()));
  } catch (_) { return false; }
  if (!window.UXIntro) return false;
  window.UXIntro.play();
  return true;
}

async function boot() {
  decorateArt();
  const route = initialRoute();
  const isLaunch = new URLSearchParams(location.search).has('app-launch');
  const session = await readSession();
  state.session = session;

  // Logged in: opening the app (or landing on the sign-in page) goes straight
  // to the dashboard, like the website's login page does.
  if (session && (isLaunch || route.view === 'signin')) {
    // Offline too: the app keeps a copy of the dashboard and its last data.
    if (redirectAllowed()) {
      openDashboard(session);
      return;
    }
  }
  // Nobody is signed in, so there's nothing worth going "back" to.
  if (!session) { post({ type: 'resetHistory' }); post({ type: 'signedOut' }); }
  startApp(route);
  maybeIntro();
}

boot();
