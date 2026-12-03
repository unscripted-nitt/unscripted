// Unscripted app: phone layout for the website's dashboards.
//
// The Android app loads this on the member, admin and guest dashboards. The
// website itself is unchanged and still does all the work (Firebase,
// progress, leaderboard, chat, admin tools). This file only rearranges what
// the website draws: an app header, a bottom tab bar, a "More" sheet built
// from the dashboard's own menu, a progress home card, a ranked leaderboard,
// sheet-style dialogs and back-button support.
(function () {
  'use strict';
  if (window.__uxDashLoaded) return;
  window.__uxDashLoaded = true;

  const root = document.documentElement;
  const path = location.pathname;
  const KIND = root.getAttribute('data-ux') ||
    (/admin-dashboard/.test(path) ? 'admin' : /guest-dashboard/.test(path) ? 'guest' : 'member');

  const CONFIG = {
    member: {
      home: 'progress',
      tabs: [['progress', 'Home', 'home'], ['leaderboard', 'Ranks', 'trophy'], ['events-dash', 'Events', 'calendar'], ['chat', 'Chat', 'chat']],
      avatar: '#topNavAvatar', name: '#topNavName', bell: '#notifBell', logout: 'doLogout', role: 'Member',
    },
    admin: {
      home: 'insights',
      tabs: [['insights', 'Stats', 'chart'], ['users', 'Members', 'users'], ['roles', 'Roles', 'clipboard'], ['events', 'Events', 'calendar']],
      avatar: '#adminTopAvatar', name: '#adminName', bell: null, logout: 'doLogout', role: 'Administrator',
    },
    guest: {
      home: 'event',
      tabs: [['event', 'Event', 'calendar'], ['feedback', 'Feedback', 'pen'], ['voting', 'Vote', 'check'], ['experience', 'Experience', 'smile']],
      avatar: null, name: '#guestNameDisplay', bell: null, logout: 'doGuestLogout', role: 'Guest session',
    },
  }[KIND];

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-4-.9L3 20.5l1.6-4.4A8 8 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    users: '<circle cx="9" cy="7.5" r="3.5"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0M16.5 4a3.5 3.5 0 0 1 0 7M18.5 14.3a6.5 6.5 0 0 1 3 6.2"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>',
    check: '<path d="M9 11.5 11.5 14 16 9"/><rect x="3" y="3" width="18" height="18" rx="4"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    theme: '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 11 6 3h4l2 5 2-5h4l-2.5 8"/>',
  };
  const svg = (name, cls = '') => `<svg class="ux-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  function post(msg) {
    try { if (window.UnscriptedApp) window.UnscriptedApp.postMessage(JSON.stringify(msg)); } catch (_) { /* not in app */ }
  }

  /* ───────────────────────── sections ───────────────────────── */

  const sectionEl = (id) => document.getElementById('section-' + id);
  function currentSection() {
    const el = $('.dash-section.active');
    return el ? el.id.replace(/^section-/, '') : CONFIG.home;
  }

  // The dashboard's own menu item for a section (so its click handler runs).
  function navItemFor(id) {
    return $$('.sidebar .dash-nav-item').find((a) => (a.getAttribute('onclick') || '').replace(/\s/g, '') === `showSection('${id}')`);
  }

  function goSection(id) {
    const item = navItemFor(id);
    if (item) item.click();
    else if (typeof window.showSection === 'function') window.showSection(id);
  }

  function sectionTitle(id) {
    const el = sectionEl(id);
    const t = el && $('.section-title', el);
    if (t && text(t)) return text(t);
    const item = navItemFor(id);
    return item ? cleanLabel(item) : '';
  }

  function cleanLabel(item) {
    const clone = item.cloneNode(true);
    $$('.dash-nav-icon, .notif-badge', clone).forEach((n) => n.remove());
    return text(clone);
  }

  /* ───────────────────────── header ───────────────────────── */

  let bar;
  function buildHeader() {
    bar = document.createElement('header');
    bar.className = 'ux-bar';
    bar.innerHTML = `
      <button class="ux-avatar-btn" type="button" aria-label="Open menu"></button>
      <div class="ux-bar-title"><img class="ux-bar-mark" src="/app/img/wordmark.png" alt="Unscripted" /><span class="ux-bar-text"></span></div>
      <div class="ux-bar-actions"></div>`;
    const avatarSlot = $('.ux-avatar-btn', bar);
    const avatar = CONFIG.avatar && $(CONFIG.avatar);
    if (avatar) avatarSlot.appendChild(avatar);
    else {
      avatarSlot.innerHTML = '<span class="dash-avatar ux-guest-avatar"></span>';
      const update = () => { $('.ux-guest-avatar', avatarSlot).textContent = initials(myName() || 'Guest'); };
      update();
      observe($(CONFIG.name), update, { childList: true, characterData: true, subtree: true });
    }
    avatarSlot.addEventListener('click', openMore);

    const actions = $('.ux-bar-actions', bar);
    const bell = CONFIG.bell && $(CONFIG.bell);
    if (bell) { bell.classList.add('ux-icon-btn'); actions.appendChild(bell); }
    const theme = $('#themeToggleBtn');
    if (theme) { theme.classList.add('ux-icon-btn'); actions.appendChild(theme); }
    document.body.prepend(bar);

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function onScroll() {
    root.classList.toggle('ux-scrolled', window.scrollY > 24);
  }

  function updateHeaderTitle() {
    const id = currentSection();
    $('.ux-bar-text', bar).textContent = sectionTitle(id);
    root.classList.toggle('ux-at-home', id === CONFIG.home);
  }

  /* ───────────────────────── tab bar ───────────────────────── */

  let tabs;
  function buildTabs() {
    tabs = document.createElement('nav');
    tabs.className = 'ux-tabs';
    tabs.setAttribute('aria-label', 'Dashboard');
    const list = CONFIG.tabs.filter(([id]) => sectionEl(id));
    tabs.innerHTML = list.map(([id, label, icon]) =>
      `<button class="ux-tab" type="button" data-section="${esc(id)}"><span class="ux-tab-ic">${svg(icon)}<span class="ux-badge" hidden></span></span><span class="ux-tab-lbl">${esc(label)}</span></button>`).join('') +
      `<button class="ux-tab" type="button" data-more="1"><span class="ux-tab-ic">${svg('more')}<span class="ux-badge" hidden></span></span><span class="ux-tab-lbl">More</span></button>`;
    tabs.style.gridTemplateColumns = `repeat(${list.length + 1}, 1fr)`;
    tabs.addEventListener('click', (e) => {
      const t = e.target.closest('.ux-tab');
      if (!t) return;
      if (window.__uxHaptic) window.__uxHaptic('tick');
      if (t.dataset.more) { openMore(); return; }
      const id = t.dataset.section;
      if (id === currentSection()) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      goSection(id);
    });
    document.body.appendChild(tabs);

    // Mirror the dashboard's own unread badges onto the tabs.
    mirrorBadge('#chatNavBadge', $('.ux-tab[data-section="chat"] .ux-badge', tabs));
    mirrorBadge('#sidebarNotifBadge', $('.ux-tab[data-more] .ux-badge', tabs));
  }

  function mirrorBadge(srcSel, target) {
    const src = $(srcSel);
    if (!src || !target) return;
    const sync = () => {
      const visible = src.style.display !== 'none' && text(src) !== '' && text(src) !== '0';
      target.hidden = !visible;
      target.textContent = text(src);
    };
    sync();
    observe(src, sync, { attributes: true, childList: true, characterData: true, subtree: true });
  }

  function updateTabs() {
    const id = currentSection();
    let matched = false;
    $$('.ux-tab', tabs).forEach((t) => {
      const on = t.dataset.section === id;
      if (on) matched = true;
      t.classList.toggle('on', on);
    });
    const more = $('.ux-tab[data-more]', tabs);
    if (more) more.classList.toggle('on', !matched);
  }

  /* ───────────────────────── More sheet ───────────────────────── */

  let sheet;
  function buildSheet() {
    sheet = document.createElement('div');
    sheet.className = 'ux-sheet-wrap';
    sheet.hidden = true;
    sheet.innerHTML = `<div class="ux-sheet-backdrop"></div><div class="ux-sheet" role="dialog" aria-modal="true" aria-label="Menu"><div class="ux-handle"></div><div class="ux-sheet-body"></div></div>`;
    $('.ux-sheet-backdrop', sheet).addEventListener('click', () => closeMore(true));
    document.body.appendChild(sheet);
    enableSheetDrag($('.ux-sheet', sheet), () => closeMore(true));
  }

  function myName() {
    const el = CONFIG.name && $(CONFIG.name);
    const n = text(el);
    return n && n !== 'Loading...' ? n : '';
  }
  function initials(name) {
    return String(name || 'U').replace(/\(.*?\)/g, ' ').trim().split(/\s+/)
      .map((w) => (w.match(/[A-Za-z0-9]/) || [''])[0]).join('').toUpperCase().slice(0, 2) || 'U';
  }

  function menuGroups() {
    const groups = [];
    let current = null;
    const walk = (node) => {
      for (const el of Array.from(node.children)) {
        if (el.classList.contains('sidebar-label')) {
          current = { label: text(el), items: [] };
          groups.push(current);
        } else if (el.classList.contains('dash-nav-item')) {
          if (!current) { current = { label: '', items: [] }; groups.push(current); }
          current.items.push(el);
        } else if (el.children.length && getComputedStyle(el).display !== 'none') {
          walk(el);
        }
      }
    };
    const nav = $('.sidebar nav') || $('.sidebar');
    if (nav) walk(nav);
    return groups.filter((g) => g.items.length);
  }

  /*
   * The More sheet, organised by what people come for. The website's sidebar
   * items are matched by their section id (so its labels and icons are kept);
   * anything new on the website that isn't listed here still shows, under
   * "Other". Items that are already on the bottom bar are left out.
   */
  const MORE_LAYOUT = {
    member: {
      groups: [
        ['Practice & progress', ['x:arena', 'analysis', 'achievements', 'x:month', 'points']],
        ['Club life', ['attendance', 'x:scan', 'gallery', 'mentorship', 'x:kudos', 'mindblown']],
        ['Updates & your say', ['notifications', 'feedback', 'voting']],
      ],
      rows: ['s:settings', 'x:settings', 'x:intro', 'a:theme', 'x:testpush', 'a:home', 's:admin', 'a:logout'],
    },
    admin: {
      groups: [
        ['Members & points', ['matrix', 'x:contest', 'x:arenaplayers', 'attendance', 'x:checkin', 'excel', 'guests']],
        ['Meetings', ['x:timer', 'x:meettimes', 'voting', 'documentation', 'pathways']],
        ['Public site', ['gallery', 'videos', 'notifications']],
      ],
      rows: ['adminsafety', 's:mydash', 'x:settings', 'x:intro', 'a:theme', 'x:testpush', 'a:home', 'a:logout'],
    },
  };

  // Abstract art (orange, black, cream). art.js loads with feat.js; try again shortly if it isn't in yet.
  function withArt(fn, tries = 20) {
    if (window.UXArt) { fn(window.UXArt); return; }
    if (tries > 0) setTimeout(() => withArt(fn, tries - 1), 150);
  }
  const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';
  function paintHeroArt(hero) {
    withArt((A) => {
      const seed = 'hero:' + (location.pathname + (myName() || '')).length;
      hero.style.setProperty('--art', A.url('arches', seed, { w: 360, h: 240, tone: 'clear', quiet: true }));
      hero.classList.add('ux-arty');
    });
  }

  function moreKey(item) {
    const oc = item.getAttribute('onclick') || '';
    const sec = (oc.match(/showSection\('([^']+)'\)/) || [])[1];
    if (sec) return sec;
    if (/openSettingsModal/.test(oc)) return 's:settings';
    const label = cleanLabel(item).toLowerCase();
    const href = item.getAttribute('href') || '';
    if (/admin/.test(href) || /admin portal/.test(label)) return 's:admin';
    if (/dashboard\.html/.test(href) || /my dashboard/.test(label)) return 's:mydash';
    return 'site:' + label;
  }

  function openMore() {
    const body = $('.ux-sheet-body', sheet);
    const avatar = (CONFIG.avatar && $(CONFIG.avatar)) || $('.ux-guest-avatar');
    const level = text($('#statLevel'));
    const sub = KIND === 'member' && level && level !== '-' ? `${CONFIG.role} · ${level}` : CONFIG.role;
    const active = currentSection();
    const onBar = new Set(CONFIG.tabs.map((t) => t[0]));
    const layout = MORE_LAYOUT[KIND];

    // Everything the sheet could show, keyed.
    const entries = new Map();
    const order = [];
    const siteGroups = menuGroups();
    siteGroups.forEach((g) => g.items.forEach((item) => {
      const key = moreKey(item);
      if (onBar.has(key) || entries.has(key)) return;
      const icon = $('.dash-nav-icon', item);
      const badge = $('.notif-badge', item);
      const badgeOn = badge && badge.style.display !== 'none' && text(badge);
      entries.set(key, { label: cleanLabel(item), icon: icon ? icon.innerHTML : '', badge: badgeOn ? text(badge) : '', on: key === active, site: item, group: g.label });
      order.push(key);
    }));
    (window.__uxMoreExtras || []).forEach((x, i) => {
      if (x.when && !x.when()) return;
      const key = 'x:' + (x.key || x.label.toLowerCase());
      if (entries.has(key)) return;
      entries.set(key, { label: x.label, icon: x.icon || '', badge: x.badge ? x.badge() : '', extra: i, group: x.group || 'More' });
      order.push(key);
    });
    entries.set('a:theme', { label: 'Switch light / dark', icon: svg('theme'), act: 'theme' });
    entries.set('a:home', { label: 'Club home', icon: svg('globe'), act: 'home' });
    entries.set('a:logout', { label: KIND === 'guest' ? 'Exit guest session' : 'Log out', icon: svg('logout'), act: 'logout', danger: true });

    const used = new Set();
    const take = (keys) => keys.filter((k) => entries.has(k) && !used.has(k)).map((k) => { used.add(k); return k; });
    let groups;
    let rows;
    if (layout) {
      groups = layout.groups.map(([label, keys]) => [label, take(keys)]);
      rows = take(layout.rows);
      // Website items this layout doesn't know yet, so nothing goes missing.
      const rest = take(order);
      if (rest.length) groups.push(['Other', rest]);
    } else {
      // Guests: the website's own groups, then app extras.
      const by = new Map();
      order.forEach((k) => { const g = entries.get(k).group || ''; if (!by.has(g)) by.set(g, []); by.get(g).push(k); });
      groups = [...by.entries()].map(([label, keys]) => [label, take(keys)]);
      rows = take(['a:theme', 'a:home', 'a:logout']);
    }

    const tile = (k) => {
      const e = entries.get(k);
      return `<button class="ux-tile ${e.on ? 'on' : ''}" type="button" data-key="${esc(k)}">
        <span class="ux-tile-ic">${e.icon}${e.badge ? `<span class="ux-badge">${esc(e.badge)}</span>` : ''}</span>
        <span class="ux-tile-lbl">${esc(e.label)}</span></button>`;
    };
    const row = (k) => {
      const e = entries.get(k);
      const ic = e.act ? e.icon : `<span class="ux-row-ic">${e.icon}</span>`;
      return `<button class="ux-row ${e.danger ? 'ux-danger' : ''}" type="button" data-key="${esc(k)}">${ic}<span>${esc(e.label)}</span>${e.badge ? `<span class="ux-badge ux-row-badge">${esc(e.badge)}</span>` : ''}</button>`;
    };
    body.innerHTML = `
      <div class="ux-profile">
        <span class="dash-avatar ux-profile-avatar">${avatar ? avatar.innerHTML : esc(initials(myName()))}</span>
        <div><b>${esc(myName() || 'Welcome')}</b><small>${esc(sub)}</small></div>
      </div>
      ${groups.filter(([, keys]) => keys.length).map(([label, keys]) => `
        ${label ? `<h4 class="ux-group">${esc(label)}</h4>` : ''}
        <div class="ux-grid">${keys.map(tile).join('')}</div>`).join('')}
      <h4 class="ux-group">Settings &amp; more</h4>
      <div class="ux-list">${rows.map(row).join('')}</div>`;
    withArt((A) => { const pr = $('.ux-profile', body); if (pr) pr.style.setProperty('--art', A.url('waves', 3, { w: 360, h: 90, tone: 'clear', grain: false, quiet: true })); });

    body.onclick = (e) => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      const item = entries.get(btn.dataset.key);
      if (!item) return;
      if (item.extra != null) {
        const x = (window.__uxMoreExtras || [])[item.extra];
        closeMore(true);
        if (x && typeof x.onClick === 'function') setTimeout(() => x.onClick(), 220);
        return;
      }
      if (item.site) {
        // Turn this history entry into the section's entry, then open it.
        closeMore(false);
        suppressNextPush = true;
        replaceState('section');
        setTimeout(() => item.site.click(), 0);
        return;
      }
      const a = item.act;
      if (a === 'home') { closeMore(false); location.href = '/index.html'; }
      if (a === 'theme') { const t = $('#themeToggleBtn'); if (t) t.click(); }
      if (a === 'logout') {
        closeMore(true);
        const fn = window[CONFIG.logout];
        if (typeof fn === 'function') fn();
      }
    };
    sheet.hidden = false;
    sheet.classList.remove('closing');
    $('.ux-sheet', sheet).style.transform = '';
    $('.ux-sheet', sheet).scrollTop = 0;
    pushState('more');
  }

  function closeMore(viaHistory) {
    if (!sheet || sheet.hidden) return;
    sheet.classList.add('closing');
    setTimeout(() => { sheet.hidden = true; sheet.classList.remove('closing'); }, 200);
    if (viaHistory && history.state && history.state.ux === 'more') back();
  }

  function enableSheetDrag(el, onClose) {
    let startY = null;
    let dy = 0;
    el.addEventListener('touchstart', (e) => { startY = el.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    el.addEventListener('touchend', () => {
      if (startY === null) return;
      startY = null;
      el.style.transition = '';
      if (dy > 110) onClose(); else el.style.transform = '';
    });
  }

  /* ───────────────────────── back button ───────────────────────── */
  // Android's back button walks the page history, so the app adds entries
  // for open sheets, dialogs and non-home sections.

  let ignorePop = 0;
  let suppressNextPush = false;
  function pushState(kind) { history.pushState({ ux: kind }, '', location.href); }
  function replaceState(kind) { history.replaceState({ ux: kind }, '', location.href); }
  function back() { ignorePop++; history.back(); }

  function visibleModal() {
    return $$('.modal-overlay').find((m) => m.classList.contains('open') || (m.style.display && m.style.display !== 'none'));
  }

  function closeModal(m) {
    const btn = $('.modal-close', m) || $$('button', m).find((b) => /close|dismiss/i.test(b.getAttribute('onclick') || ''));
    if (btn) btn.click();
    else { m.classList.remove('open'); m.style.display = 'none'; }
  }

  window.addEventListener('popstate', () => {
    if (ignorePop > 0) { ignorePop--; return; }
    if (typeof window.__uxOverlayClose === 'function') { const f = window.__uxOverlayClose; window.__uxOverlayClose = null; f(); return; }
    if (sheet && !sheet.hidden) { closeMore(false); return; }
    const m = visibleModal();
    if (m) { modalPushed = false; closeModal(m); return; }
    if (currentSection() !== CONFIG.home) { suppressNextPush = true; goSection(CONFIG.home); }
  });

  let modalPushed = false;
  function watchModals() {
    const check = () => {
      const m = visibleModal();
      if (m && !modalPushed) { modalPushed = true; pushState('modal'); }
      else if (!m && modalPushed) {
        modalPushed = false;
        if (history.state && history.state.ux === 'modal') back();
      }
    };
    observe(document.body, check, { attributes: true, attributeFilter: ['class', 'style'], subtree: true });
  }

  /* ───────────────────────── section changes ───────────────────────── */

  let lastSection = null;
  function onSectionChange() {
    const id = currentSection();
    if (id === lastSection) return;
    const first = lastSection === null;
    lastSection = id;
    updateTabs();
    updateHeaderTitle();
    root.setAttribute('data-ux-section', id);
    if (first) return;
    window.scrollTo(0, 0);
    if (suppressNextPush) { suppressNextPush = false; return; }
    const st = history.state && history.state.ux;
    if (id === CONFIG.home) { if (st === 'section') back(); return; }
    if (st === 'section') replaceState('section'); else pushState('section');
  }

  /* ───────────────────────── tidy-ups ───────────────────────── */

  // The grey "info" notes at the top of sections become one-line tips that open on tap.
  function tidyTips(scope) {
    $$('.dash-section > div', scope).forEach((d) => {
      if (!d.classList.contains('ux-head') && d.querySelector(':scope > .section-title') && getComputedStyle(d).display === 'flex') d.classList.add('ux-head');
      if (d.dataset.uxTip || !d.firstElementChild || !d.firstElementChild.matches('i.fa-circle-info')) return;
      d.dataset.uxTip = '1';
      d.classList.add('ux-tip');
      d.insertAdjacentHTML('beforeend', svg('chevron', 'ux-tip-chev'));
      d.addEventListener('click', () => d.classList.toggle('open'));
    });
  }

  // Wide tables scroll sideways inside their card instead of stretching the page.
  function tidyTables(scope) {
    $$('table', scope).forEach((t) => {
      // Give wide tables room to breathe; the two leaderboards are compact by design.
      if (t.id !== 'leaderboardTable' && t.id !== 'rolesTable') {
        const cols = t.rows[0] ? t.rows[0].cells.length : 0;
        t.style.minWidth = cols >= 4 ? Math.min(cols * 104, 1200) + 'px' : '';
      }
      if (t.dataset.uxTable) return;
      t.dataset.uxTable = '1';
      let p = t.parentElement;
      let scrolls = false;
      for (let i = 0; p && i < 3; i++, p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'auto' || ox === 'scroll') { scrolls = true; break; }
      }
      if (!scrolls) {
        const wrap = document.createElement('div');
        wrap.className = 'ux-scroll';
        t.parentNode.insertBefore(wrap, t);
        wrap.appendChild(t);
      }
    });
  }

  let tidyTimer;
  function scheduleTidy() {
    clearTimeout(tidyTimer);
    tidyTimer = setTimeout(() => { const m = $('.main-content'); tidyTips(m); tidyTables(m); }, 150);
  }

  /* ───────────────────────── member: progress home ───────────────────────── */

  function greeting() {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  /* Unscripted Arena: speaking games (app builds that support it say "Arena/1"). */
  function buildArenaBanner(after) {
    if (!/\bArena\/\d/.test(navigator.userAgent) || $('.ux-arena')) return;
    let st = null;
    try { st = JSON.parse(localStorage.getItem('unscripted-arena:v1') || 'null'); } catch (_) { st = null; }
    const day = Math.floor((Date.now() + 5.5 * 3600e3) / 864e5);
    const streak = st && st.streak && st.streak.count > 0 && st.streak.last >= day - 1 ? st.streak.count : 0;
    const trained = st && st.streak && st.streak.last === day;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ux-arena';
    b.innerHTML = `<span class="ux-arena-ic"><svg viewBox="0 0 24 24"><path d="M7 9.5h3M8.5 8v3M15 9h.01M17 11h.01"/><path d="M6.5 5h11a4.5 4.5 0 0 1 4.4 5.4l-1.2 6a3 3 0 0 1-5.2 1.4L13.4 15h-2.8l-2.1 2.8a3 3 0 0 1-5.2-1.4l-1.2-6A4.5 4.5 0 0 1 6.5 5z"/></svg></span>
      <span class="ux-arena-txt"><b>Unscripted Arena</b><small>${trained ? 'You trained today — nice!' : streak ? `Keep your ${streak}-day streak alive` : 'Speaking games · daily workout'}</small></span>
      ${streak ? `<span class="ux-arena-streak">🔥 ${streak}</span>` : ''}<span class="ux-arena-go">PLAY</span>`;
    b.addEventListener('click', () => { location.href = '/app/arena/index.html'; });
    after.after(b);
  }

  function buildProgressHero() {
    const sec = sectionEl('progress');
    if (!sec) return;
    const hero = document.createElement('div');
    hero.className = 'ux-hero';
    paintHeroArt(hero);
    hero.innerHTML = `
      <div class="ux-hero-top">
        <span class="dash-avatar ux-hero-avatar"></span>
        <div class="ux-hero-hello"><small>${esc(greeting())}</small><b class="ux-hero-name"></b></div>
      </div>
      <div class="ux-hero-main">
        <div class="ux-ring" style="--p:0"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ux-ring-bg" cx="60" cy="60" r="50"/><circle class="ux-ring-fg" cx="60" cy="60" r="50"/></svg><div class="ux-ring-txt"><b class="ux-hero-pct">0%</b><small>curriculum</small></div></div>
        <div class="ux-hero-meta">
          <small>Current project</small>
          <b class="ux-hero-project">—</b>
          <span class="ux-hero-count"></span>
          <button class="ux-hero-link" type="button">See all projects ›</button>
        </div>
      </div>`;
    sec.prepend(hero);
    buildArenaBanner(hero);
    $('.ux-hero-link', hero).addEventListener('click', () => {
      const card = $('#pathwaySteps');
      if (card) card.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // The same numbers are in the hero, so hide the duplicate stat cards.
    ['#statSpeeches', '#statLevel'].forEach((s) => { const el = $(s); if (el && el.closest('.stat-card')) el.closest('.stat-card').classList.add('ux-dup'); });

    const update = () => {
      const name = myName();
      $('.ux-hero-name', hero).textContent = name ? name.split(' ')[0] : '';
      const av = $(CONFIG.avatar);
      $('.ux-hero-avatar', hero).innerHTML = av ? av.innerHTML : '';
      const project = text($('#statLevel'));
      $('.ux-hero-project', hero).textContent = project && project !== '-' ? project : '—';
      const done = text($('#progressDone'));
      const total = text($('#progressTotal'));
      $('.ux-hero-count', hero).textContent = done && /\d/.test(total) ? `${done} ${total.replace(/^of\s*/, 'of ')}` : '';
      const bar = $('#pathwayBar');
      const pct = bar ? Math.round(parseFloat(bar.style.width) || 0) : 0;
      $('.ux-ring', hero).style.setProperty('--p', pct);
      $('.ux-hero-pct', hero).textContent = pct + '%';
    };
    update();
    ['#topNavName', '#topNavAvatar', '#statLevel', '#progressDone', '#progressTotal', '#pathwayBar'].forEach((s) =>
      observe($(s), update, { childList: true, characterData: true, subtree: true, attributes: true }));

    // Highlight my own roles in the upcoming roster.
    const roster = $('#upcomingRolesContainer');
    if (roster) {
      const mark = () => {
        const me = myName();
        const list = roster.querySelector(':scope > div:nth-of-type(2)');
        if (!list) return;
        list.classList.add('ux-roster-list');
        const items = $$(':scope > div', list);
        items.forEach((item) => {
          const spans = item.querySelectorAll('span');
          item.classList.toggle('ux-mine', !!me && spans.length > 1 && text(spans[spans.length - 1]) === me);
        });
        // Long rosters show the first few roles (and yours) until expanded.
        if (items.length > 6 && !list.dataset.uxCollapsible) {
          list.dataset.uxCollapsible = '1';
          list.classList.add('ux-collapsed');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ux-more-btn';
          btn.textContent = `Show all ${items.length} roles`;
          btn.addEventListener('click', () => {
            const open = list.classList.toggle('ux-collapsed') === false;
            btn.textContent = open ? 'Show fewer' : `Show all ${items.length} roles`;
          });
          list.after(btn);
        }
      };
      mark();
      observe(roster, mark, { childList: true, subtree: true });
      observe($('#topNavName'), mark, { childList: true, characterData: true, subtree: true });
    }
  }

  /* ───────────────────────── member: leaderboard ───────────────────────── */

  function buildRankList() {
    const tbody = $('#leaderboardTableBody');
    const sec = sectionEl('leaderboard');
    if (!tbody || !sec) return;
    const card = tbody.closest('.card');
    const box = document.createElement('div');
    box.className = 'ux-rank';
    card.parentNode.insertBefore(box, card);
    card.classList.add('ux-rank-table');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'ux-rank-toggle';
    toggle.textContent = 'Show full table';
    card.parentNode.insertBefore(toggle, card);
    toggle.addEventListener('click', () => {
      const open = card.classList.toggle('ux-open');
      toggle.textContent = open ? 'Hide full table' : 'Show full table';
    });

    const render = () => {
      const heads = $$('#leaderboardTableHeader th').map(text);
      const pi = heads.indexOf('Points');
      const ri = heads.indexOf('Roles');
      const rows = $$('tr', tbody).map((tr) => {
        const tds = tr.querySelectorAll('td');
        if (tds.length < 3) return null;
        const raw = text(tds[0]);
        const me = /\(you\)$/.test(raw);
        return { name: raw.replace(/\s*\(you\)$/, ''), me, pts: Number(text(tds[pi]) || 0), roles: Number(text(tds[ri]) || 0) };
      }).filter(Boolean);
      if (!rows.length) { box.innerHTML = ''; return; }
      const meRow = rows.findIndex((r) => r.me);
      const top = rows.slice(0, 3);
      const order = [1, 0, 2].filter((i) => top[i]);
      const podium = order.map((i) => `
        <div class="ux-pod ux-pod-${i + 1} ${top[i].me ? 'ux-me' : ''}" data-name="${esc(top[i].name)}">
          <span class="ux-pod-av">${esc(initials(top[i].name))}<i>${i + 1}</i></span>
          <b>${esc(top[i].name.split(' ')[0])}</b><small>${top[i].pts} pts</small>
          <div class="ux-pod-block"></div>
        </div>`).join('');
      const list = rows.slice(3).map((r, k) => `
        <div class="ux-rank-row ${r.me ? 'ux-me' : ''}" data-name="${esc(r.name)}">
          <span class="ux-rank-n">${k + 4}</span>
          <span class="ux-rank-av">${esc(initials(r.name))}</span>
          <span class="ux-rank-name">${esc(r.name)}${r.me ? ' <em>you</em>' : ''}<small>${r.roles} role${r.roles === 1 ? '' : 's'}</small></span>
          <b class="ux-rank-pts">${r.pts}<small>pts</small></b>
        </div>`).join('');
      const mine = meRow >= 0 ? `<div class="ux-rank-me">${svg('medal')}<span>You're <b>#${meRow + 1}</b> of ${rows.length} with <b>${rows[meRow].pts} points</b></span></div>` : '';
      box.innerHTML = `${mine}<div class="ux-podium">${podium}</div><div class="ux-rank-list">${list}</div>`;
    };
    render();
    observe(tbody, render, { childList: true, subtree: true });
  }

  /* ───────────────────────── pull to refresh ───────────────────────── */

  function setupPullToRefresh() {
    const ind = document.createElement('div');
    ind.className = 'ux-ptr';
    ind.innerHTML = '<span></span>';
    document.body.appendChild(ind);
    let startY = null;
    let dist = 0;
    document.addEventListener('touchstart', (e) => {
      const blocked = window.scrollY > 0 || currentSection() === 'chat' || (sheet && !sheet.hidden) || visibleModal() ||
        e.target.closest('.ux-scroll, .scroll-container, .chat-messages, textarea, select, input, canvas');
      startY = blocked ? null : e.touches[0].clientY;
      dist = 0;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dist = e.touches[0].clientY - startY;
      if (dist <= 0 || window.scrollY > 0) { ind.classList.remove('pull'); ind.style.transform = ''; return; }
      const d = Math.min(dist * 0.5, 96);
      ind.classList.add('pull');
      ind.style.transform = `translate(-50%, ${d - 40}px) rotate(${d * 4}deg)`;
    }, { passive: true });
    document.addEventListener('touchend', () => {
      if (startY === null) return;
      startY = null;
      if (dist * 0.5 >= 70) {
        if (window.__uxHaptic) window.__uxHaptic('heavy');
        ind.classList.add('spin');
        ind.style.transform = '';
        setTimeout(() => location.reload(), 250);
      } else {
        ind.classList.remove('pull');
        ind.style.transform = '';
      }
    });
  }

  /* ───────────────────────── helpers ───────────────────────── */

  function observe(el, fn, opts) {
    if (!el) return null;
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; fn(); });
    });
    mo.observe(el, opts);
    return mo;
  }

  /* ───────────────────────── start ───────────────────────── */

  function start() {
    if (!$('.dash-section') || !CONFIG) return;
    buildHeader();
    buildTabs();
    buildSheet();
    if (KIND === 'member') { buildProgressHero(); buildRankList(); }
    tidyTips(document);
    tidyTables(document);
    const chatInput = $('#chatInput');
    if (chatInput) chatInput.placeholder = 'Message… (@ to tag someone)';
    replaceState('root');
    onSectionChange();
    observe($('.main-content'), onSectionChange, { attributes: true, attributeFilter: ['class'], subtree: true });
    observe($('.main-content'), scheduleTidy, { childList: true, subtree: true });
    watchModals();
    setupPullToRefresh();
    root.classList.add('ux-ready');
    post({ type: 'dashReady', kind: KIND });
    window.__uxDash = { kind: KIND, goSection, currentSection, openMore, myName, initials, pushState, back };
    ['/app/feat.css'].forEach((href) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); });
    ['/app/img/art/index.js', '/app/art.js', '/app/intro.js', '/app/feat.js', '/app/tools.js'].forEach((src) => { const sc = document.createElement('script'); sc.src = src; sc.async = false; document.head.appendChild(sc); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
