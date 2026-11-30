// Unscripted Arena: tiny live previews of each game on the home screen cards.
// One shared loop at 20 fps draws only the cards that are on screen, and
// stops completely when the page is hidden or a game is open. On low-power
// phones each card shows a single still frame instead.
(function () {
  'use strict';
  const A = window.UXA;
  const TAU = Math.PI * 2;

  function bg(g, w, h, a, b) {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  function face(g, x, y, r, skin, mood, blink) {
    g.fillStyle = skin; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = '#1D1420';
    const eh = blink ? 0.6 : r * 0.16;
    g.beginPath(); g.ellipse(x - r * 0.35, y - r * 0.1, r * 0.13, eh, 0, 0, TAU); g.ellipse(x + r * 0.35, y - r * 0.1, r * 0.13, eh, 0, 0, TAU); g.fill();
    g.strokeStyle = '#1D1420'; g.lineWidth = Math.max(1.2, r * 0.12); g.lineCap = 'round';
    g.beginPath();
    if (mood === 'o') { g.fillStyle = '#5B1A1A'; g.ellipse(x, y + r * 0.4, r * 0.16, r * 0.2, 0, 0, TAU); g.fill(); return; }
    g.arc(x, y + r * 0.15, r * 0.38, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  }

  const DRAW = {
    audience(g, w, h, t) {
      bg(g, w, h, '#4A1238', '#1C0716');
      // Spotlight sweep.
      g.save(); g.globalCompositeOperation = 'lighter';
      const a = Math.sin(t * 0.8) * 0.35;
      g.fillStyle = 'rgba(255,240,220,.12)';
      g.beginPath(); g.moveTo(w / 2, -4); g.lineTo(w / 2 + Math.sin(a - 0.25) * h * 1.4, h); g.lineTo(w / 2 + Math.sin(a + 0.25) * h * 1.4, h); g.closePath(); g.fill();
      g.restore();
      const people = [[0.3, 0.5, 13, '#C68642'], [0.7, 0.5, 13, '#F1C27D'], [0.5, 0.7, 16, '#8D5524']];
      people.forEach(([px, py, r, skin], i) => {
        const bob = Math.sin(t * 3 + i * 1.7) * 1.5;
        const x = px * w, y = py * h + bob;
        g.fillStyle = ['#F472B6', '#38BDF8', '#FACC15'][i];
        g.beginPath(); g.ellipse(x, y + r * 1.9, r * 1.35, r * 1.05, 0, Math.PI, 0); g.fill();
        const gasp = (t % 4) > 2.6 && (t % 4) < 3.3;
        face(g, x, y, r, skin, gasp ? 'o' : 'smile', ((t * 1.3 + i) % 3.1) < 0.12);
        if (i === 2 && (t % 4) > 3.2) {
          // Clapping hands.
          const c = Math.abs(Math.sin(t * 14)) * 5;
          g.fillStyle = skin; g.beginPath(); g.arc(x - 6 - c, y + r * 1.2, 4, 0, TAU); g.arc(x + 6 + c, y + r * 1.2, 4, 0, TAU); g.fill();
        }
      });
    },
    flight(g, w, h, t) {
      bg(g, w, h, '#0E4A6E', '#0A1B2E');
      g.fillStyle = 'rgba(255,255,255,.18)';
      for (let i = 0; i < 4; i++) {
        const x = ((i * 70 - t * 30) % (w + 60) + w + 60) % (w + 60) - 30, y = h * (0.15 + (i % 2) * 0.12);
        g.beginPath(); g.arc(x, y, 9, 0, TAU); g.arc(x + 10, y - 4, 11, 0, TAU); g.arc(x + 22, y, 9, 0, TAU); g.fill();
      }
      // Lanes.
      g.strokeStyle = 'rgba(255,255,255,.07)'; g.setLineDash([4, 6]);
      [0.3, 0.55, 0.8].forEach((k) => { g.beginPath(); g.moveTo(0, h * k); g.lineTo(w, h * k); g.stroke(); });
      g.setLineDash([]);
      // A tower passes, the plane climbs over it.
      const cyc = (t % 4) / 4;
      const tx = w * 1.1 - cyc * w * 1.4;
      g.fillStyle = '#1E3A5F'; g.fillRect(tx, h * 0.48, 18, h * 0.52);
      g.fillStyle = '#FDE68A'; g.fillRect(tx + 6, h * 0.55, 6, 5); g.fillRect(tx + 6, h * 0.68, 6, 5);
      const lane = cyc > 0.25 && cyc < 0.75 ? 0.3 : 0.55;
      const py = h * (lane + Math.sin(t * 4) * 0.01);
      const px = w * 0.3;
      g.save(); g.translate(px, py); g.rotate(lane === 0.3 ? -0.08 : 0);
      g.fillStyle = '#F8FAFC';
      g.beginPath(); g.moveTo(14, 0); g.lineTo(-10, -7); g.lineTo(-6, 0); g.lineTo(-10, 7); g.closePath(); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(125,211,252,.55)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(px - 10, py); g.lineTo(px - 40, py + Math.sin(t * 6) * 2); g.stroke();
      // Stars.
      for (let i = 0; i < 3; i++) {
        const sx = ((w * 0.9 + i * 30 - t * 60) % (w + 40) + w + 40) % (w + 40) - 20;
        if (sx > px + 6) { g.fillStyle = '#FDE047'; A.drawStar(g, sx, h * 0.3, 5, 2.2, t); }
      }
    },
    pause(g, w, h, t) {
      bg(g, w, h, '#4C2A85', '#170D2E');
      const y = h * 0.5;
      const cyc = t % 2.6;
      // Words as bars, then a pause gate that fills.
      g.fillStyle = 'rgba(255,255,255,.75)';
      [[0.08, 0.14], [0.25, 0.1]].forEach(([x, ww]) => { A.roundRect(g, w * x, y - 5, w * ww, 10, 5); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,.3)';
      [[0.66, 0.12], [0.81, 0.11]].forEach(([x, ww]) => { A.roundRect(g, w * x, y - 5, w * ww, 10, 5); g.fill(); });
      const gx = w * 0.52, k = Math.min(1, Math.max(0, (cyc - 0.4) / 1.2));
      g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.15)';
      g.beginPath(); g.arc(gx, y, 14, 0, TAU); g.stroke();
      g.strokeStyle = k >= 1 ? '#C4B5FD' : '#FFFFFF';
      g.beginPath(); g.arc(gx, y, 14, -Math.PI / 2, -Math.PI / 2 + k * TAU); g.stroke();
      g.fillStyle = '#E9D5FF'; g.fillRect(gx - 5, y - 6, 3.5, 12); g.fillRect(gx + 1.5, y - 6, 3.5, 12);
      if (cyc > 1.6 && cyc < 2.3) {
        const b = (cyc - 1.6) / 0.7;
        g.strokeStyle = `rgba(196,181,253,${1 - b})`; g.lineWidth = 3;
        g.beginPath(); g.arc(gx, y, 14 + b * 26, 0, TAU); g.stroke();
        g.fillStyle = `rgba(255,255,255,${1 - b})`; g.font = '900 11px DM Sans, sans-serif'; g.textAlign = 'center';
        g.fillText('PERFECT', gx, y - 26 - b * 8);
      }
    },
    mines(g, w, h, t) {
      bg(g, w, h, '#7A2E0B', '#24100A');
      const y = h * 0.66;
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.setLineDash([]);
      const cyc = t % 4;
      const ex = w * (0.15 + 0.55 * Math.min(1, cyc / 3));
      // Mine ahead, blinking.
      const mx = w * 0.78;
      g.fillStyle = '#3F2A1E'; g.beginPath(); g.arc(mx, y, 8, Math.PI, 0); g.fill();
      g.fillStyle = Math.sin(t * 10) > 0 ? '#EF4444' : '#7F1D1D'; g.beginPath(); g.arc(mx, y - 7, 2.5, 0, TAU); g.fill();
      // Echo walking.
      const hop = Math.abs(Math.sin(t * 7)) * 4;
      g.fillStyle = '#FF8A4C'; A.roundRect(g, ex - 9, y - 28 - hop, 18, 24, 9); g.fill();
      g.fillStyle = '#1D1420'; g.beginPath(); g.arc(ex - 3.5, y - 19 - hop, 1.8, 0, TAU); g.arc(ex + 3.5, y - 19 - hop, 1.8, 0, TAU); g.fill();
      if (cyc > 3 && cyc < 3.8) {
        // Flag reached: little fireworks.
        const b = (cyc - 3) / 0.8;
        ['#FDE047', '#F472B6', '#38BDF8'].forEach((c, i) => {
          g.fillStyle = c;
          for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + i; g.beginPath(); g.arc(w * 0.75 + Math.cos(a) * b * 22, h * 0.3 + Math.sin(a) * b * 22, 2, 0, TAU); g.fill(); }
        });
      }
    },
    racer(g, w, h, t) {
      const hy = h * 0.42;
      bg(g, w, h, '#0B1E14', '#14532D');
      g.fillStyle = '#1A5C31'; g.fillRect(0, hy, w, h - hy);
      for (let i = 0; i < 14; i++) {
        const z0 = i / 14, z1 = (i + 1) / 14;
        const y0 = hy + (h - hy) * z0 * z0, y1 = hy + (h - hy) * z1 * z1;
        const r0 = w * (0.05 + 0.8 * z0 * z0), r1 = w * (0.05 + 0.8 * z1 * z1);
        const band = Math.floor(t * 8 + (1 - z0) * 10) % 2;
        g.fillStyle = band ? '#3F3F46' : '#36363D';
        g.beginPath(); g.moveTo(w / 2 - r0 / 2, y0); g.lineTo(w / 2 + r0 / 2, y0); g.lineTo(w / 2 + r1 / 2, y1); g.lineTo(w / 2 - r1 / 2, y1); g.closePath(); g.fill();
        if (band) { g.fillStyle = '#FDE68A'; g.fillRect(w / 2 - r0 * 0.012, y0, r0 * 0.024 + 1, y1 - y0 + 1); }
      }
      const sway = Math.sin(t * 2) * 6;
      g.fillStyle = '#22C55E'; A.roundRect(g, w / 2 - 15 + sway, h * 0.78, 30, 16, 6); g.fill();
      g.fillStyle = '#86EFAC'; A.roundRect(g, w / 2 - 9 + sway, h * 0.74, 18, 8, 4); g.fill();
      // Speedometer needle swinging into the green zone.
      const cx = w / 2, cy = hy - 2, R = 18;
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(cx, cy, R, Math.PI, 0); g.stroke();
      g.strokeStyle = '#22C55E'; g.beginPath(); g.arc(cx, cy, R, Math.PI * 1.45, Math.PI * 1.75); g.stroke();
      const a = Math.PI * (1.6 + Math.sin(t * 1.7) * 0.12);
      g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3)); g.stroke();
    },
    hotseat(g, w, h, t) {
      bg(g, w, h, '#7F1D1D', '#240A0A');
      const cx = w / 2, cy = h * 0.5, R = Math.min(w, h) * 0.3;
      for (let i = 0; i < 3; i++) {
        const k = ((t * 0.9 + i / 3) % 1);
        g.strokeStyle = `rgba(253,186,116,${(1 - k) * 0.6})`; g.lineWidth = 2;
        g.beginPath(); g.arc(cx, cy, R * (0.4 + k * 0.7), 0, TAU); g.stroke();
      }
      const pulse = 1 + Math.sin(t * 6) * 0.06;
      const og = g.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, R * 0.42 * pulse);
      og.addColorStop(0, '#FED7AA'); og.addColorStop(1, '#EA580C');
      g.fillStyle = og; g.beginPath(); g.arc(cx, cy, R * 0.42 * pulse, 0, TAU); g.fill();
      const lit = Math.floor(t / 1.2) % 4;
      ['#22C55E', '#FACC15', '#EF4444'].forEach((c, i) => {
        g.fillStyle = lit > i ? c : 'rgba(255,255,255,.12)';
        g.beginPath(); g.arc(cx + (i - 1) * 14, h * 0.88, 4.5, 0, TAU); g.fill();
      });
    },
    forge(g, w, h, t) {
      bg(g, w, h, '#6B4E0A', '#1E1606');
      const cyc = t % 3;
      const flip = Math.cos(Math.min(1, cyc / 1.2) * Math.PI);
      const cw = 46 * Math.abs(flip), ch = 62;
      const cx = w / 2, cy = h * 0.5;
      g.fillStyle = flip > 0 ? '#1E1830' : '#EAB308';
      A.roundRect(g, cx - cw / 2, cy - ch / 2, Math.max(2, cw), ch, 7); g.fill();
      if (flip < 0 && cw > 20) {
        g.fillStyle = '#1E1606'; g.font = '900 11px DM Sans, sans-serif'; g.textAlign = 'center';
        g.fillText('vivid', cx, cy + 4);
      }
      if (cyc > 1.2 && cyc < 2) {
        const b = (cyc - 1.2) / 0.8;
        g.fillStyle = `rgba(253,224,71,${1 - b})`;
        for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; g.beginPath(); g.arc(cx + Math.cos(a) * (30 + b * 20), cy + Math.sin(a) * (36 + b * 20), 2, 0, TAU); g.fill(); }
      }
    },
  };

  let items = [];
  let io = null;
  let raf = 0;
  let last = 0;
  const t0 = performance.now();

  function size(it) {
    const r = it.cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, A.prefs.lite ? 1 : 1.5);
    it.w = Math.max(1, r.width); it.h = Math.max(1, r.height);
    it.cv.width = Math.round(it.w * dpr); it.cv.height = Math.round(it.h * dpr);
    it.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function frame(it, t) {
    const d = DRAW[it.id];
    if (d) d(it.g, it.w, it.h, t);
  }
  let sleepT = 0;
  // Something covers the home screen: a game, a page or a cinematic.
  function covered() {
    const layer = document.getElementById('layer');
    return (layer && !layer.hidden) || !!document.querySelector('.ga-page, .ga-cine');
  }
  function loop(now) {
    raf = 0;
    if (!items.length) return;
    // Nothing to animate: sleep (checking twice a second) instead of waking up every frame.
    if (document.hidden || covered() || !items.some((it) => it.visible)) { sleepT = setTimeout(wake, 500); return; }
    raf = requestAnimationFrame(loop);
    if (now - last < 48) return; // ~20 fps is plenty for a preview
    last = now;
    const t = (now - t0) / 1000;
    for (const it of items) if (it.visible) frame(it, t + it.offset);
  }
  function wake() {
    clearTimeout(sleepT);
    if (!raf && items.length) raf = requestAnimationFrame(loop);
  }

  /** Starts previews for every canvas[data-preview] inside root. */
  function mount(root) {
    unmount();
    items = Array.from(root.querySelectorAll('canvas[data-preview]')).map((cv, i) => ({ cv, g: cv.getContext('2d'), id: cv.dataset.preview, visible: false, offset: i * 0.7 }));
    items.forEach(size);
    if (A.prefs.lite || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      items.forEach((it) => frame(it, 1.8));
      return;
    }
    io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { const it = items.find((x) => x.cv === e.target); if (it) it.visible = e.isIntersecting; });
      wake();
    }, { threshold: 0.35 });
    items.forEach((it) => { frame(it, 1.8 + it.offset); io.observe(it.cv); });
    wake();
  }
  function unmount() {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(sleepT);
    if (io) io.disconnect();
    io = null;
    items = [];
  }

  A.Previews = { mount, unmount, draw: DRAW };
})();
