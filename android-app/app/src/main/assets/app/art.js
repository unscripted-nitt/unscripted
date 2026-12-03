/*
 * Unscripted art.
 *
 * Version 2 (app versions with assets/app/img/art): hand-painted-style pictures in the manner of
 * cubist stained-glass portraits, palette-knife figures, a flat acrylic sunset and geometric
 * abstracts (img/art/<name>-<tall|wide|stall|swide>.webp, listed in img/art/index.js).
 * Older apps don't have those files, so they keep the drawn compositions below.
 *
 * Drawn fallback: monochrome abstract compositions in orange, black and cream.
 *
 * In the spirit of mid-century hard-edge painting (one big curve squeezing the
 * ground to the edge), Bauhaus geometry (arches, circles, grids), nested-square
 * colour studies and paper cut-outs. Every composition is drawn from a seed, so
 * the same card always gets the same picture, and each one is a handful of
 * flat shapes: tiny as SVG, and the same scene can be painted on a canvas for
 * share images. No image files.
 *
 *   UXArt.svg(kind, seed, { w, h, tone })   -> '<svg …>'
 *   UXArt.url(kind, seed, opts)             -> 'url("data:image/svg+xml,…")' (cached)
 *   UXArt.paint(ctx, kind, seed, x, y, w, h, opts)
 *   UXArt.kinds                             -> list of composition names
 *
 * tone: 'ink' (black ground), 'paper' (cream ground), 'ember' (orange ground)
 *       or 'clear' (shapes only, for laying over an existing surface).
 */
