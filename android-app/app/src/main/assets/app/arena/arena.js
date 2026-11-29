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
    settings: { sound: true, haptics: true, lite: 'auto', camera: null },
    account: null,
    queue: [],
    league: null,
    boards: null,
    lastSync: 0,
    seenIntro: {},
  });
  let S = Object.assign(fresh(), A.load() || {});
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

  /* ───────────────────────── top bar + tabs ───────────────────────── */
  let tab = 'home';
  function renderTop() {
    $('#topStreak').textContent = S.streak.count;
    $('.ga-flame', $('.ga-chip-streak')).classList.toggle('off', S.streak.last !== A.dayNum());
    $('#topLevel').textContent = A.levelFromXp(S.xp).level;
  }
  function showTab(t) {
    tab = t;
    $$('.ga-tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $$('.ga-view').forEach((v) => v.classList.toggle('on', v.dataset.view === t));
    ({ home: renderHome, journey: renderJourney, leagues: renderLeagues, profile: renderProfile })[t]();
    window.scrollTo(0, 0);
    if (t === 'leagues' && S.account && Date.now() - S.lastSync > 60000) syncNow();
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
    const lg = S.league;
    v.innerHTML = `
      <div class="ga-card ga-hero ga-in" style="--i:0">
        ${echo(mood)}
        <div style="flex:1;min-width:0"><div class="ga-bubble">${name ? `Hi ${esc(name)}! ` : ''}${esc(line)}<small>${wDone ? 'Workout done today ✓' : '3 quick rounds · about 3 minutes'}</small></div></div>
      </div>
      <button class="ga-btn ga-workout ga-in" style="--i:1" data-act="workout">${icon('bolt')}${wDone ? 'Train again' : 'Start today\'s workout'}</button>
      <div class="ga-quests ga-in" style="--i:2">${S.quests.list.map((q) => {
        const d = questDef(q.id); const pct = Math.min(100, Math.round(q.prog / d.goal * 100));
        return `<div class="ga-quest ${q.done ? 'done' : ''}"><small>${q.done ? '✓ ' : ''}${esc(d.text)}</small><div class="ga-qbar"><i style="width:${pct}%"></i></div></div>`;
      }).join('')}</div>

      <div class="ga-h">Daily Mic Drop</div>
      <button class="ga-card ga-micdrop ga-in" style="--i:3;width:100%;text-align:left;color:inherit" data-act="micdrop">
        <span class="ga-micdrop-ic">${icon('drop')}</span>
        <span><b>Mic Drop #${micdropNum()}</b><small>${md ? `You scored ${md.score} · ${md.grid}` : 'One prompt. Everyone. Today only.'}</small></span>
        <span class="go">${md ? 'SHARE' : 'PLAY'}</span>
      </button>

      <div class="ga-h">Journey <button data-tab-go="journey">See map</button></div>
      <button class="ga-card ga-journey-card ga-in" style="--i:4;width:100%;text-align:left;color:inherit" data-act="continue">
        <span class="ga-ring" style="--p:${ch.pct};--c:${ch.chapter.color}"><span>${ch.done}/${ch.total}</span></span>
        <span style="flex:1"><b style="display:block;font-size:17px">${esc(ch.chapter.name)}</b><small style="color:var(--mid);font-weight:700">${ch.next ? 'Next: ' + esc(ch.next.goal) : 'Chapter complete!'}</small></span>
        ${icon('bolt', 'var(--gold)')}
      </button>

      <div class="ga-h">Games</div>
      <div class="ga-games">${Object.entries(A.GAMES).map(([id, g], i) => {
        const b = S.best[id];
        const stars = b ? b.stars : 0;
        return `<button class="ga-game ga-in ${id === 'audience' ? 'wide' : ''}" style="--i:${5 + i};--g1:${g.grad[0]};--g2:${g.grad[1]}" data-game="${id}">
          <span class="gi">${icon(GAME_ICON[id])}</span>
          <span><b>${esc(g.name)}</b><small>${esc(g.short)} · ${esc(A.SKILLS[g.skill].name)}</small></span>
          <span class="stars">${[0, 1, 2].map((k) => `<i class="${k < stars ? 'on' : ''}"></i>`).join('')}</span>
        </button>`;
      }).join('')}</div>

      <div class="ga-h">League</div>
      <button class="ga-card ga-league-card ga-in" style="--i:13;width:100%;text-align:left;color:inherit" data-tab-go="leagues">
        ${tierSvg(lg ? lg.tierIndex : 0)}
        <span style="flex:1"><b style="display:block;font-size:17px">${S.account ? `${TIERS[lg ? lg.tierIndex : 0].name} League` : 'Weekly leagues'}</b>
        <small style="color:var(--mid);font-weight:700">${S.account ? (lg && lg.rank ? `You're #${lg.rank} this week` : 'Play a round to join this week') : 'Sign up free to compete each week'}</small></span>
      </button>`;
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
  function renderJourney() {
    const v = $('.ga-view[data-view="journey"]');
    const all = flatNodes();
    const cur = all.find((n) => !(S.journey[n.id] > 0) && nodeUnlocked(n, all));
    v.innerHTML = A.JOURNEY.map((c) => {
      const n = c.nodes.length;
      const done = c.nodes.filter((x) => S.journey[x.id] > 0).length;
      const xs = c.nodes.map((_, i) => 50 + Math.sin(i * 1.15) * 28);
      const pts = c.nodes.map((_, i) => [xs[i], 46 + i * 104]);
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
        d += ` C${x0} ${y0 + 52}, ${x1} ${y1 - 52}, ${x1} ${y1}`;
      }
      return `<div class="ga-chapter">
        <div class="ga-chapter-head ga-in" style="--c:${c.color}"><div><b>${esc(c.name)}</b><small>${esc(c.sub)}</small></div><span class="ga-pill">${done}/${n}</span></div>
        <div class="ga-path" style="--n:${n}">
          <svg class="road" viewBox="0 0 100 ${n * 104 + 30}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="16" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
          <path d="${d}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
          ${c.nodes.map((node, i) => {
            const unlocked = nodeUnlocked(node, all);
            const stars = S.journey[node.id] || 0;
            const isCur = cur && cur.id === node.id;
            const g = A.GAMES[node.game];
            const color = node.boss ? A.BOSSES[node.boss].color : g.color;
            const side = xs[i] < 50 ? 'left' : 'right';
            const ic = node.boss ? ({ dragon: 'dragon', blank: 'brain', clock: 'clock', heckler: 'mega' })[node.boss] : GAME_ICON[node.game];
            return `<button class="ga-node ${side} ${unlocked ? '' : 'locked'} ${isCur ? 'current' : ''} ${node.boss ? 'boss' : ''}" style="left:${xs[i]}%;top:${pts[i][1] - 32}px;--i:${i};--c:${unlocked ? color : '#2B2638'}" data-node="${node.id}">
              ${isCur ? echo('happy') : ''}
              <span class="disc">${unlocked ? icon(ic) : icon('lock', '#8F86A6')}</span>
              ${node.boss ? '' : `<span class="nstars">${[0, 1, 2].map((k) => `<i class="${k < stars ? 'on' : ''}"></i>`).join('')}</span>`}
              <span class="nlabel">${node.boss ? esc(A.BOSSES[node.boss].name) : esc(node.id)}</span>
            </button>`;
          }).join('')}
        </div></div>`;
    }).join('') + `<div class="ga-card ga-final ga-in">${icon('crown', 'var(--gold)', 'ga-ic-lg')}<b>Final quest: the real stage</b>
      <p class="ga-note" style="margin:0 0 12px">Beat the Journey, then take a role at an Unscripted meet. That's where speakers are made.</p>
      <button class="ga-btn sm gold" data-act="join-club">Join a meet</button></div>`;
    const curEl = $('.ga-node.current', v);
    if (curEl) setTimeout(() => curEl.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
  }
  function openNode(id) {
    const all = flatNodes();
    const n = all.find((x) => x.id === id);
    if (!n) return;
    if (!nodeUnlocked(n, all)) { A.haptic('heavy'); toast('Clear the previous level to unlock this one.'); return; }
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
  function renderLeagues() {
    const v = $('.ga-view[data-view="leagues"]');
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
      ${rows.length ? `<div class="ga-rows">${rows.map((r, i) => {
        const rank = i + 1;
        const up = lg.up != null ? lg.up : rows.length >= 10 ? Math.max(3, Math.round(rows.length * 0.24)) : 3;
        const down = lg.down != null ? lg.down : rows.length >= 10 ? Math.max(1, Math.round(rows.length * 0.17)) : 0;
        const canUp = ti < TIERS.length - 1;
        const zone = canUp && rank <= up ? 'up' : down && ti > 0 && rank > rows.length - down ? 'down' : '';
        const div = (canUp && rank === up + 1 && rank <= rows.length ? '<div class="ga-zone">▲ PROMOTION ZONE ▲</div>' : '')
          + (down && ti > 0 && rank === rows.length - down + 1 ? '<div class="ga-zone down">▼ DEMOTION ZONE ▼</div>' : '');
        return `${div}<div class="ga-row ${r.me ? 'me' : ''}" style="--i:${i}"><span class="rk ${zone}">${rank}</span><span class="av">${esc(r.avatar || '🙂')}</span>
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
      html += `<div class="ga-h">Today's Mic Drop #${md.n || micdropNum()}</div><div class="ga-rows">${md.list.slice(0, 10).map((r, i) => `<div class="ga-row ${r.me ? 'me' : ''}" style="--i:${i}"><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name)}${r.club ? ' ⭐' : ''}<small>${esc(r.grid || '')}</small></span><span class="xp">${r.score}</span></div>`).join('')}</div>`;
    }
    if (b.top && b.top.length) {
      html += `<div class="ga-h">All-time top speakers</div><div class="ga-rows">${b.top.slice(0, 10).map((r, i) => `<div class="ga-row ${r.me ? 'me' : ''}" style="--i:${i}"><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span><span class="nm">${esc(r.name)}${r.club ? ' ⭐' : ''}<small>Level ${r.level}</small></span><span class="xp">${r.xp} XP</span></div>`).join('')}</div>`;
    }
    return html;
  }

  /* ───────────────────────── profile ───────────────────────── */
  function renderProfile() {
    const v = $('.ga-view[data-view="profile"]');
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
        return `<div class="ga-hist"><span class="gi" style="background:${g.color}">${icon(GAME_ICON[h.game] || 'mic')}</span><span class="nm">${esc(h.title || g.name)}<small>${new Date(h.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${'★'.repeat(h.stars)}${'☆'.repeat(3 - h.stars)} · ${h.score}</small></span><b style="color:var(--gold)">+${h.xp}</b></div>`;
      }).join('') || '<p class="ga-note">No rounds yet. Your first one is waiting!</p>'}</div>
      <div class="ga-h">Settings</div>
      <div class="ga-card ga-in" style="padding:4px 16px">
        ${setRow('sound', 'Sounds', 'Little effects and cheers')}
        ${setRow('haptics', 'Vibration', 'Taps on stars, fillers and wins')}
        <div class="ga-set"><span><b>Battery saver</b><small>Simpler graphics, no camera</small></span><div class="ga-seg" data-seg="lite">${['auto', 'on', 'off'].map((k) => `<button class="${S.settings.lite === k ? 'on' : ''}" data-v="${k}">${k === 'auto' ? 'Auto' : k === 'on' ? 'On' : 'Off'}</button>`).join('')}</div></div>
        <div class="ga-set"><span><b>Camera in Living Audience</b><small>Checks eye contact. Stays on your phone.</small></span><button class="ga-switch ${S.settings.camera ? 'on' : ''}" data-set="camera"></button></div>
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
    return `<div class="ga-wcard ${got ? w.rarity : 'off'}" style="--rc:${r.color}"><small>${got ? r.name.toUpperCase() : '???'}</small>${got ? esc(w.word) : '· · ·'}</div>`;
  }
  function timeAgo(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 24 ? h + ' h ago' : Math.round(h / 24) + ' d ago';
  }
  function drawRadar(cv) {
    if (!cv) return;
    const keys = Object.keys(A.SKILLS);
    const size = cv.clientWidth || 300;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = size * dpr; cv.height = size * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const cx = size / 2, cy = size / 2, R = size * 0.32;
    const val = (k) => clamp(((S.skills[k] || 1000) - 600) / 1200, 0.08, 1);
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
      grad.addColorStop(0, 'rgba(255,138,76,.55)'); grad.addColorStop(1, 'rgba(139,92,246,.55)');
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
    const meta = A.GAMES[id];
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
    const how = (mod.how && mod.how(o)) || [];
    const title = boss ? boss.name : o.mode === 'micdrop' ? `Mic Drop #${micdropNum()}` : meta.name;
    const el = screen(`<div class="ga-intro" style="--g1:${meta.grad[0]}">
      <div class="ga-intro-top"><button class="ga-icon" data-x aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ga-pill">${o.workout ? `Workout ${o.workout.index + 1}/${o.workout.total}` : o.mode === 'journey' ? esc(o.node.id) : esc(A.SKILLS[meta.skill].name)}</span></div>
      <div class="ga-intro-art" style="background:${boss ? boss.color : meta.color}">${icon(boss ? ({ dragon: 'dragon', blank: 'brain', clock: 'clock', heckler: 'mega' })[o.boss] : GAME_ICON[sess.id])}</div>
      <h1>${esc(title)}</h1>
      <p class="sub">${esc(o.mode === 'micdrop' ? 'One prompt for everyone today. Make it count.' : meta.short)}</p>
      ${boss ? `<div class="ga-boss-card">${echo('wow')}<div><b>"${esc(boss.line)}"</b><small>Boss battle · big XP</small></div></div>` : ''}
      ${o.node ? `<p class="goal"><span class="ga-pill" style="font-size:14px;color:#fff">🎯 ${esc(o.node.goal)}</span></p>` : ''}
      <ul class="ga-how">${how.map((h, i) => `<li style="--i:${i}"><i>${i + 1}</i><span>${h}</span></li>`).join('')}</ul>
      <div class="spacer"></div>
      <button class="ga-btn" data-start style="--c:${meta.color};--cd:rgba(0,0,0,.45)">${icon(mod.usesMic === false ? 'bolt' : 'mic')}${mod.usesMic === false ? 'Start' : 'I\'m ready'}</button>
    </div>`, 'scroll');
    $('[data-x]', el).addEventListener('click', () => sess.close());
    $('[data-start]', el).addEventListener('click', () => startGame(sess));
    // Living Audience: let the phone fetch its face model while they read.
    if (mod.wantsCamera && S.settings.camera !== false && !A.prefs.lite && A.inApp && A.device.camera !== false) A.Face.warm();
  }

  async function startGame(sess) {
    const mod = sess.mod;
    A.haptic('click');
    if (mod.usesMic !== false) {
      // Camera for the Living Audience (optional, asked once). Done before the
      // mic: Android's permission dialog pauses the page, which would stop a live round.
      if (mod.wantsCamera && !A.prefs.lite && A.inApp && A.device.camera !== false) {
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
      end: (res) => finishGame(sess, res),
      abort: () => sess.close(),
      prefs: A.prefs, device: A.device,
    };
    if (mod.usesMic !== false) { A.Voice.startRound(); A.Voice.onFrame(micFrame); }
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
  function finishGame(sess, res) {
    if (sess.done || sess.closed) return;
    sess.done = true;
    const voice = sess.mod.usesMic === false ? null : A.Voice.summary();
    if (sess.game && sess.game.stop) try { sess.game.stop(); } catch (_) { /* ignore */ }
    if (sess.stage) { sess.stage.destroy(); sess.stage = null; }
    A.Voice.stop();
    A.Face.stop();
    A.send('keepAwake', { on: false });
    const o = sess.opts;
    const stars = clamp(res.stars | 0, 0, 3);
    const speakSec = voice ? Math.round(voice.speakMs / 1000) : res.speakSec || 0;
    const fillers = voice ? voice.fillers.length : 0;
    const won = o.boss ? !!res.win : false;
    // A boss level is only cleared by beating the boss.
    const goalMet = o.node ? (o.boss ? won : !!res.goalMet) : false;
    // XP
    let xp = 10 + stars * 10;
    if (goalMet) xp += 15;
    if (won) xp += 60;
    if (o.workout) xp += 5;
    if (o.mode === 'micdrop') xp += 15;
    if (speakSec < 10 && sess.mod.usesMic !== false) xp = Math.min(xp, 10);
    xp = clamp(Math.round(xp), 0, 150);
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
    const round = { rid: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), game: sess.id, mode: o.mode || 'free', at: Date.now(), stars, score: Math.round(res.score), xp: xp + chest, speakSec, fillers, title: res.title || '', node: o.node ? o.node.id : '', boss: won ? o.boss : '' };
    if (o.mode === 'micdrop') { round.micdrop = A.dayKey(); round.grid = res.grid || ''; }
    S.history.unshift(round);
    S.history = S.history.slice(0, 30);
    S.queue.push(round);
    if (S.queue.length > 200) S.queue = S.queue.slice(-200);
    // badges
    const newBadges = checkBadges(sess, res, { stars, fillers, speakSec, won, level: after.level });
    save(true);
    const review = voice ? buildReview(voice, res, sess) : null;
    sess.review = review;
    showResults(sess, res, { stars, xp, chest, before, after, newBest, newBadges, newQuests, streakUp, voice, review, won, goalMet });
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

  function showResults(sess, res, r) {
    const meta = A.GAMES[sess.id];
    const o = sess.opts;
    const head = o.boss ? (r.won ? 'Boss defeated!' : 'So close!') : r.stars === 3 ? 'Outstanding!' : r.stars === 2 ? 'Great round!' : r.stars === 1 ? 'Nice work!' : 'Keep practising!';
    const line = o.boss ? (r.won ? 'Legendary. The crowd is on its feet.' : 'Bosses take a few tries. Go again?') : A.pick(r.stars >= 2 ? A.ECHO.good : r.stars === 1 ? A.ECHO.ok : A.ECHO.low);
    const L = r.after;
    const metrics = (res.metrics || []).slice(0, 3);
    const el = screen(`<div class="ga-results" style="--g1:${meta.grad[0]}">
      <div class="ga-bigstars">${[0, 1, 2].map(() => '<i></i>').join('')}</div>
      <h1>${esc(head)}</h1><p class="sub">${esc(line)}</p>
      <div class="ga-scorebig" id="rScore">0</div><small style="color:var(--mid);font-weight:800;letter-spacing:.12em">${esc(res.scoreLabel || 'SCORE')}${r.newBest ? ' · NEW BEST!' : ''}</small>
      ${o.node ? `<p style="margin:10px 0 0"><span class="ga-pill" style="color:${r.goalMet || r.won ? '#86EFAC' : '#FCA5A5'}">${r.goalMet || r.won ? '✓' : '✗'} ${esc(o.node.goal)}</span></p>` : ''}
      <div class="ga-metrics">${metrics.map((m, i) => `<div class="ga-metric" style="--i:${i}"><b>${esc(m.value)}</b><small>${esc(m.label)}</small></div>`).join('')}</div>
      <div class="ga-xpgain"><b>+${r.xp + r.chest} XP</b><div class="ga-xpbar"><i style="width:${Math.round(r.before.into / r.before.need * 100)}%"></i></div><small style="font-weight:900">Lv ${L.level}</small></div>
      ${r.chest ? `<div class="ga-unlock"><span class="bd">${icon('chest')}</span><span><b style="display:block">Daily quests complete!</b><small style="color:var(--mid);font-weight:700">+${r.chest} XP${S.streak.freezes ? ' · streak freeze ready' : ''}</small></span></div>` : ''}
      ${r.newBadges.map((b) => `<div class="ga-unlock"><span class="bd">${icon(b.icon)}</span><span><b style="display:block">Badge: ${esc(b.name)}</b><small style="color:var(--mid);font-weight:700">${esc(b.desc)}</small></span></div>`).join('')}
      <div class="actions">
        ${r.review ? `<button class="ga-btn violet" data-review>${icon('star')}Speech Review</button>` : ''}
        ${res.share ? `<button class="ga-btn ghost" data-share>${icon('share')}Share</button>` : ''}
        <button class="ga-btn ${r.review ? 'ghost' : ''}" data-next>${o.workout && o.workout.index < o.workout.total - 1 ? 'Next round' : 'Continue'}</button>
        ${o.workout ? '' : '<button class="ga-link" data-again style="width:100%">Play again</button>'}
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
    const add = (t, cls, title, text, fix) => M.push({ t, cls, title, text, fix });
    const dur = Math.max(1, v.durMs);
    // fillers (grouped)
    const f = v.fillers;
    for (let i = 0; i < f.length;) {
      let j = i;
      while (j + 1 < f.length && f[j + 1].t0 - f[i].t0 <= 5000) j++;
      const n = j - i + 1;
      if (n >= 3) add(f[i].t0, 'blunder', `${n} fillers in 5 seconds`, 'A cluster of "um"s. Slow down and breathe instead of filling the gap.', 'mines');
      else if (n === 2) add(f[i].t0, 'mistake', 'Two fillers close together', 'Two "um"s back to back. A short silent pause works better.', 'mines');
      else add(f[i].t0, 'inaccuracy', 'Filler word', 'One "um" or "uh". Try a silent breath instead.', 'mines');
      i = j + 1;
    }
    // pauses
    let brill = 0;
    v.pauses.forEach((p) => {
      if (p.kind === 'dead') add(p.t0, 'blunder', `Dead air: ${(p.dur / 1000).toFixed(1)} s`, 'A long silence loses the room. Keep a backup line ready: "Here\'s why that matters…"', 'hotseat');
      else if (p.kind === 'long') add(p.t0, 'inaccuracy', `Long pause: ${(p.dur / 1000).toFixed(1)} s`, 'A bit too long. Around one second is the sweet spot.', 'pause');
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
    v.monotone.forEach((m) => add(m.t0, 'mistake', `Flat voice for ${Math.round((m.t1 - m.t0) / 1000)} s`, 'Your pitch hardly moved. Lift it for questions and excitement, drop it to sound sure.', 'flight'));
    // opening and finish
    if (v.firstSpeechMs >= 0) {
      if (v.firstSpeechMs <= 1800 && !f.some((x) => x.t0 < v.firstSpeechMs + 5000)) add(v.firstSpeechMs, 'great', 'Strong opening', 'You started quickly and cleanly. First impressions count.');
      else if (v.firstSpeechMs > 4000) add(0, 'inaccuracy', 'Slow start', `You took ${(v.firstSpeechMs / 1000).toFixed(1)} s to begin. Have an opening line ready.`, 'hotseat');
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

  function showReview(sess, R) {
    const v = R.v;
    const best = R.accuracy >= 85 ? 'Excellent delivery' : R.accuracy >= 70 ? 'Solid, with room to sharpen' : R.accuracy >= 50 ? 'Good effort — a few things to fix' : 'Lots to work on. Every rep counts!';
    const el = screen(`<div class="ga-review">
      <div class="ga-review-top"><button class="ga-icon" data-back aria-label="Back"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button><b>Speech Review</b></div>
      <div class="ga-card ga-acc ga-in"><div class="ring" style="--p:0;--c:${R.accuracy >= 70 ? '#22C55E' : R.accuracy >= 50 ? '#F59E0B' : '#EF4444'}"><span id="accNum">0%</span></div>
        <div><b>${esc(best)}</b><small>Accuracy · ${Math.round(v.durMs / 1000)} s round</small></div></div>
      <div class="ga-card ga-in" style="--i:1;padding:12px 10px 10px"><canvas class="ga-graph" id="graph"></canvas>
        <div class="ga-tally">${Object.entries(CLS).map(([k, c]) => `<div><i style="background:${c.color}">${c.sym}</i>${R.tally[k]} ${esc(c.name)}</div>`).join('')}</div></div>
      <div class="ga-metrics" style="margin-top:4px">
        <div class="ga-metric" style="--i:0"><b>${v.wpm || '—'}</b><small>words / min</small></div>
        <div class="ga-metric" style="--i:1"><b>${v.fillers.length}</b><small>fillers</small></div>
        <div class="ga-metric" style="--i:2"><b>${v.variety ? v.variety.toFixed(1) : '—'}</b><small>pitch variety</small></div>
      </div>
      <div class="ga-h">Key moments</div>
      <div class="ga-moments">${R.moments.length ? R.moments.map((m, i) => {
        const c = CLS[m.cls];
        return `<div class="ga-moment" style="--i:${i}"><i style="background:${c.color}">${c.sym}</i><div style="flex:1;min-width:0"><b>${esc(m.title)}</b><small>${esc(m.text)}</small>
          ${m.fix ? `<button class="retry" data-fix="${m.fix}">RETRY THIS SKILL</button>` : ''}</div><span class="t">${fmtT(m.t)}</span></div>`;
      }).join('') : '<p class="ga-note">Not much to report — speak a little longer next time for a full review.</p>'}</div>
      <div class="ga-card ga-in" style="margin-top:14px"><b style="display:block;margin-bottom:6px">Coach's tip</b><p class="ga-note" style="margin:0">${esc(tipFor(R))}</p></div>
    </div>`, 'scroll');
    $('[data-back]', el).addEventListener('click', () => showResultsAgain(sess));
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fix]');
      if (!b) return;
      const id = b.dataset.fix;
      sess.onClosed = () => setTimeout(() => runGame(id, { mode: 'drill', diff: 1, drill: true }), 150);
      sess.close();
    });
    const ring = $('.ring', el);
    const t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - t0) / 900);
      const val = Math.round(R.accuracy * A.ease.out(k));
      ring.style.setProperty('--p', val);
      $('#accNum', el).textContent = val + '%';
      if (k < 1) requestAnimationFrame(step);
    })(t0);
    drawGraph($('#graph', el), R);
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
  function tipFor(R) {
    const counts = {};
    R.moments.forEach((m) => { if (m.fix) counts[m.fix] = (counts[m.fix] || 0) + (m.cls === 'blunder' ? 3 : m.cls === 'mistake' ? 2 : 1); });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const skill = top ? A.GAMES[top[0]].skill : A.GAMES[R.game].skill;
    return A.SKILLS[skill].tip;
  }
  function drawGraph(cv, R) {
    const w = cv.clientWidth || 320, h = cv.clientHeight || 150;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const v = R.v;
    const dur = Math.max(1000, v.durMs);
    // Quality over time: speaking keeps it up; moments push it up or down.
    const pts = v.buckets.map((b) => ({ t: b.t, q: 0.45 + 0.3 * b.speak }));
    const push = { brilliant: 0.35, great: 0.18, inaccuracy: -0.18, mistake: -0.3, blunder: -0.45 };
    R.moments.forEach((m) => pts.forEach((p) => { const d = Math.abs(p.t - m.t); if (d < 2500) p.q += (push[m.cls] || 0) * (1 - d / 2500); }));
    for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i].q = (pts[i - 1].q + pts[i].q * 2 + pts[i + 1].q) / 4;
    const X = (t) => 8 + (t / dur) * (w - 16);
    const Y = (q) => h - 14 - clamp(q, 0, 1) * (h - 28);
    const t0 = performance.now();
    (function frame(now) {
      const k = Math.min(1, (now - t0) / 1100);
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(8, Y(0.5)); g.lineTo(w - 8, Y(0.5)); g.stroke();
      const n = Math.max(1, Math.floor(pts.length * k));
      if (pts.length > 1) {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(255,255,255,.85)'); grad.addColorStop(1, 'rgba(255,255,255,.05)');
        g.beginPath(); g.moveTo(X(pts[0].t), h - 14);
        for (let i = 0; i < n; i++) g.lineTo(X(pts[i].t), Y(pts[i].q));
        g.lineTo(X(pts[n - 1].t), h - 14); g.closePath(); g.fillStyle = 'rgba(255,255,255,.12)'; g.fill();
        g.beginPath();
        for (let i = 0; i < n; i++) i ? g.lineTo(X(pts[i].t), Y(pts[i].q)) : g.moveTo(X(pts[i].t), Y(pts[i].q));
        g.strokeStyle = '#F6F1EA'; g.lineWidth = 2.2; g.stroke();
      }
      R.moments.forEach((m) => {
        if (m.t > dur * k) return;
        const c = CLS[m.cls];
        const near = pts.reduce((a, p) => (Math.abs(p.t - m.t) < Math.abs(a.t - m.t) ? p : a), pts[0] || { t: 0, q: 0.5 });
        g.fillStyle = c.color; g.beginPath(); g.arc(X(m.t), Y(near.q), 5.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#0D0B14'; g.lineWidth = 2; g.stroke();
      });
      if (k < 1) requestAnimationFrame(frame);
    })(t0);
  }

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
      sess.onClosed = () => setTimeout(() => runGame(plan.games[plan.index], { mode: 'workout', diff: 1, workout: plan, duration: 40 }), 120);
      sess.close();
    };
    runGame(games[0], { mode: 'workout', diff: 1, workout: plan, duration: 40 });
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
    const grad = g.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#2A1650'); grad.addColorStop(1, '#0D0B14');
    g.fillStyle = grad; g.fillRect(0, 0, 1080, 1080);
    const glow = g.createRadialGradient(860, 220, 10, 860, 220, 700);
    glow.addColorStop(0, 'rgba(255,87,14,.5)'); glow.addColorStop(1, 'rgba(255,87,14,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = '#FFB074'; g.font = '900 52px DM Sans, sans-serif'; g.fillText('UNSCRIPTED ARENA', 90, 160);
    g.fillStyle = '#fff'; g.font = '900 120px DM Sans, sans-serif'; g.fillText(`Mic Drop #${md.n}`, 90, 330);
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
        <input class="ga-input" id="suName" maxlength="30" placeholder="Your name" value="${esc(S.profile.name)}" autocomplete="name" />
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
          S.account = { token: r.token, pid: r.player.id, email, club: !!r.player.club };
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
  async function syncNow() {
    if (!S.account || syncing || !navigator.onLine) return;
    syncing = true;
    const batch = S.queue.slice(0, 50);
    try {
      const r = await callFn('arenaSync', {
        token: S.account.token, rounds: batch,
        profile: { name: S.profile.name, avatar: S.profile.avatar },
        state: { xp: S.xp, level: A.levelFromXp(S.xp).level, streak: S.streak.count },
      });
      const ids = new Set(batch.map((b) => b.rid));
      S.queue = S.queue.filter((q) => !ids.has(q.rid));
      if (r.player) {
        S.account.club = !!r.player.club;
        if (r.player.xp > S.xp) S.xp = r.player.xp;
      }
      if (r.league) S.league = r.league;
      if (r.boards) S.boards = r.boards;
      S.lastSync = Date.now();
      save(true);
      if (tab === 'leagues') renderLeagues();
      if (S.queue.length) scheduleSync();
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') { S.account = null; save(true); toast('Please sign in again to keep syncing.'); }
    } finally { syncing = false; }
  }
  window.addEventListener('online', () => scheduleSync());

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
  function avatarSheet() {
    const s = sheet(`<h2>Pick your avatar</h2><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0">${AVATARS.map((a) => `<button class="ga-avatar" style="width:100%;height:auto;aspect-ratio:1;font-size:34px" data-av="${a}">${a}</button>`).join('')}</div>`);
    s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-av]'); if (!b) return; S.profile.avatar = b.dataset.av; save(); A.haptic('click'); s.close(); renderProfile(); scheduleSync(); });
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
  function renderAll() { renderTop(); showTabSilently(); }
  function showTabSilently() { ({ home: renderHome, journey: renderJourney, leagues: renderLeagues, profile: renderProfile })[tab](); }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-tab-go],[data-act],[data-game],[data-node],[data-set],[data-seg] button,[data-skill]');
    if (!t) return;
    if (t.dataset.tab || t.dataset.tabGo) { A.haptic('tick'); showTab(t.dataset.tab || t.dataset.tabGo); return; }
    if (t.dataset.game) { A.haptic('click'); runGame(t.dataset.game, { mode: 'free', diff: 1 }); return; }
    if (t.dataset.node) { A.haptic('click'); openNode(t.dataset.node); return; }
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
      case 'profile-tab': showTab('profile'); break;
      case 'signup': signup(); break;
      case 'signout': S.account = null; S.league = null; save(true); renderAll(); toast('Signed out. Your progress stays on this phone.'); break;
      case 'avatar': avatarSheet(); break;
      case 'cards': cardsSheet(); break;
      case 'join-club': location.href = '/'; break;
      default: break;
    }
  });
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
    showTab('home');
    renderTop();
    A.send('bar', { color: 'rgb(13, 11, 20)' });
    A.send('ready');
    await A.loadDevice();
    applyPrefs();
    if (pendingToasts.length) setTimeout(() => toast(pendingToasts.shift()), 800);
    if (S.account && Date.now() - S.lastSync > 5 * 60000) setTimeout(syncNow, 1500);
    const q = new URLSearchParams(location.search);
    if (q.get('play') && A.GAMES[q.get('play')]) runGame(q.get('play'), { mode: 'free', diff: 1 });
    if (q.get('go') === 'micdrop') startMicDrop();
  }
  start();
})();
