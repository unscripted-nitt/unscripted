// Unscripted Arena: cinematic moments.
// Chapter openings (letterbox, camera push-in, typed title, spotlight sweep),
// boss entrances (taunts, roar, screen shake, "FIGHT!") and boss defeats
// (slow motion, turn to stone, crack, shatter into music notes).
// Everything is drawn in code on one canvas at 30 fps (24 on low-power phones),
// so it costs no download and stops the moment it ends. Tap anywhere to skip.
(function () {
  'use strict';
  const A = window.UXA;

  /* ───────────────────────── helpers ───────────────────────── */
  const rgb = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return `rgb(${Math.round(x[0] + (y[0] - x[0]) * k)},${Math.round(x[1] + (y[1] - x[1]) * k)},${Math.round(x[2] + (y[2] - x[2]) * k)})`; };
  const ease = (k) => 1 - Math.pow(1 - A.clamp(k, 0, 1), 3);
  const easeIO = (k) => { k = A.clamp(k, 0, 1); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  const span = (t, a, b) => A.clamp((t - a) / (b - a), 0, 1);
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Full-screen overlay with a canvas, letterbox bars and a text layer. */
  function overlay(opts = {}) {
    const el = document.createElement('div');
    el.className = 'ga-cine';
    el.innerHTML = `<canvas></canvas><i class="bar top"></i><i class="bar bot"></i><div class="ga-cine-text"></div>
      <div class="ga-cine-bubble"></div><div class="ga-cine-stamp"></div><button class="ga-cine-skip" type="button">Skip ›</button>`;
    document.body.appendChild(el);
    const cv = el.querySelector('canvas');
    const g = cv.getContext('2d', { alpha: false });
    const lite = A.prefs.lite;
    const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5);
    let w = 0, h = 0;
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener('resize', size);
    requestAnimationFrame(() => el.classList.add('on'));
    let done = false, raf = 0, resolveFn;
    const promise = new Promise((r) => { resolveFn = r; });
    // Android's back button skips the scene (instead of leaving the Arena).
    const onBack = (viaBack) => finish(viaBack === true);
    if (A.pushOverlay) A.pushOverlay(onBack);
    const finish = (viaBack) => {
      if (done) return;
      done = true;
      if (A.popOverlay) A.popOverlay(onBack, viaBack === true);
      cancelAnimationFrame(raf);
      el.classList.add('out');
      window.removeEventListener('resize', size);
      setTimeout(() => { el.remove(); resolveFn(); }, 280);
    };
    el.addEventListener('click', () => { A.haptic('click'); finish(false); });
    const fps = lite ? 24 : 30;
    return {
      el, g, promise, finish,
      get w() { return w; }, get h() { return h; },
      text: el.querySelector('.ga-cine-text'),
      bubble: el.querySelector('.ga-cine-bubble'),
      stamp: el.querySelector('.ga-cine-stamp'),
      /** Runs draw(g, w, h, tMs) until `total` ms, then closes. */
      run(draw, total) {
        const t0 = performance.now();
        let last = 0;
        const step = 1000 / fps;
        const loop = (now) => {
          if (done) return;
          raf = requestAnimationFrame(loop);
          if (now - last < step - 2) return;
          last = now;
          const t = now - t0;
          if (opts.shake) {
            const s = opts.shake(t);
            g.save();
            if (s) g.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
            draw(g, w, h, t);
            g.restore();
          } else draw(g, w, h, t);
          if (t >= total) finish(false);
        };
        raf = requestAnimationFrame(loop);
        return promise;
      },
    };
  }

  /** Types text into an element, one letter at a time. */
  function typeInto(el, text, cps = 22) {
    return new Promise((resolve) => {
      let i = 0;
      el.textContent = '';
      const id = setInterval(() => {
        i++;
        el.textContent = text.slice(0, i);
        if (text[i - 1] && text[i - 1] !== ' ') A.sfx.type();
        if (i >= text.length) { clearInterval(id); resolve(); }
      }, 1000 / cps);
    });
  }

  /* ───────────────────────── chapter scenes ───────────────────────── */
  function sceneBench(g, w, h, t) {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#2A1206'); sky.addColorStop(0.55, '#7C2D12'); sky.addColorStop(1, '#1C0A04');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // Windows with evening light.
    for (let i = 0; i < 3; i++) {
      const x = w * (0.12 + i * 0.3), y = h * 0.16, ww = w * 0.2, hh = h * 0.2;
      const lg = g.createLinearGradient(x, y, x, y + hh);
      lg.addColorStop(0, '#FDBA74'); lg.addColorStop(1, '#F97316');
      g.fillStyle = lg; g.fillRect(x, y, ww, hh);
      g.fillStyle = 'rgba(28,10,4,.85)'; g.fillRect(x + ww / 2 - 2, y, 4, hh); g.fillRect(x, y + hh / 2 - 2, ww, 4);
      // Light rays.
      g.fillStyle = 'rgba(253,186,116,.07)';
      g.beginPath(); g.moveTo(x, y + hh); g.lineTo(x + ww, y + hh); g.lineTo(x + ww + w * 0.18, h); g.lineTo(x + w * 0.05, h); g.closePath(); g.fill();
    }
    // Chalkboard.
    g.fillStyle = '#14281C'; A.roundRect(g, w * 0.2, h * 0.42, w * 0.6, h * 0.12, 6); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.27, h * 0.48); g.quadraticCurveTo(w * 0.35, h * 0.44, w * 0.42, h * 0.49); g.stroke();
    // Rows of benches (back to front).
    for (let r = 0; r < 4; r++) {
      const y = h * (0.6 + r * 0.1), sc = 0.7 + r * 0.22;
      g.fillStyle = `rgba(20,8,3,${0.7 + r * 0.08})`;
      for (let i = -1; i < 4; i++) {
        const x = w * 0.5 + (i - 1.5) * w * 0.3 * sc;
        A.roundRect(g, x - w * 0.12 * sc, y, w * 0.24 * sc, h * 0.03 * sc, 4); g.fill();
        g.fillRect(x - w * 0.1 * sc, y + h * 0.03 * sc, 4, h * 0.05 * sc);
        g.fillRect(x + w * 0.1 * sc - 4, y + h * 0.03 * sc, 4, h * 0.05 * sc);
      }
    }
    // Dust in the light.
    g.fillStyle = 'rgba(254,215,170,.5)';
    for (let i = 0; i < 26; i++) {
      const x = (i * 97 + t * 0.012 * (1 + (i % 3))) % w, y = h * 0.3 + ((i * 53 + t * 0.006) % (h * 0.6));
      g.fillRect(x, y, 2, 2);
    }
  }

  function sceneOpenMic(g, w, h, t) {
    g.fillStyle = '#0B140E'; g.fillRect(0, 0, w, h);
    // Brick wall.
    for (let y = 0; y < h * 0.72; y += 22) {
      for (let x = ((y / 22) % 2) * -24; x < w; x += 48) {
        g.fillStyle = `rgba(${90 + ((x * 7 + y) % 30)},${40 + ((x + y) % 14)},${30},.55)`;
        g.fillRect(x + 2, y + 2, 44, 18);
      }
    }
    // String lights.
    for (let k = 0; k < 2; k++) {
      const y0 = h * (0.12 + k * 0.1);
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath();
      for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x / w * Math.PI) * 30; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      for (let i = 0; i < 12; i++) {
        const x = (i + 0.5) * w / 12, y = y0 + Math.sin(x / w * Math.PI) * 30 + 8;
        const on = 0.6 + 0.4 * Math.sin(t / 300 + i * 1.7 + k);
        const c = ['#FDE68A', '#FCA5A5', '#86EFAC', '#93C5FD'][(i + k) % 4];
        g.globalAlpha = on; g.fillStyle = c; g.shadowColor = c; g.shadowBlur = 14;
        g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0; g.globalAlpha = 1;
      }
    }
    // Small stage + stool + mic stand.
    g.fillStyle = '#2B1A10'; g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = '#3B2516'; g.fillRect(0, h * 0.72, w, 8);
    g.fillStyle = '#111'; g.fillRect(w * 0.62, h * 0.6, w * 0.1, 8); g.fillRect(w * 0.63, h * 0.6, 5, h * 0.12); g.fillRect(w * 0.7, h * 0.6, 5, h * 0.12);
    g.strokeStyle = '#1F1F1F'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(w * 0.45, h * 0.72); g.lineTo(w * 0.45, h * 0.45); g.stroke();
    g.beginPath(); g.moveTo(w * 0.4, h * 0.72); g.lineTo(w * 0.5, h * 0.72); g.stroke();
    g.fillStyle = '#9CA3AF'; A.roundRect(g, w * 0.43, h * 0.4, w * 0.04, h * 0.06, 10); g.fill();
  }

  function sceneSpotlight(g, w, h, t) {
    g.fillStyle = '#0D0714'; g.fillRect(0, 0, w, h);
    // Curtains.
    for (const side of [0, 1]) {
      for (let i = 0; i < 6; i++) {
        const x = side ? w - (i + 1) * w * 0.045 : i * w * 0.045;
        const cg = g.createLinearGradient(x, 0, x + w * 0.045, 0);
        cg.addColorStop(0, '#5B0F1A'); cg.addColorStop(0.5, '#9F1239'); cg.addColorStop(1, '#4C0519');
        g.fillStyle = cg;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w * 0.045, 0);
        g.lineTo(x + w * 0.045 + Math.sin(t / 900 + i) * 3, h * 0.8); g.lineTo(x + Math.sin(t / 900 + i) * 3, h * 0.8); g.closePath(); g.fill();
      }
    }
    g.fillStyle = '#7F1D1D'; g.fillRect(0, 0, w, h * 0.07);
    // Stage floor.
    const fl = g.createLinearGradient(0, h * 0.68, 0, h);
    fl.addColorStop(0, '#3F2613'); fl.addColorStop(1, '#1A0E06');
    g.fillStyle = fl; g.fillRect(0, h * 0.68, w, h * 0.32);
    // Audience heads in the foreground.
    g.fillStyle = '#05030A';
    for (let i = 0; i < 9; i++) {
      const x = (i + 0.5) * w / 9 + (i % 2 ? 6 : -6), y = h * 0.95 + (i % 2) * 6;
      g.beginPath(); g.arc(x, y, w * 0.05, 0, Math.PI * 2); g.fill();
      g.fillRect(x - w * 0.07, y + w * 0.03, w * 0.14, h * 0.1);
    }
  }

  function spotlight(g, w, h, angle, alpha = 1) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const x0 = w * 0.5, y0 = -20;
    const len = h * 1.1;
    const spread = 0.2;
    const lg = g.createLinearGradient(x0, y0, x0 + Math.sin(angle) * len, y0 + Math.cos(angle) * len);
    lg.addColorStop(0, `rgba(255,244,214,${0.42 * alpha})`); lg.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(x0 - 8, y0);
    g.lineTo(x0 + Math.sin(angle - spread) * len, y0 + Math.cos(angle - spread) * len);
    g.lineTo(x0 + Math.sin(angle + spread) * len, y0 + Math.cos(angle + spread) * len);
    g.lineTo(x0 + 8, y0); g.closePath(); g.fill();
    // Pool of light on the floor.
    const px = x0 + Math.sin(angle) * h * 0.72, py = h * 0.74;
    const rg = g.createRadialGradient(px, py, 4, px, py, w * 0.32);
    rg.addColorStop(0, `rgba(255,244,214,${0.35 * alpha})`); rg.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(px, py, w * 0.32, h * 0.06, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const SCENES = { bench: sceneBench, openmic: sceneOpenMic, spotlight: sceneSpotlight };

  /** "Chapter 2 · Open Mic" title sequence. Resolves when it ends or is skipped. */
  function chapter(ch, index) {
    if (reduced()) return Promise.resolve();
    const o = overlay();
    o.el.classList.add('chapter');
    const scene = SCENES[ch.scene] || sceneSpotlight;
    o.text.innerHTML = `<small style="opacity:0">CHAPTER ${index + 1}</small><b></b><span style="opacity:0">${A.esc(ch.sub)}</span>`;
    o.text.style.setProperty('--c', ch.color);
    const [small, title, sub] = o.text.children;
    A.sfx.whoosh(); A.haptic('heavy');
    setTimeout(() => { small.style.cssText = 'opacity:1;transition:opacity .5s'; }, 650);
    setTimeout(() => typeInto(title, ch.name, 16).then(() => {
      sub.style.cssText = 'opacity:1;transition:opacity .5s';
      A.sfx.stamp(); A.haptic('success');
    }), 1000);
    return o.run((g, w, h, t) => {
      const z = 1 + 0.14 * easeIO(t / 3600);
      g.save();
      g.translate(w / 2, h * 0.55); g.scale(z, z); g.translate(-w / 2, -h * 0.55);
      scene(g, w, h, t);
      g.restore();
      // Spotlight sweeps in from the left and settles in the middle.
      const k = easeIO(span(t, 250, 1600));
      spotlight(g, w, h, -0.55 + 0.55 * k, span(t, 150, 600));
      // Darken everything outside the light a touch, for drama.
      const vg = g.createRadialGradient(w / 2, h * 0.55, h * 0.15, w / 2, h * 0.55, h * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = vg; g.fillRect(0, 0, w, h);
      // Fade in from black and out at the end.
      const a = Math.max(1 - span(t, 0, 500), span(t, 3500, 3900));
      if (a > 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(0, 0, w, h); }
    }, 3950);
  }

  /* ───────────────────────── bosses ───────────────────────── */
  // Each draws the boss centred at (x, y) with size s. f: {t, mouth, stone, flap}
  function drawDragon(g, x, y, s, f) {
    const st = f.stone || 0;
    const body = mix('#16A34A', '#8B8F98', st), dark = mix('#14532D', '#5B5F68', st), belly = mix('#86EFAC', '#B6BAC2', st);
    const horn = mix('#FDE68A', '#D1D5DB', st), wingM = mix('#22C55E', '#9CA3AF', st);
    const flap = Math.sin(f.flap || 0);
    // Wings.
    for (const side of [-1, 1]) {
      g.save();
      g.translate(x + side * s * 0.25, y - s * 0.25);
      g.rotate(side * (0.25 + flap * 0.35));
      g.fillStyle = wingM; g.globalAlpha = 0.92;
      g.beginPath(); g.moveTo(0, 0);
      g.lineTo(side * s * 0.95, -s * 0.55);
      g.quadraticCurveTo(side * s * 0.82, -s * 0.15, side * s * 0.98, s * 0.05);
      g.quadraticCurveTo(side * s * 0.62, -s * 0.02, side * s * 0.62, s * 0.22);
      g.quadraticCurveTo(side * s * 0.35, 0, 0, s * 0.18);
      g.closePath(); g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = dark; g.lineWidth = s * 0.03;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(side * s * 0.95, -s * 0.55); g.stroke();
      g.restore();
    }
    // Tail.
    g.strokeStyle = body; g.lineWidth = s * 0.14; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x + s * 0.3, y + s * 0.35);
    g.quadraticCurveTo(x + s * 0.95, y + s * 0.55 + Math.sin((f.t || 0) / 400) * s * 0.08, x + s * 0.9, y + s * 0.05); g.stroke();
    g.fillStyle = horn;
    g.beginPath(); g.moveTo(x + s * 0.9, y - s * 0.08); g.lineTo(x + s * 0.98, y + s * 0.1); g.lineTo(x + s * 0.8, y + s * 0.1); g.closePath(); g.fill();
    // Body + belly.
    g.fillStyle = body; g.beginPath(); g.ellipse(x, y + s * 0.2, s * 0.48, s * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = belly; g.beginPath(); g.ellipse(x, y + s * 0.28, s * 0.3, s * 0.3, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = mix('#4ADE80', '#A3A7AF', st); g.lineWidth = s * 0.02;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x - s * 0.22, y + s * (0.1 + i * 0.1)); g.lineTo(x + s * 0.22, y + s * (0.1 + i * 0.1)); g.stroke(); }
    // Feet.
    g.fillStyle = dark;
    g.beginPath(); g.ellipse(x - s * 0.25, y + s * 0.6, s * 0.14, s * 0.07, 0, 0, Math.PI * 2); g.ellipse(x + s * 0.25, y + s * 0.6, s * 0.14, s * 0.07, 0, 0, Math.PI * 2); g.fill();
    // Head.
    const hx = x, hy = y - s * 0.42;
    g.fillStyle = horn;
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(hx + side * s * 0.16, hy - s * 0.18); g.lineTo(hx + side * s * 0.34, hy - s * 0.46); g.lineTo(hx + side * s * 0.05, hy - s * 0.22); g.closePath(); g.fill(); }
    g.fillStyle = body; g.beginPath(); g.ellipse(hx, hy, s * 0.32, s * 0.27, 0, 0, Math.PI * 2); g.fill();
    // Snout and mouth.
    g.beginPath(); g.ellipse(hx, hy + s * 0.14, s * 0.22, s * 0.13 + (f.mouth || 0) * s * 0.06, 0, 0, Math.PI * 2); g.fill();
    if (f.mouth > 0.05) {
      g.fillStyle = '#3B0A0A';
      g.beginPath(); g.ellipse(hx, hy + s * 0.2, s * 0.15, s * 0.1 * f.mouth, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#F8FAFC';
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(hx + i * s * 0.05 - s * 0.018, hy + s * 0.2 - s * 0.1 * f.mouth); g.lineTo(hx + i * s * 0.05 + s * 0.018, hy + s * 0.2 - s * 0.1 * f.mouth); g.lineTo(hx + i * s * 0.05, hy + s * 0.2 - s * 0.05 * f.mouth); g.closePath(); g.fill(); }
    }
    g.fillStyle = dark;
    g.beginPath(); g.arc(hx - s * 0.07, hy + s * 0.1, s * 0.022, 0, Math.PI * 2); g.arc(hx + s * 0.07, hy + s * 0.1, s * 0.022, 0, Math.PI * 2); g.fill();
    // Angry eyes.
    for (const side of [-1, 1]) {
      const ex = hx + side * s * 0.13, ey = hy - s * 0.06;
      g.fillStyle = st > 0.5 ? '#9CA3AF' : '#FEF9C3';
      g.beginPath(); g.ellipse(ex, ey, s * 0.07, s * 0.05, side * -0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = st > 0.5 ? '#6B7280' : '#DC2626';
      if (st < 0.5) { g.shadowColor = '#F87171'; g.shadowBlur = s * 0.08; }
      g.beginPath(); g.arc(ex + side * s * 0.01, ey + s * 0.005, s * 0.028, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = dark; g.lineWidth = s * 0.035; g.lineCap = 'round';
      g.beginPath(); g.moveTo(ex - side * s * 0.09, ey - s * 0.09); g.lineTo(ex + side * s * 0.07, ey - s * 0.04); g.stroke();
    }
  }

  function drawFogMind(g, x, y, s, f) {
    const t = f.t || 0, lit = f.stone || 0;
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + t / 2600;
      const r = s * (0.42 + 0.06 * Math.sin(t / 500 + i));
      const px = x + Math.cos(a) * r * 0.9, py = y + Math.sin(a) * r * 0.75;
      g.fillStyle = mix('#64748B', '#FFFFFF', lit); g.globalAlpha = 0.55;
      g.beginPath(); g.arc(px, py, s * (0.22 + 0.04 * Math.sin(i + t / 700)), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 0.9; g.fillStyle = mix('#94A3B8', '#FFFFFF', lit);
    g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.44, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    if (lit < 0.6) {
      g.fillStyle = '#0F172A';
      for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * s * 0.17, y - s * 0.08, s * 0.08, s * 0.11, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = 'rgba(148,163,184,.9)';
      for (const side of [-1, 1]) { g.beginPath(); g.arc(x + side * s * 0.17, y - s * 0.06, s * 0.02, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#0F172A';
      g.beginPath(); g.ellipse(x, y + s * 0.18, s * 0.16, s * (0.03 + 0.06 * (f.mouth || 0)), 0, 0, Math.PI * 2); g.fill();
    }
  }

  function drawClock(g, x, y, s, f) {
    const st = f.stone || 0, t = f.t || 0;
    g.save();
    g.translate(x, y - s * 0.6); g.rotate(Math.sin(t / 500) * 0.12 * (1 - st)); g.translate(-x, -(y - s * 0.6));
    g.strokeStyle = mix('#78350F', '#6B7280', st); g.lineWidth = s * 0.05;
    g.beginPath(); g.moveTo(x, y - s * 0.6); g.lineTo(x, y - s * 0.45); g.stroke();
    // Legs.
    g.beginPath(); g.moveTo(x - s * 0.2, y + s * 0.4); g.lineTo(x - s * 0.28, y + s * 0.62); g.moveTo(x + s * 0.2, y + s * 0.4); g.lineTo(x + s * 0.28, y + s * 0.62); g.stroke();
    g.fillStyle = mix('#B45309', '#8B8F98', st); g.beginPath(); g.arc(x, y, s * 0.48, 0, Math.PI * 2); g.fill();
    g.fillStyle = mix('#FEF3C7', '#C7CAD1', st); g.beginPath(); g.arc(x, y, s * 0.41, 0, Math.PI * 2); g.fill();
    g.strokeStyle = mix('#78350F', '#6B7280', st);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.lineWidth = i % 3 ? s * 0.012 : s * 0.025;
      g.beginPath(); g.moveTo(x + Math.cos(a) * s * 0.34, y + Math.sin(a) * s * 0.34); g.lineTo(x + Math.cos(a) * s * 0.39, y + Math.sin(a) * s * 0.39); g.stroke();
    }
    // Face.
    g.fillStyle = mix('#1D1420', '#4B5563', st);
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * s * 0.13, y - s * 0.12, s * 0.045, s * 0.06, 0, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = mix('#1D1420', '#4B5563', st); g.lineWidth = s * 0.03; g.lineCap = 'round';
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(x + side * s * 0.22, y - s * 0.25); g.lineTo(x + side * s * 0.06, y - s * 0.2); g.stroke(); }
    g.beginPath(); g.arc(x, y + s * 0.2, s * 0.1, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    // Hands spinning.
    const spin = t / (st ? 99999 : 160);
    g.strokeStyle = mix('#DC2626', '#6B7280', st); g.lineWidth = s * 0.025;
    g.beginPath(); g.moveTo(x, y + s * 0.02); g.lineTo(x + Math.cos(spin) * s * 0.3, y + s * 0.02 + Math.sin(spin) * s * 0.3); g.stroke();
    g.lineWidth = s * 0.035;
    g.beginPath(); g.moveTo(x, y + s * 0.02); g.lineTo(x + Math.cos(spin / 12) * s * 0.2, y + s * 0.02 + Math.sin(spin / 12) * s * 0.2); g.stroke();
    g.restore();
  }

  function drawHeckler(g, x, y, s, f) {
    const sit = f.sit || 0, t = f.t || 0;
    const py = y + sit * s * 0.35;
    // Seats in front.
    // Body.
    g.fillStyle = '#B91C1C'; A.roundRect(g, x - s * 0.3, py - s * 0.05, s * 0.6, s * 0.7, s * 0.2); g.fill();
    // Head.
    g.fillStyle = '#C68642'; g.beginPath(); g.arc(x, py - s * 0.28, s * 0.24, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1F1209'; g.beginPath(); g.arc(x, py - s * 0.38, s * 0.22, Math.PI, 0); g.fill();
    // Brows + eyes + mouth.
    const angry = 1 - sit;
    g.strokeStyle = '#1F1209'; g.lineWidth = s * 0.03; g.lineCap = 'round';
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(x + side * s * 0.15, py - s * (0.36 + 0.02 * angry)); g.lineTo(x + side * s * 0.04, py - s * (0.33 - 0.02 * angry)); g.stroke();
      g.fillStyle = '#1F1209'; g.beginPath(); g.arc(x + side * s * 0.09, py - s * 0.28, s * 0.025, 0, Math.PI * 2); g.fill();
    }
    if (sit > 0.5) {
      g.fillStyle = 'rgba(244,63,94,.45)';
      for (const side of [-1, 1]) { g.beginPath(); g.arc(x + side * s * 0.15, py - s * 0.2, s * 0.05, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = '#1F1209'; g.beginPath(); g.arc(x, py - s * 0.13, s * 0.05, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    } else {
      g.fillStyle = '#3B0A0A'; g.beginPath(); g.ellipse(x, py - s * 0.15, s * 0.07, s * (0.04 + 0.04 * (f.mouth || 0)), 0, 0, Math.PI * 2); g.fill();
    }
    // Megaphone (dropped when sitting).
    if (sit < 0.6) {
      const mx = x + s * 0.32, my = py - s * 0.18;
      g.fillStyle = '#E5E7EB';
      g.beginPath(); g.moveTo(mx, my - s * 0.05); g.lineTo(mx + s * 0.35, my - s * 0.16); g.lineTo(mx + s * 0.35, my + s * 0.16); g.lineTo(mx, my + s * 0.05); g.closePath(); g.fill();
      g.fillStyle = '#EF4444'; g.fillRect(mx + s * 0.33, my - s * 0.17, s * 0.04, s * 0.34);
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = s * 0.02;
      for (let i = 0; i < 3; i++) {
        const k = ((t / 300 + i / 3) % 1);
        g.globalAlpha = 1 - k;
        g.beginPath(); g.arc(mx + s * 0.4, my, s * (0.1 + k * 0.3), -0.6, 0.6); g.stroke();
      }
      g.globalAlpha = 1;
    }
    // Front row seat backs.
    g.fillStyle = '#3F0D16';
    for (let i = -2; i <= 2; i++) { A.roundRect(g, x + i * s * 0.62 - s * 0.28, y + s * 0.42, s * 0.56, s * 0.5, s * 0.1); g.fill(); }
  }

  const BOSS_ART = { dragon: drawDragon, blank: drawFogMind, clock: drawClock, heckler: drawHeckler };
  const BOSS_BG = { dragon: ['#052E16', '#0B1F12'], blank: ['#1E293B', '#0B1220'], clock: ['#3D2A07', '#160F03'], heckler: ['#3F0D16', '#12050A'] };

  function bossBg(g, w, h, id, t, dim = 0) {
    const [a, b] = BOSS_BG[id] || BOSS_BG.dragon;
    const bg = g.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.45, h * 0.8);
    bg.addColorStop(0, a); bg.addColorStop(1, b);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // Drifting embers / dust.
    g.fillStyle = id === 'dragon' ? 'rgba(251,146,60,.6)' : id === 'clock' ? 'rgba(253,230,138,.5)' : 'rgba(226,232,240,.35)';
    for (let i = 0; i < 30; i++) {
      const x = (i * 131 + t * 0.02 * (1 + (i % 4))) % w;
      const y = h - ((i * 71 + t * 0.03 * (1 + (i % 3))) % h);
      g.fillRect(x, y, 2.5, 2.5);
    }
    if (dim) { g.fillStyle = `rgba(0,0,0,${dim})`; g.fillRect(0, 0, w, h); }
  }

  /** Boss entrance: arrives, taunts, roars, "FIGHT!". */
  function bossIntro(id) {
    const boss = A.BOSSES[id];
    if (!boss || reduced()) return Promise.resolve();
    const roarAt = 1250;
    const o = overlay({ shake: (t) => (t > 300 && t < 1100 ? 3 : t > roarAt && t < roarAt + 700 ? 14 * (1 - span(t, roarAt, roarAt + 700)) : t > 3800 && t < 4100 ? 10 : 0) });
    o.el.classList.add('boss');
    const draw = BOSS_ART[id];
    A.sfx.rumble(); A.haptic('heavy');
    const lines = boss.taunts || [boss.line];
    setTimeout(() => { A.sfx.roar(); A.haptic('celebrate'); }, roarAt);
    setTimeout(() => {
      o.bubble.classList.add('on');
      typeInto(o.bubble, lines[0], 26).then(() => setTimeout(() => {
        if (lines[1]) typeInto(o.bubble, lines[1], 26);
      }, 700));
    }, 1600);
    setTimeout(() => {
      o.bubble.classList.remove('on');
      o.stamp.textContent = 'FIGHT!';
      o.stamp.classList.add('on');
      A.sfx.stamp(); A.haptic('heavy');
    }, 3800);
    const fire = [];
    return o.run((g, w, h, t) => {
      bossBg(g, w, h, id, t);
      const s = Math.min(w, h) * (id === 'heckler' ? 0.5 : 0.36);
      // Entrance: dragon flies in, fog rolls in, clock swings down, heckler stands up.
      const k = ease(span(t, 200, 1200));
      let x = w / 2, y = h * 0.46;
      if (id === 'dragon') { x = w * 1.3 - k * w * 0.8; y = h * 0.46 - Math.sin(k * Math.PI) * h * 0.12; }
      if (id === 'clock') y = -s + k * (h * 0.46 + s);
      if (id === 'heckler') y = h * 0.62 - k * h * 0.14;
      g.save();
      if (id === 'blank') { g.globalAlpha = k; }
      const roar = span(t, roarAt, roarAt + 250) * (1 - span(t, roarAt + 900, roarAt + 1200));
      draw(g, x, y, s, { t, flap: t / 120, mouth: roar, sit: 0 });
      g.restore();
      // Dragon fire on the roar.
      // Dragon fire on the roar: a blast from the mouth straight at the camera
      // (puffs spread out and grow as they "come closer"), drawn additively.
      if (id === 'dragon' && roar > 0.5 && !A.prefs.lite) {
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 150;
          fire.push({ x: x, y: y - s * 0.18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 + 40, life: 0, r0: 6 + Math.random() * 6 });
        }
      }
      if (fire.length) {
        g.globalCompositeOperation = 'lighter';
        for (let i = fire.length - 1; i >= 0; i--) {
          const p = fire[i];
          p.life += 1 / 30; p.x += p.vx / 30; p.y += p.vy / 30;
          if (p.life > 0.6) { fire.splice(i, 1); continue; }
          const k = p.life / 0.6;
          g.globalAlpha = (1 - k) * 0.38;
          g.fillStyle = k < 0.25 ? '#FEF08A' : k < 0.55 ? '#FB923C' : '#DC2626';
          g.beginPath(); g.arc(p.x, p.y, p.r0 + k * 70, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
      // Red flash on the roar.
      if (t > roarAt && t < roarAt + 300) { g.fillStyle = `rgba(239,68,68,${0.25 * (1 - span(t, roarAt, roarAt + 300))})`; g.fillRect(0, 0, w, h); }
      const a = Math.max(1 - span(t, 0, 300), span(t, 4500, 4800));
      if (a > 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(0, 0, w, h); }
    }, 4850);
  }

  /** Boss defeat: slow motion, turn to stone, crack, shatter into music notes. */
  function bossDefeat(id) {
    const boss = A.BOSSES[id];
    if (!boss || reduced()) return Promise.resolve();
    const o = overlay({ shake: (t) => (t > 2000 && t < 2400 ? 12 : 0) });
    o.el.classList.add('boss', 'win');
    const draw = BOSS_ART[id];
    const notes = [], chunks = [];
    let burst = false;
    // Cracks: random lines out from the centre.
    const cracks = Array.from({ length: 9 }, () => {
      const pts = [[0, 0]];
      let a = Math.random() * Math.PI * 2;
      for (let i = 0; i < 6; i++) { a += (Math.random() - 0.5) * 0.9; const [px, py] = pts[pts.length - 1]; pts.push([px + Math.cos(a) * 0.12, py + Math.sin(a) * 0.12]); }
      return pts;
    });
    A.sfx.heartbeat(); A.haptic('heavy');
    setTimeout(() => A.sfx.heartbeat(), 700);
    [1150, 1400, 1650].forEach((ms) => setTimeout(() => { A.sfx.tick(); A.haptic('tick'); }, ms));
    setTimeout(() => { A.sfx.shatter(); A.haptic('celebrate'); }, 2000);
    setTimeout(() => { o.text.innerHTML = '<b class="win"></b>'; typeInto(o.text.firstChild, boss.defeat || 'Boss defeated!', 30).then(() => A.sfx.cheer()); }, 2500);
    return o.run((g, w, h, t) => {
      bossBg(g, w, h, id, t * 0.3, 0.1);
      const s = Math.min(w, h) * (id === 'heckler' ? 0.5 : 0.36);
      const x = w / 2, y = h * 0.46;
      // Slow motion: everything moves at a fraction of the speed.
      const slow = t * 0.25;
      if (t < 2000) {
        const stone = id === 'heckler' ? 0 : ease(span(t, 300, 1300));
        const sit = id === 'heckler' ? ease(span(t, 300, 1500)) : 0;
        draw(g, x, y, s * (1 + 0.04 * Math.sin(t / 90) * (t > 1100 ? 1 : 0)), { t: slow, flap: slow / 120, mouth: 0.6 * (1 - stone), stone, sit });
        // Cracks spread across the stone.
        if (id !== 'heckler' && id !== 'blank') {
          const ck = span(t, 1100, 1950);
          g.strokeStyle = 'rgba(30,30,35,.85)'; g.lineWidth = 2.5;
          cracks.forEach((c) => {
            const n = Math.floor(ck * (c.length - 1));
            if (n < 1) return;
            g.beginPath(); g.moveTo(x + c[0][0] * s * 2, y + c[0][1] * s * 2);
            for (let i = 1; i <= n; i++) g.lineTo(x + c[i][0] * s * 2, y + c[i][1] * s * 2);
            g.stroke();
          });
        }
        if (id === 'blank' && t > 1100) {
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(255,255,255,${span(t, 1100, 2000) * 0.5})`;
          g.beginPath(); g.arc(x, y, s * (0.6 + span(t, 1100, 2000)), 0, Math.PI * 2); g.fill();
          g.globalCompositeOperation = 'source-over';
        }
      } else if (!burst) {
        burst = true;
        const glyphs = ['♪', '♫', '♬', '♩'];
        const cols = ['#FDE047', '#F472B6', '#38BDF8', '#86EFAC', '#C4B5FD', '#FB923C'];
        const n = A.prefs.lite ? 26 : 52;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, sp = 140 + Math.random() * 320;
          notes.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 160, r: Math.random() * 6, vr: (Math.random() - 0.5) * 6, g: glyphs[i % 4], c: cols[i % cols.length], size: 18 + Math.random() * 22 });
        }
        if (id !== 'blank' && id !== 'heckler') {
          for (let i = 0; i < 22; i++) {
            const a = Math.random() * Math.PI * 2, sp = 90 + Math.random() * 260;
            chunks.push({ x: x + Math.cos(a) * s * 0.3, y: y + Math.sin(a) * s * 0.3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, r: Math.random() * 6, vr: (Math.random() - 0.5) * 8, size: 10 + Math.random() * 18 });
          }
        }
      }
      if (burst) {
        const dt = 1 / 30;
        // White flash at the moment of the shatter.
        if (t < 2250) { g.fillStyle = `rgba(255,255,255,${0.7 * (1 - span(t, 2000, 2250))})`; g.fillRect(0, 0, w, h); }
        chunks.forEach((c) => {
          c.vy += 520 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt;
          g.save(); g.translate(c.x, c.y); g.rotate(c.r);
          g.fillStyle = '#8B8F98'; g.beginPath(); g.moveTo(-c.size / 2, -c.size / 3); g.lineTo(c.size / 2, -c.size / 2); g.lineTo(c.size / 3, c.size / 2); g.closePath(); g.fill();
          g.restore();
        });
        g.textAlign = 'center'; g.textBaseline = 'middle';
        notes.forEach((p) => {
          p.vy += 140 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
          g.save(); g.translate(p.x, p.y); g.rotate(Math.sin(p.r) * 0.5);
          g.fillStyle = p.c; g.font = `900 ${p.size}px DM Sans, sans-serif`;
          g.fillText(p.g, 0, 0);
          g.restore();
        });
        if (id === 'heckler') {
          // The heckler sits down, embarrassed, as the room applauds.
          draw(g, x, y, s, { t: slow, sit: 1 });
        }
      }
      const a = Math.max(1 - span(t, 0, 250), span(t, 4700, 5000));
      if (a > 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(0, 0, w, h); }
    }, 5050);
  }

  A.Cine = { chapter, bossIntro, bossDefeat, drawBoss: (id, ...args) => (BOSS_ART[id] || drawDragon)(...args), typeInto };
})();