(function () {
  'use strict';

  const C = {
    ink: '#141110', ink2: '#221C19', ink3: '#2F2723',
    paper: '#F6F1EA', paper2: '#EDE3D6', white: '#FFFFFF',
    o9: '#5A2208', o8: '#8A3410', o7: '#B8460F', o6: '#E0530E', o5: '#FF6A1F', o4: '#FF8A4C', o3: '#FDB27E', o2: '#FED3B0', o1: '#FFEBDC',
  };

  // Small, fast, seeded random numbers (mulberry32).
  function rng(seed) {
    let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
  const lerp = (a, b, t) => a + (b - a) * t;
  const f = (n) => Math.round(n * 10) / 10;

  // Palettes per ground: [ground, main, second, third, line, accent].
  function palette(tone, r) {
    if (tone === 'paper') return { bg: C.paper, a: pick(r, [C.o5, C.o6]), b: C.ink, c: pick(r, [C.o3, C.o2]), d: C.o7, line: C.ink, dot: C.o5, soft: C.paper2 };
    if (tone === 'ember') return { bg: C.o6, a: C.ink, b: C.paper, c: C.o4, d: C.o8, line: C.ink, dot: C.paper, soft: C.o5 };
    // ink and clear
    return { bg: tone === 'clear' ? null : C.ink, a: pick(r, [C.o5, C.o6]), b: C.paper, c: pick(r, [C.o7, C.o8]), d: C.o3, line: C.paper, dot: C.o4, soft: C.ink2 };
  }

  // Shapes are kept as SVG path data so the same scene draws on a canvas (Path2D).
  const circle = (cx, cy, rad) => `M${f(cx - rad)} ${f(cy)}a${f(rad)} ${f(rad)} 0 1 0 ${f(rad * 2)} 0a${f(rad)} ${f(rad)} 0 1 0 ${f(-rad * 2)} 0Z`;
  const ellipse = (cx, cy, rx, ry) => `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(rx * 2)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-rx * 2)} 0Z`;
  const rect = (x, y, w, h, rr = 0) => (rr
    ? `M${f(x + rr)} ${f(y)}h${f(w - 2 * rr)}a${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} ${f(rr)}v${f(h - 2 * rr)}a${f(rr)} ${f(rr)} 0 0 1 ${f(-rr)} ${f(rr)}h${f(-(w - 2 * rr))}a${f(rr)} ${f(rr)} 0 0 1 ${f(-rr)} ${f(-rr)}v${f(-(h - 2 * rr))}a${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} ${f(-rr)}Z`
    : `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`);
  // Arch: a half disc standing on a base line (flat side down).
  const arch = (cx, base, rad) => `M${f(cx - rad)} ${f(base)}a${f(rad)} ${f(rad)} 0 0 1 ${f(rad * 2)} 0Z`;
  // Ring sector between radii r1 < r2, angles in radians.
  function sector(cx, cy, r1, r2, a0, a1) {
    const p = (rad, a) => `${f(cx + rad * Math.cos(a))} ${f(cy + rad * Math.sin(a))}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${p(r2, a0)}A${f(r2)} ${f(r2)} 0 ${large} 1 ${p(r2, a1)}L${p(r1, a1)}A${f(r1)} ${f(r1)} 0 ${large} 0 ${p(r1, a0)}Z`;
  }
  // Organic cut-out: a closed smooth blob through n points around a centre.
  function blob(r, cx, cy, rad, n = 6, wob = 0.28) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.4;
      const k = rad * (1 - wob / 2 + r() * wob);
      pts.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k * (0.85 + r() * 0.3)]);
    }
    let d = '';
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      if (i === 0) d += `M${f(p1[0])} ${f(p1[1])}`;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
    }
    return d + 'Z';
  }
  // A leaf: two arcs meeting in points.
  function leaf(cx, cy, len, wid, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (x, y) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
    return `M${P(-len / 2, 0)}Q${P(0, -wid)} ${P(len / 2, 0)}Q${P(0, wid)} ${P(-len / 2, 0)}Z`;
  }

  /* ── compositions: each returns a list of { d, fill } / { d, stroke, sw } ── */
  const K = {};

  // One big curve pressing the ground to the edge, a second form, a hairline.
  K.curve = (r, w, h, p) => {
    const m = Math.max(w, h);
    const side = r() < 0.5 ? 1 : -1;
    const rx = m * lerp(0.55, 0.8, r()), ry = m * lerp(0.45, 0.7, r());
    const cx = side > 0 ? w * lerp(0.78, 1.0, r()) : w * lerp(0, 0.22, r());
    const cy = h * lerp(0.75, 1.1, r());
    const out = [{ d: ellipse(cx, cy, rx, ry), fill: p.a }];
    const r2 = m * lerp(0.12, 0.2, r());
    out.push({ d: circle(side > 0 ? w * lerp(0.16, 0.3, r()) : w * lerp(0.7, 0.84, r()), h * lerp(0.2, 0.38, r()), r2), fill: p.b });
    out.push({ d: ellipse(cx, cy, rx * 0.72, ry * 0.72), stroke: p.line, sw: Math.max(1, m * 0.004), o: 0.55 });
    out.push({ d: circle(cx - side * rx * 0.55, cy - ry * 0.62, m * 0.018), fill: p.c });
    return out;
  };

  // Concentric arches rising from the floor, with a sun.
  K.arches = (r, w, h, p) => {
    const m = Math.max(w, h);
    const cx = w * lerp(0.58, 0.82, r()), base = h * 1.01;
    const R = m * lerp(0.42, 0.6, r());
    const cols = [p.a, p.c, p.d, p.soft || p.b];
    const out = [];
    const n = 4;
    for (let i = 0; i < n; i++) out.push({ d: arch(cx, base, R * (1 - i / n)), fill: cols[i % cols.length] });
    out.push({ d: circle(w * lerp(0.16, 0.3, r()), h * lerp(0.22, 0.36, r()), m * lerp(0.07, 0.11, r())), fill: p.b });
    out.push({ d: `M0 ${f(base - 0.5)}H${f(w)}`, stroke: p.line, sw: Math.max(1, m * 0.004), o: 0.5 });
    return out;
  };

  // Sound rings: concentric outlines from a corner, one solid disc.
  K.orbit = (r, w, h, p) => {
    const m = Math.max(w, h);
    const cx = w * pick(r, [-0.05, 0.08, 0.92, 1.05]), cy = h * pick(r, [0.1, 0.9, 1.05]);
    const out = [];
    const step = m * lerp(0.07, 0.1, r());
    out.push({ d: circle(cx, cy, step * 1.6), fill: p.a });
    for (let i = 3; i < 13; i++) out.push({ d: circle(cx, cy, step * i * 0.95), stroke: i % 3 === 0 ? p.a : p.line, sw: Math.max(1, m * (i % 3 === 0 ? 0.008 : 0.003)), o: i % 3 === 0 ? 0.9 : 0.4 });
    out.push({ d: circle(w - cx * 0.6 - w * 0.12, h - cy * 0.6 - h * 0.1, m * lerp(0.035, 0.05, r())), fill: p.b });
    return out;
  };

  // Nested squares in one hue, stepping down towards the floor.
  K.nest = (r, w, h, p) => {
    const s = Math.min(w, h) * lerp(0.92, 1.15, r());
    const x0 = w * lerp(0.42, 0.62, r()) - s / 2, y0 = (h - s) * lerp(0.4, 0.8, r());
    const cols = [p.c, p.a, p.d, p.b];
    const out = [];
    for (let i = 0; i < 4; i++) {
      const k = 1 - i * 0.22;
      const sz = s * k;
      const x = x0 + (s - sz) / 2;
      const y = y0 + (s - sz) * 0.72; // smaller margin below than above
      out.push({ d: rect(x, y, sz, sz, sz * 0.04), fill: cols[i] });
    }
    return out;
  };

  // Paper cut-outs: a few soft shapes and a leaf.
  K.cutout = (r, w, h, p) => {
    const m = Math.max(w, h);
    const out = [];
    out.push({ d: blob(r, w * lerp(0.7, 0.88, r()), h * lerp(0.3, 0.6, r()), m * lerp(0.26, 0.34, r()), 7, 0.3), fill: p.a });
    out.push({ d: blob(r, w * lerp(0.1, 0.3, r()), h * lerp(0.75, 0.95, r()), m * lerp(0.16, 0.22, r()), 6, 0.35), fill: p.b });
    out.push({ d: leaf(w * lerp(0.36, 0.5, r()), h * lerp(0.28, 0.45, r()), m * 0.3, m * 0.07, lerp(-0.9, -0.4, r())), fill: p.c });
    out.push({ d: circle(w * lerp(0.55, 0.65, r()), h * lerp(0.75, 0.88, r()), m * 0.03), fill: p.line });
    return out;
  };

  // Bauhaus dot grid with a half circle over one corner.
  K.grid = (r, w, h, p) => {
    const m = Math.min(w, h);
    const cols = Math.max(3, Math.round(w / (m * 0.32))), rows = Math.max(2, Math.round(h / (m * 0.32)));
    const gx = w / cols, gy = h / rows, rad = Math.min(gx, gy) * 0.3;
    const out = [];
    const hot = Math.floor(r() * cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const cx = gx * (i + 0.5), cy = gy * (j + 0.5);
      if (k === hot) out.push({ d: circle(cx, cy, rad * 1.25), fill: p.a });
      else if ((i + j * 2 + hot) % 5 === 0) out.push({ d: circle(cx, cy, rad), fill: p.c });
      else out.push({ d: circle(cx, cy, rad * 0.85), stroke: p.line, sw: Math.max(1, m * 0.006), o: 0.45 });
    }
    const big = Math.max(w, h) * lerp(0.36, 0.5, r());
    const corner = r() < 0.5;
    out.unshift({ d: sector(corner ? w : 0, h, 0, big, corner ? Math.PI : -Math.PI / 2, corner ? Math.PI * 1.5 : 0), fill: p.d, o: 0.9 });
    return out;
  };

  // A diagonal split with a disc sitting on the seam.
  K.split = (r, w, h, p) => {
    const out = [];
    const t = lerp(0.35, 0.65, r());
    out.push({ d: `M${f(w * t + w * 0.25)} 0L${f(w)} 0L${f(w)} ${f(h)}L${f(w * t - w * 0.25)} ${f(h)}Z`, fill: p.a });
    const m = Math.max(w, h);
    out.push({ d: circle(w * t, h * lerp(0.35, 0.65, r()), m * lerp(0.13, 0.2, r())), fill: p.b });
    out.push({ d: `M${f(w * 0.06)} ${f(h * 0.88)}H${f(w * t)}`, stroke: p.line, sw: Math.max(1, m * 0.005), o: 0.7 });
    out.push({ d: circle(w * 0.9, h * 0.16, m * 0.025), fill: p.c });
    return out;
  };

  // A voice, drawn as rounded bars, under a rising disc.
  K.waves = (r, w, h, p) => {
    const out = [];
    const n = Math.max(9, Math.round(w / Math.max(16, Math.min(w, h) * 0.12)));
    const bw = w / n;
    const mid = h * lerp(0.62, 0.72, r());
    for (let i = 0; i < n; i++) {
      const env = Math.sin(Math.PI * (i + 0.5) / n);
      const amp = h * (0.08 + 0.3 * env * (0.45 + r() * 0.55));
      out.push({ d: rect(i * bw + bw * 0.22, mid - amp, bw * 0.56, amp * 2, bw * 0.28), fill: i % 4 === 1 ? p.c : p.a, o: i % 4 === 1 ? 1 : 0.92 });
    }
    const m = Math.max(w, h);
    out.unshift({ d: circle(w * lerp(0.62, 0.82, r()), h * lerp(0.18, 0.3, r()), m * lerp(0.1, 0.14, r())), fill: p.b, o: 0.95 });
    return out;
  };

  // Rings around a centred point (behind a logo or a mascot), two quarter arches below.
  K.halo = (r, w, h, p) => {
    const m = Math.max(w, h);
    const cx = w / 2, cy = h * lerp(0.28, 0.36, r());
    const out = [];
    const step = m * 0.075;
    for (let i = 2; i < 9; i++) out.push({ d: circle(cx, cy, step * i), stroke: i % 2 ? p.a : p.line, sw: Math.max(1, m * (i % 2 ? 0.006 : 0.0025)), o: (i % 2 ? 0.85 : 0.35) * (1 - i / 11) });
    out.push({ d: sector(0, h, 0, m * 0.32, -Math.PI / 2, 0), fill: p.c, o: 0.7 });
    out.push({ d: sector(w, h, 0, m * 0.22, Math.PI, Math.PI * 1.5), fill: p.a, o: 0.6 });
    return out;
  };

  const KINDS = Object.keys(K);

  function scene(kind, seed, w, h, tone, quiet) {
    const r = rng(`${kind}:${seed}`);
    const p = palette(tone || 'ink', r);
    const k = K[kind] ? kind : KINDS[hash(String(seed)) % KINDS.length];
    let shapes = K[k](r, w, h, p);
    // Quiet: no bright contrasting shapes (for art sitting behind text).
    if (quiet) shapes = shapes.filter((x) => x.fill !== p.b && x.fill !== C.paper);
    return { bg: p.bg, shapes };
  }

  const GRAIN = '<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .55 0"/></filter>';

  function svg(kind, seed, opts = {}) {
    const w = opts.w || 400, h = opts.h || 240;
    const sc = scene(kind, seed, w, h, opts.tone, opts.quiet);
    let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice">`;
    if (opts.grain !== false) out += `<defs>${GRAIN}</defs>`;
    if (sc.bg) out += `<rect width="${w}" height="${h}" fill="${sc.bg}"/>`;
    for (const s of sc.shapes) {
      const o = s.o != null ? ` opacity="${s.o}"` : '';
      out += s.stroke
        ? `<path d="${s.d}" fill="none" stroke="${s.stroke}" stroke-width="${f(s.sw)}"${o}/>`
        : `<path d="${s.d}" fill="${s.fill}"${o}/>`;
    }
    if (opts.grain !== false) out += `<rect width="${w}" height="${h}" filter="url(#g)" opacity="${opts.tone === 'paper' ? 0.16 : 0.12}" style="mix-blend-mode:overlay"/>`;
    return out + '</svg>';
  }

  const cache = new Map();
  function urlDrawn(kind, seed, opts = {}) {
    const key = `${kind}|${seed}|${opts.w}|${opts.h}|${opts.tone}|${opts.grain}|${opts.quiet}`;
    if (!cache.has(key)) cache.set(key, `url("data:image/svg+xml,${encodeURIComponent(svg(kind, seed, opts))}")`);
    return cache.get(key);
  }

  let noise = null;
  function grainPattern(ctx) {
    if (!noise) {
      noise = document.createElement('canvas');
      noise.width = noise.height = 160;
      const g = noise.getContext('2d');
      const im = g.createImageData(160, 160);
      for (let i = 0; i < im.data.length; i += 4) { const v = 110 + Math.random() * 90; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 34; }
      g.putImageData(im, 0, 0);
    }
    return ctx.createPattern(noise, 'repeat');
  }

  /** Paints the same composition on a canvas (share images). */
  function paintDrawn(ctx, kind, seed, x, y, w, h, opts = {}) {
    const sc = scene(kind, seed, w, h, opts.tone, opts.quiet);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.translate(x, y);
    if (sc.bg) { ctx.fillStyle = sc.bg; ctx.fillRect(0, 0, w, h); }
    for (const s of sc.shapes) {
      const path = new Path2D(s.d);
      ctx.globalAlpha = (s.o != null ? s.o : 1) * (opts.alpha != null ? opts.alpha : 1);
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.sw; ctx.stroke(path); } else { ctx.fillStyle = s.fill; ctx.fill(path); }
    }
    ctx.globalAlpha = 1;
    if (opts.grain !== false) {
      try { ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h); } catch (_) { /* old canvas */ }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  /** Sets an element's --art background (CSS decides where it shows). */
  function apply(el, kind, seed, opts = {}) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = opts.w || Math.max(120, Math.round(r.width || 360));
    const h = opts.h || Math.max(80, Math.round(r.height || 200));
    el.style.setProperty('--art', url(kind, seed, { ...opts, w, h }));
  }

  /* ───── paintings (v2) ───── */
  const IMG = window.UX_ART && window.UX_ART.works ? window.UX_ART : null;
  // Which paintings suit each of the old composition names (faces, figures, nature, abstract).
  const FAM = {
    curve: ['curves', 'sunset', 'teal', 'serene', 'garden'],
    arches: ['muse', 'garden', 'serene', 'duo', 'hat'],
    orbit: ['pinwheel', 'curves', 'mosaic', 'garden', 'sunset'],
    nest: ['mosaic', 'pinwheel', 'carnival', 'duo'],
    cutout: ['profile', 'carnival', 'hat', 'dancer', 'teal'],
    grid: ['carnival', 'pinwheel', 'mosaic', 'curves'],
    split: ['serene', 'duo', 'teal', 'profile', 'muse'],
    waves: ['sunset', 'curves', 'dancer', 'garden', 'carnival'],
    halo: ['muse', 'dancer', 'hat', 'serene', 'sunset'],
  };
  function pickArt(kind, seed, w = 400, h = 240) {
    const names = Object.keys(IMG.works);
    const fam = (FAM[kind] || names).filter((n) => IMG.works[n]);
    const list = fam.length ? fam : names;
    const name = list[hash(`${kind}:${seed}`) % list.length];
    const tall = h > w * 1.05, small = Math.max(w, h) * Math.min(window.devicePixelRatio || 1, 2) <= 760;
    const focus = IMG.works[name][tall ? 0 : 1] || [0.5, 0.5];
    return { name, src: `/app/img/art/${name}-${small ? 's' : ''}${tall ? 'tall' : 'wide'}.webp`, focus };
  }
  const imgs = new Map();
  function load(src) {
    let e = imgs.get(src);
    if (!e) {
      e = { img: new Image(), ok: false };
      e.done = new Promise((res) => {
        e.img.onload = () => { e.ok = true; res(true); };
        e.img.onerror = () => res(false);
      });
      e.img.decoding = 'async';
      e.img.src = src;
      imgs.set(src, e);
    }
    return e;
  }
  function url(kind, seed, opts = {}) {
    if (!IMG) return urlDrawn(kind, seed, opts);
    return `url("${pickArt(kind, seed, opts.w || 400, opts.h || 240).src}")`;
  }
  /** Draws a painting to cover the box (keeping its focus in view), or the drawn composition. */
  function paint(ctx, kind, seed, x, y, w, h, opts = {}) {
    if (IMG) {
      const p = pickArt(kind, seed, w, h), e = load(p.src);
      if (e.ok) {
        const iw = e.img.naturalWidth, ih = e.img.naturalHeight, k = Math.max(w / iw, h / ih);
        const sw = w / k, sh = h / k;
        const sx = Math.max(0, Math.min(iw - sw, p.focus[0] * iw - sw / 2)), sy = Math.max(0, Math.min(ih - sh, p.focus[1] * ih - sh / 2));
        ctx.save();
        ctx.globalAlpha = opts.alpha != null ? opts.alpha : 1;
        ctx.drawImage(e.img, sx, sy, sw, sh, x, y, w, h);
        ctx.restore();
        return;
      }
    }
    paintDrawn(ctx, kind, seed, x, y, w, h, opts);
  }
  /** Loads the paintings that paint() will need: [[kind, seed, w, h], …]. Resolves within ms. */
  function ensure(list, ms = 1500) {
    if (!IMG) return Promise.resolve(false);
    const all = Promise.all(list.map(([k, s, w, h]) => load(pickArt(k, s, w, h).src).done));
    return Promise.race([all, new Promise((res) => setTimeout(() => res(false), ms))]);
  }
  /** True when paint() will draw the painting for this box right away (or there are no paintings). */
  function ready(kind, seed, w, h) { return !IMG || load(pickArt(kind, seed, w, h).src).ok; }
  if (IMG) document.documentElement.classList.add('ux-art2');

  window.UXArt = { svg, url, paint, paintDrawn, apply, ensure, ready, pick: IMG ? pickArt : null, images: !!IMG, kinds: KINDS, colors: C, hash };
})();
