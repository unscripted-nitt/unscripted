// Unscripted Arena: screens, progress, rewards, the game runner and sync.
// Works fully offline; signing up (email + OTP) only adds leagues and backup.
(function () {
  'use strict';
  const A = window.UXA;
  const { $, $$, esc, clamp } = A;
  const FN = 'https://asia-south1-unscripted-website.cloudfunctions.net/';
  const TIERS = [
    { id: 'bronze', name: 'Bronze', c1: '#E8A86B', c2: '#8C4A1C' },
    { id: 'silver', name: 'Silver', c1: '#E5EAF0', c2: '#7A8594' },
    { id: 'gold', name: 'Gold', c1: '#FDE68A', c2: '#C2780B' },
    { id: 'sapphire', name: 'Sapphire', c1: '#93C5FD', c2: '#1D4ED8' },
    { id: 'ruby', name: 'Ruby', c1: '#FDA4AF', c2: '#BE123C' },
    { id: 'diamond', name: 'Diamond', c1: '#CFFAFE', c2: '#0891B2' },
  ];
  const AVATARS = ['🦊', '🐼', '🦁', '🐯', '🐸', '🐙', '🦉', '🐧', '🦄', '🐨', '🐵', '🐺', '🐻', '🐰', '🦖', '🐬'];

  /* ───────────────────────── icons ───────────────────────── */
  const P = {
    search: '<path d="M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>',
    mic: '<path d="M12 2a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4zm-7 9h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11z"/>',
    plane: '<path d="M2.5 11.2 21 3.5l-4.3 17.2-5.1-5.3-3.4 3.3.6-5.2L17 6.8 7.6 12.6z"/>',
    pause: '<path d="M7 4h3.5v16H7zm6.5 0H17v16h-3.5z"/><circle cx="20.5" cy="4" r="1.5"/>',
    mine: '<path d="M11 1h2v3.1a7.9 7.9 0 0 1 3.4 1.4l2.2-2.2 1.4 1.4-2.2 2.2A7.9 7.9 0 0 1 19.9 11H23v2h-3.1a7.9 7.9 0 0 1-1.4 3.4l2.2 2.2-1.4 1.4-2.2-2.2a7.9 7.9 0 0 1-3.4 1.4V23h-2v-3.1a7.9 7.9 0 0 1-3.4-1.4l-2.2 2.2-1.4-1.4 2.2-2.2A7.9 7.9 0 0 1 4.1 13H1v-2h3.1a7.9 7.9 0 0 1 1.4-3.4L3.3 5.4l1.4-1.4 2.2 2.2A7.9 7.9 0 0 1 11 4.1zm-1.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>',
    car: '<path d="M5.5 10.5 7.6 5.4A2 2 0 0 1 9.4 4h5.2a2 2 0 0 1 1.8 1.4l2.1 5.1A2.5 2.5 0 0 1 20 13v4.5a1 1 0 0 1-1 1h-1.2a2 2 0 0 1-3.8 0H10a2 2 0 0 1-3.8 0H5a1 1 0 0 1-1-1V13a2.5 2.5 0 0 1 1.5-2.5zm2.3-.5h8.4l-1.5-3.8H9.3zM7 13a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 7 13zm10 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>',
    fire: '<path d="M12.6 1.5c.6 3.4-1.5 5.1-3 6.8-1.3 1.5-2.1 3-1.4 5.1-1.5-.6-2.3-1.9-2.3-3.5C3.9 12 3 14.2 3 16a9 9 0 0 0 18 0c0-6.3-5.4-8.5-8.4-14.5zM12 21a3.5 3.5 0 0 1-3.5-3.5c0-2.4 2.3-3.4 3.2-5.6 1.5 2.1 3.8 3 3.8 5.6A3.5 3.5 0 0 1 12 21z"/>',
    anvil: '<path d="M3 6h13.5a4.5 4.5 0 0 0 4.5 4.5V12h-4.4a4 4 0 0 0-3.1 1.5L13 15v2h3v3H6v-3h3v-2l-1.5-2A5.5 5.5 0 0 1 3 9z"/><path d="M18 2l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    crowd: '<circle cx="12" cy="7" r="3.2"/><circle cx="5" cy="9" r="2.5"/><circle cx="19" cy="9" r="2.5"/><path d="M6 20a6 6 0 0 1 12 0zM0.5 19a4.5 4.5 0 0 1 6.8-3.8A7.5 7.5 0 0 0 5 19zm23 0h-4.5a7.5 7.5 0 0 0-2.3-3.8 4.5 4.5 0 0 1 6.8 3.8z"/>',
    dragon: '<path d="M3 13c2-6 7-9 13-9l-2 3 4-1-1 3c2 0 3.5 1 4 3l-3 1 1 2c-2 3-6 5-11 5l1-3-4 2 1-3-3 1z"/><circle cx="15" cy="10" r="1.2" fill="#1D1420"/>',
    brain: '<path d="M9 3a3 3 0 0 0-3 3 3 3 0 0 0-3 3c0 1 .5 2 1.3 2.5A3 3 0 0 0 6 17a3 3 0 0 0 3 3 2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm6 0a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2 3 3 0 0 0 3-3 3 3 0 0 0 1.7-5.5c.8-.5 1.3-1.5 1.3-2.5a3 3 0 0 0-3-3 3 3 0 0 0-3-3z"/>',
    clock: '<path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 4v7l5.5 3.3 1-1.6-4.5-2.7V6z"/>',
    mega: '<path d="M3 10v4a1 1 0 0 0 1 1h2l3 6h2.5l-2.2-6H11l8 4V5l-8 4H4a1 1 0 0 0-1 1zm18 0v4a2 2 0 0 0 0-4z"/>',
    flame: '<path d="M13 1c.5 3-1.5 4.5-3 6S7 10.5 7.5 13C5.5 12 5 10 5.5 8 3.5 10 3 12.5 3 14.5a9 9 0 0 0 18 0C21 8.5 15.5 6 13 1z"/>',
    flame2: '<path d="M13 1c.5 3-1.5 4.5-3 6S7 10.5 7.5 13C5.5 12 5 10 5.5 8 3.5 10 3 12.5 3 14.5a9 9 0 0 0 18 0C21 8.5 15.5 6 13 1zm-1 20a3 3 0 0 1-3-3c0-2 2-3 3-5 1 2 3 3 3 5a3 3 0 0 1-3 3z"/>',
    drop: '<path d="M12 2a3.5 3.5 0 0 1 3.5 3.5v5a3.5 3.5 0 0 1-7 0v-5A3.5 3.5 0 0 1 12 2zm-5.5 8.5h1.8a3.7 3.7 0 0 0 7.4 0h1.8a5.5 5.5 0 0 1-4.6 5.4V19h-1.8v-3.1a5.5 5.5 0 0 1-4.6-5.4zM5 21h14v2H5z"/>',
    bolt: '<path d="M13 1 4 14h6l-1 9 9-13h-6z"/>',
    star: '<path d="m12 1.8 3.1 6.4 7 1-5.1 4.9 1.2 7L12 17.8l-6.2 3.3 1.2-7L1.9 9.2l7-1z"/>',
    broom: '<path d="M19.4 2.6 21 4.2l-6.6 6.6 1.4 1.4-1.4 1.4-1.1-1.1-1.4 1.4L15 17l-4 5-9-9 5-4 3.1 3.1 1.4-1.4-1.1-1.1 1.4-1.4 1.4 1.4z"/>',
    gem: '<path d="M6 3h12l4 6-10 13L2 9zm1.2 2L4.6 9h3.6l1.6-4zm4.8 0-1.8 4h3.6zm4.8 0h-2.6l1.6 4h3.6z"/>',
    lock: '<path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V11a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/>',
    crown: '<path d="M2 7l5 4 5-7 5 7 5-4-2 12H4zm2 14h16v2H4z"/>',
    check: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
    chest: '<path d="M3 9a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v1H3zm0 3h7v2h4v-2h7v8H3z"/>',
    share: '<path d="M18 16a3 3 0 0 0-2.4 1.2l-6.8-3.4a3 3 0 0 0 0-1.6l6.8-3.4A3 3 0 1 0 15 7l-6.8 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z"/>',
    camera: '<path d="M9 3h6l2 2h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3zm3 5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/>',
  };
  const GAME_ICON = { audience: 'crowd', flight: 'plane', pause: 'pause', mines: 'mine', racer: 'car', hotseat: 'fire', forge: 'anvil' };
  const icon = (name, fill = '#fff', cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true">${P[name] || P.star}</svg>`;
  A.icon = icon;

  /* ───────────────────────── Echo the mascot ───────────────────────── */
  function echo(mood = '', cls = '') {
    return `<svg class="ga-echo ${mood} ${cls}" viewBox="0 0 120 140" aria-hidden="true">
      <defs><linearGradient id="egrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB27E"/><stop offset="1" stop-color="#FF570E"/></linearGradient>
      <linearGradient id="egrill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD7BC"/><stop offset="1" stop-color="#FF9A5C"/></linearGradient></defs>
      <ellipse cx="60" cy="134" rx="26" ry="5" fill="rgba(0,0,0,.35)"/>
      <g class="e-body">
        <rect x="55" y="96" width="10" height="24" rx="4" fill="#3B2A36"/>
        <rect x="38" y="117" width="44" height="9" rx="4.5" fill="#3B2A36"/>
        <g class="e-arm-down" stroke="#FF8A4C" stroke-width="7" stroke-linecap="round" fill="none"><path d="M26 66q-10 9-6 20"/><path d="M94 66q10 9 6 20"/></g>
        <g class="e-arm-up" stroke="#FF8A4C" stroke-width="7" stroke-linecap="round" fill="none"><path d="M26 60q-14-8-10-24"/><path d="M94 60q14-8 10-24"/></g>
        <rect x="24" y="8" width="72" height="90" rx="36" fill="url(#egrad)"/>
        <path d="M30 40a30 30 0 0 1 60 0z" fill="url(#egrill)" opacity=".55"/>
        <g stroke="#E2601F" stroke-width="2" opacity=".6"><path d="M36 22h48M32 30h56M30 38h60"/><path d="M48 12v28M60 9v31M72 12v28"/></g>
        <rect x="24" y="84" width="72" height="9" fill="#2A1B24" opacity=".85"/>
        <g class="e-eyes-open"><ellipse cx="47" cy="54" rx="8.5" ry="10.5" fill="#fff"/><ellipse cx="73" cy="54" rx="8.5" ry="10.5" fill="#fff"/>
          <circle cx="49" cy="56" r="5" fill="#1D1420"/><circle cx="75" cy="56" r="5" fill="#1D1420"/><circle cx="50.8" cy="53.5" r="1.8" fill="#fff"/><circle cx="76.8" cy="53.5" r="1.8" fill="#fff"/></g>
        <g class="e-happy" stroke="#1D1420" stroke-width="4.5" stroke-linecap="round" fill="none"><path d="M39 57q8-10 16 0"/><path d="M65 57q8-10 16 0"/></g>
        <g class="e-closed" stroke="#1D1420" stroke-width="4" stroke-linecap="round"><path d="M40 56h14"/><path d="M66 56h14"/></g>
        <circle cx="35" cy="68" r="5.5" fill="#FF3D7F" opacity=".35"/><circle cx="85" cy="68" r="5.5" fill="#FF3D7F" opacity=".35"/>
        <path class="e-mouth-smile" d="M50 70q10 10 20 0" stroke="#1D1420" stroke-width="4.5" stroke-linecap="round" fill="none"/>
        <ellipse class="e-mouth-o" cx="60" cy="73" rx="6" ry="7" fill="#1D1420"/>
        <path class="e-mouth-sad" d="M50 76q10-8 20 0" stroke="#1D1420" stroke-width="4.5" stroke-linecap="round" fill="none"/>
        <g class="e-zzz" fill="#fff" font-weight="900" font-family="DM Sans,sans-serif"><text x="92" y="20" font-size="15">z</text><text x="104" y="9" font-size="11">z</text></g>
      </g></svg>`;
  }
  A.echo = echo;

  function tierSvg(i) {
    const t = TIERS[clamp(i, 0, TIERS.length - 1)];
    return `<svg class="ga-tier" viewBox="0 0 60 66" aria-hidden="true"><defs><linearGradient id="tg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.c1}"/><stop offset="1" stop-color="${t.c2}"/></linearGradient></defs>
      <path d="M30 2 56 12v20c0 16-12 27-26 32C16 59 4 48 4 32V12z" fill="url(#tg${i})" stroke="rgba(255,255,255,.5)" stroke-width="2"/>
      <path d="M30 4 54 13v19c0 14-10 24-24 29z" fill="rgba(255,255,255,.18)"/>
      <path d="m30 18 4.4 9 9.9 1.4-7.2 7 1.7 9.8L30 40.6l-8.8 4.6 1.7-9.8-7.2-7 9.9-1.4z" fill="#fff" opacity=".92"/></svg>`;
  }

  /* ───────────────────────── state ───────────────────────── */
  const skillsInit = () => Object.fromEntries(Object.keys(A.SKILLS).map((k) => [k, 1000]));
  const fresh = () => ({
    v: 1,
    created: Date.now(),
    profile: { name: '', avatar: A.pick(AVATARS) },
    xp: 0,
    streak: { count: 0, last: -1, freezes: 0, frozen: [], best: 0 },
    activeDays: {},
    quests: { day: -1, list: [], chest: false },
    stats: { rounds: 0, speakSec: 0, workouts: 0, micdrops: 0, bosses: 0 },
    best: {},
    journey: {},
    skills: skillsInit(),
    cards: {},
    history: [],
    badges: {},
    micdrop: {},
    settings: { sound: true, haptics: true, lite: 'auto', camera: null, roundSecs: 120 },
    account: null,
    queue: [],
    league: null,
    boards: null,
    lastSync: 0,
    seenIntro: {},
    seenChapters: [],
    contest: null, // the club's contest message and standings (from the server)
    qual: {}, // rid -> { q, why }: did each round count for the contest
    trustReg: {}, // account -> registered contest key
    use: {}, // day -> [seconds in the Arena, opens]
    noticed: {}, // one-time notices already shown
  });
  let S = Object.assign(fresh(), A.load() || {});
  for (const k of ['qual', 'trustReg', 'use', 'noticed']) if (!S[k] || typeof S[k] !== 'object') S[k] = {};
  // The old prize weeks became the always-on contest.
  const prizeOn = () => false;
  const contestOn = () => !!(S.contest && S.contest.cfg && S.contest.cfg.on !== false);
  if (!Array.isArray(S.seenChapters)) S.seenChapters = [];
  if (!S.settings.roundSecs) S.settings.roundSecs = 120;
  const save = (now) => A.save(S, now);

  function applyPrefs() {
    A.prefs.sound = S.settings.sound;
    A.prefs.haptics = S.settings.haptics;
    A.prefs.lite = A.isLite(S.settings.lite);
    document.documentElement.classList.toggle('lite', A.prefs.lite);
  }

  /* streak: one round a day keeps it alive; freezes cover a missed day */
  function checkStreak() {
    const today = A.dayNum();
    const st = S.streak;
    if (st.last < 0 || st.count === 0) return;
    const gap = today - st.last;
    if (gap <= 1) return;
    const missed = gap - 1;
    if (st.freezes >= missed) {
      st.freezes -= missed;
      for (let d = st.last + 1; d < today; d++) st.frozen.push(d);
      st.last = today - 1;
      toastLater(`🧊 A streak freeze saved your ${st.count}-day streak!`);
    } else {
      st.count = 0;
    }
    save();
  }
  function markActive() {
    const today = A.dayNum();
    const st = S.streak;
    S.activeDays[today] = (S.activeDays[today] || 0) + 1;
    if (st.last === today) return false;
    st.count = st.last === today - 1 ? st.count + 1 : 1;
    st.last = today;
    st.best = Math.max(st.best, st.count);
    if (st.count % 7 === 0 && st.freezes < 2) st.freezes++;
    return true;
  }

  /* daily quests */
  function ensureQuests() {
    const today = A.dayNum();
    if (S.quests.day === today && S.quests.list.length) return;
    const r = A.rng(today * 7919 + 17);
    const picked = [];
    const used = new Set();
    for (const q of A.shuffle(A.QUESTS, r)) {
      if (used.has(q.stat)) continue;
      used.add(q.stat);
      picked.push({ id: q.id, prog: 0, done: false });
      if (picked.length === 3) break;
    }
    S.quests = { day: today, list: picked, chest: false, games: [] };
    save();
  }
  const questDef = (id) => A.QUESTS.find((q) => q.id === id);

  /* ───────────────────────── toasts, sheets, modals ───────────────────────── */
  let toastT = 0;
  // Abstract art (orange, black, cream) as a CSS custom property for inline styles.
  const art = (kind, seed, o = {}) => (window.UXArt ? `--art:${window.UXArt.url(kind, seed, { w: 360, h: 200, tone: 'clear', quiet: true, ...o }).replace(/"/g, "'")}` : '');
  const CH_ART = ['arches', 'orbit', 'split', 'nest', 'curve'];

  function toast(text, ms = 2600) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  A.toast = toast;
  const pendingToasts = [];
  function toastLater(t) { pendingToasts.push(t); }

  // Every overlay pushes a history step so Android's back button closes it.
  const overlays = [];
  function pushOverlay(close) {
    overlays.push(close);
    history.pushState({ ga: overlays.length }, '');
  }
  function popOverlay(close, viaBack) {
    const i = overlays.lastIndexOf(close);
    if (i < 0) return;
    overlays.splice(i, 1);
    if (!viaBack) { ignorePop++; history.back(); }
  }
  A.pushOverlay = pushOverlay;
  A.popOverlay = popOverlay;
  let ignorePop = 0;
  window.addEventListener('popstate', () => {
    if (ignorePop > 0) { ignorePop--; return; }
    const close = overlays.pop();
    if (close) close(true);
  });

  function sheet(html, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'ga-sheet-wrap';
    wrap.innerHTML = `<div class="ga-sheet-back"></div><div class="ga-sheet"><div class="ga-grab"></div>${html}</div>`;
    document.body.appendChild(wrap);
    let closed = false;
    const close = (viaBack) => {
      if (closed) return;
      closed = true;
      popOverlay(close, viaBack === true);
      wrap.classList.add('closing');
      setTimeout(() => wrap.remove(), 230);
      if (opts.onClose) opts.onClose();
    };
    pushOverlay(close);
    $('.ga-sheet-back', wrap).addEventListener('click', () => close());
    return { el: $('.ga-sheet', wrap), close };
  }
  function modal(html, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'ga-modal';
    wrap.innerHTML = `<div class="ga-modal-card">${opts.rays ? '<div class="ga-rays"></div>' : ''}${html}</div>`;
    document.body.appendChild(wrap);
    let closed = false;
    return new Promise((resolve) => {
      const close = (viaBack, value) => {
        if (closed) return;
        closed = true;
        popOverlay(close, viaBack === true);
        wrap.remove();
        resolve(value);
      };
      pushOverlay(close);
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) close(false, b.dataset.v);
      });
    });
  }

  /* ───────────────────────── top bar + pages ───────────────────────── */
  // One home screen (no tabs). Leagues and the profile open as full pages
  // from the top bar; Android's back button closes them.
  let openPages = [];
  function renderTop() {
    $('#topStreak').textContent = S.streak.count;
    $('.ga-flame', $('.ga-chip-streak')).classList.toggle('off', S.streak.last !== A.dayNum());
    $('#topLevel').textContent = A.levelFromXp(S.xp).level;
    $('#topLeague').innerHTML = tierSvg(S.league ? S.league.tierIndex : 0);
    $('#topAvatar').textContent = S.profile.avatar || '🙂';
  }
  const PAGE_TITLE = { leagues: 'Leagues', profile: 'You', people: 'Find speakers', speaker: 'Speaker' };
  function page(kind, data) {
    const key = kind === 'speaker' ? 'speaker:' + data.pub : kind;
    const open = openPages.find((p) => p.key === key);
    if (open) return open;
    const el = document.createElement('div');
    el.className = 'ga-page';
    el.setAttribute('style', art('waves', 'pg' + kind, { w: 300, h: 60, grain: false }));
    el.innerHTML = `<div class="ga-page-top"><button class="ga-icon" data-back aria-label="Back"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button><b>${PAGE_TITLE[kind] || ''}</b></div><div class="ga-page-body"></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const body = $('.ga-page-body', el);
    const RENDER = { leagues: renderLeagues, profile: renderProfile, people: renderPeople, speaker: (b) => renderSpeaker(b, data.pub) };
    const pg = { kind, key, el, body, render: () => RENDER[kind](body) };
    let closed = false;
    const close = (viaBack) => {
      if (closed) return;
      closed = true;
      popOverlay(close, viaBack === true);
      el.classList.remove('on');
      openPages = openPages.filter((p) => p !== pg);
      setTimeout(() => el.remove(), 280);
    };
    pg.close = close;
    pushOverlay(close);
    $('[data-back]', el).addEventListener('click', () => close());
    openPages.push(pg);
    pg.render();
    A.haptic('tick');
    if (kind === 'leagues' && S.account && Date.now() - S.lastSync > 60000) syncNow();
    return pg;
  }
  function showTab(t) {
    if (t === 'leagues' || t === 'profile') { page(t); return; }
    if (t === 'journey') { const j = $('#journey'); if (j) smoothScrollTo(j.getBoundingClientRect().top + window.scrollY - 70, 700); return; }
    renderHome();
  }
  function renderAll() {
    renderTop(); renderHome(); openPages.forEach((p) => p.render());
    if (moodPending && !inGame()) { const f = moodPending; moodPending = null; setTimeout(f, 700); }
  }

  /* League moments: a drop gets broken hearts and a sad trombone, a climb gets confetti. */
  let moodPending = null;
  const inGame = () => { const l = $('#layer'); return !!(l && !l.hidden) || !!current; };
  function leagueMood(prev, next) {
    if (!next) return;
    let run = null;
    const res = next.lastResult || '';
    if (res && res !== S.seenResult) {
      S.seenResult = res;
      if (/dropped/.test(res)) run = () => { A.heartbreak(); toast(res, 5200); };
      else if (/moved up/.test(res)) run = () => { A.confetti(1); A.sfx.levelUp(); toast(res, 5200); };
    } else if (prev && prev.rank && next.rank && prev.weekEnds === next.weekEnds && (next.standings || []).length > 1) {
      if (next.rank > prev.rank && Date.now() - (S.lastSadAt || 0) > 3 * 3600e3) {
        S.lastSadAt = Date.now();
        const n = next.rank - prev.rank;
        run = () => { A.heartbreak(); toast(`You slipped ${n} place${n > 1 ? 's' : ''} to #${next.rank} in your league. Win it back with a round!`, 5200); };
      } else if (next.up && next.rank <= next.up && prev.rank > next.up) {
        run = () => { A.confetti(0.8); A.sfx.good(); toast(`You're in the promotion zone (#${next.rank})!`, 4200); };
      }
    }
    if (!run) return;
    if (inGame()) moodPending = run; else setTimeout(run, 400);
  }


  /** Eased scroll (also used by the journey fly-through). */
  function smoothScrollTo(y, ms = 900) {
    const from = window.scrollY;
    const to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
    const t0 = performance.now();
    return new Promise((resolve) => {
      (function step(now) {
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        window.scrollTo(0, from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step); else resolve();
      })(t0);
    });
  }

  /* ───────────────────────── home ───────────────────────── */
  function greetingLine() {
    const today = A.dayNum();
    if (S.streak.count > 0 && S.streak.last !== today) return [`Your ${S.streak.count}-day streak needs one round today!`, 'sleep'];
    if (S.streak.count >= 3) return [A.pick(A.ECHO.streak), 'happy'];
    return [A.pick(A.ECHO.hello), ''];
  }
  function renderHome() {
    ensureQuests();
    const v = $('.ga-view[data-view="home"]');
    const [line, mood] = greetingLine();
    const name = S.profile.name ? S.profile.name.split(' ')[0] : '';
    const wDone = S.lastWorkout === A.dayNum();
    const md = S.micdrop[A.dayKey()];
    const ch = currentChapter();
    const qDone = S.quests.list.filter((q) => q.done).length;
    v.innerHTML = `
      <div class="ga-card ga-hero ga-in" style="--i:0;${art('curve', 'hero' + A.dayNum() % 7)}">
        ${echo(mood)}
        <div style="flex:1;min-width:0"><div class="ga-bubble">${name ? `Hi ${esc(name)}! ` : ''}${esc(line)}</div></div>
      </div>
      ${contestBanner()}
      ${wDone && ch.next
        ? `<button class="ga-btn ga-workout ga-in" style="--i:1" data-act="continue">${icon('bolt')}Continue: ${esc(ch.next.goal)}</button>`
        : `<button class="ga-btn ga-workout ga-in" style="--i:1" data-act="workout">${icon('bolt')}${wDone ? 'Train again' : 'Start today\'s workout'}<small>3 rounds · about 6 min</small></button>`}
      <div class="ga-today ga-in" style="--i:2">
        <button class="ga-card ga-micdrop" data-act="micdrop" style="${art('waves', 'md' + micdropNum(), { w: 220, h: 90, grain: false })}">
          <span class="ga-micdrop-ic">${icon('drop')}</span>
          <span><b>Mic Drop #${micdropNum()}</b><small>${md ? `${md.score} · ${md.grid}` : 'Today\'s prompt'}</small></span>
        </button>
        <button class="ga-card ga-qcard" data-act="quests" style="${art('grid', 'q', { w: 200, h: 90, grain: false })}">
          <span class="ga-qrings">${S.quests.list.map((q) => { const d = questDef(q.id); const pct = Math.min(100, Math.round(q.prog / d.goal * 100)); return `<i style="--p:${pct}" class="${q.done ? 'done' : ''}"></i>`; }).join('')}</span>
          <span><b>Quests</b><small>${qDone}/3 done${S.quests.chest ? ' · chest ✓' : ''}</small></span>
        </button>
      </div>

      <div class="ga-h">Free play</div>
      <div class="ga-carousel ga-in" style="--i:3">${Object.entries(A.GAMES).map(([id, g]) => {
        const b = S.best[id];
        const stars = b ? b.stars : 0;
        return `<button class="ga-gcard" style="--g1:${g.grad[0]};--g2:${g.grad[1]};--c:${g.color}" data-game="${id}">
          <canvas data-preview="${id}"></canvas>
          <span class="txt"><b>${esc(g.name)}</b><small>${esc(A.SKILLS[g.skill].name)}</small></span>
          <span class="stars">${[0, 1, 2].map((k) => `<i class="${k < stars ? 'on' : ''}"></i>`).join('')}</span>
        </button>`;
      }).join('')}</div>

      <div class="ga-h" id="journey">Journey</div>
      ${journeyHtml()}`;
    if (A.Previews) A.Previews.mount(v);
    afterJourney(v);
  }

  function micdropNum() { return A.micdropNum(); }

  /* ───────────────────────── journey ───────────────────────── */
  function flatNodes() {
    const out = [];
    A.JOURNEY.forEach((c, ci) => c.nodes.forEach((n, ni) => out.push({ ...n, ci, ni, chapter: c })));
    return out;
  }
  function nodeUnlocked(n, all) {
    const idx = all.findIndex((x) => x.id === n.id);
    if (idx === 0) return true;
    return (S.journey[all[idx - 1].id] || 0) > 0;
  }
  function currentChapter() {
    const all = flatNodes();
    const next = all.find((n) => !(S.journey[n.id] > 0) && nodeUnlocked(n, all));
    const chapter = next ? next.chapter : A.JOURNEY[A.JOURNEY.length - 1];
    const nodes = chapter.nodes;
    const done = nodes.filter((n) => S.journey[n.id] > 0).length;
    return { chapter, next, done, total: nodes.length, pct: Math.round(done / nodes.length * 100) };
  }
  // Path geometry for a chapter: node centres (x in %, y in px).
  function chapterGeom(c) {
    const xs = c.nodes.map((_, i) => 50 + Math.sin(i * 1.15) * 28);
    const pts = c.nodes.map((_, i) => [xs[i], 46 + i * 104]);
    const seg = (i) => { const [x0, y0] = pts[i]; const [x1, y1] = pts[i + 1]; return `M${x0} ${y0} C${x0} ${y0 + 52}, ${x1} ${y1 - 52}, ${x1} ${y1}`; };
    return { xs, pts, seg };
  }
  function journeyHtml() {
    const all = flatNodes();
    const cur = all.find((n) => !(S.journey[n.id] > 0) && nodeUnlocked(n, all));
    return A.JOURNEY.map((c, ci) => {
      const n = c.nodes.length;
      const done = c.nodes.filter((x) => S.journey[x.id] > 0).length;
      const { xs, pts, seg } = chapterGeom(c);
      const h = n * 104 + 30;
      const segs = c.nodes.slice(0, -1).map((node, i) => {
        const lit = S.journey[node.id] > 0;
        const flying = pendingFly && pendingFly.from === node.id;
        return `<path class="seg ${lit && !flying ? 'lit' : ''} ${flying ? 'fly' : ''}" d="${seg(i)}" style="--c:${c.color}"/>`;
      }).join('');
      return `<div class="ga-chapter">
        <button class="ga-chapter-head ga-in" style="--c:${c.color};${art(CH_ART[ci % CH_ART.length], 'ch' + ci, { w: 360, h: 110 })}" data-chapter="${ci}"><div><small>CHAPTER ${ci + 1}</small><b>${esc(c.name)}</b><span>${esc(c.sub)}</span></div><span class="ga-pill">${done}/${n}</span></button>
        <div class="ga-path" style="--n:${n};height:${h}px">
          <svg class="road" viewBox="0 0 100 ${h}" preserveAspectRatio="none">${c.nodes.slice(0, -1).map((_, i) => `<path class="base" d="${seg(i)}"/>`).join('')}${segs}</svg>
          ${c.nodes.map((node, i) => {
            const unlocked = nodeUnlocked(node, all);
            const stars = S.journey[node.id] || 0;
            const isCur = cur && cur.id === node.id;
            const isNew = pendingFly && pendingFly.to === node.id;
            const g = A.GAMES[node.game];
            const color = node.boss ? A.BOSSES[node.boss].color : g.color;
            const side = xs[i] < 50 ? 'left' : 'right';
            const ic = node.boss ? ({ dragon: 'dragon', blank: 'brain', clock: 'clock', heckler: 'mega' })[node.boss] : GAME_ICON[node.game];
            return `<button class="ga-node ${side} ${unlocked ? '' : 'locked'} ${isCur ? 'current' : ''} ${node.boss ? 'boss' : ''} ${isNew ? 'fresh' : ''}" style="left:${xs[i]}%;top:${pts[i][1] - 32}px;--i:${i};--c:${unlocked ? color : '#2A2421'}" data-node="${node.id}">
              ${isCur ? echo('happy') : ''}
              <span class="disc">${unlocked ? icon(ic) : icon('lock', '#8F86A6')}</span>
              ${node.boss ? '' : `<span class="nstars">${[0, 1, 2].map((k) => `<i class="${k < stars ? 'on' : ''}"></i>`).join('')}</span>`}
              <span class="nlabel">${node.boss ? esc(A.BOSSES[node.boss].name) : esc(node.goal)}</span>
            </button>`;
          }).join('')}
        </div></div>`;
    }).join('') + `<div class="ga-card ga-final ga-in">${icon('crown', 'var(--gold)', 'ga-ic-lg')}<b>Final quest: the real stage</b>
      <p class="ga-note" style="margin:0 0 12px">Beat the Journey, then take a role at an Unscripted meet. That's where speakers are made.</p>
      <button class="ga-btn sm gold" data-act="join-club">Join a meet</button></div>`;
  }

  // After clearing a level: the camera glides along the path, the new path draws
  // itself, and the next level pops open. A new chapter gets its film-style opening.
  let pendingFly = null;
  async function afterJourney(v) {
    const fly = pendingFly;
    if (!fly) return;
    pendingFly = null;
    const fromEl = $(`.ga-node[data-node="${fly.from}"]`, v);
    const toEl = $(`.ga-node[data-node="${fly.to}"]`, v);
    const segEl = $('path.seg.fly', v);
    if (!fromEl) return;
    const center = (el) => el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.45;
    window.scrollTo(0, center(fromEl));
    fromEl.classList.add('cleared');
    A.sfx.star(2);
    await A.sleep(650);
    if (segEl) {
      const len = segEl.getTotalLength();
      segEl.style.strokeDasharray = `${len}`;
      segEl.style.strokeDashoffset = `${len}`;
      segEl.getBoundingClientRect();
      segEl.classList.add('lit');
      segEl.style.transition = 'stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)';
      segEl.style.strokeDashoffset = '0';
      A.sfx.whoosh();
    }
    if (toEl) {
      await smoothScrollTo(center(toEl), 1100);
      toEl.classList.add('unlocking');
      A.sfx.pop(); A.haptic('success');
      await A.sleep(700);
      const ci = A.JOURNEY.findIndex((c) => c.nodes[0].id === fly.to);
      if (ci > 0 && !S.seenChapters.includes(ci)) {
        S.seenChapters.push(ci); save();
        if (A.Cine) await A.Cine.chapter(A.JOURNEY[ci], ci);
      }
    }
  }

  async function openNode(id) {
    const all = flatNodes();
    const n = all.find((x) => x.id === id);
    if (!n) return;
    if (!nodeUnlocked(n, all)) { A.haptic('heavy'); toast('Clear the previous level to unlock this one.'); return; }
    // A chapter opens like a film the first time you step into it.
    if (!S.seenChapters.includes(n.ci)) { S.seenChapters.push(n.ci); save(); if (A.Cine) await A.Cine.chapter(n.chapter, n.ci); }
    const g = A.GAMES[n.game];
    const stars = S.journey[n.id] || 0;
    const boss = n.boss ? A.BOSSES[n.boss] : null;
    const s = sheet(`
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:12px">
        <span class="gi" style="width:58px;height:58px;border-radius:18px;display:grid;place-items:center;background:${boss ? boss.color : g.color}">${icon(boss ? ({ dragon: 'dragon', blank: 'brain', clock: 'clock', heckler: 'mega' })[n.boss] : GAME_ICON[n.game])}</span>
        <div><small style="color:var(--low);font-weight:800;letter-spacing:.1em">${esc(n.chapter.name.toUpperCase())} · ${esc(n.id)}</small><h2 style="margin:2px 0 0">${esc(boss ? boss.name : g.name)}</h2></div>
      </div>
      <p class="ga-note" style="font-size:16px;color:var(--text);font-weight:800;margin:4px 0">🎯 ${esc(n.goal)}</p>
      ${boss ? `<p class="ga-note">"${esc(boss.line)}"</p>` : `<p class="ga-note">Level ${n.diff} · trains ${esc(A.SKILLS[g.skill].name)}${stars ? ` · best ${'★'.repeat(stars)}` : ''}</p>`}
      <button class="ga-btn ${boss ? 'gold' : ''}" data-go style="margin-top:14px">${boss ? 'Face the boss' : stars ? 'Play again' : 'Start'}</button>`);
    $('[data-go]', s.el).addEventListener('click', () => { s.close(); setTimeout(() => runGame(n.game, { mode: 'journey', node: n, diff: n.diff, boss: n.boss, target: n.target }), 240); });
  }

  /* ───────────────────────── leagues ───────────────────────── */
  function renderLeagues(v) {
    if (!S.account) {
      v.innerHTML = `<div class="ga-card ga-league-head ga-in">${tierSvg(0)}<b>Weekly leagues</b>
        <p class="ga-note">Earn XP all week and climb from Bronze to Diamond in groups of up to 30 speakers. The top players move up every Monday.</p>
        <div class="ga-tiers">${TIERS.map((t) => `<i style="--c:${t.c2}" class="on"></i>`).join('')}</div>
        <button class="ga-btn" data-act="signup" style="margin-top:16px">Sign up free</button>
        <p class="ga-note" style="font-size:12.5px;margin:10px 0 0">Just your email. Your progress so far comes with you.</p></div>
        ${boardsHtml()}`;
      return;
    }
    const lg = S.league;
    const ti = lg ? lg.tierIndex : 0;
    const rows = lg && lg.standings ? lg.standings : [];
    const ends = lg && lg.weekEnds ? Math.max(0, lg.weekEnds - Date.now()) : 0;
    const days = Math.floor(ends / 864e5), hours = Math.floor((ends % 864e5) / 36e5);
    v.innerHTML = `<div class="ga-card ga-league-head ga-in">${tierSvg(ti)}<b>${TIERS[ti].name} League</b>
      <small style="color:var(--mid);font-weight:700">${ends ? `Ends in ${days ? days + 'd ' : ''}${hours}h` : 'Weekly league'}</small>
      <div class="ga-tiers">${TIERS.map((t, i) => `<i style="--c:${t.c2}" class="${i <= ti ? 'on' : ''}"></i>`).join('')}</div>
      ${lg && lg.lastResult ? `<p class="ga-note" style="margin:8px 0 0">${esc(lg.lastResult)}</p>` : ''}</div>
      <button class="ga-card ga-find ga-in" data-act="people"><span class="ic">${icon('search', '#fff')}</span><span><b>Find speakers</b><small>Search club members and see their levels, skills and badges</small></span><span class="go">›</span></button>
      ${contestSection()}
      ${rows.length ? `<div class="ga-rows">${rows.map((r, i) => {
        const rank = i + 1;
        const up = lg.up != null ? lg.up : rows.length >= 10 ? Math.max(3, Math.round(rows.length * 0.24)) : 3;
        const down = lg.down != null ? lg.down : rows.length >= 10 ? Math.max(1, Math.round(rows.length * 0.17)) : 0;
        const canUp = ti < TIERS.length - 1;
        const zone = canUp && rank <= up ? 'up' : down && ti > 0 && rank > rows.length - down ? 'down' : '';
        const div = (canUp && rank === up + 1 && rank <= rows.length ? '<div class="ga-zone">▲ PROMOTION ZONE ▲</div>' : '')
          + (down && ti > 0 && rank === rows.length - down + 1 ? '<div class="ga-zone down">▼ DEMOTION ZONE ▼</div>' : '');
        return `${div}<div class="ga-row ${r.me ? 'me' : ''} ${r.pub ? 'tap' : ''}" style="--i:${i}" ${r.pub ? `data-pub="${esc(r.pub)}"` : ''}><span class="rk ${zone}">${rank}</span><span class="av">${esc(r.avatar || '🙂')}</span>
          <span class="nm">${esc(r.name || 'Speaker')}${r.club ? ' ⭐' : ''}<small>${r.me ? 'You' : 'Level ' + (r.level || 1)}</small></span><span class="xp">${r.xp} XP</span></div>`;
      }).join('')}</div>` : `<div class="ga-card ga-empty">${echo('wow')}<b>Your league starts with a round</b><p class="ga-note">Play any game and sync to see this week's group.</p></div>`}
      ${boardsHtml()}`;
  }
  function boardsHtml() {
    const b = S.boards;
    if (!b) return '';
    let html = '';
    const md = b.micdrop;
    if (md && md.day === A.dayKey() && md.list && md.list.length) {
      html += `<div class="ga-h">Today's Mic Drop #${md.n || micdropNum()}</div><div class="ga-rows">${md.list.slice(0, 10).map((r, i) => `<div class="ga-row ${r.me ? 'me' : ''} ${r.pub ? 'tap' : ''}" style="--i:${i}" ${r.pub ? `data-pub="${esc(r.pub)}"` : ''}><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name)}${r.club ? ' ⭐' : ''}<small>${esc(r.grid || '')}</small></span><span class="xp">${r.score}</span></div>`).join('')}</div>`;
    }
    if (b.top && b.top.length) {
      html += `<div class="ga-h">All-time top speakers</div><div class="ga-rows">${b.top.slice(0, 10).map((r, i) => `<div class="ga-row ${r.me ? 'me' : ''} ${r.pub ? 'tap' : ''}" style="--i:${i}" ${r.pub ? `data-pub="${esc(r.pub)}"` : ''}><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name)}${r.club ? ' ⭐' : ''}<small>Level ${r.level}</small></span><span class="xp">${r.xp} XP</span></div>`).join('')}</div>`;
    }
    return html;
  }

  /* ───────────────────────── member search ───────────────────────── */
  const peopleCache = new Map(); // pub -> { at, profile }
  function renderPeople(v) {
    if (v.dataset.built) return; // keep what's typed when the page re-renders after a sync
    v.dataset.built = '1';
    if (!S.account) {
      v.innerHTML = `<div class="ga-card ga-empty ga-in">${echo('wow')}<b>Sign up to find speakers</b><p class="ga-note">Members can see each other's levels, leagues, skills and badges. Your email is never shown.</p><button class="ga-btn" data-act="signup">Sign up free</button></div>`;
      return;
    }
    const league = (S.league && S.league.standings || []).filter((r) => r.pub && !r.me).slice(0, 8).map((r) => ({ ...r, tier: S.league.tierIndex || 0 }));
    v.innerHTML = `<div class="ga-search ga-in"><span class="ic">${icon('search', 'currentColor')}</span><input type="search" placeholder="Search by name" autocomplete="off" autocapitalize="words" enterkeyhint="search" maxlength="40"></div>
      <div class="ga-people"></div>
      <div class="ga-people-hint">${league.length ? `<div class="ga-h">In your league</div><div class="ga-rows">${league.map(personRow).join('')}</div>` : ''}
        <p class="ga-note" style="text-align:center;margin-top:16px">Only safe stats are shared: level, league, streak, skills, badges and words. Never emails or recordings.</p></div>`;
    const input = $('input', v), list = $('.ga-people', v), hint = $('.ga-people-hint', v);
    let t = 0, seq = 0;
    const run = async () => {
      const q = input.value.trim();
      hint.hidden = q.length >= 2;
      if (q.length < 2) { list.innerHTML = ''; return; }
      if (!navigator.onLine) { list.innerHTML = '<p class="ga-note" style="text-align:center">You\'re offline. Search needs the internet.</p>'; return; }
      const my = ++seq;
      list.innerHTML = '<div class="ga-people-wait"><span></span>Searching…</div>';
      try {
        const r = await callFn('arenaPeople', { token: S.account.token, action: 'search', q });
        if (my !== seq) return;
        list.innerHTML = r.results && r.results.length ? `<div class="ga-rows">${r.results.map(personRow).join('')}</div>` : `<p class="ga-note" style="text-align:center;margin-top:18px">No speakers called "${esc(q)}" yet.</p>`;
      } catch (e) {
        if (my !== seq) return;
        list.innerHTML = `<p class="ga-note" style="text-align:center">${esc(e.code === 'UNAUTHENTICATED' ? 'Please sign in again.' : 'Couldn\'t search right now. Try again in a moment.')}</p>`;
      }
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 320); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(t); run(); input.blur(); } });
    setTimeout(() => input.focus(), 350);
  }
  function personRow(r) {
    return `<div class="ga-row tap ${r.me ? 'me' : ''}" data-pub="${esc(r.pub)}"><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name || 'Speaker')}${r.club ? ' ⭐' : ''}<small>Level ${r.level || 1} · ${esc(TIERS[r.tier || 0].name)} League${r.me ? ' · You' : ''}</small></span><span class="go">›</span></div>`;
  }
  async function renderSpeaker(v, pub) {
    const cached = peopleCache.get(pub);
    if (cached && Date.now() - cached.at < 120000) { v.innerHTML = speakerHtml(cached.profile); afterSpeaker(v, cached.profile); return; }
    if (v.dataset.loading) return;
    v.dataset.loading = '1';
    v.innerHTML = `<div class="ga-people-wait" style="margin-top:40px"><span></span>Loading…</div>`;
    try {
      const r = await callFn('arenaPeople', { token: S.account.token, action: 'profile', pub });
      peopleCache.set(pub, { at: Date.now(), profile: r.profile });
      v.innerHTML = speakerHtml(r.profile); afterSpeaker(v, r.profile);
    } catch (e) {
      v.innerHTML = `<div class="ga-card ga-empty ga-in">${echo('sleep')}<b>${esc(e.code === 'NOT_FOUND' ? (e.message || 'That speaker isn\'t here.') : 'Couldn\'t load this profile.')}</b><p class="ga-note">${e.code === 'NOT_FOUND' ? 'They may have made their profile private.' : 'Check your connection and try again.'}</p></div>`;
    } finally { delete v.dataset.loading; }
  }
  function speakerHtml(p) {
    const ti = clamp(p.tier || 0, 0, TIERS.length - 1);
    const joined = p.joined ? new Date(p.joined + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '';
    const badges = A.BADGES.filter((b) => (p.badges || []).includes(b.id));
    const words = (p.rare || []).map((wd) => A.WORDS.find((x) => x.word === wd)).filter(Boolean);
    const games = Object.entries(p.best || {}).filter(([g]) => A.GAMES[g]).sort((a, b) => b[1] - a[1]);
    const fav = A.GAMES[p.fav];
    return `<div class="ga-card ga-spk ga-in" style="${art('arches', 'spk' + p.pub, { w: 340, h: 200 })}">
        <div class="ga-spk-av">${esc(p.avatar || '🙂')}</div>
        <b class="ga-spk-name">${esc(p.name)}${p.club ? ' <span class="star">⭐</span>' : ''}</b>
        <small class="ga-spk-sub">Level ${p.level} · ${esc(A.titleFor(p.level))}</small>
        <div class="ga-spk-league">${tierSvg(ti)}<span><b>${esc(TIERS[ti].name)} League</b><small>${p.rank ? `#${p.rank} this week` : 'Not in a league this week'}</small></span></div>
        <div class="ga-spk-meta">${p.active ? '<span class="on">● Active this week</span>' : '<span>Not active this week</span>'}${joined ? `<span>Joined ${esc(joined)}</span>` : ''}</div>
        ${p.me ? `<p class="ga-note" style="margin:10px 0 0">This is how other members see you.${p.hidden ? ' Your profile is hidden from search.' : ''}</p>` : ''}
      </div>
      <div class="ga-stats ga-in" style="margin-top:12px"><div class="ga-stat"><b>${p.streak}🔥</b><small>day streak${p.bestStreak > p.streak ? ` · best ${p.bestStreak}` : ''}</small></div><div class="ga-stat"><b>${p.rounds}</b><small>rounds</small></div><div class="ga-stat"><b>${p.mins}</b><small>minutes spoken</small></div></div>
      ${Object.keys(p.skills || {}).length ? `<div class="ga-h">Speaking skills</div><div class="ga-card ga-in"><canvas class="ga-radar" id="spkRadar"></canvas>
        <div style="margin-top:8px">${Object.entries(A.SKILLS).map(([k, sk]) => `<div class="ga-set"><span><b style="color:${sk.color}">${esc(sk.name)}</b><small>Club: ${esc(sk.club)}</small></span><b>${Math.round((p.skills || {})[k] || 1000)}</b></div>`).join('')}</div></div>` : ''}
      ${games.length ? `<div class="ga-h">Best scores${fav ? ` <span style="color:var(--mid);letter-spacing:0">· loves ${esc(fav.name)}</span>` : ''}</div><div class="ga-history ga-in">${games.map(([g, sc]) => `<div class="ga-hist"><span class="gi" style="background:${A.GAMES[g].color}">${icon(GAME_ICON[g] || 'mic')}</span><span class="nm">${esc(A.GAMES[g].name)}</span><b>${sc}</b></div>`).join('')}</div>` : ''}
      <div class="ga-h">Badges <span style="color:var(--mid);letter-spacing:0">${badges.length}/${A.BADGES.length}</span></div>
      <div class="ga-card ga-in">${badges.length ? `<div class="ga-badges">${badges.map((b) => `<div class="ga-badge"><div class="bd">${icon(b.icon)}</div><small>${esc(b.name)}</small></div>`).join('')}</div>` : '<p class="ga-note" style="margin:0">No badges yet.</p>'}</div>
      <div class="ga-h">Words <span style="color:var(--mid);letter-spacing:0">${p.words} collected</span></div>
      <div class="ga-card ga-in">${words.length ? `<div class="ga-chips">${words.map((x) => `<span class="ga-chip-word" style="--rc:${A.RARITY[x.rarity].color}"><small>${esc(A.RARITY[x.rarity].name)}</small>${esc(x.word)}</span>`).join('')}</div>` : '<p class="ga-note" style="margin:0">No words forged yet.</p>'}</div>`;
  }
  function afterSpeaker(v, p) {
    const cv = $('#spkRadar', v);
    if (cv) drawRadar(cv, p.skills);
  }

  /* ───────────────────────── profile ───────────────────────── */
  function renderProfile(v) {
    const L = A.levelFromXp(S.xp);
    const forged = Object.keys(S.cards).length;
    v.innerHTML = `
      <div class="ga-card ga-in">
        <div class="ga-me-head"><button class="ga-avatar" data-act="avatar">${esc(S.profile.avatar)}</button>
          <div style="flex:1;min-width:0"><b>${esc(S.profile.name || 'Guest speaker')}</b><small>Level ${L.level} · ${esc(A.titleFor(L.level))}${S.account && S.account.club ? ' · ⭐ Club member' : ''}</small></div></div>
        <div class="ga-xpbar"><i style="width:${Math.round(L.into / L.need * 100)}%"></i></div>
        <small style="display:block;color:var(--mid);font-weight:700;margin-top:6px">${L.into} / ${L.need} XP to level ${L.level + 1}</small>
        <div class="ga-stats"><div class="ga-stat"><b>${S.streak.count}🔥</b><small>day streak</small></div><div class="ga-stat"><b>${S.stats.rounds}</b><small>rounds</small></div><div class="ga-stat"><b>${Math.round(S.stats.speakSec / 60)}</b><small>minutes spoken</small></div></div>
        ${S.account ? '' : '<button class="ga-btn sm" data-act="signup" style="margin-top:14px">Save progress · sign up</button>'}
      </div>
      <div class="ga-h">Your speaking skills</div>
      <div class="ga-card ga-in"><canvas class="ga-radar" id="radar"></canvas>
        <p class="ga-note" style="text-align:center;margin:6px 0 0;font-size:12.5px">Each skill feeds a part of your club evaluation: tap one for a tip.</p>
        <div id="skillList" style="margin-top:10px"></div></div>
      <div class="ga-h">Badges <span style="color:var(--mid);letter-spacing:0">${Object.keys(S.badges).length}/${A.BADGES.length}</span></div>
      <div class="ga-card ga-in"><div class="ga-badges">${A.BADGES.map((b) => `<div class="ga-badge ${S.badges[b.id] ? '' : 'off'}"><div class="bd">${icon(b.icon)}</div><small>${esc(b.name)}</small></div>`).join('')}</div></div>
      <div class="ga-h">Word collection <span style="color:var(--mid);letter-spacing:0">${forged}/${A.WORDS.length}</span></div>
      <div class="ga-card ga-in"><div class="ga-cards">${A.WORDS.slice(0, 12).map((w) => cardHtml(w)).join('')}</div>
        ${A.WORDS.length > 12 ? '<button class="ga-link" data-act="cards" style="width:100%">See all words</button>' : ''}</div>
      <div class="ga-h">Recent rounds</div>
      <div class="ga-history ga-in">${S.history.slice(0, 8).map((h) => {
        const g = A.GAMES[h.game] || A.GAMES.hotseat;
        return `<div class="ga-hist"><span class="gi" style="background:${g.color}">${icon(GAME_ICON[h.game] || 'mic')}</span><span class="nm">${esc(h.title || g.name)}<small>${new Date(h.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${'★'.repeat(h.stars)}${'☆'.repeat(3 - h.stars)} · ${h.score}${qualTag(h)}</small></span><b style="color:var(--gold)">+${h.xp}</b></div>`;
      }).join('') || '<p class="ga-note">No rounds yet. Your first one is waiting!</p>'}</div>
      <div class="ga-h">Settings</div>
      <div class="ga-card ga-in" style="padding:4px 16px">
        ${setRow('sound', 'Sounds', 'Little effects and cheers')}
        ${setRow('haptics', 'Vibration', 'Taps on stars, fillers and wins')}
        <div class="ga-set"><span><b>Battery saver</b><small>Simpler graphics, no camera</small></span><div class="ga-seg" data-seg="lite">${['auto', 'on', 'off'].map((k) => `<button class="${S.settings.lite === k ? 'on' : ''}" data-v="${k}">${k === 'auto' ? 'Auto' : k === 'on' ? 'On' : 'Off'}</button>`).join('')}</div></div>
        <div class="ga-set"><span><b>Camera in Living Audience</b><small>Checks eye contact. Stays on your phone.</small></span><button class="ga-switch ${S.settings.camera ? 'on' : ''}" data-set="camera"></button></div>
        ${A.inApp ? `<div class="ga-set"><span><b>Camera check for the contest</b><small>Checks your lips move with your voice while you play. Nothing is recorded or uploaded.</small></span><button class="ga-switch ${S.settings.contestCam ? 'on' : ''}" data-set="contestCam"></button></div>
          <div class="ga-set"><span><b>This phone and the contest</b><small>${esc(trustText())}</small></span></div>` : ''}
        ${S.account ? `<div class="ga-set"><span><b>${esc(S.profile.name || 'Your name')}</b><small>Use your correct full name: it matters for club inductions.</small></span><button class="ga-link" data-act="rename">Change</button></div>` : ''}
        <button class="ga-link" data-act="feedback" style="width:100%;padding:10px 0;text-align:left">Send feedback to the club ›</button>
        <button class="ga-link" data-act="contesthow" style="width:100%;padding:10px 0;text-align:left">How the contest works ›</button>
        ${['unsupported', 'none', 'unknown'].includes(A.Asr.state) ? '' : `<div class="ga-set"><span><b>Content checks</b><small>${A.Asr.state === 'ready' ? 'Speech pack installed. Echo understands your words.' : 'Get the speech pack (36 MB, once) so the games check what you say.'}</small></span><button class="ga-link" data-act="speechpack" style="padding:6px 0">${A.Asr.state === 'ready' ? 'Manage' : 'Get it'}</button></div>`}
        ${S.account ? `<div class="ga-set"><span><b>Show me in member search</b><small>Others see your level, league, streak, skills, badges and words. Never your email.</small></span><button class="ga-switch ${S.settings.hideProfile ? '' : 'on'}" data-act="privacy"></button></div>
          <button class="ga-link" data-act="myprofile" style="width:100%;padding:10px 0;text-align:left">See your profile as others do ›</button>` : ''}
        ${S.account ? `<div class="ga-set"><span><b>${esc(S.account.email)}</b><small>Signed in · synced ${S.lastSync ? timeAgo(S.lastSync) : 'not yet'}</small></span><button class="ga-link" data-act="signout">Sign out</button></div>` : ''}
      </div>`;
    drawRadar($('#radar', v));
    $('#skillList', v).innerHTML = Object.entries(A.SKILLS).map(([k, sk]) => {
      const r = Math.round(S.skills[k] || 1000);
      return `<button class="ga-set" data-skill="${k}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left;color:inherit"><span><b style="color:${sk.color}">${esc(sk.name)}</b><small>Club: ${esc(sk.club)}</small></span><b>${r}</b></button>`;
    }).join('');
  }
  function setRow(key, title, sub) {
    return `<div class="ga-set"><span><b>${title}</b><small>${sub}</small></span><button class="ga-switch ${S.settings[key] ? 'on' : ''}" data-set="${key}"></button></div>`;
  }
  function cardHtml(w) {
    const got = S.cards[w.word];
    const r = A.RARITY[w.rarity];
    if (!got) return `<div class="ga-wcard off" style="--rc:${r.color}"><small>???</small>· · ·</div>`;
    const tone = { c: 'paper', r: 'ink', e: 'ember', l: 'ink' }[w.rarity] || 'ink';
    const kinds = window.UXArt ? window.UXArt.kinds : [];
    const kind = kinds.length ? kinds[window.UXArt.hash(w.word) % kinds.length] : '';
    const bg = kind ? art(kind, w.word, { w: 100, h: 140, tone, quiet: false, grain: false }) : '';
    return `<div class="ga-wcard got ${w.rarity}" style="--rc:${r.color};${bg}"><i class="art"></i><small>${r.name.toUpperCase()}</small><b>${esc(w.word)}</b></div>`;
  }
  function timeAgo(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 24 ? h + ' h ago' : Math.round(h / 24) + ' d ago';
  }
  function drawRadar(cv, skills = S.skills) {
    if (!cv) return;
    const keys = Object.keys(A.SKILLS);
    const size = cv.clientWidth || 300;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = size * dpr; cv.height = size * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const cx = size / 2, cy = size / 2, R = size * 0.32;
    const val = (k) => clamp(((skills[k] || 1000) - 600) / 1200, 0.08, 1);
    const ang = (i) => -Math.PI / 2 + i * (Math.PI * 2 / keys.length);
    g.strokeStyle = 'rgba(255,255,255,.1)';
    for (let ring = 1; ring <= 4; ring++) {
      g.beginPath();
      keys.forEach((_, i) => { const r = R * ring / 4; const x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.closePath(); g.stroke();
    }
    const t0 = performance.now();
    (function frame(now) {
      const k = Math.min(1, (now - t0) / 700);
      const e = A.ease.back(k);
      g.clearRect(0, 0, size, size);
      g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1;
      for (let ring = 1; ring <= 4; ring++) {
        g.beginPath();
        keys.forEach((_, i) => { const r = R * ring / 4; const x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.closePath(); g.stroke();
      }
      const grad = g.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, 'rgba(255,138,76,.6)'); grad.addColorStop(1, 'rgba(224,83,14,.5)');
      g.beginPath();
      keys.forEach((key, i) => { const r = R * val(key) * e; const x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.closePath(); g.fillStyle = grad; g.fill(); g.strokeStyle = '#FFB074'; g.lineWidth = 2; g.stroke();
      g.font = '800 11px DM Sans, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      keys.forEach((key, i) => {
        const name = A.SKILLS[key].name;
        const tw = g.measureText(name).width;
        // Keep every label inside the card.
        const x = clamp(cx + Math.cos(ang(i)) * (R + 26), tw / 2 + 4, size - tw / 2 - 4);
        const y = cy + Math.sin(ang(i)) * (R + 18);
        g.fillStyle = A.SKILLS[key].color; g.fillText(name, x, y);
      });
      if (k < 1) requestAnimationFrame(frame);
    })(t0);
  }

  /* ───────────────────────── the game runner ───────────────────────── */
  A.games = A.games || {};
  function loadGame(id) {
    if (A.games[id]) return Promise.resolve(A.games[id]);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `/app/arena/g-${id}.js`;
      s.onload = () => (A.games[id] ? resolve(A.games[id]) : reject(new Error('game missing')));
      s.onerror = () => reject(new Error('load failed'));
      document.body.appendChild(s);
    });
  }

  const layer = $('#layer');
  let current = null; // running game session
  function showLayer() { layer.hidden = false; document.body.style.overflow = 'hidden'; }
  function hideLayer() { layer.hidden = true; layer.innerHTML = ''; document.body.style.overflow = ''; }
  function screen(html, cls = '') {
    $$('.ga-screen:not(.closing)', layer).forEach((old) => { old.classList.add('closing'); setTimeout(() => old.remove(), 260); });
    const el = document.createElement('div');
    el.className = 'ga-screen ' + cls;
    el.innerHTML = html;
    layer.appendChild(el);
    return el;
  }

  /** Runs a game from intro to results. opts: {mode, node, diff, boss, target, topic, workout, duration} */
  async function runGame(id, opts = {}) {
    // The speech checker is required to play (the contest depends on it).
    if (A.inApp && (A.Asr.state === 'missing' || A.Asr.state === 'downloading')) { packGate(); return; }
    const meta = A.GAMES[id];
    // Round length: long enough to get into flow. Free play lets you choose.
    const R = A.ROUND;
    // A caller that passes its own duration (drills, workouts) keeps it; "Play again" reuses opts, so decide once.
    if (opts.chooseLength == null) opts.chooseLength = !opts.duration && !opts.boss && !opts.workout && opts.mode !== 'journey' && opts.mode !== 'micdrop' && id !== 'forge' && id !== 'hotseat';
    if (opts.chooseLength) opts.duration = S.settings.roundSecs || R.free;
    else if (!opts.duration && id !== 'forge') opts.duration = opts.boss ? R.boss : opts.workout ? R.workout : opts.mode === 'journey' ? R.journey[opts.diff || 1] : R.free;
    const sess = { id, opts, closed: false };
    current = sess;
    showLayer();
    const close = (viaBack) => {
      if (sess.closed) return;
      sess.closed = true;
      popOverlay(close, viaBack === true);
      if (sess.game && sess.game.stop) try { sess.game.stop(); } catch (_) { /* ignore */ }
      if (sess.stage) sess.stage.destroy();
      A.Voice.stop();
      A.Face.stop();
      A.send('keepAwake', { on: false });
      hideLayer();
      current = null;
      renderAll();
      if (sess.onClosed) sess.onClosed();
    };
    sess.close = close;
    pushOverlay(close);
    let mod;
    try { mod = await loadGame(id); } catch (e) { toast('Couldn\'t open this game.'); close(); return; }
    if (sess.closed) return;
    sess.mod = mod;
    showIntro(sess, meta, mod);
    return sess;
  }
  A.runGame = runGame;

  function showIntro(sess, meta, mod) {
    const o = sess.opts;
    const boss = o.boss ? A.BOSSES[o.boss] : null;
    const how = ((mod.how && mod.how(o)) || []).slice(0, 3);
    const title = boss ? boss.name : o.mode === 'micdrop' ? `Mic Drop #${micdropNum()}` : meta.name;
    const len = (secs) => (secs >= 60 && secs % 60 === 0 ? `${secs / 60} min` : `${secs} s`);
    const el = screen(`<div class="ga-intro" style="--g1:${meta.grad[0]};--c:${meta.color}">
      <div class="ga-intro-top"><button class="ga-icon" data-x aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ga-pill">${o.workout ? `Workout ${o.workout.index + 1}/${o.workout.total}` : o.mode === 'journey' ? esc(o.node.id) : esc(A.SKILLS[meta.skill].name)}</span></div>
      <div class="ga-intro-art" style="background:${boss ? boss.color : meta.color}">${icon(boss ? ({ dragon: 'dragon', blank: 'brain', clock: 'clock', heckler: 'mega' })[o.boss] : GAME_ICON[sess.id])}</div>
      <h1>${esc(title)}</h1>
      <p class="sub">${esc(o.mode === 'micdrop' ? 'One prompt for everyone today. Make it count.' : meta.short)}</p>
      ${boss ? `<div class="ga-boss-card">${A.Cine ? '<canvas width="72" height="72"></canvas>' : echo('wow')}<div><b>"${esc(boss.line)}"</b><small>Boss battle · big XP</small></div></div>` : ''}
      ${o.node ? `<p class="goal"><span class="ga-pill">🎯 ${esc(o.node.goal)}</span></p>` : ''}
      <ul class="ga-how">${how.map((h, i) => `<li style="--i:${i}"><i>${i + 1}</i><span>${h}</span></li>`).join('')}</ul>
      <div class="spacer"></div>
      ${o.chooseLength ? `<div class="ga-len"><small>Round length</small><div class="ga-seg" data-len>${A.ROUND.choices.map((c) => `<button type="button" data-secs="${c}" class="${o.duration === c ? 'on' : ''}">${len(c)}</button>`).join('')}</div></div>`
        : sess.id !== 'forge' && o.duration ? `<p class="ga-len-note">${o.mode === 'micdrop' || sess.id === 'hotseat' ? 'Speak for 1–2 minutes' : `${len(o.duration)} round`}</p>` : ''}
      <button class="ga-btn" data-start style="--c:${meta.color};--cd:rgba(0,0,0,.45)">${icon(mod.usesMic === false ? 'bolt' : 'mic')}${mod.usesMic === false ? 'Start' : 'I\'m ready'}</button>
    </div>`, 'scroll');
    $('[data-x]', el).addEventListener('click', () => sess.close());
    $('[data-start]', el).addEventListener('click', () => startGame(sess));
    // The boss, in person, next to its taunt.
    const bc = $('.ga-boss-card canvas', el);
    if (bc) {
      const d = Math.min(2, window.devicePixelRatio || 1);
      bc.width = 72 * d; bc.height = 72 * d;
      const g = bc.getContext('2d');
      g.scale(d, d);
      const [y, size] = ({ dragon: [38, 22], blank: [36, 46], clock: [36, 44], heckler: [30, 48] })[o.boss] || [38, 22];
      A.Cine.drawBoss(o.boss, g, 36, y, size, { t: 0, flap: 0.5, mouth: 0.25 });
    }
    const seg = $('[data-len]', el);
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-secs]');
      if (!b) return;
      o.duration = +b.dataset.secs;
      S.settings.roundSecs = o.duration;
      save();
      $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
      A.haptic('tick');
    });
    // Living Audience: let the phone fetch its face model while they read.
    if (mod.wantsCamera && S.settings.camera !== false && !A.prefs.lite && A.inApp && A.device.camera !== false) A.Face.warm();
  }

  /**
   * Contest: the front camera checks that the lips move with the voice. Asked once; without it
   * the round still plays and earns XP, but doesn't count for the contest (said once, gently).
   */
  async function contestReady(sess) {
    if (!(A.inApp && A.device.camera !== false)) { noticeOnce('nocam', 'This phone has no front camera the app can use, so rounds won\'t count for the contest. You can still play and earn XP.'); return true; }
    if (S.settings.contestCam == null) {
      const v = await modal(`${icon('camera', '#fff')}<h2 style="font-size:22px">Camera check for the contest</h2><p class="ga-note">To keep the contest fair, the front camera checks that your lips move with your voice while you play. Nothing is recorded or uploaded: it all stays on your phone.</p>
        <button class="ga-btn" data-v="yes" style="margin-top:14px">Turn on the camera</button><button class="ga-btn ghost" data-v="no">Play without it</button>`);
      if (sess.closed) return false;
      if (v === 'yes') S.settings.contestCam = true; else if (v === 'no') S.settings.contestCam = false; else { sess.close(); return false; }
      save();
      if (!S.settings.contestCam) noticeOnce('cam', 'Rounds without the camera won\'t count for the contest. You can turn it on any time in You → Settings.');
    }
    if (S.settings.contestCam) {
      sess.camera = await A.Face.start({ mouth: true });
      if (sess.closed) { A.Face.stop(); return false; }
      if (!sess.camera) noticeOnce('camfail', 'The camera didn\'t start, so rounds won\'t count for the contest until it does. Check the camera permission for Unscripted.');
    }
    return true;
  }

  async function startGame(sess) {
    const mod = sess.mod;
    A.haptic('click');
    if (mod.usesMic !== false) {
      // The contest camera first (it also serves the Living Audience). Done before the mic:
      // Android's permission dialog pauses the page, which would stop a live round.
      if (!(await contestReady(sess))) return;
      if (!sess.camera && S.settings.contestCam !== true && mod.wantsCamera && !A.prefs.lite && A.inApp && A.device.camera !== false) {
        if (S.settings.camera == null) {
          const v = await modal(`${icon('camera', '#fff')}<h2 style="font-size:22px">Use the camera?</h2><p class="ga-note">The audience reacts when you look at them. The camera only checks which way you're facing — no photos, nothing leaves your phone.</p>
            <button class="ga-btn" data-v="yes" style="margin-top:14px">Use camera</button><button class="ga-btn ghost" data-v="no">Voice only</button>`);
          S.settings.camera = v === 'yes';
          save();
        }
        if (sess.closed) return;
        if (S.settings.camera) {
          sess.camera = await A.Face.start();
          if (!sess.camera) toast('Camera is off — playing with your voice only.');
        }
        if (sess.closed) { A.Face.stop(); return; }
      }
      const el = screen(`<div class="ga-center">${echo('wow')}<h2>Turning on the mic…</h2><p>Nothing is recorded or uploaded. Your voice is analysed on your phone and then forgotten.</p></div>`);
      $('.ga-echo', el).style.cssText = 'width:120px;height:140px';
      const ok = await A.Voice.start();
      if (sess.closed) { A.Voice.stop(); A.Face.stop(); return; }
      if (!ok) {
        A.Face.stop(); sess.camera = false;
        const e2 = screen(`<div class="ga-center">${echo('sad')}<h2>I can't hear you</h2><p>${A.Voice.error === 'denied' ? 'Allow the microphone for Unscripted to play. You can turn it on in your phone\'s app settings.' : 'The microphone isn\'t available right now. Close other apps using it and try again.'}</p>${A.Voice.detail ? `<p style="opacity:.5;font-size:12px;margin-top:8px">${esc(A.Voice.detail)}</p>` : ''}
          <div style="width:100%;max-width:320px;margin-top:22px"><button class="ga-btn" data-retry>Try again</button><button class="ga-btn ghost" data-x>Back</button></div></div>`);
        $('.ga-echo', e2).style.cssText = 'width:120px;height:140px';
        $('[data-retry]', e2).addEventListener('click', () => startGame(sess));
        $('[data-x]', e2).addEventListener('click', () => sess.close());
        return;
      }
      const cal = screen(`<div class="ga-center"><div class="ga-shh">${echo('sleep')}</div><h2>Shh… one second</h2><p>Measuring how quiet the room is.</p></div>`);
      $('.ga-echo', cal).style.cssText = 'width:80px;height:94px';
      const c = await A.Voice.calibrate(1100);
      if (sess.closed) return;
      if (c && c.noisy) toast('It\'s a bit noisy here — speak up!');
    }
    // Bosses make an entrance first.
    if (sess.opts.boss && A.Cine) {
      await A.Cine.bossIntro(sess.opts.boss);
      if (sess.closed) return;
    }
    await countdown(sess);
    if (sess.closed) return;
    play(sess);
  }

  async function countdown(sess) {
    const el = screen('<div class="ga-center"><div class="ga-count" id="cnt">3</div></div>');
    for (const n of ['3', '2', '1']) {
      if (sess.closed) return;
      const c = $('#cnt', el);
      c.textContent = n;
      c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
      A.sfx.beep(false); A.haptic('tick');
      await A.sleep(720);
    }
    A.sfx.beep(true); A.haptic('heavy');
  }

  function play(sess) {
    const meta = A.GAMES[sess.id];
    const mod = sess.mod;
    A.send('keepAwake', { on: true });
    const el = screen(`<div class="ga-play" id="play">
      <div class="ga-hud"><button class="ga-icon" data-x aria-label="Stop"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        <div class="ga-timer"><i></i></div><div class="ga-score"><span id="hudScore">0</span><small id="hudLabel">SCORE</small></div></div>
      ${mod.usesMic === false ? '' : `<div class="ga-mic"><span class="dot">${icon('mic')}</span><span class="bars">${'<i></i>'.repeat(7)}</span><span id="micText">Listening…</span></div>`}
    </div>`);
    const root = $('#play', el);
    $('[data-x]', el).addEventListener('click', async () => {
      const v = await modal(`<h2 style="font-size:22px">Stop this round?</h2><p class="ga-note">It won't count towards your progress.</p><button class="ga-btn" data-v="go" style="margin-top:12px">Keep going</button><button class="ga-btn ghost" data-v="quit">Stop</button>`);
      if (v === 'quit') sess.close();
    });
    const timerI = $('.ga-timer i', el);
    const timerBox = $('.ga-timer', el);
    const bars = $$('.ga-mic .bars i', el);
    const mic = $('.ga-mic', el);
    const micText = $('#micText', el);
    const hud = {
      timer(frac) {
        const f = clamp(frac, 0, 1);
        timerI.style.transform = `scaleX(${f})`;
        timerBox.classList.toggle('warn', f < 0.35 && f >= 0.15);
        timerBox.classList.toggle('late', f < 0.15);
      },
      hideTimer() { timerBox.style.visibility = 'hidden'; },
      score(v, label) { $('#hudScore', el).textContent = v; if (label) $('#hudLabel', el).textContent = label; },
      prompt(html, label) {
        let p = $('.ga-prompt', root);
        if (!p) { p = document.createElement('div'); p.className = 'ga-prompt'; root.appendChild(p); }
        p.innerHTML = (label ? `<small>${esc(label)}</small>` : '') + html;
        return p;
      },
      clearPrompt() { const p = $('.ga-prompt', root); if (p) p.remove(); },
      float(text, color = '#fff', y = 40) {
        const f = document.createElement('div');
        f.className = 'ga-float';
        f.style.cssText = `top:${y}%;color:${color}`;
        f.textContent = text;
        root.appendChild(f);
        setTimeout(() => f.remove(), 1000);
      },
      card(title, small, ms = 1800) {
        const c = document.createElement('div');
        c.className = 'ga-card-fly';
        c.innerHTML = (small ? `<small>${esc(small)}</small>` : '') + esc(title);
        root.appendChild(c);
        A.sfx.whoosh(); A.haptic('heavy');
        setTimeout(() => { c.classList.add('out'); setTimeout(() => c.remove(), 360); }, ms);
        return c;
      },
      shake() { root.classList.remove('ga-shake'); void root.offsetWidth; root.classList.add('ga-shake'); },
      micText(t) { if (micText) micText.textContent = t; },
    };
    let lastLv = 0;
    const micFrame = (L) => {
      sess.lastL = L;
      if (!mic) return;
      lastLv = L.speaking ? L.level : lastLv * 0.8;
      mic.classList.toggle('live', L.speaking);
      mic.style.setProperty('--lv', lastLv.toFixed(2));
      if ((L.t / 20) % 2 === 0) {
        bars.forEach((b, i) => { const h = 4 + (L.speaking ? lastLv * 18 * (0.55 + 0.45 * Math.sin(L.t / 90 + i * 1.7)) : 0); b.style.height = h.toFixed(1) + 'px'; });
      }
      if (!sess.micTextLock) hud.micText(L.speaking ? (L.level < 0.25 ? 'Louder!' : 'Listening…') : L.silenceMs > 2500 ? 'Keep talking!' : 'Listening…');
    };
    const api = {
      id: sess.id, opts: sess.opts, meta, root, hud,
      stage(o) { sess.stage = new A.Stage(root, o); root.insertBefore(sess.stage.canvas, root.firstChild); return sess.stage; },
      voice: A.Voice, face: sess.camera ? A.Face : null,
      sfx: A.sfx, haptic: A.haptic, rng: A.rng(Date.now() & 0xffff),
      onFrame: (fn) => A.Voice.onFrame(fn),
      onEvent: (fn) => A.Voice.onEvent(fn),
      lockMic(v) { sess.micTextLock = v; },
      warmMs: A.ROUND.warmup * 1000,
      /** Time's up: never cut a speaker off mid-sentence. Ends at the next pause (max 12 s). */
      wrapUp(done) {
        if (sess.wrapping || sess.done) return;
        sess.wrapping = true;
        const L = sess.lastL;
        if (!L || (!L.speaking && L.silenceMs > 600)) { done(); return; }
        hud.card('Wrap it up…', 'TIME', 1300);
        sess.micTextLock = true; hud.micText('Finish your sentence');
        const t0 = Date.now();
        const off = A.Voice.onFrame((F) => {
          if ((!F.speaking && F.silenceMs >= 700) || Date.now() - t0 > 12000) { off(); done(); }
        });
      },
      /** A big moment: time slows, colours pop. */
      slowmo(ms = 1500, label = '') {
        const st = sess.stage;
        if (!st || A.prefs.lite) { if (label) hud.float(label, '#FDE68A', 34); return; }
        root.classList.add('ga-pop');
        const t0 = performance.now();
        const step = () => {
          const k = (performance.now() - t0) / ms;
          if (k >= 1 || !sess.stage) { if (sess.stage) sess.stage.timeScale = 1; root.classList.remove('ga-pop'); return; }
          sess.stage.timeScale = k < 0.12 ? 1 - (k / 0.12) * 0.75 : k > 0.72 ? 0.25 + ((k - 0.72) / 0.28) * 0.75 : 0.25;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        if (label) {
          const t = document.createElement('div');
          t.className = 'ga-moment-title';
          t.textContent = label;
          root.appendChild(t);
          setTimeout(() => t.remove(), ms + 300);
        }
        A.sfx.ooh(); A.haptic('heavy');
        setTimeout(() => A.sfx.heartbeat(), 150);
      },
      end: (res) => finishGame(sess, res),
      abort: () => sess.close(),
      prefs: A.prefs, device: A.device,
      /** Free-talk games say what the topic is (and when it changes) so content can be judged. */
      setTopic(t) { if (t && !sess.topics.includes(t)) sess.topics.push(t); },
      asr: A.Asr,
    };
    sess.topics = [];
    if (mod.usesMic !== false) {
      A.Voice.startRound(); A.Voice.onFrame(micFrame);
      A.Trust.roundStart(); // the phone times the round and counts what it hears and sees
      if (sess.camera) A.Live.start(); // lips vs voice, for the contest
      // Content checks: the phone's offline speech-to-text listens along (if the speech pack is in).
      if (A.Asr.state === 'ready') sess.asrStart = A.Asr.start(mod.asrWords ? mod.asrWords(sess.opts) : null).catch(() => false);
    }
    sess.startedAt = Date.now();
    try {
      sess.game = mod.create(api);
      if (sess.game && sess.game.start) sess.game.start();
    } catch (e) {
      console.error(e);
      toast('Something went wrong in this game.');
      sess.close();
    }
  }

  /* ───────────────────────── results ───────────────────────── */
  // Games where people talk freely about a topic: their content is judged after the round.
  const FREE_TALK = new Set(['flight', 'audience', 'mines', 'hotseat']);
  async function finishGame(sess, res) {
    if (sess.done || sess.closed) return;
    sess.done = true;
    if (A.Live.on) A.Live.stop();
    const camOk = !!sess.camera && A.Face.on && !A.Face.failed;
    const voice = sess.mod.usesMic === false ? null : A.Voice.summary();
    if (sess.game && sess.game.stop) try { sess.game.stop(); } catch (_) { /* ignore */ }
    if (sess.stage) { sess.stage.destroy(); sess.stage = null; }
    // Last words from the speech-to-text before the mic goes off.
    let heard = null;
    if (sess.asrStart) {
      const started = await sess.asrStart;
      if (started && A.Asr.on) {
        screen(`<div class="ga-center">${echo('happy')}<h2>Listening back…</h2><p>Checking what you said.</p></div>`);
        heard = await A.Asr.stop();
      } else A.Asr.cancel();
      if (sess.closed) return;
    }
    A.Voice.stop();
    A.Face.stop();
    A.send('keepAwake', { on: false });
    const o = sess.opts;
    let stars = clamp(res.stars | 0, 0, 3);
    const speakSec = voice ? Math.round(voice.speakMs / 1000) : res.speakSec || 0;
    const fillers = voice ? voice.fillers.length : 0;
    const won = o.boss ? !!res.win : false;
    // A boss level is only cleared by beating the boss.
    let goalMet = o.node ? (o.boss ? won : !!res.goalMet) : false;
    // Content: random words or a different topic don't earn stars.
    let content = null;
    let xpMult = 1;
    const freeTalk = FREE_TALK.has(sess.id) || (sess.id === 'pause' && o.boss === 'clock');
    if (heard && !heard.failed && freeTalk && (sess.topics.length || o.topic)) {
      content = A.Judge.free({ words: heard.words, topic: (sess.topics.join(' . ') || o.topic || ''), speakSec });
    } else if (res.content) {
      content = res.content; // reading games judge as they go
    }
    if (content && A.Judge.EFFECT[content.verdict]) {
      const eff = A.Judge.EFFECT[content.verdict];
      stars = Math.min(stars, eff.maxStars);
      xpMult = eff.xp;
      if (eff.maxStars === 0 && !o.boss) goalMet = false;
      if (eff.maxStars === 0 && o.boss && won) { stars = 0; }
    }
    sess.content = content;
    // XP
    // XP follows how well the round went (not just the stars), so players spread out.
    const s2 = clamp(Number.isFinite(res.s2) ? res.s2 : stars, 0, 3.6);
    let xp = 8 + 12 * Math.min(s2, stars + 0.99);
    if (goalMet) xp += 12;
    if (won) xp += 55;
    if (o.workout) xp += 4;
    if (o.mode === 'micdrop') xp += 12;
    if (content && content.score != null && content.score >= 0) xp += 6 * content.score / 100;
    if (sess.mod.usesMic !== false) xp += 4 * Math.min(1, speakSec / 90) - Math.min(6, fillers * 0.5);
    xp = Math.round(xp);
    if (speakSec < 10 && sess.mod.usesMic !== false) xp = Math.min(xp, 10);
    xp = clamp(Math.round(xp * xpMult), 0, 150);
    const before = A.levelFromXp(S.xp);
    S.xp += xp;
    const after = A.levelFromXp(S.xp);
    // stats + bests
    S.stats.rounds++;
    S.stats.speakSec += speakSec;
    const best = S.best[sess.id] || { score: 0, stars: 0 };
    const newBest = res.score > best.score;
    S.best[sess.id] = { score: Math.max(best.score, res.score), stars: Math.max(best.stars, stars) };
    // skills (Elo-like)
    const diffR = 850 + (o.diff || 1) * 150;
    Object.entries(res.skills || {}).forEach(([k, perf]) => {
      if (!(k in S.skills)) return;
      const R = S.skills[k];
      const E = 1 / (1 + Math.pow(10, (diffR - R) / 400));
      S.skills[k] = clamp(R + 40 * (clamp(perf, 0, 1) - E), 400, 2400);
    });
    // journey
    let cleared = false;
    if (o.node && goalMet) {
      const prev = S.journey[o.node.id] || 0;
      S.journey[o.node.id] = Math.max(prev, o.boss ? 3 : Math.max(1, stars));
      cleared = prev === 0;
      if (cleared) {
        const all = flatNodes();
        const i = all.findIndex((x) => x.id === o.node.id);
        if (all[i + 1]) pendingFly = { from: o.node.id, to: all[i + 1].id };
      }
    }
    if (won) S.stats.bosses++;
    // streak + quests
    const streakUp = (speakSec >= 15 || sess.mod.usesMic === false) ? markActive() : false;
    ensureQuests();
    const qBefore = S.quests.list.map((q) => q.done);
    if (!S.quests.games.includes(sess.id)) S.quests.games.push(sess.id);
    const bump = { rounds: 1, threeStar: stars === 3 ? 1 : 0, speakSec, cleanRound: (fillers === 0 && speakSec >= 20) ? 1 : 0, perfectPauses: res.perfectPauses || 0, xp, games: 0, journey: cleared ? 1 : 0 };
    S.quests.list.forEach((q) => {
      const d = questDef(q.id);
      if (d.stat === 'games') q.prog = S.quests.games.length; else q.prog += bump[d.stat] || 0;
      if (q.prog >= d.goal) q.done = true;
    });
    const newQuests = S.quests.list.filter((q, i) => q.done && !qBefore[i]).map((q) => questDef(q.id).text);
    let chest = 0;
    if (!S.quests.chest && S.quests.list.every((q) => q.done)) {
      S.quests.chest = true;
      chest = 30;
      S.xp += chest;
      if (S.streak.freezes < 2) S.streak.freezes++;
    }
    // mic drop
    if (o.mode === 'micdrop' && !S.micdrop[A.dayKey()]) {
      S.micdrop[A.dayKey()] = { score: res.score, grid: res.grid || '', n: micdropNum() };
      S.stats.micdrops++;
    }
    // history + sync queue
    const round = { rid: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), game: sess.id, mode: o.mode || 'free', at: Date.now(), stars, score: Math.round(res.score), xp: xp + chest, speakSec, fillers, title: res.title || '', node: o.node ? o.node.id : '', boss: won ? o.boss : '',
      secs: Math.round((Date.now() - (sess.startedAt || Date.now())) / 1000), cv: content ? content.verdict : (sess.mod.usesMic === false ? 'na' : 'none'), cs: content && content.score != null ? content.score : -1,
      asr: heard && !heard.failed ? 1 : 0, ai: heard && heard.words ? A.Judge.aiHints(heard.words.map((x) => x.w).join(' ')) : 0 };
    if (o.mode === 'micdrop') { round.micdrop = A.dayKey(); round.grid = res.grid || ''; }
    // Contest: the fair-play numbers go with every round; the server decides if it counts.
    round.diff = o.diff || 1;
    round.s2 = Math.round(Math.min(s2, stars + 0.99) * 100) / 100; // the value XP used
    if (sess.id === 'forge') round.fv = res.fv == null ? 0 : res.fv;
    if (sess.mod.usesMic !== false) Object.assign(round, A.Live.summary(camOk));
    if (S.account && S.account.pid) round.acct = S.account.pid; // signed with the round: it counts for this account only
    let fair = contestPrecheck(round);
    const sg = await A.Trust.sign(round);
    if (sg) round.sg = sg;
    else if (fair.ok && A.Trust.supported()) fair = { ok: false, why: 'This phone couldn\'t sign the round.' };
    if (sess.closed) return;
    S.history.unshift(round);
    S.history = S.history.slice(0, 30);
    S.queue.push(round);
    if (S.queue.length > 200) S.queue = S.queue.slice(-200);
    // badges
    const newBadges = checkBadges(sess, res, { stars, fillers, speakSec, won, level: after.level });
    save(true);
    const review = voice ? buildReview(voice, res, sess) : null;
    sess.review = review;
    const show = () => { if (!sess.closed) showResults(sess, res, { stars, xp, chest, before, after, newBest, newBadges, newQuests, streakUp, voice, review, won, goalMet, content, fair }); };
    // Beat a boss: it turns to stone and shatters into music notes first.
    if (won && A.Cine) A.Cine.bossDefeat(o.boss).then(show); else show();
    scheduleSync();
  }

  function checkBadges(sess, res, x) {
    const got = [];
    const give = (id) => { if (!S.badges[id]) { S.badges[id] = Date.now(); got.push(A.BADGES.find((b) => b.id === id)); } };
    if (S.stats.rounds >= 1) give('first');
    if (x.fillers === 0 && x.speakSec >= 45) give('clean');
    if ((res.perfectPauses || 0) >= 8) give('pause');
    if (sess.id === 'flight' && (res.distance || 0) >= 1500) give('sky');
    if (sess.id === 'racer' && (res.zone || 0) >= 85) give('pace');
    if (sess.id === 'audience' && (res.attention || 0) >= 90) give('room');
    if (sess.id === 'hotseat' && res.allCurveballs) give('hot');
    if (Object.keys(S.cards).length >= 10) give('words10');
    if (Object.keys(S.cards).some((w) => (A.WORDS.find((q) => q.word === w) || {}).rarity === 'l')) give('legend');
    if (x.won) give({ dragon: 'dragon', blank: 'blank', clock: 'clock', heckler: 'heckler' }[sess.opts.boss]);
    if (S.streak.count >= 7) give('streak7');
    if (S.streak.count >= 30) give('streak30');
    if (S.stats.micdrops >= 7) give('micdrop7');
    if (S.stats.workouts >= 10) give('workout10');
    if (x.level >= 10) give('level10');
    return got.filter(Boolean);
  }

  /** What the round's content check found (or how to turn content checks on). */
  function contentLine(sess, c) {
    if (c && A.Judge.EFFECT[c.verdict]) {
      const eff = A.Judge.EFFECT[c.verdict];
      return `<div class="ga-content" style="--c:${eff.color}"><span class="dot"></span><span><b>Content: ${esc(eff.label)}</b><small>${esc(c.note || '')}</small></span></div>`;
    }
    if (FREE_TALK.has(sess.id) || sess.id === 'pause' || sess.id === 'racer') {
      if (A.Asr.state === 'missing') return '<button class="ga-content off" data-act="speechpack"><span class="dot"></span><span><b>Content not checked</b><small>Get the speech pack so Echo can understand your words.</small></span></button>';
    }
    return '';
  }

  /** Prize week: did this round count for the prize league, and if not, why. */
  function prizeLine(f) {
    if (!f) return '';
    // An app too old for the speech pack can't fix that with a download: it needs the update.
    const why = f.why === 'pack' && A.Asr.state === 'none' ? 'old' : f.why;
    if (f.ok === 'no') return `<div class="ga-content ga-prizeline" style="--c:#FB923C"><span class="dot"></span><span><b>Not counted for the prize league</b><small>${esc('This round didn\'t count because ' + ((A.Judge && A.Judge.fair.text[why]) || 'this version of the app can\'t run the prize checks. Update the app to play prize rounds.'))}</small></span></div>`;
    const tip = f.ok === 'rv' && /lips/.test(f.why || '') ? 'Tip: keep your face in good light so the camera sees your lips.' : 'Checked on your phone: your voice, your words.';
    return `<div class="ga-content ga-prizeline" style="--c:#FBBF24"><span class="dot"></span><span><b>🏆 Counts for this week's prize league</b><small>${esc(tip)}</small></span></div>`;
  }

  function showResults(sess, res, r) {
    const meta = A.GAMES[sess.id];
    const o = sess.opts;
    const head = o.boss ? (r.won ? 'Boss defeated!' : 'So close!') : r.stars === 3 ? 'Outstanding!' : r.stars === 2 ? 'Great round!' : r.stars === 1 ? 'Nice work!' : 'Keep practising!';
    const line = o.boss ? (r.won ? 'Legendary. The crowd is on its feet.' : 'Bosses take a few tries. Go again?') : A.pick(r.stars >= 2 ? A.ECHO.good : r.stars === 1 ? A.ECHO.ok : A.ECHO.low);
    const L = r.after;
    const metrics = (res.metrics || []).slice(0, 3);
    const moreRounds = o.workout && o.workout.index < o.workout.total - 1;
    const unlocks = [
      ...(r.chest ? [`<div class="ga-unlock"><span class="bd">${icon('chest')}</span><span><b>Daily quests complete!</b><small>+${r.chest} XP${S.streak.freezes ? ' · streak freeze ready' : ''}</small></span></div>`] : []),
      ...r.newBadges.map((b) => `<div class="ga-unlock"><span class="bd">${icon(b.icon)}</span><span><b>Badge: ${esc(b.name)}</b><small>${esc(b.desc)}</small></span></div>`),
    ].slice(0, 2).join('');
    const el = screen(`<div class="ga-results" style="--g1:${meta.grad[0]};${art(r.stars >= 2 ? 'arches' : 'orbit', sess.id + r.stars, { w: 400, h: 260 })}">
      <div class="ga-bigstars">${[0, 1, 2].map(() => '<i></i>').join('')}</div>
      <h1>${esc(head)}</h1><p class="sub">${esc(line)}</p>
      <div class="ga-scorebig" id="rScore">0</div><small class="ga-scorelbl">${esc(res.scoreLabel || 'SCORE')}${r.newBest ? ' · NEW BEST!' : ''}</small>
      ${o.node ? `<p style="margin:10px 0 0"><span class="ga-pill" style="color:${r.goalMet || r.won ? '#86EFAC' : '#FCA5A5'}">${r.goalMet || r.won ? '✓' : '✗'} ${esc(o.node.goal)}</span></p>` : ''}
      <div class="ga-metrics">${metrics.map((m, i) => `<div class="ga-metric" style="--i:${i}"><b>${esc(m.value)}</b><small>${esc(m.label)}</small></div>`).join('')}</div>
      ${contentLine(sess, r.content)}
      ${contestLine(r.fair)}
      <div class="ga-xpgain"><b>+${r.xp + r.chest} XP</b><div class="ga-xpbar"><i style="width:${Math.round(r.before.into / r.before.need * 100)}%"></i></div><small style="font-weight:900">Lv ${L.level}</small></div>
      ${unlocks}
      <div class="actions">
        ${r.review ? `<button class="ga-review-cta" data-review><span class="ic">${icon('star')}</span><span><b>Speech Review</b><small>Your best moment and one thing to fix</small></span><span class="go">›</span></button>` : ''}
        <button class="ga-btn" data-next>${moreRounds ? 'Next round' : 'Continue'}</button>
        <div class="ga-row-actions">${o.workout ? '' : '<button class="ga-link" data-again>Play again</button>'}${res.share ? `<button class="ga-link" data-share>Share</button>` : ''}</div>
      </div></div>`, 'scroll');
    // Animations: stars one by one, score count-up, XP bar.
    const starEls = $$('.ga-bigstars i', el);
    (async () => {
      await A.sleep(350);
      for (let i = 0; i < r.stars; i++) {
        starEls[i].classList.add('on');
        A.sfx.star(i); A.haptic(i === 2 ? 'success' : 'click');
        await A.sleep(260);
      }
      if (r.stars === 3 || r.won) { A.confetti(1); A.sfx.cheer(); A.haptic('celebrate'); }
      A.countUp($('#rScore', el), res.score, 900, res.scoreFmt);
      await A.sleep(700);
      const bar = $('.ga-xpgain .ga-xpbar i', el);
      if (r.after.level > r.before.level) {
        bar.style.width = '100%';
        await A.sleep(1000);
        levelUp(r.after.level);
      } else bar.style.width = Math.round(r.after.into / r.after.need * 100) + '%';
      if (r.streakUp) setTimeout(() => toast(`🔥 ${S.streak.count}-day streak!`), 600);
      r.newQuests.forEach((q, i) => setTimeout(() => toast(`✓ Quest done: ${q}`), 1600 + i * 1800));
    })();
    const rv = $('[data-review]', el);
    if (rv) rv.addEventListener('click', () => showReview(sess, r.review));
    const sh = $('[data-share]', el);
    if (sh) sh.addEventListener('click', () => res.share());
    $('[data-next]', el).addEventListener('click', () => {
      if (o.workout) { o.workout.next(sess, r); return; }
      sess.close();
    });
    const again = $('[data-again]', el);
    if (again) again.addEventListener('click', () => {
      const id = sess.id, opts = sess.opts;
      sess.onClosed = () => setTimeout(() => runGame(id, opts), 120);
      sess.close();
    });
  }

  async function levelUp(level) {
    A.sfx.levelUp(); A.haptic('celebrate'); A.confetti(1.2);
    await modal(`<div class="ga-lvl">${level}</div><h2>Level up!</h2><p class="ga-note">You're now a <b style="color:var(--gold)">${esc(A.titleFor(level))}</b>.</p><button class="ga-btn gold" data-v="ok" style="margin-top:14px">Let's go</button>`, { rays: true });
  }

  /* ───────────────────────── Speech Review (chess.com style) ───────────────────────── */
  const CLS = {
    brilliant: { name: 'Brilliant', sym: '!!', color: '#22D3EE' },
    great: { name: 'Great', sym: '!', color: '#3B82F6' },
    good: { name: 'Good', sym: '✓', color: '#22C55E' },
    inaccuracy: { name: 'Inaccuracy', sym: '?!', color: '#F59E0B' },
    mistake: { name: 'Mistake', sym: '?', color: '#F97316' },
    blunder: { name: 'Blunder', sym: '??', color: '#EF4444' },
  };
  function buildReview(v, res, sess) {
    const M = [];
    const add = (t, cls, title, text, fix, kind) => M.push({ t, cls, title, text, fix, kind });
    const dur = Math.max(1, v.durMs);
    // fillers (grouped)
    const f = v.fillers;
    for (let i = 0; i < f.length;) {
      let j = i;
      while (j + 1 < f.length && f[j + 1].t0 - f[i].t0 <= 5000) j++;
      const n = j - i + 1;
      if (n >= 3) add(f[i].t0, 'blunder', `${n} fillers in 5 seconds`, 'A cluster of "um"s. Slow down and breathe instead of filling the gap.', 'mines', 'fillers');
      else if (n === 2) add(f[i].t0, 'mistake', 'Two fillers close together', 'Two "um"s back to back. A short silent pause works better.', 'mines', 'fillers');
      else add(f[i].t0, 'inaccuracy', 'Filler word', 'One "um" or "uh". Try a silent breath instead.', 'mines', 'fillers');
      i = j + 1;
    }
    // pauses
    let brill = 0;
    v.pauses.forEach((p) => {
      if (p.kind === 'dead') add(p.t0, 'blunder', `Dead air: ${(p.dur / 1000).toFixed(1)} s`, 'A long silence loses the room. Keep a backup line ready: "Here\'s why that matters…"', 'hotseat', 'dead');
      else if (p.kind === 'long') add(p.t0, 'inaccuracy', `Long pause: ${(p.dur / 1000).toFixed(1)} s`, 'A bit too long. Around one second is the sweet spot.', 'pause', 'long');
      else if (p.kind === 'power') {
        if (v.firstSpeechMs < 0 || p.t0 - v.firstSpeechMs < 1500) return; // too early to mean anything
        // Brilliant only after a real stretch of speech (not the start of the round).
        const lead = v.buckets.filter((b) => b.t >= p.t0 - 2500 && b.t < p.t0);
        const talked = v.firstSpeechMs >= 0 && p.t0 - v.firstSpeechMs >= 2500 && lead.length >= 6
          && lead.reduce((s, b) => s + b.speak, 0) / lead.length > 0.55;
        if (talked && brill < 3) { brill++; add(p.t0, 'brilliant', 'Power pause', 'A confident pause right after a strong line. That\'s how you make words land.'); }
        else add(p.t0, 'great', 'Good pause', 'A clean, deliberate pause.');
      }
    });
    // monotone
    v.monotone.forEach((m) => add(m.t0, 'mistake', `Flat voice for ${Math.round((m.t1 - m.t0) / 1000)} s`, 'Your pitch hardly moved. Lift it for questions and excitement, drop it to sound sure.', 'flight', 'flat'));
    // opening and finish
    if (v.firstSpeechMs >= 0) {
      if (v.firstSpeechMs <= 1800 && !f.some((x) => x.t0 < v.firstSpeechMs + 5000)) add(v.firstSpeechMs, 'great', 'Strong opening', 'You started quickly and cleanly. First impressions count.');
      else if (v.firstSpeechMs > 4000) add(0, 'inaccuracy', 'Slow start', `You took ${(v.firstSpeechMs / 1000).toFixed(1)} s to begin. Have an opening line ready.`, 'hotseat', 'slow');
    }
    // clean stretches
    let cleanGiven = 0;
    for (let t = 0; t + 15000 <= dur && cleanGiven < 2; t += 5000) {
      const win = v.buckets.filter((b) => b.t >= t && b.t < t + 15000);
      const sp = win.length ? win.reduce((s, b) => s + b.speak, 0) / win.length : 0;
      if (sp > 0.6 && !f.some((x) => x.t0 >= t && x.t0 < t + 15000) && !v.pauses.some((p) => p.kind === 'dead' && p.t0 >= t && p.t0 < t + 15000)) {
        add(t, 'great', '15 smooth seconds', 'Flowing speech with no fillers. That\'s the zone.');
        cleanGiven++;
        t += 10000;
      }
    }
    (res.moments || []).forEach((m) => M.push(m));
    M.sort((a, b) => a.t - b.t);
    // accuracy
    const pen = { inaccuracy: 3, mistake: 7, blunder: 14 };
    const bon = { brilliant: 2, great: 1 };
    let acc = 100;
    const scale = clamp(60000 / dur, 0.6, 1.6);
    // Good moments win back up to half of what the mistakes cost (never above 100).
    let lost = 0, won = 0;
    M.forEach((m) => { lost += (pen[m.cls] || 0) * scale; won += bon[m.cls] || 0; });
    acc -= lost - Math.min(won, lost / 2);
    if (v.speakMs < dur * 0.35) acc -= 15;
    acc = clamp(Math.round(acc), 5, 100);
    const tally = {};
    Object.keys(CLS).forEach((k) => { tally[k] = M.filter((m) => m.cls === k).length; });
    return { moments: M, accuracy: acc, tally, v, res, game: sess.id };
  }

  // The single most useful thing to work on next.
  const FIX = {
    fillers: { icon: 'mine', title: 'Fillers crept in', why: 'Each "um" makes you sound less sure of yourself.', tip: 'When you feel an "um" coming, close your mouth and take a silent breath instead. Silence sounds confident.', game: 'mines' },
    dead: { icon: 'pause', title: 'Long silences', why: 'A silence of 3+ seconds loses the room.', tip: 'Keep a bridge line ready, like "Here\'s why that matters…" or "Let me give you an example."', game: 'hotseat' },
    flat: { icon: 'plane', title: 'A flat voice', why: 'A steady pitch sounds bored, even when you aren\'t.', tip: 'Lift your voice on questions and exciting words. Drop it at the end of a strong point.', game: 'flight' },
    rushed: { icon: 'pause', title: 'Rushed pauses', why: 'Without pauses, your ideas blur together.', tip: 'Finish a thought, stop, breathe in, then start the next one.', game: 'pause' },
    slow: { icon: 'fire', title: 'A slow start', why: 'The first seconds decide whether people listen.', tip: 'Prepare your first sentence before you begin, and say it the moment you start.', game: 'hotseat' },
    long: { icon: 'pause', title: 'Pauses a bit too long', why: 'About one second is the sweet spot.', tip: 'Count "one" in your head during a pause, then carry on.', game: 'pause' },
    pace: { icon: 'car', title: 'Pace out of the zone', why: 'Too fast is hard to follow; too slow loses energy.', tip: 'Aim for a relaxed conversation speed, and slow right down for your key line.', game: 'racer' },
  };
  // Content problems come first: delivery tips don't help if the words don't make sense.
  FIX.random = { icon: 'mic', title: 'Words, not sentences', why: 'Random words can\'t score: your listeners need sentences that mean something.', tip: 'Pick one point and two reasons. Say each as a full sentence: "I think… because…".', game: 'hotseat' };
  FIX.offtopic = { icon: 'mic', title: 'You drifted off topic', why: 'If the topic changes, your audience loses the thread.', tip: 'Say the topic in your first sentence, and come back to it in your last one.', game: 'hotseat' };
  FIX.thin = { icon: 'mic', title: 'Add something to say', why: 'Clear speech with little in it is easy to forget.', tip: 'Give one example and one reason. A short story beats a list of facts.', game: 'hotseat' };
  FIX.offscript = { icon: 'pause', title: 'Read the words on screen', why: 'The reading games follow the script word by word.', tip: 'Read each line as written, then pause at the marks.', game: 'pause' };
  const FIX_BY_GAME = { mines: 'fillers', pause: 'rushed', flight: 'flat', hotseat: 'dead', racer: 'pace' };
  function topIssue(R) {
    const cost = {};
    R.moments.forEach((m) => {
      const w = m.cls === 'blunder' ? 3 : m.cls === 'mistake' ? 2 : m.cls === 'inaccuracy' ? 1 : 0;
      const k = m.kind || FIX_BY_GAME[m.fix];
      if (w && FIX[k]) cost[k] = (cost[k] || 0) + w;
    });
    const top = Object.entries(cost).sort((a, b) => b[1] - a[1])[0];
    return top ? FIX[top[0]] : null;
  }
  function bestMoment(R) {
    return R.moments.find((m) => m.cls === 'brilliant') || R.moments.find((m) => m.cls === 'great') || R.moments.find((m) => m.cls === 'good') || null;
  }

  // Three short steps instead of one long page: how it went, a replay, one fix.
  function showReview(sess, R) {
    const v = R.v;
    const cv = sess.content && sess.content.verdict;
    const fix = (cv && FIX[cv]) || topIssue(R);
    const best = bestMoment(R);
    const accC = R.accuracy >= 70 ? '#22C55E' : R.accuracy >= 50 ? '#F59E0B' : '#EF4444';
    const verdict = R.accuracy >= 85 ? 'Excellent delivery' : R.accuracy >= 70 ? 'A solid round' : R.accuracy >= 50 ? 'Good effort' : 'Keep going — every rep counts';
    const pauses = v.pauses.filter((p) => p.kind === 'power').length;
    const echoLine = best ? `Your best moment: ${best.title.toLowerCase()} at ${fmtT(best.t)}. Let's watch it.` : 'Speak a little longer next time and I can show you more.';
    const el = screen(`<div class="ga-rv">
      <div class="ga-rv-top"><button class="ga-icon" data-back aria-label="Back"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button>
        <b>Speech Review</b><span class="ga-rv-dots"><i class="on"></i><i></i><i></i></span></div>
      <div class="ga-rv-view"><div class="ga-rv-track">
        <section class="ga-rv-slide" style="${art('halo', 'rv', { w: 400, h: 300, grain: false })}">
          <div class="ga-rv-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" cx="60" cy="60" r="52" style="stroke:${accC}"/></svg><span><b id="accNum">0%</b><small>accuracy</small></span></div>
          <h2>${esc(verdict)}</h2>
          <div class="ga-rv-chips"><span><b>${v.wpm || '—'}</b><small>words / min</small></span><span><b>${v.fillers.length}</b><small>fillers</small></span><span><b>${pauses}</b><small>power pauses</small></span></div>
          ${sess.content && A.Judge.EFFECT[sess.content.verdict] ? `<div class="ga-content" style="--c:${A.Judge.EFFECT[sess.content.verdict].color};margin:10px 0 0"><span class="dot"></span><span><b>Content: ${esc(A.Judge.EFFECT[sess.content.verdict].label)}</b><small>${esc(sess.content.note || '')}</small></span></div>` : ''}
          <div class="ga-rv-echo">${echo(R.accuracy >= 70 ? 'happy' : '')}<p>${esc(echoLine)}</p></div>
        </section>
        <section class="ga-rv-slide" style="${art('waves', 'rv2', { w: 400, h: 300, grain: false })}">
          <h2>Replay</h2>
          <p class="ga-note">Your round, second by second. Tap a dot to see what happened.</p>
          <canvas class="ga-rv-graph"></canvas>
          <div class="ga-rv-cap"><p class="ga-note">Watch the line…</p></div>
          <button class="ga-link" data-replay>↻ Watch again</button>
        </section>
        <section class="ga-rv-slide" style="${art('cutout', 'rv3', { w: 400, h: 300, grain: false })}">
          ${fix ? `<div class="ga-rv-fix"><span class="ic">${icon(fix.icon)}</span><small>YOUR ONE THING TO FIX</small><h2>${esc(fix.title)}</h2><p class="why">${esc(fix.why)}</p><div class="tip"><b>Try this</b><p>${esc(fix.tip)}</p></div></div>`
            : `<div class="ga-rv-fix good"><span class="ic">${icon('crown')}</span><small>NOTHING BIG TO FIX</small><h2>Clean round!</h2><p class="why">Try a harder level or a longer round next time.</p></div>`}
          ${R.moments.length ? `<button class="ga-more" data-more>See every moment (${R.moments.length})</button>
          <div class="ga-moments" hidden>${R.moments.map((m, i) => {
            const c = CLS[m.cls];
            return `<div class="ga-moment" style="--i:${i}"><i style="background:${c.color}">${c.sym}</i><div style="flex:1;min-width:0"><b>${esc(m.title)}</b><small>${esc(m.text)}</small></div><span class="t">${fmtT(m.t)}</span></div>`;
          }).join('')}</div>` : ''}
        </section>
      </div></div>
      <div class="ga-rv-actions"><button class="ga-btn" data-nextslide>Next</button><button class="ga-link" data-done hidden>Done</button></div>
    </div>`);
    const track = $('.ga-rv-track', el);
    const dots = $$('.ga-rv-dots i', el);
    const btn = $('[data-nextslide]', el);
    const done = $('[data-done]', el);
    const slides = $$('.ga-rv-slide', el);
    let idx = 0;
    const rp = replay($('.ga-rv-graph', el), $('.ga-rv-cap', el), R);
    function go(i) {
      idx = clamp(i, 0, 2);
      track.style.transform = `translateX(${-idx * 100}%)`;
      dots.forEach((d, k) => d.classList.toggle('on', k === idx));
      slides.forEach((sl, k) => { sl.scrollTop = 0; sl.classList.toggle('on', k === idx); });
      if (idx === 1) rp.start(); else rp.stop();
      btn.innerHTML = idx < 2 ? 'Next' : fix ? `${icon('mic')}Practise this · ${fix.game === 'hotseat' ? '1–2 min' : '1 min'}` : 'Done';
      done.hidden = idx < 2 || !fix;
      A.haptic('tick');
    }
    btn.addEventListener('click', () => {
      if (idx < 2) { go(idx + 1); return; }
      if (fix) {
        sess.onClosed = () => setTimeout(() => runGame(fix.game, { mode: 'drill', diff: 1, drill: true, duration: 60 }), 150);
        sess.close();
      } else showResultsAgain(sess);
    });
    done.addEventListener('click', () => showResultsAgain(sess));
    $('[data-back]', el).addEventListener('click', () => (idx > 0 ? go(idx - 1) : showResultsAgain(sess)));
    $('[data-replay]', el).addEventListener('click', () => rp.start());
    const more = $('[data-more]', el);
    if (more) more.addEventListener('click', () => { const list = $('.ga-moments', el); list.hidden = !list.hidden; more.textContent = list.hidden ? `See every moment (${R.moments.length})` : 'Hide moments'; });
    // Swipe between steps.
    let sx = 0, sy = 0;
    track.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    track.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) go(idx + (dx < 0 ? 1 : -1));
    }, { passive: true });
    // Accuracy ring fills up.
    const fg = $('.ga-rv-ring .fg', el);
    const C = 2 * Math.PI * 52;
    fg.style.strokeDasharray = `${C}`;
    fg.style.strokeDashoffset = `${C}`;
    const t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - t0) / 1000);
      const val = R.accuracy * A.ease.out(k);
      fg.style.strokeDashoffset = `${C * (1 - val / 100)}`;
      $('#accNum', el).textContent = Math.round(val) + '%';
      if (k < 1) requestAnimationFrame(step); else if (R.accuracy >= 85) A.sfx.perfect();
    })(t0);
    go(0);
  }

  /** The replay timeline: a playhead sweeps the round and moments pop up as it passes. */
  function replay(cv, cap, R) {
    const v = R.v;
    const dur = Math.max(1000, v.durMs);
    const pts = v.buckets.map((b) => ({ t: b.t, q: 0.45 + 0.3 * b.speak }));
    const push = { brilliant: 0.35, great: 0.18, inaccuracy: -0.18, mistake: -0.3, blunder: -0.45 };
    R.moments.forEach((m) => pts.forEach((p) => { const d = Math.abs(p.t - m.t); if (d < 2500) p.q += (push[m.cls] || 0) * (1 - d / 2500); }));
    for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i].q = (pts[i - 1].q + pts[i].q * 2 + pts[i + 1].q) / 4;
    const SWEEP = 4200;
    let raf = 0, t0 = 0, sel = null, passed = new Set(), w = 0, h = 0, g = null;
    const best = bestMoment(R);
    const qAt = (t) => { const p = pts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), pts[0] || { t: 0, q: 0.5 }); return p.q; };
    function size() {
      w = cv.clientWidth || 320; h = cv.clientHeight || 170;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = w * dpr; cv.height = h * dpr;
      g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const X = (t) => 10 + (t / dur) * (w - 20);
    const Y = (q) => h - 18 - clamp(q, 0, 1) * (h - 36);
    function show(m) {
      sel = m;
      if (!m) { cap.innerHTML = '<p class="ga-note">Nothing stood out. Speak a little longer for a full replay.</p>'; return; }
      const c = CLS[m.cls];
      cap.innerHTML = `<i style="background:${c.color}">${c.sym}</i><div><b>${esc(m.title)} <span>${fmtT(m.t)}</span></b><small>${esc(m.text)}</small></div>`;
      cap.classList.remove('pop'); void cap.offsetWidth; cap.classList.add('pop');
    }
    function draw(tNow, playing) {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(10, Y(0.5)); g.lineTo(w - 10, Y(0.5)); g.stroke();
      // Time labels.
      g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '700 10px DM Sans, sans-serif';
      g.textAlign = 'left'; g.fillText('0:00', 10, h - 3);
      g.textAlign = 'right'; g.fillText(fmtT(dur), w - 10, h - 3);
      if (pts.length > 1) {
        // Whole line faint; the part already played bright.
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.q)) : g.moveTo(X(p.t), Y(p.q))));
        g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.stroke();
        const played = pts.filter((p) => p.t <= tNow);
        if (played.length > 1) {
          g.beginPath(); g.moveTo(X(played[0].t), h - 18);
          played.forEach((p) => g.lineTo(X(p.t), Y(p.q)));
          g.lineTo(X(played[played.length - 1].t), h - 18); g.closePath();
          g.fillStyle = 'rgba(255,255,255,.1)'; g.fill();
          g.beginPath(); played.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.q)) : g.moveTo(X(p.t), Y(p.q))));
          g.strokeStyle = '#F6F1EA'; g.lineWidth = 2.4; g.stroke();
        }
      }
      R.moments.forEach((m) => {
        if (m.t > tNow) return;
        const c = CLS[m.cls];
        const x = X(m.t), y = Y(qAt(m.t));
        if (m === sel) { g.strokeStyle = c.color; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = c.color; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#0D0B14'; g.lineWidth = 2; g.stroke();
      });
      if (playing) {
        const x = X(tNow);
        g.strokeStyle = 'rgba(253,230,138,.9)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, 6); g.lineTo(x, h - 18); g.stroke();
        g.fillStyle = '#FDE68A'; g.beginPath(); g.arc(x, 6, 4, 0, Math.PI * 2); g.fill();
      }
    }
    function frame(now) {
      const k = Math.min(1, (now - t0) / SWEEP);
      const tNow = dur * k;
      R.moments.forEach((m) => {
        if (m.t <= tNow && !passed.has(m)) { passed.add(m); show(m); A.sfx.tick(); if (m.cls === 'brilliant') A.haptic('success'); }
      });
      draw(tNow, k < 1);
      if (k < 1) raf = requestAnimationFrame(frame);
      else { show(best || R.moments[R.moments.length - 1] || null); draw(dur, false); }
    }
    cv.addEventListener('click', (e) => {
      if (!R.moments.length) return;
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left;
      const m = R.moments.reduce((a, b) => (Math.abs(X(b.t) - x) < Math.abs(X(a.t) - x) ? b : a));
      if (Math.abs(X(m.t) - x) < 30) { cancelAnimationFrame(raf); passed = new Set(R.moments); show(m); draw(dur, false); A.haptic('tick'); }
    });
    return {
      start() { cancelAnimationFrame(raf); size(); passed = new Set(); sel = null; t0 = performance.now(); raf = requestAnimationFrame(frame); },
      stop() { cancelAnimationFrame(raf); },
    };
  }

  function showResultsAgain(sess) {
    // Re-show a compact summary with the same buttons (results are not recomputed).
    const el = screen(`<div class="ga-results" style="--g1:${A.GAMES[sess.id].grad[0]}"><div class="ga-center">${echo('happy')}<h2>Ready for more?</h2><p>Use what you learned in your next round.</p></div>
      <div class="actions"><button class="ga-btn" data-again>Play again</button><button class="ga-btn ghost" data-next>Done</button></div></div>`, 'scroll');
    $('.ga-echo', el).style.cssText = 'width:120px;height:140px';
    $('[data-again]', el).addEventListener('click', () => { const id = sess.id, opts = sess.opts; sess.onClosed = () => setTimeout(() => runGame(id, opts), 120); sess.close(); });
    $('[data-next]', el).addEventListener('click', () => { if (sess.opts.workout) sess.opts.workout.next(sess); else sess.close(); });
  }
  const fmtT = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

  /* ───────────────────────── Daily Workout ───────────────────────── */
  const SKILL_GAME = { presence: 'audience', variety: 'flight', pauses: 'pause', fluency: 'mines', pace: 'racer', impromptu: 'hotseat', vocabulary: 'forge' };
  function startWorkout() {
    const weakest = Object.entries(S.skills).sort((a, b) => a[1] - b[1]).map(([k]) => k);
    const r = A.rng(A.dayNum() * 31 + S.stats.workouts);
    const pool = A.shuffle(weakest.slice(0, 5), r);
    const games = [];
    for (const k of pool) { const g = SKILL_GAME[k]; if (g && !games.includes(g)) games.push(g); if (games.length === 3) break; }
    const plan = { index: 0, total: games.length, games, xp: 0 };
    plan.next = (sess) => {
      plan.index++;
      if (plan.index >= plan.total) {
        S.stats.workouts++;
        S.lastWorkout = A.dayNum();
        save(true);
        sess.onClosed = () => setTimeout(workoutDone, 150);
        sess.close();
        return;
      }
      sess.onClosed = () => setTimeout(() => runGame(plan.games[plan.index], { mode: 'workout', diff: 1, workout: plan, duration: A.ROUND.workout }), 120);
      sess.close();
    };
    runGame(games[0], { mode: 'workout', diff: 1, workout: plan, duration: A.ROUND.workout });
  }
  async function workoutDone() {
    A.confetti(1); A.sfx.cheer(); A.haptic('celebrate');
    await modal(`${echo('cheer')}<h2>Workout complete!</h2><p class="ga-note">${S.streak.count}-day streak · ${S.stats.workouts} workouts done</p><button class="ga-btn" data-v="ok" style="margin-top:14px">Awesome</button>`, { rays: true });
    renderAll();
  }

  /* ───────────────────────── Daily Mic Drop ───────────────────────── */
  function startMicDrop() {
    const done = S.micdrop[A.dayKey()];
    if (done) { shareMicDrop(done); return; }
    const topic = A.MICDROP[A.dayNum() % A.MICDROP.length];
    runGame('hotseat', { mode: 'micdrop', diff: 2, topic, duration: 60 });
  }
  A.shareMicDrop = shareMicDrop;
  async function shareMicDrop(md) {
    const text = `Unscripted Arena · Mic Drop #${md.n}\n${md.grid}\nScore ${md.score}`;
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1080;
    const g = c.getContext('2d');
    g.fillStyle = '#141110'; g.fillRect(0, 0, 1080, 1080);
    // A framed abstract print for each day's prompt (orange, black, cream).
    if (window.UXArt) {
      const kinds = window.UXArt.kinds;
      if (window.UXArt.ensure) await window.UXArt.ensure([[kinds[md.n % kinds.length], 'md' + md.n, 300, 300], ['waves', 'mdw' + md.n, 1080, 220]]);
      g.save(); g.beginPath(); g.roundRect(700, 70, 300, 300, 30); g.clip();
      window.UXArt.paint(g, kinds[md.n % kinds.length], 'md' + md.n, 700, 70, 300, 300, { tone: md.n % 2 ? 'ember' : 'paper' });
      g.restore();
      window.UXArt.paint(g, 'waves', 'mdw' + md.n, 0, 860, 1080, 220, { tone: 'clear', quiet: true, grain: false, alpha: 0.3 });
    }
    g.fillStyle = '#FFB074'; g.font = '900 46px DM Sans, sans-serif'; g.fillText('UNSCRIPTED ARENA', 90, 150);
    g.fillStyle = '#fff'; g.font = '900 104px DM Sans, sans-serif'; g.fillText(`Mic Drop #${md.n}`, 90, 320);
    g.font = '140px sans-serif'; g.fillText(md.grid, 90, 560);
    g.fillStyle = '#F6F1EA'; g.font = '800 64px DM Sans, sans-serif'; g.fillText(`Score ${md.score}`, 90, 720);
    g.fillStyle = 'rgba(246,241,234,.6)'; g.font = '700 40px DM Sans, sans-serif'; g.fillText('One prompt. Everyone. Today only.', 90, 800);
    g.fillText('Play it in the Unscripted app', 90, 980);
    A.send('shareImage', { data: c.toDataURL('image/png'), text });
  }

  /* ───────────────────────── sign up (email + one-time code) ───────────────────────── */
  async function callFn(name, data) {
    const res = await fetch(FN + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) { const e = new Error((j.error && j.error.message) || 'Server error'); e.code = j.error && j.error.status; throw e; }
    return j.result;
  }
  function signup() {
    const s = sheet(`<div id="su"></div>`);
    const box = $('#su', s.el);
    let email = '';
    const stepEmail = () => {
      box.innerHTML = `${echo('happy')}<h2>Save your progress</h2><p class="ga-note">Join weekly leagues and never lose your streak. We'll email you a 6-digit code — no password.</p>
        <input class="ga-input" id="suName" maxlength="30" placeholder="Your full name" value="${esc(S.profile.name)}" autocomplete="name" />
        <small class="ga-note ga-name-note">Use your correct full name. It matters if you're interested in club inductions.</small>
        <input class="ga-input" id="suEmail" type="email" inputmode="email" placeholder="Email address" autocomplete="email" />
        <div class="ga-err" id="suErr"></div><button class="ga-btn" id="suGo">Send my code</button>`;
      $('.ga-echo', box).style.cssText = 'width:70px;height:82px;margin:0 auto';
      $('#suGo', box).addEventListener('click', async () => {
        const name = $('#suName', box).value.trim();
        email = $('#suEmail', box).value.trim().toLowerCase();
        const err = $('#suErr', box);
        if (name.length < 2) { err.textContent = 'Please enter your name.'; return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'That email doesn\'t look right.'; return; }
        S.profile.name = name; save();
        const btn = $('#suGo', box); btn.disabled = true; btn.textContent = 'Sending…';
        try { await callFn('arenaStart', { email }); stepCode(); }
        catch (e) { err.textContent = navigator.onLine ? (e.message || 'Couldn\'t send the code.') : 'You\'re offline. Connect to sign up.'; btn.disabled = false; btn.textContent = 'Send my code'; }
      });
    };
    const stepCode = () => {
      box.innerHTML = `<h2>Check your email</h2><p class="ga-note">Enter the 6-digit code we sent to <b style="color:var(--text)">${esc(email)}</b>. It may take a minute (check spam too).</p>
        <div class="ga-otp">${'<input inputmode="numeric" maxlength="1" />'.repeat(6)}</div><div class="ga-err" id="suErr"></div>
        <button class="ga-btn" id="suVerify">Verify</button><button class="ga-link" id="suBack" style="width:100%">Use a different email</button>`;
      const ins = $$('.ga-otp input', box);
      ins[0].focus();
      ins.forEach((inp, i) => {
        inp.addEventListener('input', () => {
          const d = inp.value.replace(/\D/g, '');
          if (d.length > 1) { d.split('').slice(0, 6).forEach((ch, k) => { if (ins[k]) ins[k].value = ch; }); ins[Math.min(5, d.length - 1)].focus(); }
          else { inp.value = d; if (d && ins[i + 1]) ins[i + 1].focus(); }
          if (ins.every((x) => x.value)) $('#suVerify', box).click();
        });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && ins[i - 1]) ins[i - 1].focus(); });
      });
      $('#suBack', box).addEventListener('click', stepEmail);
      $('#suVerify', box).addEventListener('click', async () => {
        const code = ins.map((x) => x.value).join('');
        const err = $('#suErr', box);
        if (code.length !== 6) { err.textContent = 'Enter all 6 digits.'; return; }
        const btn = $('#suVerify', box); btn.disabled = true; btn.textContent = 'Checking…';
        try {
          const r = await callFn('arenaVerify', { email, code, name: S.profile.name, avatar: S.profile.avatar, guest: { xp: S.xp, streak: S.streak.count, rounds: S.stats.rounds } });
          S.account = { token: r.token, pid: r.player.id, email, club: !!r.player.club, pub: r.player.pub || '' };
          S.settings.hideProfile = !!r.player.hidden;
          if (r.player.xp > S.xp) S.xp = r.player.xp;
          if (r.player.name) S.profile.name = r.player.name;
          save(true);
          s.close();
          A.confetti(1); A.sfx.levelUp(); A.haptic('celebrate');
          toast(r.player.club ? 'Welcome, club member! ⭐' : 'You\'re in! Progress saved.');
          syncNow();
          renderAll();
        } catch (e) {
          err.textContent = e.message || 'That code didn\'t work.';
          btn.disabled = false; btn.textContent = 'Verify';
          A.haptic('heavy');
        }
      });
    };
    stepEmail();
  }

  /* ───────────────────────── sync (small, batched, only when online) ───────────────────────── */
  let syncTimer = 0;
  let syncing = false;
  function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 2500); }
  /** The safe stats other members can see on your profile (never your email or rounds). */
  function publicCard() {
    const RANK = { c: 0, r: 1, e: 2, l: 3 };
    const rare = Object.keys(S.cards).map((wd) => A.WORDS.find((x) => x.word === wd)).filter(Boolean)
      .sort((a, b) => RANK[b.rarity] - RANK[a.rarity] || (S.cards[b.word] || 0) - (S.cards[a.word] || 0)).slice(0, 8).map((x) => x.word);
    const plays = {};
    S.history.forEach((h) => { plays[h.game] = (plays[h.game] || 0) + 1; });
    const fav = Object.entries(plays).sort((a, b) => b[1] - a[1])[0];
    const best = {};
    Object.entries(S.best).forEach(([g, b]) => { if (A.GAMES[g] && b && b.score) best[g] = Math.round(b.score); });
    return {
      streak: S.streak.count, bestStreak: Math.max(S.streak.best || 0, S.streak.count), rounds: S.stats.rounds,
      mins: Math.round(S.stats.speakSec / 60), words: Object.keys(S.cards).length, badges: Object.keys(S.badges), rare,
      fav: fav ? fav[0] : '', skills: Object.fromEntries(Object.entries(S.skills).map(([k, v]) => [k, Math.round(v)])), best,
    };
  }

  async function syncNow() {
    if (!S.account || syncing || !navigator.onLine) return;
    syncing = true;
    const batch = S.queue.slice(0, 50);
    try {
      // The phone's contest key goes with the first sync for this account (signed rounds need it).
      if (A.Trust.supported() && !A.Trust.info) await A.Trust.key();
      const tk = A.Trust.info && A.Trust.info.ok ? A.Trust.info : null;
      const needReg = tk && S.trustReg[S.account.pid] !== tk.kid;
      useTick();
      const r = await callFn('arenaSync', {
        token: S.account.token, rounds: batch,
        profile: { name: S.profile.name, avatar: S.profile.avatar },
        state: { xp: S.xp, level: A.levelFromXp(S.xp).level, streak: S.streak.count },
        card: publicCard(),
        trust: needReg ? { kid: tk.kid, chain: tk.chain, chal: tk.chal, dev: tk.dev, model: tk.model, sdk: tk.sdk } : undefined,
        use: Object.fromEntries(Object.entries(S.use).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 30)),
      });
      const ids = new Set(batch.map((b) => b.rid));
      S.queue = S.queue.filter((q) => !ids.has(q.rid));
      if (r.player) {
        if (r.player.id) S.account.pid = r.player.id;
        S.account.club = !!r.player.club;
        if (r.player.pub) S.account.pub = r.player.pub;
        if (r.player.hidden != null) S.settings.hideProfile = !!r.player.hidden;
        if (r.player.xp > S.xp) S.xp = r.player.xp;
      }
      if (r.league) { const prev = S.league; S.league = r.league; leagueMood(prev, r.league); }
      if (r.boards) S.boards = r.boards;
      S.prize = null;
      if (r.contest) {
        const changed = JSON.stringify((S.contest || {}).cfg || null) !== JSON.stringify(r.contest.cfg || null);
        S.contest = r.contest;
        if (changed && !inGame()) renderHome();
      }
      if (r.trust && r.trust.kid) {
        S.trustReg[S.account.pid] = r.trust.kid;
        S.trustStatus = { ok: !!r.trust.ok, trusted: !!r.trust.trusted, why: r.trust.why || '', at: Date.now() };
        // a key the server couldn't read: make a fresh one and try again
        if (!r.trust.ok && ['parse', 'chain', 'kid', 'challenge'].includes(r.trust.why)) { A.Trust.reset(); delete S.trustReg[S.account.pid]; }
      }
      if (r.qual) {
        Object.assign(S.qual, r.qual);
        const ks = Object.keys(S.qual);
        if (ks.length > 150) for (const k of ks.slice(0, ks.length - 150)) delete S.qual[k];
      }
      S.lastSync = Date.now();
      save(true);
      openPages.forEach((p) => p.render());
      renderTop();
      if (S.queue.length) scheduleSync();
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') { S.account = null; save(true); toast('Please sign in again to keep syncing.'); }
    } finally { syncing = false; }
  }
  window.addEventListener('online', () => scheduleSync());

  /* ───────────────────────── contest (always on) ───────────────────────── */
  const CONTEST_DEFAULT = { title: 'Trial contest going on', body: '', on: true };
  const contestCfg = () => (S.contest && S.contest.cfg) || CONTEST_DEFAULT;
  const fmtPts = (v) => (Math.round((v || 0) * 10) / 10).toLocaleString('en-IN');
  function contestBanner() {
    if (!A.inApp) return '';
    const c = contestCfg();
    if (c.on === false) return '';
    return `<button class="ga-card ga-contest ga-in" data-act="contesthow"><span class="ic">${icon('crown', '#FBBF24')}</span><span><b>${esc(c.title || 'Contest')}</b>${c.body ? `<small>${esc(c.body)}</small>` : ''}<small class="more">How it works ›</small></span></button>`;
  }
  function contestSection() {
    if (!A.inApp || contestCfg().on === false) return '';
    const c = S.contest || {};
    const me = c.me;
    const top = c.top || [];
    const mine = !S.account ? `<button class="ga-btn sm ga-in" data-act="signup" style="margin-bottom:12px">Sign up to take part</button>`
      : `<div class="ga-card ga-cme ga-in">${me && me.dq ? '<span><b>You\'re not on the contest list</b><small>Your rounds still earn XP and levels. Talk to the club if you think this is a mistake.</small></span>'
        : me && me.hidden ? '<span><b>You\'re off the public list</b><small>The club keeps its own members off the contest list, so others get a chance.</small></span>'
        : me && me.rank ? `<span class="rk">#${me.rank}</span><span><b>${fmtPts(me.pts)} points</b><small>${me.games}/7 games · ${me.q} round${me.q === 1 ? '' : 's'} counted · ${c.total || 0} in the contest</small></span>`
        : `<span><b>No contest points yet</b><small>${me && me.q ? 'Your points appear within a few minutes.' : 'Play a round with the camera and speech checker on.'}</small></span>`}</div>`;
    return `<div class="ga-h">Contest</div>${contestBanner()}${mine}
      ${top.length ? `<div class="ga-rows">${top.map((r, i) => `<div class="ga-row ${r.me ? 'me' : ''} ${r.pub ? 'tap' : ''}" style="--i:${i}" ${r.pub ? `data-pub="${esc(r.pub)}"` : ''}><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name || 'Speaker')}${r.club ? ' ⭐' : ''}<small>${r.games}/7 games</small></span><span class="xp">${fmtPts(r.pts)}</span></div>`).join('')}</div>` : ''}`;
  }
  function contestSheet() {
    const c = contestCfg();
    const s = sheet(`<div style="text-align:center">${icon('crown', '#FBBF24', 'ga-prize-crown')}</div>
      <h2 style="text-align:center">${esc(c.title || 'The contest')}</h2>
      ${c.body ? `<p class="ga-note" style="text-align:center">${esc(c.body)}</p>` : ''}
      <div class="ga-rules">
        <div><b>🎯 Every round counts</b><small>From the day you install the app, wherever and whenever you play. You need to be signed up.</small></div>
        <div><b>🎙️ Checked on your phone</b><small>The speech checker listens to your words and the front camera checks your lips move with your voice. Nothing is recorded or uploaded.</small></div>
        <div><b>📈 Skill, not hours</b><small>Your points come from your best checked round in each of the 7 games, compared with everyone's, plus how well you play on average. Playing more doesn't add points; playing better does.</small></div>
        <div><b>📍 Be on campus</b><small>You need to be on the NIT Trichy campus to win a prize.</small></div>
        <div><b>📞 A quick live check</b><small>Before prizes are given, winners play one round on a video call with the club.</small></div>
        <div><b>🪪 Use your real name</b><small>If you're interested in club inductions, use your correct full name here. The club will use it.</small></div>
        <div><b>🛡️ Fair play</b><small>Changed apps, emulators, rooted phones and recordings don't count. The club's decision is final.</small></div>
      </div>
      <button class="ga-btn" data-ok>Got it</button>`);
    $('[data-ok]', s.el).addEventListener('click', () => s.close());
  }
  /** One gentle notice, never repeated. */
  function noticeOnce(key, text) {
    if (S.noticed[key]) return;
    S.noticed[key] = Date.now();
    save();
    setTimeout(() => toast(text, 6500), 300);
  }
  /** What the phone checked before sending (the server has the final say). */
  function contestPrecheck(r) {
    if (!A.inApp) return { ok: false, why: '' };
    if (!A.Trust.supported()) return { ok: false, why: 'Update the app: this version can\'t sign rounds for the contest.' };
    if (!S.account) return { ok: false, why: 'Sign up so your rounds can count.' };
    if (r.asr !== 1) return { ok: false, why: 'The speech checker wasn\'t on.' };
    if (r.game === 'forge') return r.fv >= 1 ? { ok: true } : { ok: false, why: 'Say each sentence out loud so the speech checker can check it.' };
    if (r.cam !== 1) return { ok: false, why: S.settings.contestCam === false ? 'The camera check is off (turn it on in You → Settings).' : 'The camera wasn\'t on.' };
    if (r.fc >= 0 && r.fc < 0.5) return { ok: false, why: 'Your face wasn\'t in view of the camera.' };
    if (r.lv === 'fail') return { ok: false, why: 'Your lips didn\'t move with your voice.' };
    if (r.cv === 'random' || r.cv === 'offscript') return { ok: false, why: 'Random words or off-script reading.' };
    if ((r.speakSec || 0) < 8) return { ok: false, why: 'Too little speaking.' };
    return { ok: true };
  }
  function contestLine(f) {
    if (!f || !A.inApp || contestCfg().on === false) return '';
    if (!f.ok) return f.why ? `<div class="ga-content ga-prizeline" style="--c:#FB923C"><span class="dot"></span><span><b>Doesn't count for the contest</b><small>${esc(f.why)}</small></span></div>` : '';
    return `<div class="ga-content ga-prizeline" style="--c:#FBBF24"><span class="dot"></span><span><b>🏆 Counts for the contest</b><small>Checked on your phone. The club's server confirms it when you're online.</small></span></div>`;
  }
  const QUAL_SHORT = { unsigned: 'old app', acct: 'other account', camera: 'camera off', face: 'face not seen', lips: 'lips', nopack: 'no speech checker', voice: 'little speaking', words: 'few words', content: 'random words', unlocked: 'phone unlocked', rooted: 'rooted phone', emulator: 'emulator', clock: 'clock changed', forge: 'not spoken' };
  function qualTag(h) {
    const q = S.qual[h.rid];
    if (!q) return '';
    return q.q ? ' · <span style="color:#FBBF24">🏆 counted</span>' : ` · <span style="color:var(--low)">not counted${q.why && q.why[0] && QUAL_SHORT[q.why[0]] ? ' (' + QUAL_SHORT[q.why[0]] + ')' : ''}</span>`;
  }
  function trustText() {
    if (!A.Trust.supported()) return 'Update the app to take part in the contest.';
    if (!S.account) return 'Sign up so your rounds can count.';
    const t = S.trustStatus;
    if (!t) return 'Getting ready (finishes when you\'re online).';
    if (t.ok && t.trusted) return 'Ready ✓ Your rounds are signed by this phone\'s secure chip.';
    const map = {
      unlocked: 'This phone\'s bootloader is unlocked or its software was changed, so rounds won\'t count.',
      software: 'This phone has no secure chip for the contest, so rounds won\'t count.',
      signature: 'This isn\'t the official app. Install it from the club\'s link.',
      revoked: 'Google has blocked this phone\'s key, so rounds won\'t count.',
      root: 'This phone\'s key isn\'t certified by Google, so rounds won\'t count.',
    };
    return map[t.why] || 'This phone couldn\'t be checked yet. It tries again on the next sync.';
  }
  /** The speech checker is required: a full-screen step before playing. */
  let gateEl = null;
  function packGate() {
    if (gateEl || !A.inApp) return;
    gateEl = document.createElement('div');
    gateEl.className = 'ga-gate';
    gateEl.innerHTML = `<div class="ga-gate-in">${echo('happy')}
      <h2>One quick download</h2>
      <p class="ga-note">The Arena needs Echo's <b style="color:var(--text)">speech checker</b> (about 36 MB, once). It checks what you say, on your phone, and the contest depends on it. Nothing you say is recorded or uploaded.</p>
      <div class="ga-pack"><div class="bar"><i style="width:0%"></i></div><small data-p>Not downloaded yet</small></div>
      <button class="ga-btn" data-get>Download the speech checker</button>
      <button class="ga-link" data-leave>Leave the Arena</button></div>`;
    document.body.appendChild(gateEl);
    $('.ga-echo', gateEl).style.cssText = 'width:110px;height:128px;margin:0 auto';
    const bar = $('.ga-pack i', gateEl), label = $('[data-p]', gateEl), get = $('[data-get]', gateEl);
    const mb = (b) => (b / 1048576).toFixed(0);
    const go = () => {
      get.disabled = true; get.textContent = 'Downloading…';
      A.haptic('click');
      A.Asr.download((m) => {
        if (m.state === 'downloading') { bar.style.width = Math.min(99, m.got / Math.max(1, m.total) * 100).toFixed(1) + '%'; label.textContent = `${mb(m.got)} / ${mb(m.total)} MB`; }
        else if (m.state === 'unpacking') { bar.style.width = '99%'; label.textContent = 'Unpacking…'; }
        else if (m.state === 'ready') {
          bar.style.width = '100%'; label.textContent = 'Installed ✓';
          A.sfx.levelUp(); A.haptic('success');
          setTimeout(() => { if (gateEl) { gateEl.remove(); gateEl = null; } toast('Speech checker ready. Have fun!'); renderAll(); }, 700);
        } else if (m.state === 'error') {
          label.textContent = m.error === 'space' ? 'Not enough free space on the phone. Free up about 100 MB and try again.' : 'Couldn\'t download it. Check the internet and try again.';
          get.disabled = false; get.textContent = 'Try again';
        }
      });
    };
    get.addEventListener('click', go);
    if (A.Asr.state === 'downloading') go();
    $('[data-leave]', gateEl).addEventListener('click', () => { if (history.length > 1) history.back(); else location.replace('/'); });
  }
  function feedbackSheet() {
    let rating = 0;
    const s = sheet(`<h2 style="text-align:center">Tell the club what you think</h2><p class="ga-note" style="text-align:center">The club reads every message.</p>
      <div class="ga-rate">${['😞', '😕', '🙂', '😀', '🤩'].map((e, i) => `<button type="button" data-r="${i + 1}" aria-label="${i + 1} of 5">${e}</button>`).join('')}</div>
      <textarea class="ga-input ga-fb" maxlength="2000" placeholder="What do you like? What should we change?"></textarea>
      <button class="ga-btn" data-send>Send</button>`);
    s.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      rating = +b.dataset.r;
      s.el.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', +x.dataset.r <= rating));
      A.haptic('click');
    });
    const send = $('[data-send]', s.el);
    send.addEventListener('click', async () => {
      const text = $('.ga-fb', s.el).value.trim();
      if (!text && !rating) { toast('Pick a face or write a few words.'); return; }
      send.disabled = true; send.textContent = 'Sending…';
      try {
        await callFn('arenaFeedback', { token: S.account ? S.account.token : '', text, rating, ctx: 'you', ver: A.device.version || '' });
        toast('Thanks! Sent to the club.'); s.close();
      } catch (_) { toast('Couldn\'t send it. Check your connection.'); send.disabled = false; send.textContent = 'Send'; }
    });
  }
  function renameSheet() {
    const s = sheet(`<h2>Your name</h2><p class="ga-note">Use your correct full name. It matters if you're interested in club inductions.</p>
      <input class="ga-input" id="rnName" maxlength="30" placeholder="Your full name" value="${esc(S.profile.name)}" autocomplete="name" />
      <button class="ga-btn" data-save style="margin-top:12px">Save</button>`);
    $('[data-save]', s.el).addEventListener('click', () => {
      const name = $('#rnName', s.el).value.trim();
      if (name.length < 2) { toast('Type your name.'); return; }
      S.profile.name = name; save(); s.close(); renderAll(); scheduleSync(); toast('Saved.');
    });
  }
  /* Time spent in the Arena per day (club admins see it next to your rounds). */
  let useAt = 0;
  function useTick() {
    const now = Date.now();
    if (useAt && document.visibilityState === 'visible') {
      const d = A.dayKey();
      const u = S.use[d] || (S.use[d] = [0, 0]);
      u[0] += Math.min(90, Math.max(0, Math.round((now - useAt) / 1000)));
    }
    useAt = document.visibilityState === 'visible' ? now : 0;
  }
  function useStart() {
    const d = A.dayKey();
    (S.use[d] = S.use[d] || [0, 0])[1]++;
    const days = Object.keys(S.use).sort();
    for (const k of days.slice(0, Math.max(0, days.length - 40))) delete S.use[k];
    useAt = Date.now();
    setInterval(() => { useTick(); save(); }, 30000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - (S.useHid || 0) > 30 * 60e3) { const k = A.dayKey(); (S.use[k] = S.use[k] || [0, 0])[1]++; }
        useAt = Date.now();
      } else { useTick(); S.useHid = Date.now(); save(); }
    });
  }

  /* ───────────────────────── misc sheets ───────────────────────── */
  function streakSheet() {
    const today = A.dayNum();
    const days = [];
    for (let d = today - 20; d <= today; d++) days.push(d);
    const s = sheet(`<div style="text-align:center">${echo(S.streak.last === today ? 'cheer' : 'sleep')}</div>
      <h2 style="text-align:center">${S.streak.count}-day streak</h2>
      <p class="ga-note" style="text-align:center">${S.streak.last === today ? 'You\'ve practised today. See you tomorrow!' : 'Play one round today to keep it going.'}<br>Best: ${S.streak.best} days · 🧊 ${S.streak.freezes} freeze${S.streak.freezes === 1 ? '' : 's'} ready</p>
      <div class="ga-cal">${days.map((d) => `<div class="${S.activeDays[d] ? 'on' : S.streak.frozen.includes(d) ? 'frz' : ''} ${d === today ? 'today' : ''}">${new Date((d) * 864e5).getUTCDate()}</div>`).join('')}</div>
      <p class="ga-note" style="font-size:12.5px;text-align:center">You earn a streak freeze every 7 days (max 2). It saves your streak if you miss a day.</p>
      <button class="ga-btn" data-go>${S.streak.last === today ? 'Play more' : 'Keep my streak'}</button>`);
    $('.ga-echo', s.el).style.cssText = 'width:90px;height:105px;margin:0 auto';
    $('[data-go]', s.el).addEventListener('click', () => { s.close(); setTimeout(startWorkout, 240); });
  }
  /* Speech pack: offline speech-to-text, so the games understand the words (once, ~36 MB). */
  function speechPackSheet() {
    const st = A.Asr.state;
    if (st === 'unsupported' || st === 'none') { toast('Content checks aren\'t available on this phone.'); return; }
    const s = sheet(`<div style="text-align:center">${echo('happy')}</div>
      <h2 style="text-align:center">Let Echo understand your words</h2>
      <p class="ga-note" style="text-align:center">With the speech pack, the games check <b style="color:var(--text)">what</b> you say, not only how you say it. Random words won't score, and staying on topic earns more. It runs offline, and your voice never leaves the phone.</p>
      <div class="ga-pack"><div class="bar"><i style="width:${st === 'ready' ? 100 : 0}%"></i></div><small data-p>${st === 'ready' ? 'Installed ✓' : st === 'downloading' ? 'Downloading…' : 'About 36 MB, downloaded once. Wi-Fi is best.'}</small></div>
      ${st === 'ready' ? '<button class="ga-btn ghost" data-remove>Remove it (frees space)</button>' : `<button class="ga-btn" data-get ${st === 'downloading' ? 'disabled' : ''}>Download speech pack</button>`}
      <button class="ga-link" data-later style="width:100%">${st === 'ready' ? 'Done' : 'Not now'}</button>`);
    const bar = $('.ga-pack i', s.el), label = $('[data-p]', s.el);
    const mb = (b) => (b / 1048576).toFixed(0);
    const get = $('[data-get]', s.el);
    if (get) get.addEventListener('click', () => {
      get.disabled = true; get.textContent = 'Downloading…';
      A.haptic('click');
      A.Asr.download((m) => {
        if (m.state === 'downloading') { bar.style.width = Math.min(99, m.got / m.total * 100).toFixed(1) + '%'; label.textContent = `${mb(m.got)} / ${mb(m.total)} MB`; }
        else if (m.state === 'unpacking') { bar.style.width = '99%'; label.textContent = 'Unpacking…'; }
        else if (m.state === 'ready') { bar.style.width = '100%'; label.textContent = 'Installed ✓'; A.sfx.levelUp(); A.haptic('success'); toast('Speech pack ready. Echo now understands your words!'); setTimeout(() => s.close(), 900); renderAll(); }
        else if (m.state === 'error') { label.textContent = m.error === 'space' ? 'Not enough free space on the phone.' : 'Couldn\'t download it. Check the internet and try again.'; get.disabled = false; get.textContent = 'Try again'; }
      });
    });
    const rm = $('[data-remove]', s.el);
    if (rm) rm.addEventListener('click', () => { A.Asr.remove(); toast('Speech pack removed.'); s.close(); renderAll(); });
    $('[data-later]', s.el).addEventListener('click', () => s.close());
  }

  /** Prize week: how rounds are checked, in plain words. */
  function prizeSheet() {
    const cap = S.prize && S.prize.dayCap ? S.prize.dayCap : 0;
    const s = sheet(`<div style="text-align:center">${icon('crown', '#FBBF24', 'ga-prize-crown')}</div>
      <h2 style="text-align:center">Prize week rules</h2>
      <p class="ga-note" style="text-align:center">The club is giving prizes this week, so the league only counts rounds that are clearly you, speaking for real.</p>
      <div class="ga-rules">
        <div><b>🎙️ Speech pack on</b><small>Echo checks that your words are real sentences, on the topic or the script.</small></div>
        <div><b>📷 Camera on, face in view</b><small>The front camera checks that your lips move with your voice. Recordings and AI voices don't count. No photos or video are taken; it all stays on your phone.</small></div>
        <div><b>💡 Good light</b><small>Hold the phone in front of you so your face and mouth are easy to see.</small></div>
        ${cap ? `<div><b>⏱️ ${cap} league XP a day at most</b><small>Steady practice beats one long binge.</small></div>` : ''}
        <div><b>🏆 Top speakers play live</b><small>Before prizes are given, the club may ask the top speakers to play one round in front of the team.</small></div>
      </div>
      <p class="ga-note" style="font-size:12.5px;text-align:center">Rounds that don't count still give you XP and keep your streak.</p>
      <button class="ga-btn" data-ok>Got it</button>`);
    $('[data-ok]', s.el).addEventListener('click', () => s.close());
  }

  function avatarSheet() {
    const s = sheet(`<h2>Pick your avatar</h2><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0">${AVATARS.map((a) => `<button class="ga-avatar" style="width:100%;height:auto;aspect-ratio:1;font-size:34px" data-av="${a}">${a}</button>`).join('')}</div>`);
    s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-av]'); if (!b) return; S.profile.avatar = b.dataset.av; save(); A.haptic('click'); s.close(); renderAll(); scheduleSync(); });
  }
  function cardsSheet() {
    sheet(`<h2>Word collection</h2><p class="ga-note">Forge words in Word Forge by using them out loud.</p>
      ${Object.entries(A.WORD_SETS).map(([k, name]) => { const ws = A.WORDS.filter((w) => w.set === k); return `<div class="ga-h" style="margin-top:14px">${esc(name)} <span style="color:var(--mid);letter-spacing:0">${ws.filter((w) => S.cards[w.word]).length}/${ws.length}</span></div><div class="ga-cards">${ws.map(cardHtml).join('')}</div>`; }).join('')}`);
  }
  function skillSheet(k) {
    const sk = A.SKILLS[k];
    const g = Object.entries(A.GAMES).find(([, m]) => m.skill === k);
    const s = sheet(`<h2 style="color:${sk.color}">${esc(sk.name)}</h2><p class="ga-note">Helps your club score in <b style="color:var(--text)">${esc(sk.club)}</b>. Rating ${Math.round(S.skills[k])}.</p>
      <div class="ga-card" style="margin:12px 0"><b style="display:block;margin-bottom:6px">Tip</b><p class="ga-note" style="margin:0">${esc(sk.tip)}</p></div>
      ${g ? `<button class="ga-btn" data-go>Train with ${esc(g[1].name)}</button>` : ''}`);
    const b = $('[data-go]', s.el);
    if (b) b.addEventListener('click', () => { s.close(); setTimeout(() => runGame(g[0], { mode: 'free', diff: 1 }), 240); });
  }

  /* ───────────────────────── events ───────────────────────── */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-tab-go],[data-act],[data-game],[data-node],[data-chapter],[data-set],[data-seg] button,[data-skill],[data-pub]');
    if (!t) return;
    if (t.dataset.pub) { if (!S.account) return; A.haptic('tick'); page('speaker', { pub: t.dataset.pub }); return; }
    if (t.dataset.tab || t.dataset.tabGo) { A.haptic('tick'); showTab(t.dataset.tab || t.dataset.tabGo); return; }
    if (t.dataset.game) { A.haptic('click'); runGame(t.dataset.game, { mode: 'free', diff: 1 }); return; }
    if (t.dataset.node) { A.haptic('click'); openNode(t.dataset.node); return; }
    if (t.dataset.chapter) { const ci = +t.dataset.chapter; if (A.Cine) A.Cine.chapter(A.JOURNEY[ci], ci); return; }
    if (t.dataset.skill) { skillSheet(t.dataset.skill); return; }
    if (t.dataset.set) {
      const k = t.dataset.set;
      S.settings[k] = !S.settings[k];
      t.classList.toggle('on', !!S.settings[k]);
      applyPrefs(); save(); A.haptic('click');
      return;
    }
    if (t.parentElement && t.parentElement.dataset.seg) {
      S.settings.lite = t.dataset.v;
      $$('button', t.parentElement).forEach((b) => b.classList.toggle('on', b === t));
      applyPrefs(); save(); A.haptic('click');
      return;
    }
    switch (t.dataset.act) {
      case 'exit': leave(); break;
      case 'workout': A.haptic('click'); startWorkout(); break;
      case 'micdrop': A.haptic('click'); startMicDrop(); break;
      case 'continue': { const c = currentChapter(); if (c.next) openNode(c.next.id); else showTab('journey'); break; }
      case 'streak': streakSheet(); break;
      case 'quests': questSheet(); break;
      case 'profile': case 'profile-tab': page('profile'); break;
      case 'leagues': page('leagues'); break;
      case 'signup': signup(); break;
      case 'signout': S.account = null; S.league = null; save(true); renderAll(); toast('Signed out. Your progress stays on this phone.'); break;
      case 'avatar': avatarSheet(); break;
      case 'cards': cardsSheet(); break;
      case 'speechpack': speechPackSheet(); break;
      case 'prizehow': case 'contesthow': contestSheet(); break;
      case 'feedback': feedbackSheet(); break;
      case 'rename': renameSheet(); break;
      case 'people': page('people'); break;
      case 'myprofile': if (S.account && S.account.pub) page('speaker', { pub: S.account.pub }); else toast('Play a round and sync first.'); break;
      case 'privacy': {
        if (!S.account) break;
        const hide = !S.settings.hideProfile;
        t.classList.toggle('on', !hide);
        callFn('arenaPeople', { token: S.account.token, action: 'privacy', hidden: hide })
          .then(() => { S.settings.hideProfile = hide; save(); peopleCache.clear(); toast(hide ? 'You\'re hidden from member search.' : 'Other members can find you now.'); })
          .catch(() => { t.classList.toggle('on', hide); toast('Couldn\'t change it. Check your connection.'); });
        A.haptic('click');
        break;
      }
      case 'join-club': location.href = '/'; break;
      default: break;
    }
  });
  function questSheet() {
    ensureQuests();
    sheet(`<h2 style="margin:0 0 4px">Daily quests</h2><p class="ga-note" style="margin:0 0 12px">Finish all three for a chest: +30 XP and a streak freeze.</p>
      ${S.quests.list.map((q) => {
        const d = questDef(q.id); const pct = Math.min(100, Math.round(q.prog / d.goal * 100));
        return `<div class="ga-quest ${q.done ? 'done' : ''}" style="margin-bottom:10px"><small>${q.done ? '✓ ' : ''}${esc(d.text)}</small><div class="ga-qbar"><i style="width:${pct}%"></i></div></div>`;
      }).join('')}
      <div class="ga-unlock" style="margin-top:6px"><span class="bd">${icon('chest')}</span><span><b>${S.quests.chest ? 'Chest opened today' : 'Quest chest'}</b><small>${S.quests.chest ? 'New quests tomorrow' : 'Unlocks when all three are done'}</small></span></div>`);
  }
  function leave() {
    if (history.length > 1 && document.referrer) history.back();
    else location.href = '/';
  }
  A.onHidden = () => {
    // Leaving the app mid-round stops it, so the mic is never left on.
    if (current && !current.done && A.Voice.on) { current.close(); toastLater('Round stopped because you left the app.'); }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && pendingToasts.length) toast(pendingToasts.shift()); });

  /* expose a few things for the game files */
  A.state = () => S;
  A.saveState = save;
  A.forgeCard = (word) => { if (!S.cards[word]) { S.cards[word] = Date.now(); save(); return true; } return false; };

  /* ───────────────────────── start ───────────────────────── */
  async function start() {
    $('.ga-brand-mic').innerHTML = echo('happy');
    applyPrefs();
    checkStreak();
    ensureQuests();
    renderHome();
    renderTop();
    A.send('bar', { color: 'rgb(14, 12, 11)' });
    A.send('ready');
    await A.loadDevice();
    applyPrefs();
    // The speech checker is required (the contest depends on it). Not awaited: an older app never answers.
    A.Asr.status().then(() => {
      if (A.Asr.state === 'missing' || A.Asr.state === 'downloading') packGate();
      else if (A.Asr.state === 'unsupported') noticeOnce('nopack', 'This phone can\'t run the speech checker, so rounds won\'t count for the contest. You can still play and earn XP.');
    });
    // The phone's contest key (made once, in the phone's secure hardware).
    if (A.Trust.supported()) A.Trust.key().then((k) => { if (k && k.ok && S.account && S.trustReg[S.account.pid] !== k.kid) scheduleSync(); });
    useStart();
    if (pendingToasts.length) setTimeout(() => toast(pendingToasts.shift()), 800);
    if (S.account && Date.now() - S.lastSync > 5 * 60000) setTimeout(syncNow, 1500);
    const q = new URLSearchParams(location.search);
    if (q.get('play') && A.GAMES[q.get('play')]) runGame(q.get('play'), { mode: 'free', diff: 1 });
    if (q.get('go') === 'micdrop') startMicDrop();
  }
  start();
})();
