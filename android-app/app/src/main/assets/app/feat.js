// Unscripted app: Android-only features for the dashboards (part 1: core).
//
// Loaded by dash.js inside the Android app only. The website never loads it.
// This file holds the shared plumbing: the bridge to the Android app, the
// member's Firestore access (REST, under their own security rules), cached
// club data and stats, push sign-up, haptics, sounds, confetti, offline
// support, data saver and "What's new". tools.js builds the bigger features
// on top of window.UX.
(function () {
  'use strict';
  if (window.UX) return;

  const D = window.__uxDash || {};
  const KIND = D.kind || document.documentElement.getAttribute('data-ux') || 'member';
  const API_KEY = 'AIzaSyD0XLC9q_H0R0oWbTntzB2uUv8Y8fog7LA';
  const FS = 'https://firestore.googleapis.com/v1/projects/unscripted-website/databases/(default)/documents';
  const AUTH_KEY = `firebase:authUser:${API_KEY}:[DEFAULT]`;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ───────────────────────── bridge ───────────────────────── */

  const bridge = window.UnscriptedApp;
  const waiting = {};
  let rpcId = 0;
  if (bridge) {
    bridge.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (_) { return; }
      const w = waiting[m.replyTo];
      if (w) { delete waiting[m.replyTo]; w(m); }
    };
  }
  function send(type, payload = {}) {
    try { if (bridge) bridge.postMessage(JSON.stringify({ type, ...payload })); } catch (_) { /* not in app */ }
  }
  function call(type, payload = {}, timeout = 0) {
    return new Promise((resolve) => {
      if (!bridge) { resolve(null); return; }
      const id = ++rpcId;
      waiting[id] = resolve;
      send(type, { id, ...payload });
      if (timeout) setTimeout(() => { if (waiting[id]) { delete waiting[id]; resolve(null); } }, timeout);
    });
  }

  /* ───────────────────────── settings ───────────────────────── */

  const SETTINGS_KEY = 'ux-settings';
  const settings = Object.assign({ haptics: true, sounds: true, saver: 'auto' }, readJson(SETTINGS_KEY, {}));
  function saveSettings() { writeJson(SETTINGS_KEY, settings); }
  function readJson(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (_) { return fallback; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* storage full */ } }

  /* ───────────────────────── haptics ───────────────────────── */

  function haptic(kind = 'click') { if (settings.haptics) send('haptic', { kind }); }
  window.__uxHaptic = haptic;

  // Small taps across the website's own buttons.
  const TAP_RULES = [
    ['.vote-option, .star-btn, .exp-star', 'click'],
    ['[onclick^="submitVote"], [onclick^="submitFeedback"], [onclick^="submitGuestFeedback"], [onclick^="submitGuestExperience"], [onclick^="submitAttendanceChecklist"]', 'success'],
    ['#chatSendBtn, [onclick^="reactToChatMessage"], [onclick^="replyToChatMessage"]', 'click'],
    ['#mbBtn', 'heavy'],
    ['.step-item, .ux-tile, .ux-rank-row, .ux-pod, .modal-close, .ux-tip, .chip', 'tick'],
  ];
  document.addEventListener('click', (e) => {
    for (const [sel, kind] of TAP_RULES) { if (e.target.closest(sel)) { haptic(kind); return; } }
  }, true);

  /* ───────────────────────── auth + Firestore REST ───────────────────────── */

  function storedUser() {
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => fin(null), 2000);
      let req;
      try { req = indexedDB.open('firebaseLocalStorageDb'); } catch (_) { fin(null); return; }
      req.onupgradeneeded = () => { try { req.transaction.abort(); } catch (_) { /* ignore */ } };
      req.onerror = () => fin(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); fin(null); return; }
          const g = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').get(AUTH_KEY);
          g.onsuccess = () => { db.close(); fin(g.result ? g.result.value : null); };
          g.onerror = () => { db.close(); fin(null); };
        } catch (_) { try { db.close(); } catch (__) { /* ignore */ } fin(null); }
      };
    });
  }

  let me = null; // { uid, email, refreshToken }
  let token = null;
  async function user() {
    if (me) return me;
    const u = await storedUser();
    if (!u || !u.uid) return null;
    me = { uid: u.uid, email: u.email || '', refreshToken: (u.stsTokenManager || {}).refreshToken || '', anonymous: !!u.isAnonymous };
    const st = u.stsTokenManager || {};
    if (st.accessToken && st.expirationTime) token = { value: st.accessToken, exp: st.expirationTime };
    return me;
  }

  async function idToken() {
    const u = await user();
    if (!u) throw new Error('signed out');
    if (token && token.exp - 60000 > Date.now()) return token.value;
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(u.refreshToken),
    });
    if (!res.ok) throw new Error('token');
    const j = await res.json();
    token = { value: j.id_token, exp: Date.now() + Number(j.expires_in || 3600) * 1000 };
    return token.value;
  }

  function decode(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('nullValue' in v) return null;
    if ('mapValue' in v) return decodeFields((v.mapValue || {}).fields || {});
    if ('arrayValue' in v) return ((v.arrayValue || {}).values || []).map(decode);
    if ('referenceValue' in v) return v.referenceValue;
    return null;
  }
  function decodeFields(f) { const o = {}; for (const k of Object.keys(f)) o[k] = decode(f[k]); return o; }
  function encode(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (v instanceof Date) return { timestampValue: v.toISOString() };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
    const fields = {}; for (const k of Object.keys(v)) fields[k] = encode(v[k]);
    return { mapValue: { fields } };
  }
  const docId = (name) => name.split('/').pop();

  async function rest(method, url, body) {
    const res = await fetch(url, {
      method, headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404) return null;
    if (!res.ok) { const err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
    const t = await res.text();
    return t ? JSON.parse(t) : {};
  }

  const fs = {
    async get(path) {
      const d = await rest('GET', `${FS}/${path}`);
      return d && d.fields ? { id: docId(d.name), ...decodeFields(d.fields) } : (d ? { id: docId(d.name) } : null);
    },
    async query(q) {
      const rows = await rest('POST', `${FS}:runQuery`, { structuredQuery: q });
      return (rows || []).filter((r) => r.document).map((r) => ({ id: docId(r.document.name), ...decodeFields(r.document.fields || {}) }));
    },
    /** Create or overwrite fields (only the given fields are touched). */
    async set(path, data) {
      const mask = Object.keys(data).map((k) => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
      const fields = {}; for (const k of Object.keys(data)) fields[k] = encode(data[k]);
      return rest('PATCH', `${FS}/${path}?${mask}`, { fields });
    },
    /** Create only (fails if it exists). */
    async create(collection, id, data) {
      const fields = {}; for (const k of Object.keys(data)) fields[k] = encode(data[k]);
      return rest('POST', `${FS}/${collection}?documentId=${encodeURIComponent(id)}`, { fields });
    },
    async del(path) { return rest('DELETE', `${FS}/${path}`); },
    where(field, op, value) { return { fieldFilter: { field: { fieldPath: field }, op, value: encode(value) } }; },
  };
  function autoId() {
    const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const a = new Uint8Array(20); crypto.getRandomValues(a);
    return Array.from(a, (x) => c[x % c.length]).join('');
  }

  /* ───────────────────────── club data (cached) ───────────────────────── */

  const cacheKey = (name) => `ux-cache:${me ? me.uid : 'x'}:${name}`;
  const club = { me: null, users: [], events: [], settings: {}, resetAt: 0, at: 0, fresh: false };
  const listeners = [];
  function onClub(fn) { listeners.push(fn); if (club.at) fn(club); }
  function emit() { listeners.forEach((fn) => { try { fn(club); } catch (e) { console.warn(e); } }); }

  async function loadClub(force) {
    const u = await user();
    if (!u || u.anonymous) return club;
    if (!club.at) {
      const c = readJson(cacheKey('club'), null);
      if (c) { Object.assign(club, c, { fresh: false }); emit(); }
    }
    if (!force && club.fresh && Date.now() - club.at < 120000) return club;
    try {
      const [meDoc, users, events, appSettings, lb] = await Promise.all([
        fs.get(`users/${u.uid}`),
        fs.query({ from: [{ collectionId: 'users' }] }),
        fs.query({ from: [{ collectionId: 'events' }], orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }] }),
        fs.get('settings/app').catch(() => null),
        fs.get('settings/leaderboard').catch(() => null),
      ]);
      const slim = (e) => ({ id: e.id, title: e.title || '', date: typeof e.date === 'number' ? e.date : Date.parse(e.date) || 0, type: e.type || '',
        isActive: e.isActive === true, roles: e.roles || {}, rolesDisplay: e.rolesDisplay || [], attended: e.attended || [], ineligible: e.ineligible || [], startTime: e.startTime || '' });
      Object.assign(club, {
        me: meDoc, users: users.map((x) => ({ id: x.id, name: x.name || '', photoUrl: x.photoUrl || '', role: x.role || '', pathway: x.pathway || '', pathwayKey: x.pathwayKey || '',
          isActive: x.isActive !== false, mentor: x.mentor || '', winBadges: x.winBadges || [], roleBadges: x.roleBadges || [], speechIndex: x.speechIndex })),
        events: events.map(slim), settings: appSettings || {}, resetAt: lb && lb.resetAt ? Number(lb.resetAt) : 0, at: Date.now(), fresh: true,
      });
      writeJson(cacheKey('club'), { me: club.me, users: club.users, events: club.events, settings: club.settings, resetAt: club.resetAt, at: club.at });
      emit();
    } catch (e) {
      club.fresh = false;
    }
    return club;
  }

  /* ───────────────────────── stats (same rules as the website) ───────────────────────── */

  const IST = 5.5 * 3600e3;
  function eventEnd(e) { if (!e.date) return 0; const ist = new Date(e.date + IST); return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST; }
  const isPast = (e) => e.date && Date.now() >= eventEnd(e);
  const isUpcoming = (e) => !isPast(e) && (e.type === 'upcoming' || e.isActive);

  function roleKind(rk) {
    if (rk.startsWith('hom')) return 'hom';
    if (rk.startsWith('speaker')) return 'speaker';
    if (rk.startsWith('evaluator')) return 'evaluator';
    if (rk === 'ttm' || rk === 'tte' || rk === 'ge' || rk === 'timer' || rk === 'listener' || rk === 'grammarian') return rk;
    if (rk === 'momTaker' || rk === 'momPres') return 'mom';
    if (rk.startsWith('tt')) return 'tt';
    return 'other';
  }
  const POINTS = { hom: 10, speaker: 7, ttm: 5, ge: 5, mom: 4, evaluator: 3, tte: 3, timer: 3, listener: 3, grammarian: 3, tt: 2 };
  const MAJOR = new Set(['hom', 'evaluator', 'ttm', 'tte', 'ge', 'timer', 'listener', 'grammarian', 'mom']);

  function statsFor(uid, events = club.events, resetAt = club.resetAt) {
    const evs = resetAt ? events.filter((e) => e.date > resetAt) : events;
    let points = 0, roles = 0, speeches = 0, tt = 0, attended = 0;
    evs.forEach((e) => {
      for (const [rk, who] of Object.entries(e.roles || {})) {
        if (who !== uid) continue;
        const k = roleKind(rk);
        points += POINTS[k] || 0;
        if (MAJOR.has(k)) roles++;
        if (k === 'speaker') speeches++;
        if (k === 'tt') tt++;
      }
      if ((e.attended || []).includes(uid)) { points += 1; attended++; }
    });
    return { points, roles, speeches, tt, attended };
  }

  function leaderboard() {
    return club.users.filter((u) => u.isActive).map((u) => ({ u, ...statsFor(u.id) })).sort((a, b) => b.points - a.points);
  }

  function streakFor(uid) {
    const list = club.events.filter((e) => !(e.ineligible || []).includes(uid) && e.date && e.date <= Date.now()).sort((a, b) => b.date - a.date);
    let n = 0;
    for (const e of list) { if ((e.attended || []).includes(uid)) n++; else break; }
    return n;
  }

  function nextMeet() {
    return club.events.filter(isUpcoming).sort((a, b) => (b.isActive - a.isActive) || (a.date - b.date))[0] || null;
  }
  function myRolesIn(e, uid) {
    return (e && e.rolesDisplay || []).filter((r) => r && r.uid === uid).map((r) => r.role);
  }
  function meetStart(e) {
    const t = /^\d{1,2}:\d{2}$/.test(e.startTime || '') ? e.startTime : (club.settings.defaultMeetTime || '17:30');
    const [h, m] = t.split(':').map(Number);
    const ist = new Date(e.date + IST);
    return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), h, m) - IST;
  }
  function timeLabel(ms) {
    return new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).replace(':00', '');
  }
  const userById = (id) => club.users.find((u) => u.id === id);
  const userByName = (name) => { const n = String(name || '').trim().toLowerCase(); return club.users.find((u) => u.name.trim().toLowerCase() === n); };

  /* ───────────────────────── tell the Android app ───────────────────────── */

  function pushSnapshot() {
    if (!me || KIND === 'guest' || !club.at) return;
    const board = leaderboard();
    const rank = board.findIndex((r) => r.u.id === me.uid) + 1;
    const mine = board[rank - 1];
    const meet = nextMeet();
    const mentor = club.me && club.me.mentor ? userById(club.me.mentor) : null;
    const data = {
      uid: me.uid, name: (club.me && club.me.name) || '', rank, points: mine ? mine.points : 0, totalRanked: board.length,
      streak: streakFor(me.uid), mentorName: mentor ? mentor.name : '', defaultTime: club.settings.defaultMeetTime || '17:30', updatedAt: Date.now(),
    };
    if (meet) data.nextMeet = { id: meet.id, title: meet.title, dateMs: meet.date, startTime: meet.startTime || '', roles: myRolesIn(meet, me.uid) };
    send('snapshot', { data });
  }

  async function pushSession() {
    const u = await user();
    if (!u || u.anonymous) return;
    const meDoc = club.me || {};
    send('session', { uid: u.uid, name: meDoc.name || '', photo: meDoc.photoUrl || '', refreshToken: u.refreshToken });
  }

  /* ───────────────────────── push notifications ───────────────────────── */

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function registerPush(ask) {
    if (KIND === 'guest') return false;
    const r = await call('push', { ask: !!ask }, ask ? 0 : 8000);
    const t = r && r.token;
    if (!t) return false;
    const u = await user();
    if (!u) return false;
    const key = 'ux-push-registered';
    const already = readJson(key, {});
    if (already.token === t && already.uid === u.uid && Date.now() - already.at < 7 * 864e5) return true;
    try {
      await fs.set(`deviceTokens/${u.uid}/tokens/${(await sha256(t)).slice(0, 40)}`, { token: t, platform: 'android', updatedAt: new Date() });
      writeJson(key, { token: t, uid: u.uid, at: Date.now() });
      return true;
    } catch (_) { return false; }
  }

  async function unregisterPush() {
    const reg = readJson('ux-push-registered', null);
    if (!reg || !reg.token || !me) return;
    try { await Promise.race([fs.del(`deviceTokens/${me.uid}/tokens/${(await sha256(reg.token)).slice(0, 40)}`), sleep(1500)]); } catch (_) { /* best effort */ }
    try { localStorage.removeItem('ux-push-registered'); } catch (_) { /* ignore */ }
  }

  /* ───────────────────────── sounds + confetti ───────────────────────── */

  let audio;
  function applause() {
    if (!settings.sounds) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime + 0.02;
      // A short chime…
      [523.25, 659.25, 783.99].forEach((f, i) => {
        const o = audio.createOscillator(); const g = audio.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + i * 0.09); g.gain.linearRampToValueAtTime(0.16, t0 + i * 0.09 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.09 + 0.6);
        o.connect(g).connect(audio.destination); o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.65);
      });
      // …then a ripple of claps (filtered noise bursts).
      const len = audio.sampleRate * 0.06;
      for (let k = 0; k < 26; k++) {
        const b = audio.createBuffer(1, len, audio.sampleRate); const d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
        const src = audio.createBufferSource(); src.buffer = b;
        const f = audio.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 900; f.Q.value = 0.8;
        const g = audio.createGain(); g.gain.value = 0.25 + Math.random() * 0.25;
        src.connect(f).connect(g).connect(audio.destination);
        src.start(t0 + 0.25 + Math.random() * 1.4);
      }
    } catch (_) { /* no audio */ }
  }

  function confetti(power = 1) {
    const c = document.createElement('canvas');
    c.className = 'ux-confetti';
    document.body.appendChild(c);
    const ctx = c.getContext('2d');
    const W = (c.width = innerWidth * devicePixelRatio), H = (c.height = innerHeight * devicePixelRatio);
    const colors = ['#FF570E', '#FFB74D', '#FFD54F', '#F3EEE8', '#FF8A4C', '#4CAF50', '#42A5F5'];
    const parts = Array.from({ length: Math.round(150 * power) }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35, vx: (Math.random() - 0.5) * 28 * devicePixelRatio, vy: (-Math.random() * 26 - 8) * devicePixelRatio,
      s: (6 + Math.random() * 8) * devicePixelRatio, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(now) {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      parts.forEach((p) => {
        p.vy += 0.9 * devicePixelRatio; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - t / 2600);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (t < 2600) requestAnimationFrame(frame); else c.remove();
    })(start);
  }

  // Falling red hearts that crack in two, over a dim vignette (rank drops).
  function heartbreakFx(lite) {
    const c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483000;pointer-events:none';
    document.body.appendChild(c);
    const g = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
    const N = lite ? 14 : 24;
    const hearts = Array.from({ length: N }, (_, i) => {
      const s = (24 + Math.random() * 22) * dpr;
      return {
        x: (0.06 + Math.random() * 0.88) * W, y: -s * 2 - Math.random() * H * 0.15,
        s, vy: (55 + Math.random() * 55) * dpr, delay: i * (2600 / N) + Math.random() * 200,
        sway: Math.random() * 6.28, rot: (Math.random() - 0.5) * 0.4,
        breakY: (0.1 + Math.random() * 0.24) * H, broken: 0, shards: [],
      };
    });
    const heart = (s) => {
      g.beginPath();
      g.moveTo(0, s * 0.38);
      g.bezierCurveTo(-s * 1.05, -s * 0.25, -s * 0.55, -s * 1.0, 0, -s * 0.42);
      g.bezierCurveTo(s * 0.55, -s * 1.0, s * 1.05, -s * 0.25, 0, s * 0.38);
      g.closePath();
    };
    // Zig-zag crack down the middle; side = -1 keeps the left half, 1 the right.
    const half = (s, side) => {
      g.beginPath();
      const pts = [[0, -s * 0.5], [s * 0.12, -s * 0.22], [-s * 0.1, -s * 0.02], [s * 0.1, s * 0.18], [0, s * 0.45]];
      g.moveTo(side * s * 1.4, -s * 1.2);
      pts.forEach(([x, y]) => g.lineTo(x, y));
      g.lineTo(side * s * 1.4, s * 1.2);
      g.closePath();
      g.clip();
    };
    const paint = (s) => {
      const gr = g.createLinearGradient(-s, -s, s, s);
      gr.addColorStop(0, '#FF5A5F'); gr.addColorStop(1, '#C1121F');
      heart(s); g.fillStyle = gr; g.fill();
      g.globalAlpha *= 0.35; g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(-s * 0.42, -s * 0.48, s * 0.16, s * 0.09, -0.6, 0, 6.29); g.fill();
    };
    const t0 = performance.now();
    const END = 7200;
    (function frame(now) {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      // Dim, slightly red vignette.
      const v = Math.min(1, t / 600) * Math.min(1, Math.max(0, (END - t) / 900));
      const vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.2, W / 2, H * 0.45, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(30,0,0,0)'); vg.addColorStop(1, `rgba(30,0,4,${0.55 * v})`);
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      for (const h of hearts) {
        if (t < h.delay) continue;
        const dt = 1 / 60;
        h.y += h.vy * dt;
        h.sway += dt * 2.2;
        if (!h.broken && h.y > h.breakY) {
          h.broken = 0.0001;
          for (let k = 0; k < 4; k++) h.shards.push({ x: 0, y: 0, vx: (Math.random() - 0.5) * 160 * dpr, vy: -(40 + Math.random() * 90) * dpr, r: Math.random() * 6 });
        }
        const x = h.x + Math.sin(h.sway) * 10 * dpr;
        const fade = Math.max(0, Math.min(1, (H - h.y) / (H * 0.18)));
        g.save();
        g.translate(x, h.y);
        g.rotate(h.rot + Math.sin(h.sway) * 0.08);
        g.globalAlpha = 0.95 * fade;
        if (!h.broken) paint(h.s);
        else {
          h.broken = Math.min(1, h.broken + dt * 1.6);
          const k = h.broken;
          for (const side of [-1, 1]) {
            g.save();
            g.translate(side * k * h.s * 0.35, k * k * h.s * 0.3);
            g.rotate(side * k * 0.45);
            half(h.s, side);
            paint(h.s);
            g.restore();
          }
          g.fillStyle = '#FF8A8A';
          for (const p of h.shards) {
            p.vy += 300 * dpr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 8;
            g.save(); g.translate(p.x, p.y); g.rotate(p.r);
            g.globalAlpha = 0.9 * fade * (1 - k * 0.6);
            g.beginPath(); g.moveTo(0, -3 * dpr); g.lineTo(3 * dpr, 3 * dpr); g.lineTo(-3 * dpr, 2 * dpr); g.fill();
            g.restore();
          }
        }
        g.restore();
      }
      if (t < END) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  // "Wah wah wah waaah": a muted trombone, four falling notes, the last one wobbling.
  function sadTrombone(ac, out, vol = 0.16) {
    const notes = [[0, 0.44, 196.0], [0.48, 0.44, 185.0], [0.96, 0.44, 174.6], [1.44, 1.7, 164.8]];
    notes.forEach(([at, dur, f], i) => {
      const t = ac.currentTime + 0.06 + at;
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass'; flt.Q.value = 7;
      flt.frequency.setValueAtTime(320, t);
      flt.frequency.linearRampToValueAtTime(1250, t + 0.13);
      flt.frequency.linearRampToValueAtTime(520, t + dur);
      const gn = ac.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(vol, t + 0.05);
      gn.gain.setValueAtTime(vol, t + dur - 0.1);
      gn.gain.linearRampToValueAtTime(0.0001, t + dur);
      flt.connect(gn).connect(out);
      [1, 1.006].forEach((d) => {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * d, t);
        if (i === 3) {
          o.frequency.linearRampToValueAtTime(f * d * 0.93, t + dur);
          const lfo = ac.createOscillator(); const lg = ac.createGain();
          lfo.frequency.value = 5.2; lg.gain.value = f * 0.03;
          lfo.connect(lg).connect(o.frequency);
          lfo.start(t + 0.3); lfo.stop(t + dur);
        }
        o.connect(flt); o.start(t); o.stop(t + dur + 0.05);
      });
    });
  }

  /** A rank drop: broken red hearts and a sad trombone (instead of applause). */
  function heartbreak() {
    haptic('heavy');
    // The website draws grey hearts on its own canvas; keep it out of sight while ours fall.
    const hideSite = () => { const sc = document.getElementById('celebrationCanvas'); if (sc) sc.style.opacity = '0'; };
    hideSite();
    const iv = setInterval(hideSite, 150);
    setTimeout(() => clearInterval(iv), 10500);
    heartbreakFx(false);
    if (!settings.sounds) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      sadTrombone(audio, audio.destination);
    } catch (_) { /* no audio */ }
  }

  function celebrate(title, body, power = 1) {
    haptic('celebrate');
    confetti(power);
    applause();
    if (title) toast(`<b>${esc(title)}</b>${body ? `<span>${esc(body)}</span>` : ''}`, 4200);
  }

  // The website's own celebrations (badge earned, rank change): add vibration + applause.
  function watchSiteCelebrations() {
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && n.classList && n.classList.contains('celeb-toast')) {
          if (n.classList.contains('rankdown-toast')) { heartbreak(); continue; }
          haptic('celebrate');
          applause();
        }
      }
    }).observe(document.body, { childList: true });
  }

  // Milestones the website doesn't celebrate: reaching #1, and streaks of 5, 10, 15…
  function checkMilestones() {
    if (!me || KIND !== 'member' || !club.fresh) return;
    const seen = readJson(`ux-milestones:${me.uid}`, {});
    const board = leaderboard();
    const rank = board.findIndex((r) => r.u.id === me.uid) + 1;
    const streak = streakFor(me.uid);
    let changed = false;
    if (rank === 1 && board.length > 1 && !seen.rank1) { seen.rank1 = Date.now(); changed = true; setTimeout(() => celebrate('You\'re #1 on the leaderboard! 🏆', 'Top of the club. Enjoy the view.', 1.4), 1200); }
    if (rank > 1) seen.rank1 = 0;
    const milestone = Math.floor(streak / 5) * 5;
    if (milestone >= 5 && milestone > (seen.streak || 0)) { seen.streak = milestone; changed = true; setTimeout(() => celebrate(`${milestone}-meet streak! 🔥`, 'You keep showing up. That\'s how speakers are made.'), 2400); }
    if (streak < (seen.streak || 0)) { seen.streak = Math.floor(streak / 5) * 5; changed = true; }
    if (changed) writeJson(`ux-milestones:${me.uid}`, seen);
  }

  /* ───────────────────────── small UI kit ───────────────────────── */

  let toastTimer;
  function toast(html, ms = 2800) {
    let t = $('.ux-toast');
    if (!t) { t = document.createElement('div'); t.className = 'ux-toast'; document.body.appendChild(t); }
    t.innerHTML = html;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  /**
   * Opens a sheet (or full-screen page) that the phone's back button closes.
   * Returns { el, body, close }.
   */
  const sheetStack = [];
  function sheet(html, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'ux-fsheet' + (opts.full ? ' ux-full' : '') + (opts.dark ? ' ux-dark' : '');
    wrap.innerHTML = `<div class="ux-fsheet-backdrop"></div><div class="ux-fsheet-panel" role="dialog" aria-modal="true">
      ${opts.full ? '' : '<div class="ux-handle"></div>'}
      ${opts.title ? `<div class="ux-fsheet-head"><h3>${esc(opts.title)}</h3><button class="ux-x" type="button" aria-label="Close">✕</button></div>` : ''}
      <div class="ux-fsheet-body">${html}</div></div>`;
    document.body.appendChild(wrap);
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      const i = sheetStack.indexOf(finish);
      if (i >= 0) sheetStack.splice(i, 1);
      if (window.__uxOverlayClose === finish || !window.__uxOverlayClose) window.__uxOverlayClose = sheetStack[sheetStack.length - 1] || null;
      wrap.classList.add('closing');
      setTimeout(() => wrap.remove(), 220);
      if (opts.onClose) opts.onClose();
    };
    // Back button closes the top sheet; closing it any other way removes its history step.
    history.pushState({ ux: 'feat' }, '', location.href);
    sheetStack.push(finish);
    window.__uxOverlayClose = finish;
    const close = () => {
      if (closed) return;
      const top = window.__uxOverlayClose === finish && history.state && history.state.ux === 'feat';
      finish();
      if (top) { if (D.back) D.back(); else history.back(); }
    };
    $('.ux-fsheet-backdrop', wrap).addEventListener('click', () => { if (!opts.full) close(); });
    const x = $('.ux-x', wrap); if (x) x.addEventListener('click', close);
    return { el: wrap, body: $('.ux-fsheet-body', wrap), close };
  }

  function addMore(item) { (window.__uxMoreExtras = window.__uxMoreExtras || []).push(item); }
  const ICON = (path) => `<svg class="ux-ic" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;

  /* ───────────────────────── offline + instant start (member) ───────────────────────── */
  // Saves what the dashboard last showed and puts it on screen straight away
  // next time (and when offline), until the website's live data arrives.

  const OFFLINE_FIELDS = {
    text: ['#topNavName', '#statSpeeches', '#statLevel', '#statAttPct', '#statTotalRoles', '#statTTCount', '#progressDone', '#progressTotal', '#pathwayBadge', '#attPresent', '#attTotal', '#attPct'],
    html: ['#topNavAvatar', '#upcomingRolesContainer', '#pathwaySteps', '#leaderboardTableHeader', '#leaderboardTableBody', '#dashEventsList', '#attCalendar', '#commonNotifsList', '#mentorInfo'],
  };
  function saveOffline() {
    if (!me || KIND !== 'member') return;
    const name = $('#topNavName');
    if (!name || !name.textContent.trim()) return;
    const snap = { at: Date.now(), text: {}, html: {}, bar: ($('#pathwayBar') || {}).style ? $('#pathwayBar').style.width : '', roster: ($('#upcomingRolesCard') || {}).style ? $('#upcomingRolesCard').style.display : '' };
    OFFLINE_FIELDS.text.forEach((s) => { const el = $(s); if (el) snap.text[s] = el.textContent; });
    OFFLINE_FIELDS.html.forEach((s) => { const el = $(s); if (el) snap.html[s] = el.innerHTML; });
    writeJson(`ux-offline:${me.uid}`, snap);
  }
  function restoreOffline() {
    if (!me || KIND !== 'member') return null;
    const snap = readJson(`ux-offline:${me.uid}`, null);
    if (!snap) return null;
    const blank = (el) => !el.textContent.trim() || el.textContent.trim() === '-' || /Loading/.test(el.textContent);
    OFFLINE_FIELDS.text.forEach((s) => { const el = $(s); if (el && blank(el) && snap.text[s] != null) { el.textContent = snap.text[s]; el.dataset.uxStale = '1'; } });
    OFFLINE_FIELDS.html.forEach((s) => { const el = $(s); if (el && blank(el) && snap.html[s]) { el.innerHTML = snap.html[s]; el.dataset.uxStale = '1'; } });
    const bar = $('#pathwayBar'); if (bar && (!bar.style.width || bar.style.width === '0%') && snap.bar) bar.style.width = snap.bar;
    const card = $('#upcomingRolesCard'); if (card && snap.roster === 'block' && card.style.display === 'none') card.style.display = 'block';
    return snap;
  }
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 24 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
  }
  function offlineBanner(snap) {
    if ($('.ux-offline')) return;
    const b = document.createElement('div');
    b.className = 'ux-offline';
    b.innerHTML = `${ICON('<path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.6 5.2A15 15 0 0 1 22 8.8M5 12.5a10 10 0 0 1 3.4-2M12.9 10.1a10 10 0 0 1 6.1 2.4M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>')}<span>Offline · showing your dashboard from ${esc(snap ? ago(snap.at) : 'earlier')}</span>`;
    document.body.appendChild(b);
    window.addEventListener('online', () => location.reload(), { once: true });
  }

  /* ───────────────────────── data saver ───────────────────────── */

  async function applyDataSaver() {
    const info = await call('appInfo', {}, 3000);
    const cellular = info ? info.net === 'cellular' : (navigator.connection && navigator.connection.type === 'cellular');
    const on = settings.saver === 'on' || (settings.saver === 'auto' && cellular);
    document.documentElement.classList.toggle('ux-saver', !!on);
    $$('#dashGallery, .gallery-admin-grid').forEach((g) => {
      if (!on || g.previousElementSibling && g.previousElementSibling.classList.contains('ux-saver-note')) return;
      const note = document.createElement('button');
      note.type = 'button';
      note.className = 'ux-saver-note';
      note.innerHTML = 'Photos paused to save mobile data · <b>Load photos</b>';
      note.addEventListener('click', () => { document.documentElement.classList.remove('ux-saver'); note.remove(); });
      g.parentNode.insertBefore(note, g);
    });
    return info;
  }

  /* ───────────────────────── settings sheet ───────────────────────── */

  function openSettings() {
    const row = (key, label, sub) => `<label class="ux-set"><span><b>${label}</b><small>${sub}</small></span><input type="checkbox" data-set="${key}" ${settings[key] ? 'checked' : ''}/><i></i></label>`;
    const s = sheet(`
      ${row('haptics', 'Vibration', 'Small taps when you vote, react and earn badges')}
      ${row('sounds', 'Sounds', 'Applause when you earn a badge or rank up')}
      <div class="ux-set"><span><b>Data saver</b><small>Pause photos on mobile data</small></span>
        <select data-saver><option value="auto">On mobile data</option><option value="on">Always</option><option value="off">Off</option></select></div>
      <button class="ux-btn ux-btn-ghost" type="button" data-notif>Notification settings</button>
      <button class="ux-btn" type="button" data-test>Test notifications</button>
      <button class="ux-btn ux-btn-ghost" type="button" data-rel>Get notifications when the app is closed</button>
      <p class="ux-note">Turn notification types on or off in Android settings → Apps → Unscripted → Notifications.</p>`, { title: 'App settings' });
    $('[data-saver]', s.body).value = settings.saver;
    s.body.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.set) { settings[t.dataset.set] = t.checked; saveSettings(); if (t.checked) haptic('click'); }
      if (t.hasAttribute('data-saver')) { settings.saver = t.value; saveSettings(); applyDataSaver(); }
    });
    $('[data-rel]', s.body).addEventListener('click', () => { s.close(); setTimeout(() => reliabilitySheet(true), 260); });
    $('[data-test]', s.body).addEventListener('click', () => { s.close(); setTimeout(testNotifications, 260); });
    $('[data-notif]', s.body).addEventListener('click', async () => {
      const ok = await registerPush(true);
      toast(ok ? 'Notifications are on ✅' : 'Notifications are off. Turn them on for Unscripted in Android settings.');
      if (ok) setTimeout(() => reliabilitySheet(false), 1200);
    });
  }

  /* ───────────────────────── notifications when the app is closed ───────────────────────── */
  // Many phones (Xiaomi, Redmi, POCO, Oppo, Realme, Vivo, OnePlus, Samsung…)
  // stop apps in the background, which blocks notifications until the app
  // is opened. This walks the member through allowing it, once.

  const BRAND_STEPS = {
    xiaomi: 'Turn on <b>Autostart</b> for Unscripted, then in <b>Battery saver</b> choose <b>No restrictions</b>.',
    redmi: 'Turn on <b>Autostart</b> for Unscripted, then in <b>Battery saver</b> choose <b>No restrictions</b>.',
    poco: 'Turn on <b>Autostart</b> for Unscripted, then in <b>Battery saver</b> choose <b>No restrictions</b>.',
    oppo: 'Allow <b>Auto launch</b> (or <b>Allow background activity</b>) for Unscripted.',
    realme: 'Allow <b>Auto launch</b> (or <b>Allow background activity</b>) for Unscripted.',
    oneplus: 'In Battery, set Unscripted to <b>Unrestricted</b> / <b>Don\'t optimise</b>, and allow <b>Auto launch</b>.',
    vivo: 'Allow <b>Background activity</b> / <b>Autostart</b> for Unscripted.',
    iqoo: 'Allow <b>Background activity</b> / <b>Autostart</b> for Unscripted.',
    samsung: 'In Battery, set Unscripted to <b>Unrestricted</b>, and make sure it isn\'t in <b>Sleeping</b> or <b>Deep sleeping apps</b>.',
    huawei: 'In <b>App launch</b>, set Unscripted to <b>Manage manually</b> and turn everything on.',
    honor: 'In <b>App launch</b>, set Unscripted to <b>Manage manually</b> and turn everything on.',
  };
  async function reliabilitySheet(force) {
    const info = await call('appInfo', {}, 3000);
    if (!info || !info.notifications) return;
    const key = 'ux-reliability-shown';
    if (!force && (info.batteryOk || localStorage.getItem(key))) return;
    try { localStorage.setItem(key, '1'); } catch (_) { /* ignore */ }
    const steps = BRAND_STEPS[info.brand] || 'Set Unscripted\'s battery use to <b>Unrestricted</b> / <b>Don\'t optimise</b>.';
    const s = sheet(`
      <div class="ux-new-head"><h2>Don't miss notifications</h2></div>
      <p class="ux-note">Your phone may stop Unscripted in the background, so notifications only show when you open the app. Two quick switches fix it:</p>
      <div class="ux-new"><i>🔋</i><div><b>Allow background use</b><small>Tap <b>Open settings</b> and choose <b>Allow</b>. Then tap it again for the next step.</small></div></div>
      <div class="ux-new"><i>🚀</i><div><b>Your phone's own setting</b><small>${steps}</small></div></div>
      <button class="ux-btn" type="button" data-fix>Open settings</button>
      <button class="ux-btn ux-btn-ghost" type="button" data-later>Later</button>`, {});
    $('[data-fix]', s.body).addEventListener('click', (e) => { send('reliability'); e.currentTarget.textContent = 'Next: open phone setting'; });
    $('[data-later]', s.body).addEventListener('click', () => s.close());
  }

  /* ───────────────────────── notification self-test ───────────────────────── */
  // Checks every link in the chain and says exactly which one is broken.

  async function testNotifications() {
    const s = sheet(`<div class="ux-diag"></div><div data-end></div>`, { title: 'Test notifications' });
    const box = $('.ux-diag', s.body);
    const row = (label) => {
      const r = document.createElement('div'); r.className = 'ux-diag-row';
      r.innerHTML = `<i>…</i><div><b>${esc(label)}</b><small></small></div>`;
      box.appendChild(r);
      return (ok, note) => { r.dataset.s = ok ? 'ok' : 'bad'; $('i', r).textContent = ok ? '✓' : '✕'; $('small', r).innerHTML = note || ''; };
    };
    const end = (html) => { $('[data-end]', s.body).innerHTML = html; };
    const u = await user();

    const r1 = row('App is set up for notifications');
    let info = await call('appInfo', {}, 4000);
    if (!info || !info.push) { r1(false, 'This APK was built <b>without google-services.json</b>. Put it at <b>android-app/app/google-services.json</b> on GitHub, wait for the new build and install that APK.'); return; }
    r1(true);

    const r2 = row('Notifications allowed on this phone');
    if (!info.notifications) {
      r2(false, 'Asking now…');
      await call('push', { ask: true }, 0);
      info = await call('appInfo', {}, 4000);
      if (!info || !info.notifications) { r2(false, 'Notifications are off for Unscripted. Turn them on in <b>Settings → Apps → Unscripted → Notifications</b>, then test again.'); return; }
    }
    if (info.channelsOn === false) { r2(false, 'One of Unscripted\'s notification types is switched off. Turn all of them on in <b>Settings → Apps → Unscripted → Notifications</b>.'); return; }
    r2(true);

    const r3 = row('Phone registered with Firebase');
    const tk = await call('push', { ask: false }, 25000);
    if (!tk || !tk.token) { r3(false, 'Couldn\'t get a push token. Check the phone is online and has <b>Google Play services</b>, then try again.'); return; }
    r3(true);

    const r4 = row('Phone saved to your account');
    try { localStorage.removeItem('ux-push-registered'); } catch (_) { /* ignore */ }
    let saveErr = '';
    try {
      await fs.set(`deviceTokens/${u.uid}/tokens/${(await sha256(tk.token)).slice(0, 40)}`, { token: tk.token, platform: 'android', updatedAt: new Date() });
      writeJson('ux-push-registered', { token: tk.token, uid: u.uid, at: Date.now() });
    } catch (e) { saveErr = e.status || e.message; }
    if (saveErr) { r4(false, saveErr === 403 ? 'The database rules don\'t allow it yet. Run <b>firebase deploy --only firestore:rules</b>.' : 'Couldn\'t save (' + esc(saveErr) + '). Check your connection.'); return; }
    r4(true);

    const r5 = row('Server sends a test notification');
    const test = async (delay) => {
      const id = autoId();
      await fs.create('pushTests', id, delay ? { uid: u.uid, createdAt: new Date(), delay } : { uid: u.uid, createdAt: new Date() });
      for (let i = 0; i < 20 + delay; i++) {
        await sleep(1000);
        const d = await fs.get(`pushTests/${id}`).catch(() => null);
        if (d && d.status) return d;
      }
      return null;
    };
    let res;
    try { res = await test(0); } catch (e) { r5(false, e.status === 403 ? 'The database rules are out of date. Run <b>firebase deploy --only firestore:rules</b>.' : 'Couldn\'t reach the server.'); return; }
    if (!res) { r5(false, 'The server didn\'t answer. The notification functions aren\'t deployed: run <b>firebase deploy --only functions</b>.'); return; }
    if (res.status !== 'sent') {
      const err = (res.errors || []).join('<br>');
      const hint = /permission|cloudmessaging\.messages\.create|mismatched-credential/i.test(err)
        ? 'The server isn\'t allowed to send notifications. In Google Cloud → IAM, give the <b>…-compute@developer.gserviceaccount.com</b> account the role <b>Firebase Cloud Messaging API Admin</b>.'
        : /sender|third-party|registration-token-not-registered|invalid-registration/i.test(err)
          ? 'This phone\'s notification token is from another Firebase project or is out of date. Make sure google-services.json is from <b>this</b> project, rebuild, and open the app once.'
          : res.status === 'no-devices' ? 'No phone is saved for your account.' : '';
      r5(false, `${esc(res.status)}${hint ? '. ' + hint : ''}${err ? `<br><code>${esc(err)}</code>` : ''}`);
      return;
    }
    r5(true, `Sent to ${res.success} of ${res.devices} device${res.devices === 1 ? '' : 's'}.`);

    end(`<p class="ux-note">You should have just got <b>"Notifications work ✅"</b>. Now the real test: tap below, then <b>swipe the app away</b> from recent apps. A notification should arrive in 15 seconds.</p>
      <button class="ux-btn" type="button" data-closed>Test with the app closed</button>
      <button class="ux-btn ux-btn-ghost" type="button" data-fix>It didn't arrive when closed</button>`);
    $('[data-closed]', s.body).addEventListener('click', async (e) => {
      e.currentTarget.disabled = true; e.currentTarget.textContent = 'Sending in 15 s… close the app now';
      try { await fs.create('pushTests', autoId(), { uid: u.uid, createdAt: new Date(), delay: 15 }); } catch (_) { toast('Couldn\'t start the test.'); }
    });
    $('[data-fix]', s.body).addEventListener('click', () => { s.close(); setTimeout(() => reliabilitySheet(true), 260); });
  }

  /* ───────────────────────── what's new ───────────────────────── */

  const WHATS_NEW = [
    ['🎮', 'Unscripted Arena', 'Seven speaking games, a Journey with bosses, a daily Mic Drop and weekly leagues. Tap the purple banner on Home.'],
    ['🔔', 'Notifications', 'Now arrive even when the app is closed.'],
    ['⏰', 'Meet reminders', 'Your role the evening before, and a "silence your phone?" nudge before it starts.'],
    ['📷', 'QR attendance', 'Scan the admin\'s QR at the meet to mark yourself present.'],
    ['🎉', 'Kudos, polls and profiles', 'Tap any member to see their journey and send kudos.'],
    ['✨', 'Share cards', 'Share your role, badges and rank on WhatsApp and Instagram.'],
  ];
  async function whatsNew(info) {
    const version = info && info.version;
    if (!version || KIND === 'guest') return;
    const seen = localStorage.getItem('ux-seen-version');
    try { localStorage.setItem('ux-seen-version', version); } catch (_) { /* ignore */ }
    if (seen === version) return;
    const s = sheet(`
      <div class="ux-new-head"><span>v${esc(version)}</span><h2>What's new</h2></div>
      <div class="ux-new-list">${WHATS_NEW.map(([e, t, d]) => `<div class="ux-new"><i>${e}</i><div><b>${esc(t)}</b><small>${esc(d)}</small></div></div>`).join('')}</div>
      <button class="ux-btn" type="button" data-go>${info.notifications ? 'Got it' : 'Turn on notifications'}</button>`, {});
    $('[data-go]', s.body).addEventListener('click', async () => {
      s.close();
      if (!info.notifications) {
        const ok = await registerPush(true);
        toast(ok ? 'Notifications are on ✅' : 'You can turn notifications on later in App settings.');
        if (ok) setTimeout(() => reliabilitySheet(false), 1200);
      } else setTimeout(() => reliabilitySheet(false), 600);
    });
  }

  /* ───────────────────────── start ───────────────────────── */

  const UX = {
    KIND, $, $$, esc, sleep, send, call, haptic, toast, sheet, addMore, ICON, settings, saveSettings, readJson, writeJson,
    user, idToken, fs, autoId, club, testNotifications, loadClub, onClub, statsFor, leaderboard, streakFor, nextMeet, myRolesIn, meetStart, timeLabel,
    isPast, isUpcoming, roleKind, userById, userByName, celebrate, confetti, applause, heartbreak, registerPush, D,
    get uid() { return me ? me.uid : ''; },
  };
  window.UX = UX;

  if (/\bArena\/\d/.test(navigator.userAgent)) {
    addMore({ key: 'arena', group: 'Practice & progress', label: 'Unscripted Arena', icon: ICON('<path d="M7 9.5h3M8.5 8v3M15 9h.01M17 11h.01"/><path d="M6.5 5h11a4.5 4.5 0 0 1 4.4 5.4l-1.2 6a3 3 0 0 1-5.2 1.4L13.4 15h-2.8l-2.1 2.8a3 3 0 0 1-5.2-1.4l-1.2-6A4.5 4.5 0 0 1 6.5 5z"/>'), onClick: () => { location.href = '/app/arena/index.html'; } });
  }
  addMore({ key: 'settings', group: 'Settings', label: 'App settings', icon: ICON('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'), onClick: openSettings });

  // (Phones on an older app version don't have the intro file yet: no button for them.)
  if (window.UXIntro) addMore({ key: 'intro', group: 'Settings', label: 'Watch Echo\'s intro', icon: ICON('<path d="M5 4.5v15l14-7.5z"/>'), onClick: () => window.UXIntro.play() });
  addMore({ key: 'testpush', group: 'Settings', label: 'Test notifications', icon: ICON('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'), onClick: () => testNotifications() });

  // Log out: stop this phone's notifications and forget the session first.
  ['doLogout', 'doGuestLogout'].forEach((fn) => {
    const orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = async (...args) => {
      await unregisterPush();
      send('signedOut');
      return orig.apply(window, args);
    };
  });

  async function start() {
    watchSiteCelebrations();
    // Signed-in people who updated the app meet Echo once too.
    setTimeout(() => {
      try {
        if (localStorage.getItem('ux-intro-seen') || !window.UXIntro) return;
        localStorage.setItem('ux-intro-seen', String(Date.now()));
        window.UXIntro.play();
      } catch (_) { /* storage off */ }
    }, 1200);
    const u = await user();
    if (!u) return;

    // Instant start: last known dashboard on screen at once, live data replaces it.
    const snap = restoreOffline();
    if (!navigator.onLine) offlineBanner(snap);
    setTimeout(() => {
      const name = $('#topNavName');
      const stale = name && name.dataset.uxStale && name.textContent === (snap && snap.text['#topNavName']);
      if (KIND === 'member' && !navigator.onLine && stale) offlineBanner(snap);
    }, 6000);
    const saveSoon = (() => { let t; return () => { clearTimeout(t); t = setTimeout(saveOffline, 1500); }; })();
    const main = $('.main-content');
    if (main) new MutationObserver(saveSoon).observe(main, { childList: true, subtree: true, characterData: true });

    const info = await applyDataSaver();
    onClub(() => { pushSnapshot(); checkMilestones(); });
    await loadClub(false);
    pushSession();
    if (KIND !== 'guest') registerPush(false);
    setTimeout(async () => {
      await whatsNew(info);
      if (KIND !== 'guest' && localStorage.getItem('ux-seen-version') && !$('.ux-fsheet')) reliabilitySheet(false);
    }, 1500);
    setInterval(() => { if (!document.hidden) loadClub(false); }, 5 * 60000);

    // Opened from a notification: go to that part of the dashboard.
    const target = new URLSearchParams(location.search).get('ux');
    if (target === 'testpush') { history.replaceState(history.state, '', location.pathname); setTimeout(testNotifications, 800); }
    else if (target) {
      history.replaceState(history.state, '', location.pathname);
      setTimeout(() => {
        if (window.UXTools && window.UXTools.route(target)) return;
        if (document.getElementById('section-' + target) && D.goSection) D.goSection(target);
      }, 600);
    }
  }
  start();
})();
