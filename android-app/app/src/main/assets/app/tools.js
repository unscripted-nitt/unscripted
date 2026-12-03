// Unscripted app: Android-only features for the dashboards (part 2: tools).
//
// Speech timer, meet times, QR + photo-grid attendance, share cards, month in
// review, feedback trends, member profiles, kudos and chat polls. Built on
// window.UX from feat.js. The website never loads this file.
(function () {
  'use strict';
  const UX = window.UX;
  if (!UX || window.UXTools) return;
  const { KIND, $, $$, esc, haptic, toast, sheet, addMore, ICON, fs, club, call, send } = UX;
  const IST = 5.5 * 3600e3;
  const istParts = (ms) => { const d = new Date(ms + IST); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }; };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dateLabel = (ms) => new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const initials = (n) => String(n || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  const myName = () => (club.me && club.me.name) || (UX.D.myName ? UX.D.myName() : '');
  const avatar = (u, cls = 'ux-av') => u && u.photoUrl
    ? `<span class="${cls}"><img src="${esc(u.photoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"/></span>`
    : `<span class="${cls}">${esc(initials(u ? u.name : '?'))}</span>`;

  const I = {
    timer: ICON('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>'),
    clock: ICON('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    qr: ICON('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4h-4"/>'),
    faces: ICON('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
    heart: ICON('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>'),
    story: ICON('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
    share: ICON('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>'),
    poll: ICON('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    crown: ICON('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/><path d="M5 19h14"/>'),
  };

  /* ───────────────────────── share cards (1080×1920 canvas) ───────────────────────── */

  const imgCache = {};
  function loadImg(src) {
    if (!imgCache[src]) imgCache[src] = new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    return imgCache[src];
  }
  function wrapText(ctx, text, maxW) {
    const words = String(text).split(/\s+/); const lines = []; let line = '';
    words.forEach((w) => { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line);
    return lines;
  }
  async function card(draw) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const ctx = c.getContext('2d');
    try { await document.fonts.ready; } catch (_) { /* ignore */ }
    ctx.fillStyle = '#141110'; ctx.fillRect(0, 0, 1080, 1920);
    // A framed abstract print (orange, black, cream), different for every card.
    if (window.UXArt) {
      const kinds = ['arches', 'curve', 'orbit', 'cutout', 'split', 'nest', 'waves'];
      const seed = Date.now() % 997;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(90, 262, 900, 250, 34); ctx.clip();
      window.UXArt.paint(ctx, kinds[seed % kinds.length], seed, 90, 262, 900, 250, { tone: seed % 3 === 0 ? 'paper' : seed % 3 === 1 ? 'ember' : 'ink' });
      ctx.restore();
      ctx.strokeStyle = 'rgba(243,238,232,0.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(90, 262, 900, 250, 34); ctx.stroke();
      // A quiet echo of it at the foot of the card.
      window.UXArt.paint(ctx, 'waves', seed + 1, 0, 1700, 1080, 220, { tone: 'clear', quiet: true, grain: false, alpha: 0.35 });
    } else {
      const glow = ctx.createRadialGradient(880, 300, 20, 880, 300, 900);
      glow.addColorStop(0, 'rgba(255,87,14,0.55)'); glow.addColorStop(1, 'rgba(255,87,14,0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, 1920);
    }
    const mark = await loadImg('/app/img/mark.png');
    if (mark) ctx.drawImage(mark, 90, 110, 110, 110 * (mark.height / mark.width || 1));
    ctx.fillStyle = '#F3EEE8'; ctx.font = '800 46px Outfit, Poppins, sans-serif'; ctx.textBaseline = 'middle';
    ctx.fillText('UNSCRIPTED', 225, 165);
    ctx.fillStyle = 'rgba(243,238,232,0.55)'; ctx.font = '500 30px Outfit, Poppins, sans-serif';
    ctx.fillText('Public speaking club · NIT Trichy', 225, 212);
    ctx.textBaseline = 'alphabetic';
    await draw(ctx);
    ctx.fillStyle = 'rgba(243,238,232,0.45)'; ctx.font = '500 30px Outfit, Poppins, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('unscripted-website.vercel.app', 540, 1830); ctx.textAlign = 'left';
    return c.toDataURL('image/png');
  }
  const T = {
    kicker(ctx, s, y) { ctx.fillStyle = '#FF8A4C'; ctx.font = '700 38px Outfit, Poppins, sans-serif'; ctx.fillText(s.toUpperCase(), 90, y); },
    big(ctx, s, y, size = 120, max = 900) {
      ctx.fillStyle = '#F3EEE8'; ctx.font = `800 ${size}px Outfit, Poppins, sans-serif`;
      const lines = wrapText(ctx, s, max); lines.forEach((l, i) => ctx.fillText(l, 90, y + i * size * 1.08)); return y + lines.length * size * 1.08;
    },
    body(ctx, s, y, size = 42, color = 'rgba(243,238,232,0.75)') {
      ctx.fillStyle = color; ctx.font = `500 ${size}px Outfit, Poppins, sans-serif`;
      const lines = wrapText(ctx, s, 900); lines.forEach((l, i) => ctx.fillText(l, 90, y + i * size * 1.35)); return y + lines.length * size * 1.35;
    },
    pill(ctx, s, x, y) {
      ctx.font = '700 40px Outfit, Poppins, sans-serif'; const w = ctx.measureText(s).width + 70;
      ctx.fillStyle = '#FF570E'; ctx.beginPath(); ctx.roundRect(x, y - 52, w, 76, 38); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s, x + 35, y); return x + w + 20;
    },
    stat(ctx, n, label, x, y) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.beginPath(); ctx.roundRect(x, y, 430, 230, 36); ctx.fill();
      ctx.fillStyle = '#F3EEE8'; ctx.font = '800 96px Outfit, Poppins, sans-serif'; ctx.fillText(String(n), x + 40, y + 130);
      ctx.fillStyle = 'rgba(243,238,232,0.6)'; ctx.font = '600 34px Outfit, Poppins, sans-serif'; ctx.fillText(label, x + 40, y + 190);
    },
  };

  async function shareCard(dataUrl, text) {
    haptic('click');
    const s = sheet(`<img class="ux-share-img" src="${dataUrl}" alt=""/><button class="ux-btn" type="button" data-share>${I.share} Share</button>`, { title: 'Share card' });
    $('[data-share]', s.body).addEventListener('click', () => send('shareImage', { data: dataUrl, text: text || '' }));
  }

  async function roleCard() {
    await UX.loadClub(false);
    const m = UX.nextMeet();
    const roles = m ? UX.myRolesIn(m, UX.uid) : [];
    if (!m || !roles.length) { toast('You have no role at the next meet yet.'); return; }
    const url = await card(async (ctx) => {
      T.kicker(ctx, 'At the next meet I\'m', 640);
      let y = 780; roles.forEach((r) => { y = T.big(ctx, r, y, roles.length > 2 ? 96 : 130); });
      y += 40; T.body(ctx, m.title, y, 50, '#F3EEE8');
      T.body(ctx, `${dateLabel(m.date)} · ${UX.timeLabel(UX.meetStart(m))}`, y + 75);
      T.pill(ctx, 'Come watch 🎤', 90, 1560);
    });
    shareCard(url, `I'm ${roles.join(' & ')} at ${m.title} 🎤`);
  }

  async function rankCard() {
    await UX.loadClub(false);
    const board = UX.leaderboard(); const i = board.findIndex((r) => r.u.id === UX.uid);
    if (i < 0) { toast('Your rank will show once the leaderboard loads.'); return; }
    const r = board[i];
    const url = await card(async (ctx) => {
      T.kicker(ctx, 'Unscripted leaderboard', 620);
      ctx.fillStyle = '#FF570E'; ctx.font = '800 380px Outfit, Poppins, sans-serif'; ctx.fillText('#' + (i + 1), 70, 1000);
      T.body(ctx, `of ${board.length} members`, 1080, 48);
      T.stat(ctx, r.points, 'points', 90, 1200); T.stat(ctx, r.roles, 'roles', 560, 1200);
      T.pill(ctx, `🔥 ${UX.streakFor(UX.uid)}-meet streak`, 90, 1580);
    });
    shareCard(url, `I'm #${i + 1} on the Unscripted leaderboard 🏆`);
  }

  async function badgeCard(el) {
    const name = ($('.badge-name', el) || {}).textContent || 'Badge';
    const desc = ($('.badge-desc', el) || {}).textContent || '';
    const icon = $('.badge-icon i', el);
    let glyph = '', color = '#FFB74D', family = '"Font Awesome 6 Free"';
    if (icon) {
      const cs = getComputedStyle(icon, '::before');
      glyph = (cs.content || '').replace(/^["']|["']$/g, '');
      color = getComputedStyle(icon).color || color;
      family = getComputedStyle(icon).fontFamily || family;
    }
    const url = await card(async (ctx) => {
      T.kicker(ctx, 'Badge unlocked', 600);
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.beginPath(); ctx.arc(540, 900, 230, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 10; ctx.stroke();
      if (glyph && glyph !== 'none') { ctx.fillStyle = color; ctx.font = `900 200px ${family}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(glyph, 540, 905); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; }
      let y = T.big(ctx, name, 1290, 100);
      if (desc) T.body(ctx, desc, y + 10);
      T.pill(ctx, myName() || 'Unscripted', 90, 1640);
    });
    shareCard(url, `I just earned "${name}" at Unscripted 🏅`);
  }

  /* ───────────────────────── speech timer (admin, offline) ───────────────────────── */

  const PRESETS = [
    ['Table Topics', 60, 120], ['Prepared speech', 300, 420], ['Evaluation', 120, 180], ['Ice breaker', 240, 360],
  ];
  function speechTimer() {
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const s = sheet(`
      <div class="ux-timer" data-c="idle">
        <div class="ux-timer-top"><button class="ux-x" type="button" data-close aria-label="Close">✕</button><span data-label>Prepared speech · 5–7 min</span><button type="button" class="ux-timer-set" data-set>Change</button></div>
        <div class="ux-timer-time" data-time>0:00</div>
        <div class="ux-timer-hint" data-hint>Tap anywhere to start</div>
        <div class="ux-timer-bar"><span data-g></span><span data-y></span><span data-r></span></div>
        <div class="ux-timer-actions"><button type="button" data-reset>Reset</button></div>
        <div class="ux-timer-presets" hidden>
          ${PRESETS.map(([n, a, b], i) => `<button type="button" data-p="${i}"><b>${n}</b><small>${fmt(a)}–${fmt(b)}</small></button>`).join('')}
          <div class="ux-timer-custom"><input type="number" min="0.5" step="0.5" value="5" data-min/> to <input type="number" min="0.5" step="0.5" value="7" data-max/> min <button type="button" data-custom>Use</button></div>
        </div>
      </div>`, { full: true, dark: true, onClose: () => { clearInterval(tick); send('keepAwake', { on: false }); } });
    const root = $('.ux-timer', s.body);
    let min = 300, max = 420, startAt = 0, elapsed = 0, tick = 0, colour = 'idle';
    const mid = () => (min + max) / 2;
    const setPreset = (name, a, b) => {
      min = a; max = b;
      $('[data-label]', root).textContent = `${name} · ${fmt(a)}–${fmt(b)}`;
      $('[data-g]', root).style.flex = String(a); $('[data-y]', root).style.flex = String(mid() - a); $('[data-r]', root).style.flex = String(max - mid());
      $('.ux-timer-presets', root).hidden = true; reset();
    };
    const render = () => {
      const t = elapsed + (startAt ? (Date.now() - startAt) / 1000 : 0);
      $('[data-time]', root).textContent = fmt(t);
      const c = t >= max ? 'red' : t >= mid() ? 'yellow' : t >= min ? 'green' : (startAt || elapsed ? 'run' : 'idle');
      if (c !== colour) {
        colour = c; root.dataset.c = c;
        if (c === 'green' || c === 'yellow') haptic('heavy');
        if (c === 'red') haptic('celebrate');
      }
      if (t >= max + 30) $('[data-hint]', root).textContent = `Over by ${fmt(t - max)}`;
    };
    const toggle = () => {
      if (startAt) { elapsed += (Date.now() - startAt) / 1000; startAt = 0; clearInterval(tick); $('[data-hint]', root).textContent = 'Paused · tap to continue'; }
      else { startAt = Date.now(); tick = setInterval(render, 200); $('[data-hint]', root).textContent = 'Tap to pause'; }
      haptic('click'); render();
    };
    const reset = () => { clearInterval(tick); startAt = 0; elapsed = 0; colour = ''; $('[data-hint]', root).textContent = 'Tap anywhere to start'; render(); };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button, input');
      if (!b) { if ($('.ux-timer-presets', root).hidden) toggle(); return; }
      if (b.matches('[data-close]')) s.close();
      else if (b.matches('[data-reset]')) { reset(); haptic('tick'); }
      else if (b.matches('[data-set]')) { const p = $('.ux-timer-presets', root); p.hidden = !p.hidden; }
      else if (b.dataset.p) { const [n, a, z] = PRESETS[+b.dataset.p]; setPreset(n, a, z); }
      else if (b.matches('[data-custom]')) {
        const a = Math.round(parseFloat($('[data-min]', root).value) * 60), z = Math.round(parseFloat($('[data-max]', root).value) * 60);
        if (a > 0 && z > a) setPreset('Custom', a, z); else toast('Max must be more than min.');
      }
    });
    send('keepAwake', { on: true });
    setPreset('Prepared speech', 300, 420);
  }

  /* ───────────────────────── meet times (admin) ───────────────────────── */

  async function meetTimes() {
    await UX.loadClub(true);
    const def = club.settings.defaultMeetTime || '17:30';
    const up = club.events.filter(UX.isUpcoming).sort((a, b) => a.date - b.date);
    const s = sheet(`
      <p class="ux-note">Reminders and the "silence your phone?" nudge use these times.</p>
      <label class="ux-field"><span>Usual start time</span><input type="time" data-def value="${esc(def)}"/></label>
      ${up.length ? '<h4 class="ux-sub">Upcoming meets</h4>' : ''}
      ${up.map((e) => `<label class="ux-field"><span>${esc(e.title)}<small>${esc(dateLabel(e.date))}</small></span><input type="time" data-ev="${esc(e.id)}" value="${esc(e.startTime || '')}" placeholder="${esc(def)}"/></label>`).join('')}
      <button class="ux-btn" type="button" data-save>Save times</button>`, { title: 'Meet times' });
    $('[data-save]', s.body).addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const d = $('[data-def]', s.body).value;
        if (d && d !== def) await fs.set('settings/app', { defaultMeetTime: d });
        for (const inp of $$('[data-ev]', s.body)) {
          const ev = club.events.find((x) => x.id === inp.dataset.ev);
          if (ev && (ev.startTime || '') !== inp.value) await fs.set(`events/${ev.id}`, { startTime: inp.value });
        }
        haptic('success'); toast('Meet times saved ✅'); s.close(); UX.loadClub(true);
      } catch (err) { btn.disabled = false; btn.textContent = 'Save times'; toast('Couldn\'t save. Check your connection.'); }
    });
  }

  /* ───────────────────────── attendance helpers (admin page) ───────────────────────── */

  const attTrack = {};
  if (KIND === 'admin' && typeof window.setAttState === 'function') {
    const orig = window.setAttState;
    window.setAttState = function (uid, val) { attTrack[uid] = val; return orig.apply(this, arguments); };
  }
  function attStateOf(uid) {
    if (attTrack[uid]) return attTrack[uid];
    const p = document.getElementById(`attbtn-${uid}-present`), a = document.getElementById(`attbtn-${uid}-absent`);
    if (p && /76,\s*175,\s*80/.test(p.style.color)) return 'present';
    if (a && /244,\s*67,\s*54/.test(a.style.color)) return 'absent';
    return 'ineligible';
  }
  function pickedEvent() {
    const sel = $('#attEventSelect');
    if (sel && sel.value) return club.events.find((e) => e.id === sel.value) || { id: sel.value, title: sel.options[sel.selectedIndex].text };
    return null;
  }
  function meetForToday() {
    const t = istParts(Date.now());
    return club.events.find((e) => { const p = istParts(e.date); return p.y === t.y && p.m === t.m && p.d === t.d; }) || UX.nextMeet();
  }
  function selectEvent(ev) {
    const sel = $('#attEventSelect');
    if (sel && ev && sel.value !== ev.id && $$('option', sel).some((o) => o.value === ev.id)) { sel.value = ev.id; sel.dispatchEvent(new Event('change')); }
  }

  /* ───────────────────────── QR attendance ───────────────────────── */

  async function adminQr() {
    await UX.loadClub(false);
    const ev = pickedEvent() || meetForToday();
    if (!ev) { toast('Pick the meeting in "Meeting Event" first.'); return; }
    selectEvent(ev);
    const code = UX.autoId().slice(0, 10);
    try {
      await fs.set(`qrSessions/${ev.id}`, { code, eventId: ev.id, expiresAt: new Date(Date.now() + 3 * 3600e3), createdAt: new Date() });
    } catch (_) { toast('Couldn\'t start check-in. Check your connection.'); return; }
    const qr = await call('makeQr', { text: `unscripted:att:${ev.id}:${code}`, size: 720 }, 6000);
    let poll = 0;
    const s = sheet(`
      <div class="ux-qr">
        <p class="ux-note">Members open the app → <b>Scan attendance QR</b>. Check-in closes in 3 hours or when you stop it.</p>
        <div class="ux-qr-img">${qr && qr.dataUrl ? `<img src="${qr.dataUrl}" alt="QR code"/>` : 'QR unavailable'}</div>
        <h4>${esc(ev.title)}</h4>
        <div class="ux-qr-count"><b data-n>0</b> checked in</div>
        <div class="ux-qr-list" data-list></div>
        <button class="ux-btn ux-btn-ghost" type="button" data-stop>Stop check-in</button>
      </div>`, { title: 'Check-in QR', onClose: () => { clearInterval(poll); send('keepAwake', { on: false }); } });
    send('keepAwake', { on: true });
    const seen = new Set();
    const refresh = async () => {
      try {
        const rows = await fs.query({ from: [{ collectionId: 'attendanceCheckins' }], where: fs.where('eventId', 'EQUAL', ev.id) });
        const ok = rows.filter((r) => r.status === 'ok').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        ok.forEach((r) => {
          if (!seen.has(r.uid)) { seen.add(r.uid); if ((pickedEvent() || {}).id === ev.id) window.setAttState && window.setAttState(r.uid, 'present'); }
        });
        $('[data-n]', s.body).textContent = ok.length;
        $('[data-list]', s.body).innerHTML = ok.map((r) => `<span class="ux-chip">${avatar(UX.userById(r.uid) || { name: r.name }, 'ux-av ux-av-s')}${esc(r.name || '')}</span>`).join('');
      } catch (_) { /* try again next tick */ }
    };
    refresh(); poll = setInterval(refresh, 4000);
    $('[data-stop]', s.body).addEventListener('click', async () => {
      try { await fs.set(`qrSessions/${ev.id}`, { expiresAt: new Date() }); } catch (_) { /* expires anyway */ }
      send('keepAwake', { on: false });
      toast(`Check-in closed. ${seen.size} marked present: tap Save Meeting Attendance if you change anything else.`, 5000);
      s.close();
    });
  }

  async function memberScan() {
    haptic('click');
    const r = await call('scanQr', {});
    const m = r && r.text && /^unscripted:att:([^:]+):([^:]+)$/.exec(r.text);
    if (!r || !r.text) return;
    if (!m) { toast('That isn\'t an Unscripted attendance QR.'); haptic('heavy'); return; }
    const [, eventId, code] = m;
    const uid = UX.uid; const id = `${eventId}_${uid}`;
    toast('Checking you in…', 8000);
    const data = { eventId, uid, name: myName(), code, createdAt: new Date() };
    try { await fs.create('attendanceCheckins', id, data); } catch (e) {
      if (e.status === 409 || e.status === 403) {
        const old = await fs.get(`attendanceCheckins/${id}`).catch(() => null);
        if (old && old.status === 'ok') { toast('You\'re already checked in ✅'); haptic('success'); return; }
        try { await fs.del(`attendanceCheckins/${id}`); await fs.create('attendanceCheckins', id, data); } catch (_) { toast('Couldn\'t check in. Ask an admin to mark you.'); return; }
      } else { toast('No connection. Try again in a moment.'); return; }
    }
    for (let i = 0; i < 16; i++) {
      await UX.sleep(1200);
      const d = await fs.get(`attendanceCheckins/${id}`).catch(() => null);
      if (d && d.status === 'ok') { UX.celebrate('You\'re checked in ✅', 'Enjoy the meet!', 0.6); UX.loadClub(true); return; }
      if (d && d.status === 'rejected') { haptic('heavy'); toast(d.reason === 'expired' ? 'Check-in has closed for this meet.' : 'That QR isn\'t valid anymore. Ask the admin to show it again.', 4500); return; }
    }
    toast('Sent. It may take a minute to show on your attendance.');
  }

  /* ───────────────────────── tap-faces attendance (admin) ───────────────────────── */

  async function faceGrid() {
    const ev = pickedEvent();
    if (!ev) { const t = meetForToday(); if (t) selectEvent(t); }
    const evNow = pickedEvent();
    if (!evNow) { toast('Pick the meeting in "Meeting Event" first.'); return; }
    await UX.loadClub(false);
    const people = club.users.filter((u) => u.isActive && document.getElementById(`attrow-${u.id}`)).sort((a, b) => a.name.localeCompare(b.name));
    const state = {}; people.forEach((u) => { state[u.id] = attStateOf(u.id); });
    const s = sheet(`
      <p class="ux-note">Tap to mark present. Long-press for "not expected" (—). <b>${esc(evNow.title)}</b></p>
      <div class="ux-faces">${people.map((u) => `<button type="button" class="ux-face" data-uid="${esc(u.id)}">${avatar(u, 'ux-av ux-av-l')}<b>${esc(u.name.split(' ')[0])}</b></button>`).join('')}</div>
      <div class="ux-faces-foot"><span data-sum></span><button class="ux-btn" type="button" data-save>Save attendance</button></div>`, { title: 'Tap faces', full: true });
    const paint = () => {
      $$('.ux-face', s.body).forEach((b) => { b.dataset.s = state[b.dataset.uid]; });
      const n = (v) => Object.values(state).filter((x) => x === v).length;
      $('[data-sum]', s.body).innerHTML = `<b>${n('present')}</b> present · ${n('absent')} absent · ${n('ineligible')} —`;
    };
    const setS = (uid, v) => { state[uid] = v; window.setAttState(uid, v); paint(); };
    let press = 0, longDone = false;
    s.body.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.ux-face'); if (!b) return;
      longDone = false;
      press = setTimeout(() => { longDone = true; haptic('heavy'); setS(b.dataset.uid, 'ineligible'); }, 550);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => s.body.addEventListener(t, () => clearTimeout(press)));
    s.body.addEventListener('contextmenu', (e) => e.preventDefault());
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('.ux-face');
      if (b) { if (longDone) return; haptic('tick'); setS(b.dataset.uid, state[b.dataset.uid] === 'present' ? 'absent' : 'present'); return; }
      if (e.target.closest('[data-save]')) { s.close(); setTimeout(() => window.submitAttendanceChecklist && window.submitAttendanceChecklist(), 250); }
    });
    paint();
  }

  /* ───────────────────────── member profiles + kudos ───────────────────────── */

  function journeyOf(uid) {
    const out = [];
    club.events.filter((e) => UX.isPast(e)).sort((a, b) => b.date - a.date).forEach((e) => {
      (e.rolesDisplay || []).filter((r) => r && r.uid === uid).forEach((r) => out.push({ role: r.role, title: e.title, date: e.date }));
    });
    return out;
  }

  async function profile(u) {
    if (!u) return;
    await UX.loadClub(false);
    haptic('tick');
    const board = UX.leaderboard(); const rank = board.findIndex((r) => r.u.id === u.id) + 1;
    const st = UX.statsFor(u.id); const streak = UX.streakFor(u.id);
    const journey = journeyOf(u.id);
    const wins = (u.winBadges || []).filter((w) => w && w.category);
    const mentor = u.mentor ? UX.userById(u.mentor) : null;
    const me = u.id === UX.uid;
    const s = sheet(`
      <div class="ux-prof-head">${avatar(u, 'ux-av ux-av-xl')}<div><h3>${esc(u.name)}${me ? ' <em>you</em>' : ''}</h3>
        <small>${esc(u.pathway || 'Member')}${mentor ? ` · Mentor: ${esc(mentor.name)}` : ''}</small></div></div>
      <div class="ux-prof-stats">
        <div><b>${rank ? '#' + rank : '—'}</b><small>rank</small></div><div><b>${st.points}</b><small>points</small></div>
        <div><b>${st.speeches}</b><small>speeches</small></div><div><b>${streak}🔥</b><small>streak</small></div>
      </div>
      ${wins.length ? `<h4 class="ux-sub">Awards</h4><div class="ux-prof-wins">${wins.slice(0, 12).map((w) => `<span class="ux-chip">🏆 ${esc(w.category)}<small>${esc(w.meet || '')}</small></span>`).join('')}</div>` : ''}
      <h4 class="ux-sub">Journey</h4>
      ${journey.length ? `<div class="ux-journey">${journey.slice(0, 10).map((j) => `<div><i></i><b>${esc(j.role)}</b><small>${esc(j.title)} · ${esc(dateLabel(j.date))}</small></div>`).join('')}</div>`
        : '<p class="ux-note">No roles yet. Their journey starts at the next meet.</p>'}
      ${me || KIND !== 'member' ? '' : `<button class="ux-btn" type="button" data-kudos>${I.heart} Send kudos</button>`}`, {});
    const k = $('[data-kudos]', s.body);
    if (k) k.addEventListener('click', () => { s.close(); setTimeout(() => sendKudos(u), 260); });
  }

  const KUDOS_PRESETS = ['Great speech! 🎤', 'Loved your energy ⚡', 'So well organised 👏', 'That story hit hard 💛', 'Brilliant evaluation 🧠', 'You were so confident 🔥'];
  function sendKudos(u) {
    const s = sheet(`
      <div class="ux-kudos-to">${avatar(u)}<b>${esc(u.name)}</b></div>
      <div class="ux-chips">${KUDOS_PRESETS.map((p) => `<button type="button" class="ux-chip" data-p>${esc(p)}</button>`).join('')}</div>
      <textarea class="ux-input" maxlength="200" rows="3" placeholder="Say something nice… (only ${esc(u.name.split(' ')[0])} sees it)"></textarea>
      <button class="ux-btn" type="button" data-send>${I.heart} Send kudos</button>`, { title: 'Kudos' });
    const ta = $('textarea', s.body);
    s.body.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-p]'); if (p) { ta.value = p.textContent; haptic('tick'); return; }
      const b = e.target.closest('[data-send]'); if (!b) return;
      const msg = ta.value.trim().slice(0, 200);
      if (!msg) { toast('Write a short message or pick one.'); return; }
      b.disabled = true;
      try {
        await fs.create('kudos', UX.autoId(), { fromUid: UX.uid, fromName: myName(), toUid: u.id, toName: u.name, message: msg, createdAt: new Date() });
        s.close(); UX.celebrate('Kudos sent 💛', `${u.name.split(' ')[0]} will see it on their phone.`, 0.5);
      } catch (_) { b.disabled = false; toast('Couldn\'t send. Check your connection.'); }
    });
  }

  let kudosCache = [];
  function readKudosCache() { return UX.readJson(`ux-kudos:${UX.uid}`, []); }
  async function loadKudos() {
    try {
      const rows = await fs.query({ from: [{ collectionId: 'kudos' }], where: fs.where('toUid', 'EQUAL', UX.uid) });
      kudosCache = rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 50).map((k) => ({ id: k.id, fromUid: k.fromUid, fromName: k.fromName, message: k.message, createdAt: k.createdAt }));
      UX.writeJson(`ux-kudos:${UX.uid}`, kudosCache);
    } catch (_) { /* cached */ }
    return kudosCache;
  }
  const kudosSeenKey = () => `ux-kudos-seen:${UX.uid}`;
  const unseenKudos = () => { const seen = Number(localStorage.getItem(kudosSeenKey()) || 0); return kudosCache.filter((k) => (k.createdAt || 0) > seen); };
  async function kudosInbox() {
    await loadKudos();
    try { localStorage.setItem(kudosSeenKey(), String(Date.now())); } catch (_) { /* ignore */ }
    sheet(kudosCache.length
      ? `<div class="ux-kudos-list">${kudosCache.map((k) => `<div class="ux-kudo">${avatar(UX.userById(k.fromUid) || { name: k.fromName })}<div><b>${esc(k.fromName)}</b><p>${esc(k.message)}</p><small>${esc(dateLabel(k.createdAt))}</small></div></div>`).join('')}</div>`
      : '<p class="ux-note">No kudos yet. Send one first: tap anyone on the leaderboard 💛</p>', { title: 'Kudos for you' });
  }
  async function kudosPopups() {
    await loadKudos();
    const fresh = unseenKudos();
    if (!fresh.length) return;
    try { localStorage.setItem(kudosSeenKey(), String(Date.now())); } catch (_) { /* ignore */ }
    const k = fresh[0];
    const s = sheet(`<div class="ux-kudos-pop">${avatar(UX.userById(k.fromUid) || { name: k.fromName }, 'ux-av ux-av-xl')}<span>💛 Kudos from</span><h3>${esc(k.fromName)}</h3><p>“${esc(k.message)}”</p>
      ${fresh.length > 1 ? `<small>+${fresh.length - 1} more</small>` : ''}<button class="ux-btn" type="button" data-all>${fresh.length > 1 ? 'See all' : 'Thanks!'}</button></div>`, {});
    UX.haptic('celebrate'); UX.confetti(0.5);
    $('[data-all]', s.body).addEventListener('click', () => { s.close(); if (fresh.length > 1) setTimeout(kudosInbox, 260); });
  }

  function bindProfiles() {
    document.addEventListener('click', (e) => {
      if (KIND !== 'member') return;
      const t = e.target.closest('.ux-pod, .ux-rank-row, .chat-msg-name, .ux-roster-list > div');
      if (!t) return;
      let name = t.dataset.name;
      if (!name && t.classList.contains('chat-msg-name')) name = t.textContent;
      if (!name && t.parentElement && t.parentElement.classList.contains('ux-roster-list')) { const sp = t.querySelectorAll('span'); name = sp.length > 1 ? sp[sp.length - 1].textContent : ''; }
      const u = UX.userByName(name);
      if (u) { e.preventDefault(); e.stopPropagation(); profile(u); }
    }, true);
  }

  /* ───────────────────────── feedback trends (member) ───────────────────────── */

  const FB = ['Content', 'Clarity of Speech', 'Fluency', 'Expression & Gestures', 'Pace & Pauses', 'Creativity', 'Organization', 'X-Factor'];
  async function feedbackTrends() {
    const sec = document.getElementById('section-analysis');
    if (!sec || KIND !== 'member') return;
    let box = $('.ux-trends', sec);
    if (!box) {
      box = document.createElement('div'); box.className = 'card ux-trends';
      const first = $('.card', sec); sec.insertBefore(box, first || null);
    }
    const cached = UX.readJson(`ux-trends:${UX.uid}`, null);
    const draw = (rows) => {
      const byEvent = {};
      rows.forEach((f) => { (byEvent[f.eventId] = byEvent[f.eventId] || []).push(f); });
      const date = (id) => { const e = club.events.find((x) => x.id === id); return e ? e.date : 0; };
      const evs = Object.keys(byEvent).sort((a, b) => date(a) - date(b));
      if (evs.length < 2) {
        box.innerHTML = `<h3>Your trends</h3><p class="ux-note">${evs.length ? 'After your next speech with feedback, you\'ll see how each skill moved.' : 'Trends appear once you have feedback from two speeches.'}</p>`;
        return;
      }
      const avg = (list, i) => { const v = list.map((f) => Number((f.ratings || {})[i])).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const latest = byEvent[evs[evs.length - 1]];
      const earlier = evs.slice(0, -1).flatMap((id) => byEvent[id]);
      const lines = FB.map((name, i) => ({ name, a: avg(earlier, i), b: avg(latest, i) })).filter((l) => l.a != null && l.b != null);
      lines.sort((x, y) => (y.b - y.a) - (x.b - x.a));
      const best = lines[0];
      const headline = best && best.b - best.a >= 0.1 ? `Your ${best.name.toLowerCase()} improved from ${best.a.toFixed(1)} → ${best.b.toFixed(1)} 📈` : 'Holding steady across your skills. Keep going.';
      box.innerHTML = `<h3>Your trends</h3><p class="ux-trend-head">${esc(headline)}</p>
        <div class="ux-trend-list">${lines.map((l) => { const d = l.b - l.a; const cls = d >= 0.1 ? 'up' : d <= -0.1 ? 'down' : 'flat';
          return `<div class="ux-trend ${cls}"><span>${esc(l.name)}</span><small>${l.a.toFixed(1)} → <b>${l.b.toFixed(1)}</b></small><i>${cls === 'up' ? '▲' : cls === 'down' ? '▼' : '•'} ${Math.abs(d).toFixed(1)}</i></div>`; }).join('')}</div>
        <p class="ux-note">Latest speech vs. your earlier ones · ${evs.length} speeches with feedback</p>`;
    };
    if (cached) draw(cached);
    try {
      const rows = await fs.query({ from: [{ collectionId: 'feedback' }], where: fs.where('speakerUid', 'EQUAL', UX.uid) });
      const slim = rows.map((f) => ({ eventId: f.eventId, ratings: f.ratings || {} }));
      UX.writeJson(`ux-trends:${UX.uid}`, slim);
      draw(slim);
    } catch (_) { if (!cached) box.innerHTML = '<h3>Your trends</h3><p class="ux-note">Trends will load when you\'re online.</p>'; }
  }

  /* ───────────────────────── month in review ───────────────────────── */

  function monthStats(y, m) {
    const uid = UX.uid;
    const inMonth = club.events.filter((e) => { const p = istParts(e.date); return p.y === y && p.m === m && e.date <= Date.now(); });
    const st = UX.statsFor(uid, inMonth, 0);
    const eligible = inMonth.filter((e) => !(e.ineligible || []).includes(uid)).length;
    const roleNames = []; inMonth.forEach((e) => (e.rolesDisplay || []).forEach((r) => { if (r && r.uid === uid) roleNames.push(r.role); }));
    const titles = new Set(inMonth.map((e) => e.title));
    const awards = ((club.me && club.me.winBadges) || []).filter((w) => w && w.category && titles.has(w.meet)).map((w) => w.category);
    return { y, m, meets: inMonth.length, eligible, ...st, roleNames, awards };
  }

  async function monthReview(which) {
    await UX.loadClub(false);
    const now = istParts(Date.now());
    let y = now.y, m = now.m;
    if (which !== 'this') { m -= 1; if (m < 0) { m = 11; y -= 1; } }
    const r = monthStats(y, m);
    const month = MONTHS[m];
    const uniq = [...new Set(r.roleNames)];
    const slides = [
      { k: 'Your month', t: `${month} at Unscripted`, d: `${myName().split(' ')[0] || 'Hey'}, here's how it went.` },
      { k: 'Speeches', t: String(r.speeches), d: r.speeches ? `prepared speech${r.speeches > 1 ? 'es' : ''} delivered. ${r.tt ? `Plus ${r.tt} table topic${r.tt > 1 ? 's' : ''}.` : ''}` : (r.tt ? `No prepared speech, but ${r.tt} table topic${r.tt > 1 ? 's' : ''}.` : 'No speech this month. Next month is yours.') },
      { k: 'Roles', t: String(r.roles + r.speeches), d: uniq.length ? uniq.slice(0, 5).join(' · ') : 'Volunteer for a role at the next meet.' },
      { k: 'Best award', t: r.awards[0] || '—', d: r.awards.length ? (r.awards.length > 1 ? `and ${r.awards.length - 1} more 🏆` : 'Voted by the club 🏆') : 'Awards are voted at each meet. You\'re next.' },
      { k: 'Attendance', t: `${r.attended}/${r.eligible || r.meets}`, d: r.eligible && r.attended === r.eligible ? 'Perfect attendance! 🔥' : `meets attended · ${r.points} points earned` },
    ];
    let i = 0, timer = 0;
    const s = sheet(`<div class="ux-story"><div class="ux-story-bars">${slides.map(() => '<span><i></i></span>').join('')}<span><i></i></span></div>
      <button class="ux-x" type="button" data-close aria-label="Close">✕</button><div class="ux-story-slide" data-slide></div>
      <div class="ux-story-nav"><button type="button" data-prev aria-label="Back"></button><button type="button" data-next aria-label="Next"></button></div></div>`,
    { full: true, dark: true, onClose: () => clearTimeout(timer) });
    const show = () => {
      clearTimeout(timer);
      $$('.ux-story-bars > span', s.body).forEach((b, k) => { b.className = k < i ? 'done' : k === i ? 'on' : ''; });
      const slide = $('[data-slide]', s.body);
      const story = $('.ux-story', s.body);
      if (story && window.UXArt) {
        const kinds = ['arches', 'orbit', 'curve', 'grid', 'cutout', 'split', 'nest', 'waves'];
        story.style.setProperty('--art', window.UXArt.url(kinds[i % kinds.length], i + 3, { w: 400, h: 520, tone: 'clear', quiet: true }));
      }
      if (i < slides.length) {
        const sl = slides[i];
        slide.innerHTML = `<small>${esc(sl.k)}</small><h2 class="${sl.t.length > 8 ? 'long' : ''}">${esc(sl.t)}</h2><p>${esc(sl.d)}</p>`;
        timer = setTimeout(() => { i++; show(); }, 4200);
        if (i === slides.length - 1 && r.eligible && r.attended === r.eligible) UX.confetti(0.6);
      } else {
        slide.innerHTML = `<small>That was ${esc(month)}</small><h2>Share your month</h2><p>Post it on your story or the club group.</p><button class="ux-btn" type="button" data-share>${I.share} Share my month</button>
          ${which !== 'this' ? '<button class="ux-btn ux-btn-ghost" type="button" data-this>See this month so far</button>' : ''}`;
        haptic('success');
      }
      slide.classList.remove('in'); void slide.offsetWidth; slide.classList.add('in');
    };
    s.body.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close]')) { s.close(); return; }
      if (e.target.closest('[data-prev]')) { i = Math.max(0, i - 1); haptic('tick'); show(); return; }
      if (e.target.closest('[data-next]')) { if (i < slides.length) { i++; haptic('tick'); show(); } return; }
      if (e.target.closest('[data-this]')) { s.close(); setTimeout(() => monthReview('this'), 260); return; }
      if (e.target.closest('[data-share]')) {
        const url = await card(async (ctx) => {
          T.kicker(ctx, `My ${month} at Unscripted`, 560);
          T.stat(ctx, r.speeches, 'speeches', 90, 640); T.stat(ctx, r.roles + r.speeches, 'roles', 560, 640);
          T.stat(ctx, `${r.attended}/${r.eligible || r.meets}`, 'meets attended', 90, 910); T.stat(ctx, r.points, 'points', 560, 910);
          let y = 1260;
          if (r.awards[0]) { T.kicker(ctx, 'Best award', y); y = T.big(ctx, '🏆 ' + r.awards[0], y + 110, 84); }
          else if (uniq.length) { T.kicker(ctx, 'Roles played', y); T.body(ctx, uniq.slice(0, 5).join(' · '), y + 70, 46, '#F3EEE8'); }
          T.pill(ctx, myName() || 'Unscripted', 90, 1660);
        });
        send('shareImage', { data: url, text: `My ${month} at Unscripted 🎤` });
      }
    });
    show();
  }

  /* ───────────────────────── chat polls ───────────────────────── */

  const polls = {}; // msgId -> { question, options } | false
  const votes = {}; // msgId -> { at, list: [{uid, option}] }
  async function createPoll() {
    const s = sheet(`
      <input class="ux-input" data-q maxlength="140" placeholder="Ask a question…"/>
      <div data-opts>${[1, 2, 3].map((n) => `<input class="ux-input" data-o maxlength="60" placeholder="Option ${n}"/>`).join('')}</div>
      <button type="button" class="ux-link" data-add>+ Add option</button>
      <button class="ux-btn" type="button" data-send>${I.poll} Post poll</button>`, { title: 'New poll' });
    s.body.addEventListener('click', async (e) => {
      if (e.target.closest('[data-add]')) {
        const box = $('[data-opts]', s.body);
        if ($$('[data-o]', box).length < 6) { box.insertAdjacentHTML('beforeend', `<input class="ux-input" data-o maxlength="60" placeholder="Option ${$$('[data-o]', box).length + 1}"/>`); }
        return;
      }
      const b = e.target.closest('[data-send]'); if (!b) return;
      const q = $('[data-q]', s.body).value.trim();
      const opts = $$('[data-o]', s.body).map((x) => x.value.trim()).filter(Boolean).slice(0, 6);
      if (!q || opts.length < 2) { toast('Add a question and at least two options.'); return; }
      b.disabled = true;
      const nums = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];
      const text = `📊 Poll: ${q}\n${opts.map((o, i) => `${nums[i]} ${o}`).join('\n')}\n(Vote in the Unscripted app)`;
      const id = UX.autoId();
      try {
        await fs.create('chatMessages', id, {
          senderUid: UX.uid, senderName: myName(), senderPhoto: (club.me && club.me.photoUrl) || '', text,
          createdAt: new Date(), replyTo: null, mentions: [], poll: { question: q, options: opts },
        });
        polls[id] = { question: q, options: opts };
        haptic('success'); s.close();
      } catch (_) { b.disabled = false; toast('Couldn\'t post the poll.'); }
    });
  }
  async function pollDef(id) {
    if (id in polls) return polls[id];
    polls[id] = null;
    try { const d = await fs.get(`chatMessages/${id}`); polls[id] = d && d.poll && Array.isArray(d.poll.options) ? d.poll : false; } catch (_) { delete polls[id]; }
    return polls[id];
  }
  async function pollVotes(id, force) {
    const v = votes[id];
    if (v && !force && Date.now() - v.at < 6000) return v.list;
    if (v && v.loading) return v.list;
    votes[id] = { at: v ? v.at : 0, list: v ? v.list : [], loading: true };
    try {
      const rows = await fs.query({ from: [{ collectionId: 'pollVotes' }], where: fs.where('msgId', 'EQUAL', id) });
      votes[id] = { at: Date.now(), list: rows.map((r) => ({ uid: r.uid, option: r.option })) };
    } catch (_) { votes[id].loading = false; }
    return votes[id].list;
  }
  function pollHtml(id, p) {
    const list = (votes[id] || {}).list || [];
    const total = list.length; const mine = (list.find((x) => x.uid === UX.uid) || {}).option;
    return `<div class="ux-poll" data-poll="${esc(id)}"><b>📊 ${esc(p.question)}</b>${p.options.map((o, i) => {
      const n = list.filter((x) => x.option === i).length; const pct = total ? Math.round((n / total) * 100) : 0;
      return `<button type="button" class="ux-poll-opt ${mine === i ? 'mine' : ''}" data-opt="${i}"><i style="width:${mine != null ? pct : 0}%"></i><span>${esc(o)}</span>${mine != null ? `<small>${pct}%</small>` : ''}</button>`;
    }).join('')}<small class="ux-poll-n">${total} vote${total === 1 ? '' : 's'}${mine != null ? ' · tap to change' : ''}</small></div>`;
  }
  function decoratePolls() {
    const box = document.getElementById('chatMessagesContainer'); if (!box) return;
    $$('[id^="msg-"]', box).forEach(async (m) => {
      const textEl = $('.chat-msg-text', m);
      if (!textEl || !/^📊 Poll:/.test(textEl.textContent.trim())) return;
      const id = m.id.slice(4);
      const p = await pollDef(id);
      if (!p) return;
      const render = () => {
        const old = $('.ux-poll', m);
        const html = pollHtml(id, p);
        if (old) { if (old.outerHTML !== html) old.outerHTML = html; } else { textEl.classList.add('ux-poll-src'); textEl.insertAdjacentHTML('afterend', html); }
      };
      render();
      const before = (votes[id] || {}).at;
      await pollVotes(id);
      if ((votes[id] || {}).at !== before) render();
    });
  }
  function setupPolls() {
    const row = $('#section-chat .chat-input-row');
    if (!row || $('.ux-poll-btn', row)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ux-poll-btn'; b.setAttribute('aria-label', 'Create poll'); b.innerHTML = I.poll;
    b.addEventListener('click', createPoll);
    row.insertBefore(b, $('#chatInput', row));
    const box = document.getElementById('chatMessagesContainer');
    if (box) { let t; new MutationObserver(() => { clearTimeout(t); t = setTimeout(decoratePolls, 120); }).observe(box, { childList: true, subtree: true }); }
    document.addEventListener('click', async (e) => {
      const o = e.target.closest('.ux-poll-opt'); if (!o) return;
      const id = o.closest('[data-poll]').dataset.poll; const option = Number(o.dataset.opt);
      haptic('click');
      const v = votes[id] || (votes[id] = { at: 0, list: [] });
      v.list = v.list.filter((x) => x.uid !== UX.uid).concat({ uid: UX.uid, option });
      decoratePolls();
      try { await fs.set(`pollVotes/${id}_${UX.uid}`, { msgId: id, uid: UX.uid, option, updatedAt: new Date() }); await pollVotes(id, true); decoratePolls(); }
      catch (_) { toast('Vote not saved. Check your connection.'); }
    });
    setInterval(() => { if (!document.hidden && $('#section-chat.active')) decoratePolls(); }, 6000);
  }

  /* ───────────────────────── buttons inside the dashboards ───────────────────────── */

  function actionBtn(label, icon, onClick, cls = '') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ux-action ' + cls; b.innerHTML = `${icon}<span>${label}</span>`;
    b.addEventListener('click', onClick);
    return b;
  }

  function memberUi() {
    // Progress: "Share my role" under the roster when I have one; QR check-in on meet day.
    const prog = document.getElementById('section-progress');
    if (prog && !$('.ux-actions', prog)) {
      const bar = document.createElement('div'); bar.className = 'ux-actions';
      const scan = actionBtn('Scan attendance QR', I.qr, memberScan, 'ux-scan');
      const share = actionBtn('Share my role', I.share, roleCard, 'ux-share-role');
      const review = actionBtn('Month in review', I.story, () => monthReview(), 'ux-review');
      bar.append(scan, share, review);
      const hero = $('.ux-hero', prog);
      (hero ? hero.parentNode : prog).insertBefore(bar, hero ? hero.nextSibling : prog.firstChild);
      UX.onClub(() => {
        const m = UX.nextMeet(); const today = istParts(Date.now());
        const isToday = m && (() => { const p = istParts(m.date); return p.y === today.y && p.m === today.m && p.d === today.d; })();
        scan.hidden = !isToday;
        share.hidden = !(m && UX.myRolesIn(m, UX.uid).length);
        review.hidden = today.d > 7;
        bar.hidden = scan.hidden && share.hidden && review.hidden;
      });
    }
    // Leaderboard: share my rank.
    const lb = document.getElementById('section-leaderboard');
    if (lb && !$('.ux-share-rank', lb)) {
      const rank = $('.ux-rank', lb);
      const b = actionBtn('Share my rank', I.share, rankCard, 'ux-share-rank');
      if (rank) rank.after(b); else lb.appendChild(b);
    }
    // Achievements: tap an earned badge to share it.
    const ach = document.getElementById('section-achievements');
    if (ach) {
      ach.classList.add('ux-badges-share');
      ach.addEventListener('click', (e) => {
        const b = e.target.closest('.badge-item');
        if (b && !$('.badge-lock', b)) badgeCard(b);
      });
      const sub = $('.section-sub', ach);
      if (sub && !$('.ux-hint', ach)) sub.insertAdjacentHTML('afterend', '<p class="ux-hint">Tap any badge you\'ve earned to share it ✨</p>');
    }
    bindProfiles();
    setupPolls();
    feedbackTrends();
    // Refresh trends when Analysis is opened.
    const an = document.getElementById('section-analysis');
    if (an) new MutationObserver(() => { if (an.classList.contains('active')) feedbackTrends(); }).observe(an, { attributes: true, attributeFilter: ['class'] });
  }

  function adminUi() {
    const att = document.getElementById('section-attendance');
    if (att && !$('.ux-actions', att)) {
      const bar = document.createElement('div'); bar.className = 'ux-actions ux-actions-admin';
      bar.append(actionBtn('Check-in QR', I.qr, adminQr), actionBtn('Tap faces', I.faces, faceGrid));
      const sub = $('.section-sub', att) || $('.section-title', att);
      if (sub) sub.after(bar); else att.prepend(bar);
    }
  }

  /* ───────────────────────── Arena prize check (admins) ───────────────────────── */
  // Prize weeks for the Arena's leagues: turn them on or off, look over the top
  // speakers' fair-play numbers, verify or disqualify. Talks to two Cloud
  // Functions with the admin's own sign-in (they check the admin role).

  const FN = 'https://asia-south1-unscripted-website.cloudfunctions.net/';
  async function callable(name, data) {
    const res = await fetch(FN + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await UX.idToken() },
      body: JSON.stringify({ data }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) { const e = new Error((j.error && j.error.message) || 'Server error'); e.status = j.error && j.error.status; throw e; }
    return j.result;
  }
  const RISK = { clean: ['Looks fair', '#16A34A'], check: ['Worth a check', '#D97706'], suspicious: ['Suspicious', '#DC2626'], none: ['No rounds yet', '#8A8178'] };
  const WHY = { lips: 'lips didn\'t move with the voice', camera: 'camera off', face: 'face not in view', content: 'random words or off script', pack: 'no speech pack', forge: 'Word Forge not said aloud', old: 'old app version' };
  const NOTE = { lips: 'weak lip match', ai: 'chatbot-style phrases', looking: 'looking away while speaking', content: 'off topic or unclear' };
  const FLAG = { overlap: 'overlapping rounds', rate: 'over 40 rounds an hour', short: 'very short rounds', cap: 'more XP than the round length allows' };
  const GAME = { audience: 'Living Audience', flight: 'Flight', pause: 'Pause', mines: 'Filler Mines', racer: 'Pace Racer', hotseat: 'Hot Seat', forge: 'Word Forge' };
  const pzTime = (ms) => new Date(ms).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

  async function prizeCheck() {
    let which = 'this';
    let data = null;
    const s = sheet('<div class="ux-pz" data-root></div>', { title: 'Arena prize check', full: true });
    const root = $('[data-root]', s.body);

    async function load() {
      root.innerHTML = '<div class="ux-pz-wait"><span></span>Loading the leagues…</div>';
      try { data = await callable('arenaPrizeReport', { week: which }); render(); } catch (e) {
        root.innerHTML = `<p class="ux-note">${esc(e.status === 'PERMISSION_DENIED' ? 'Only club admins can open Prize check.' : 'Couldn\'t load it. Check your connection and try again.')}</p><button class="ux-btn ux-btn-ghost" type="button" data-retry>Try again</button>`;
        $('[data-retry]', root).addEventListener('click', load);
      }
    }

    function row(r, i) {
      const [label, color] = RISK[r.sum.risk] || RISK.none;
      const m = r.mark;
      const cam = r.sum.rounds ? Math.round(r.sum.cam / r.sum.rounds * 100) : 0;
      return `<div class="ux-pz-row" data-i="${i}">
        <button class="ux-pz-top" type="button" data-open><span class="rk">${i + 1}</span><span class="av">${esc(r.avatar || '🙂')}</span>
          <span class="nm"><b>${esc(r.name)}${r.club ? ' ⭐' : ''}</b><small>${esc((data.tiers || [])[r.tier] || '')} · ${r.sum.rounds} rounds · ${r.sum.counted} counted${r.sum.rounds ? ` · camera ${cam}%` : ''}</small></span>
          <span class="xp">${r.xp}<small>XP</small></span></button>
        <div class="ux-pz-pills"><span class="ux-pz-pill" style="--c:${color}">${label}</span>${m ? `<span class="ux-pz-pill" style="--c:${m.s === 'dq' ? '#DC2626' : '#16A34A'}">${m.s === 'dq' ? 'Disqualified' : 'Verified'}${m.byName ? ' · ' + esc(m.byName) : ''}</span>` : r.dq ? '<span class="ux-pz-pill" style="--c:#DC2626">Disqualified</span>' : ''}</div>
        <div class="ux-pz-more" hidden></div></div>`;
    }
    function details(r) {
      const S = r.sum;
      const list = (obj, names) => Object.entries(obj).map(([k, n]) => `<li>${esc(names[k] || k)} <b>× ${n}</b></li>`).join('');
      const line = (x) => {
        const st = x.ok === 'no' ? ['✕', '#DC2626', WHY[x.why] || x.why] : x.ok === 'rv' ? ['!', '#D97706', String(x.why || '').split(',').map((k) => NOTE[k] || k).join(', ')] : x.ok === 'ok' ? ['✓', '#16A34A', ''] : ['·', '#8A8178', 'before the prize week'];
        const bits = [st[2], x.f ? FLAG[x.f] : '', x.cv && x.cv !== 'na' && x.cv !== 'none' ? 'content: ' + x.cv : '', x.ls >= 0 ? 'lip match ' + Math.round(x.ls * 100) : ''].filter(Boolean).join(' · ');
        return `<div class="ux-pz-round"><i style="--c:${st[1]}">${st[0]}</i><span><b>${esc(GAME[x.g] || x.g)}</b> · ${x.lx}${x.lx !== x.x ? ' of ' + x.x : ''} XP · ${esc(pzTime(x.at))}${bits ? `<small>${esc(bits)}</small>` : ''}</span></div>`;
      };
      return `<p class="ux-pz-mail">${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a> · ` : ''}Level ${r.level} · ${S.days} day${S.days === 1 ? '' : 's'} played · ${S.speakMin} min speaking</p>
        <div class="ux-pz-stats"><div><b>${S.fc >= 0 ? Math.round(S.fc * 100) + '%' : '—'}</b><small>face in view</small></div><div><b>${S.ls >= 0 ? Math.round(S.ls * 100) : '—'}</b><small>lip match (of 100)</small></div><div><b>${S.counted}/${S.rounds}</b><small>rounds counted</small></div></div>
        ${Object.keys(S.notCounted).length ? `<h5>Not counted</h5><ul>${list(S.notCounted, WHY)}</ul>` : ''}
        ${Object.keys(S.notes).length ? `<h5>Worth a look</h5><ul>${list(S.notes, NOTE)}</ul>` : ''}
        ${Object.keys(S.flags).length ? `<h5>Timing</h5><ul>${list(S.flags, FLAG)}</ul>` : ''}
        ${r.recent.length ? `<h5>Recent rounds</h5><div class="ux-pz-rounds">${r.recent.slice(0, 15).map(line).join('')}</div>` : ''}
        <div class="ux-pz-acts"><button class="ux-btn" type="button" data-mark="ok">Verified ✓</button><button class="ux-btn ux-btn-ghost ux-pz-dq" type="button" data-mark="dq">Disqualify</button></div>
        ${r.mark || r.dq ? '<button class="ux-link" type="button" data-mark="">Clear the mark</button>' : ''}`;
    }

    function render() {
      const d = data, pz = d.prize || {};
      const since = pz.on && pz.since ? new Date(pz.since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '';
      root.innerHTML = `<div class="ux-pz-mode ${pz.on ? 'on' : ''}">
          <b>${pz.on ? '🏆 Prize week is on' : 'Prize week is off'}</b>
          <small>${pz.on ? `Since ${esc(since)}. League points only come from rounds that pass the fair-play checks, up to ${pz.dayCap} a day.` : 'Turn it on for weeks with prizes. Rounds then count for the league only with the camera on and the speech pack in.'}</small>
          ${pz.on ? `<label class="ux-field"><span>League XP a day</span><select data-cap>${[300, 500, 800, 1200].map((v) => `<option value="${v}" ${v === pz.dayCap ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
          <button class="ux-btn ${pz.on ? 'ux-btn-ghost' : ''}" type="button" data-mode>${pz.on ? 'Turn off prize week' : 'Turn on prize week'}</button></div>
        <details class="ux-pz-how"><summary>What gets checked</summary><ul>
          <li><b>Lips move with the voice.</b> The front camera checks on the phone, so a recording or an AI voice from another device doesn't count.</li>
          <li><b>Real sentences.</b> The offline speech pack checks that the words make sense, on the topic or the script.</li>
          <li><b>Possible timing.</b> Rounds can't overlap, there are at most 40 an hour, and XP has to fit the round's length.</li>
          <li><b>Hints for you.</b> Chatbot-style phrases, or looking away while speaking (reading from another screen?).</li></ul>
          <p>This stops most cheating, but the app's code is public, so a determined programmer could fake what the app reports. Before giving prizes, watch the top speakers play one round live.</p></details>
        <div class="ux-chips"><button class="ux-chip ${which === 'this' ? 'on' : ''}" type="button" data-w="this">This week</button><button class="ux-chip ${which === 'last' ? 'on' : ''}" type="button" data-w="last">Last week</button></div>
        <h4 class="ux-sub">Top speakers · ${d.players} in the leagues</h4>
        ${d.rows.length ? d.rows.map(row).join('') : '<p class="ux-note">No league rounds yet.</p>'}`;
    }

    root.addEventListener('click', async (e) => {
      const w = e.target.closest('[data-w]');
      if (w && w.dataset.w !== which) { which = w.dataset.w; haptic('tick'); load(); return; }
      const mode = e.target.closest('[data-mode]');
      if (mode) {
        mode.disabled = true;
        try {
          const on = !(data.prize && data.prize.on);
          await callable('arenaPrizeMark', { action: 'mode', on });
          haptic('success'); toast(on ? 'Prize week is on 🏆' : 'Prize week is off'); load();
        } catch (err) { mode.disabled = false; toast('Couldn\'t change it. Check your connection.'); }
        return;
      }
      const open = e.target.closest('[data-open]');
      if (open) {
        const box = open.parentElement, more = $('.ux-pz-more', box);
        if (more.hidden) { more.innerHTML = details(data.rows[Number(box.dataset.i)]); more.hidden = false; } else more.hidden = true;
        haptic('tick');
        return;
      }
      const mk = e.target.closest('[data-mark]');
      if (mk) {
        const box = mk.closest('.ux-pz-row'), r = data.rows[Number(box.dataset.i)];
        const status = mk.dataset.mark;
        if (status === 'dq' && !mk.dataset.sure) { mk.dataset.sure = '1'; mk.textContent = 'Tap again to disqualify'; return; }
        mk.disabled = true;
        try {
          await callable('arenaPrizeMark', { action: 'mark', week: which, pid: r.pid, group: r.group, status });
          haptic('success'); toast(status === 'dq' ? `${r.name} is out of this week's prize league` : status === 'ok' ? `${r.name} verified ✓` : 'Mark cleared');
          load();
        } catch (err) { mk.disabled = false; toast(err.message && err.status === 'NOT_FOUND' ? err.message : 'Couldn\'t save. Check your connection.'); }
      }
    });
    root.addEventListener('change', async (e) => {
      const cap = e.target.closest('[data-cap]');
      if (!cap) return;
      try { await callable('arenaPrizeMark', { action: 'mode', on: true, dayCap: Number(cap.value) }); toast(`Up to ${cap.value} league XP a day`); load(); } catch (_) { toast('Couldn\'t change it. Check your connection.'); }
    });
    load();
  }

  /* ───────────────────────── More menu + routing ───────────────────────── */

  if (KIND === 'admin') {
    addMore({ key: 'timer', group: 'Meetings', label: 'Speech timer', icon: I.timer, onClick: speechTimer });
    addMore({ key: 'meettimes', group: 'Meetings', label: 'Meet times', icon: I.clock, onClick: meetTimes });
    addMore({ key: 'checkin', group: 'Members & points', label: 'Check-in QR', icon: I.qr, onClick: () => { UX.D.goSection && UX.D.goSection('attendance'); setTimeout(adminQr, 300); } });
    addMore({ key: 'prize', group: 'Members & points', label: 'Arena prize check', icon: I.crown, onClick: prizeCheck });
  }
  if (KIND === 'member') {
    addMore({ key: 'kudos', group: 'Club life', label: 'Kudos', icon: I.heart, onClick: kudosInbox, badge: () => unseenKudos().length || '' });
    addMore({ key: 'month', group: 'Practice & progress', label: 'Month in review', icon: I.story, onClick: () => monthReview() });
    addMore({ key: 'scan', group: 'Club life', label: 'Scan check-in QR', icon: I.qr, onClick: memberScan });
  }

  function route(target) {
    if (target === 'kudos' && KIND === 'member') { kudosInbox(); return true; }
    if (target === 'review' && KIND === 'member') { monthReview(); return true; }
    if (target === 'timer' && KIND === 'admin') { speechTimer(); return true; }
    if (target === 'prize' && KIND === 'admin') { prizeCheck(); return true; }
    if (target === 'scan' && KIND === 'member') { memberScan(); return true; }
    return false;
  }

  window.UXTools = { route, prizeCheck, speechTimer, meetTimes, adminQr, memberScan, faceGrid, profile, sendKudos, kudosInbox, monthReview, roleCard, rankCard, badgeCard, createPoll, feedbackTrends };

  (async function init() {
    const u = await UX.user();
    if (!u) return;
    if (KIND === 'member') { kudosCache = readKudosCache(); memberUi(); setTimeout(kudosPopups, 3000); }
    if (KIND === 'admin') adminUi();
  })();
})();
