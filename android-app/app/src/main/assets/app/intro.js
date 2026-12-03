/*
 * "Meet Echo": the one-time intro after the app is installed (about 22 s).
 *
 * Is this thing on? A tap on the mic, a circle opens onto an abstract print,
 * Echo drops in, does a mic check, and the sound waves become four quick cuts
 * (fly, hold the room, pause, speak). Then the name, with its own echo, and a
 * promise. All drawn on one canvas, music made with WebAudio, no files.
 *
 * Everything is a function of time, so the same code films the preview video:
 *   UXIntro.play({ onDone })            plays it (Skip, Android back, or Let's go closes it)
 *   UXIntro.frame(ctx, t, w, h, opts)   draws the frame at t seconds
 *   UXIntro.score(audioCtx, out, at)    schedules the soundtrack
 *   UXIntro.DURATION
 */
(function () {
  'use strict';

  const DURATION = 22;
  const INK = '#141110', INK2 = '#1E1916', PAPER = '#F6F1EA', O5 = '#FF6A1F', O6 = '#E0530E', O4 = '#FF8A4C', O3 = '#FDB27E';
  const FONT = '"DM Sans", system-ui, -apple-system, Roboto, sans-serif';

  /* ───────── small helpers ───────── */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);
  const easeIn = (k) => k * k * k;
  const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const back = (k) => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  // Deterministic noise, so every run (and the video) looks the same.
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  /* ───────── Echo (the same drawing as the app's mascot, posable) ───────── */
  const P = {};
  function path(d) { return P[d] || (P[d] = new Path2D(d)); }
  function arm(g, side, k, wave, tap) {
    // Two poses from the mascot drawing (down and up), blended; "tap" reaches the top of the head.
    const L = side < 0;
    const down = L ? [26, 66, 16, 75, 20, 86] : [94, 66, 104, 75, 100, 86];
    const up = L ? [26, 60, 12, 52, 16, 36 + wave] : [94, 60, 108, 52, 104 + wave, 36];
    const tp = L ? [26, 60, 6, 40, 34, 12] : [94, 60, 114, 40, 86, 12];
    const p = down.map((v, i) => lerp(lerp(v, up[i], k), tp[i], tap));
    g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke();
  }
  /**
   * Draws Echo standing on (x, y) at scale s (1 = 120 units wide).
   * pose: { sq, lean, armL, armR, wave, tap, eyes: open|happy|closed, look, mouth: smile|o|talk|grin, talk, shadow }
   */
  function echo(g, x, y, s, pose = {}) {
    const sq = pose.sq || 1;
    g.save();
    g.translate(x, y);
    if (pose.shadow !== false) {
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.beginPath(); g.ellipse(0, 0, 30 * s * (pose.shadowK || 1), 5.5 * s * (pose.shadowK || 1), 0, 0, Math.PI * 2); g.fill();
    }
    g.rotate(pose.lean || 0);
    g.scale(s / Math.sqrt(sq), s * sq);
    g.translate(-60, -134 - (pose.lift || 0));
    // stand
    g.fillStyle = '#3B2A36';
    g.beginPath(); g.roundRect(55, 96, 10, 24, 4); g.fill();
    g.beginPath(); g.roundRect(38, 117, 44, 9, 4.5); g.fill();
    // arms (behind the head)
    g.strokeStyle = O4; g.lineWidth = 7; g.lineCap = 'round';
    arm(g, -1, pose.armL || 0, 0, 0);
    const tapping = (pose.tap || 0) > 0.3;
    if (!tapping) arm(g, 1, pose.armR || 0, pose.wave || 0, pose.tap || 0);
    // head
    const hg = g.createLinearGradient(0, 8, 0, 98);
    hg.addColorStop(0, '#FFB27E'); hg.addColorStop(1, '#FF570E');
    g.fillStyle = hg;
    g.beginPath(); g.roundRect(24, 8, 72, 90, 36); g.fill();
    const gg = g.createLinearGradient(0, 10, 0, 40);
    gg.addColorStop(0, '#FFD7BC'); gg.addColorStop(1, '#FF9A5C');
    g.globalAlpha = 0.55; g.fillStyle = gg; g.fill(path('M30 40a30 30 0 0 1 60 0z')); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(226,96,31,.6)'; g.lineWidth = 2; g.lineCap = 'butt';
    g.stroke(path('M36 22h48M32 30h56M30 38h60M48 12v28M60 9v31M72 12v28'));
    g.fillStyle = 'rgba(42,27,36,.85)'; g.fillRect(24, 84, 72, 9);
    // eyes
    const ink = '#1D1420';
    const look = (pose.look || 0) * 2.6;
    if (pose.eyes === 'happy') {
      g.strokeStyle = ink; g.lineWidth = 4.5; g.lineCap = 'round';
      g.stroke(path('M39 57q8-10 16 0M65 57q8-10 16 0'));
    } else if (pose.eyes === 'closed') {
      g.strokeStyle = ink; g.lineWidth = 4; g.lineCap = 'round';
      g.stroke(path('M40 56h14M66 56h14'));
    } else {
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(47, 54, 8.5, 10.5, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(73, 54, 8.5, 10.5, 0, 0, 7); g.fill();
      g.fillStyle = ink;
      g.beginPath(); g.arc(49 + look, 56, 5, 0, 7); g.fill();
      g.beginPath(); g.arc(75 + look, 56, 5, 0, 7); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(50.8 + look, 53.5, 1.8, 0, 7); g.fill();
      g.beginPath(); g.arc(76.8 + look, 53.5, 1.8, 0, 7); g.fill();
    }
    // a hand tapping the top of the head goes in front of it
    if (tapping) { g.strokeStyle = O4; g.lineWidth = 7; g.lineCap = 'round'; arm(g, 1, pose.armR || 0, pose.wave || 0, pose.tap || 0); }
    // cheeks
    g.fillStyle = 'rgba(255,61,127,.35)';
    g.beginPath(); g.arc(35, 68, 5.5, 0, 7); g.fill();
    g.beginPath(); g.arc(85, 68, 5.5, 0, 7); g.fill();
    // mouth
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 4.5; g.lineCap = 'round';
    const m = pose.mouth || 'smile';
    if (m === 'o') { g.beginPath(); g.ellipse(60, 73, 6, 7, 0, 0, 7); g.fill(); }
    else if (m === 'talk') { const o = clamp(pose.talk || 0, 0, 1); g.beginPath(); g.ellipse(60, 72, 7, 2 + o * 6, 0, 0, 7); g.fill(); }
    else if (m === 'grin') { g.beginPath(); g.moveTo(48, 69); g.quadraticCurveTo(60, 84, 72, 69); g.closePath(); g.fill(); }
    else g.stroke(path('M50 70q10 10 20 0'));
    g.restore();
  }

  /* ───────── backgrounds (abstract prints, cached per size) ───────── */
  const bgCache = new Map();
  function bg(g, kind, seed, tone, W, H, s, quiet) {
    const key = `${kind}|${seed}|${tone}|${W}|${H}|${quiet}`;
    let c = bgCache.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = Math.round(W * s); c.height = Math.round(H * s);
      const cg = c.getContext('2d');
      cg.scale(s, s);
      // the film keeps its original drawn prints (not the paintings)
      if (window.UXArt) (window.UXArt.paintDrawn || window.UXArt.paint)(cg, kind, seed, 0, 0, W, H, { tone, quiet });
      else { cg.fillStyle = tone === 'paper' ? PAPER : tone === 'ember' ? O6 : INK; cg.fillRect(0, 0, W, H); }
      bgCache.set(key, c);
    }
    g.drawImage(c, 0, 0, W, H);
  }

  function typed(text, t, t0, cps = 18) { return text.slice(0, Math.max(0, Math.floor((t - t0) * cps))); }

  function bubble(g, x, y, w, text, alpha, tailX, opts = {}) {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.font = `800 ${opts.size || 17}px ${FONT}`;
    // Grows with the words, kept on screen.
    w = Math.max(w * 0.5, g.measureText(text).width + 34);
    if (x + w > 352) x = Math.max(8, 352 - w);
    const h = (opts.size || 17) * 2.5;
    g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 16; g.shadowOffsetY = 6;
    g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill();
    g.shadowColor = 'transparent';
    g.beginPath(); g.moveTo(tailX - 10, y + h - 1); g.lineTo(tailX + (opts.tailDir || -1) * 16, y + h + 16); g.lineTo(tailX + 10, y + h - 1); g.fill();
    g.fillStyle = INK; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(text, x + 16, y + h / 2 + 1);
    g.restore();
  }

  function stamp(g, word, t, t0, x, y, color, size) {
    const k = span(t, t0, t0 + 0.22);
    if (k <= 0) return;
    g.save();
    g.translate(x, y);
    g.rotate(lerp(-0.12, -0.05, easeOut(k)));
    const sc = lerp(1.6, 1, easeOut(k));
    g.scale(sc, sc);
    g.globalAlpha = Math.min(1, k * 2);
    g.font = `900 ${size}px ${FONT}`;
    g.textBaseline = 'alphabetic';
    g.fillStyle = color;
    g.fillText(word, 0, 0);
    g.restore();
  }

  /* ───────── the film ───────── */
  /**
   * Draws the frame at time t (seconds) into a w×h canvas context.
   * Coordinates are in a 360-wide virtual space; opts.button draws the end button (for video).
   */
  function frame(g, t, w, h, opts = {}) {
    const s = w / 360;
    const W = 360, H = h / s;
    g.save();
    g.setTransform(s, 0, 0, s, 0, 0);
    g.fillStyle = INK; g.fillRect(0, 0, W, H);
    const cx = W / 2;
    const ES = W * 0.58 / 120; // Echo's usual size
    const ground = H * 0.66;

    if (t < 2.5) {
      // 1. "Is this thing on?" A dot on black; two taps send out rings.
      const dy = H * 0.45;
      let pulse = 0;
      [0.5, 0.95].forEach((tt) => {
        const k = t - tt;
        if (k >= 0 && k < 0.7) {
          pulse = Math.max(pulse, 1 - k / 0.25);
          g.strokeStyle = O5; g.lineWidth = 2 * (1 - k / 0.7); g.globalAlpha = 1 - k / 0.7;
          g.beginPath(); g.arc(cx, dy, 10 + k * 170, 0, 7); g.stroke(); g.globalAlpha = 1;
        }
      });
      const appear = easeOut(span(t, 0.15, 0.5));
      g.fillStyle = O5;
      g.beginPath(); g.arc(cx, dy, (4 + 5 * Math.max(0, pulse)) * appear, 0, 7); g.fill();
      const txt = typed('is this thing on?', t, 1.25, 20);
      const fade = 1 - span(t, 2.05, 2.35);
      if (txt) {
        g.globalAlpha = 0.85 * fade;
        g.fillStyle = PAPER; g.font = `600 17px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(txt + (Math.floor(t * 3) % 2 ? '' : ' '), cx, dy + 46);
        g.globalAlpha = 1;
      }
    } else if (t < 7.0) {
      // 2–3. The circle opens onto a print; Echo drops in and does a mic check.
      const R = Math.hypot(W, H);
      const open = easeInOut(span(t, 2.5, 3.05));
      const rr = lerp(9, R, open);
      g.save();
      g.beginPath(); g.arc(cx, H * 0.45, rr, 0, 7); g.clip();
      bg(g, 'arches', 4, 'paper', W, H, s);
      g.restore();
      if (open < 1) { g.strokeStyle = O5; g.lineWidth = 3; g.beginPath(); g.arc(cx, H * 0.45, rr, 0, 7); g.stroke(); }

      // the drop: gravity in, squash on landing, settle
      const land = 3.3;
      let y = ground, sq = 1, mouth = 'smile', eyes = 'open', look = 0;
      if (t < land) {
        const k = span(t, 2.85, land);
        y = lerp(-120, ground, easeIn(k));
        sq = 1.12; mouth = 'o';
      } else {
        const k = t - land;
        sq = 1 - 0.28 * Math.exp(-k * 9) * Math.cos(k * 22);
      }
      if (t > 3.95 && t < 4.05) eyes = 'closed';
      if (t > 4.1 && t < 4.32) look = -1;
      if (t > 4.36 && t < 4.58) look = 1;
      // mic check: two taps on the head, then talk
      let tap = 0, armR = 0, armL = 0, talk = 0;
      [4.75, 5.05].forEach((tt) => { tap = Math.max(tap, 1 - Math.abs(t - tt) / 0.16); });
      if (t > 4.62 && t < 5.2) tap = Math.max(tap, 0.55);
      const bob = (tap > 0.9 ? 2 : 0);
      const say1 = typed('Mic check…', t, 5.2, 16);
      const say2 = typed(' one, two!', t, 6.05, 14);
      if ((t > 5.2 && t < 5.85) || (t > 6.05 && t < 6.75)) { mouth = 'talk'; talk = 0.5 + 0.5 * Math.sin(t * 38); }
      if (t > 6.5) { armR = 1; armL = 1; eyes = 'happy'; mouth = 'grin'; }
      // dust on landing
      if (t > land && t < land + 0.7) {
        const k = (t - land) / 0.7;
        for (let i = 0; i < 7; i++) {
          const a = Math.PI + (i / 6) * Math.PI;
          g.globalAlpha = (1 - k) * 0.8;
          g.fillStyle = i % 2 ? INK : O4;
          g.beginPath(); g.arc(cx + Math.cos(a) * (30 + 50 * k), ground - 6 + Math.sin(a) * 14 * k, 4 + 3 * (1 - k), 0, 7); g.fill();
        }
        g.globalAlpha = 1;
      }
      // sound rings from Echo's mouth on "one" and "two"
      const mouthY = ground - 70 * ES;
      [6.15, 6.5].forEach((tt) => {
        const k = (t - tt) / 0.9;
        if (k >= 0 && k < 1) {
          g.strokeStyle = O5; g.lineWidth = lerp(7, 1, k); g.globalAlpha = 1 - k;
          g.beginPath(); g.arc(cx, mouthY, 24 + k * 330, 0, 7); g.stroke(); g.globalAlpha = 1;
        }
      });
      echo(g, cx, y, ES, { sq, mouth, eyes, look, tap, armR, armL, talk, lift: bob, shadowK: t < land ? clamp(span(t, 2.85, land), 0.2, 1) : 1 });
      const said = say1 + (t >= 6.05 ? say2 : '');
      if (said) bubble(g, cx - 4, ground - 140 * ES - 54, 190, said, Math.min(1, span(t, 5.15, 5.3)), cx + 22, { tailDir: -1, size: 19 });
      // the flood: an orange circle swallows the screen into the montage
      const fl = easeIn(span(t, 6.72, 7.0));
      if (fl > 0) { g.fillStyle = O5; g.beginPath(); g.arc(cx, mouthY, fl * R, 0, 7); g.fill(); }
    } else if (t < 13.0) {
      // 4. Four quick cuts.
      const cuts = [7.0, 8.5, 10.0, 11.5];
      const i = t < 8.5 ? 0 : t < 10.0 ? 1 : t < 11.5 ? 2 : 3;
      const t0 = cuts[i];
      const lt = t - t0;
      const whip = 1 - easeOut(span(lt, 0, 0.22));
      g.save();
      g.translate(whip * W * 0.9, 0);
      if (i === 0) {
        // FLY.
        bg(g, 'waves', 9, 'ember', W, H, s);
        for (let k = 0; k < 2; k++) {
          const cxk = ((W + 120) - ((lt * 90 + k * 210) % (W + 240))), cyk = H * (0.2 + 0.18 * k);
          g.fillStyle = PAPER; g.globalAlpha = 0.9;
          g.beginPath(); g.ellipse(cxk, cyk, 46, 15, 0, 0, 7); g.ellipse(cxk + 24, cyk - 9, 26, 15, 0, 0, 7); g.fill(); g.globalAlpha = 1;
        }
        const k = lt / 1.5;
        const px = lerp(-60, W + 60, k), py = lerp(H * 0.74, H * 0.24, k) + Math.sin(lt * 7) * 8;
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.lineCap = 'round';
        for (let j = 0; j < 4; j++) { g.beginPath(); g.moveTo(px - 70 - j * 18, py + 10 + j * 9); g.lineTo(px - 30 - j * 18, py + 4 + j * 9); g.stroke(); }
        echo(g, px, py - 6, ES * 0.46, { armL: 1, armR: 1, eyes: 'happy', mouth: 'grin', shadow: false, lean: -0.32 });
        g.save(); g.translate(px, py); g.rotate(-0.38);
        g.fillStyle = '#fff';
        g.beginPath(); g.moveTo(-58, 6); g.lineTo(54, -4); g.lineTo(-30, 22); g.closePath(); g.fill();
        g.fillStyle = '#E8E1D8';
        g.beginPath(); g.moveTo(-30, 22); g.lineTo(54, -4); g.lineTo(-22, 30); g.closePath(); g.fill();
        g.restore();
        stamp(g, 'FLY.', t, t0 + 0.2, 22, H - 42, INK, 64);
      } else if (i === 1) {
        // HOLD THE ROOM.
        bg(g, 'arches', 12, 'ink', W, H, s, true);
        const talk = 0.5 + 0.5 * Math.sin(lt * 30);
        echo(g, W * 0.38, H * 0.66, ES * 0.6, { mouth: lt < 0.6 ? 'talk' : 'grin', talk, armR: 0.8, wave: Math.sin(lt * 9) * 5, eyes: lt < 0.6 ? 'open' : 'happy' });
        const cols = [PAPER, O3, O5, '#EDE3D6', O4];
        const stand = easeOut(span(lt, 0.45, 0.65));
        for (let j = 0; j < 5; j++) {
          const ax = 36 + j * 72, ay = H * 0.9 - stand * 14 - (stand > 0.5 ? Math.abs(Math.sin(lt * 12 + j)) * 4 : 0);
          g.fillStyle = cols[j];
          g.beginPath(); g.roundRect(ax - 26, ay - 4, 52, 70, 22); g.fill();
          g.beginPath(); g.arc(ax, ay - 20, 17, 0, 7); g.fill();
          if (stand > 0.3) {
            g.strokeStyle = cols[j]; g.lineWidth = 7; g.lineCap = 'round';
            g.beginPath(); g.moveTo(ax - 20, ay + 6); g.lineTo(ax - 28, ay - 22 - 10 * stand); g.moveTo(ax + 20, ay + 6); g.lineTo(ax + 28, ay - 22 - 10 * stand); g.stroke();
            // little bursts of applause
            g.fillStyle = O5;
            for (let q = 0; q < 3; q++) {
              const ph = (lt * 2 + q * 0.33 + j * 0.2) % 1;
              g.globalAlpha = 1 - ph;
              g.beginPath(); g.arc(ax + (rnd(j * 7 + q) - 0.5) * 40, ay - 50 - ph * 40, 3, 0, 7); g.fill();
            }
            g.globalAlpha = 1;
          }
        }
        stamp(g, 'HOLD THE', t, t0 + 0.2, 22, H * 0.2, PAPER, 46);
        stamp(g, 'ROOM.', t, t0 + 0.28, 22, H * 0.2 + 46, O5, 46);
      } else if (i === 2) {
        // PAUSE. A spotlight, everything holds still.
        g.fillStyle = INK; g.fillRect(0, 0, W, H);
        const sp = g.createRadialGradient(cx, H * 0.6, 10, cx, H * 0.6, H * 0.5);
        sp.addColorStop(0, 'rgba(255,231,200,.35)'); sp.addColorStop(1, 'rgba(255,231,200,0)');
        g.fillStyle = sp; g.beginPath(); g.moveTo(cx - 30, 0); g.lineTo(cx + 30, 0); g.lineTo(cx + W * 0.45, H * 0.75); g.lineTo(cx - W * 0.45, H * 0.75); g.closePath(); g.fill();
        echo(g, cx, H * 0.72, ES * 0.75, { armR: 1, wave: -4, mouth: 'o', eyes: 'open', look: 0 });
        const pz = 0.85 + 0.15 * Math.sin(lt * 5);
        g.fillStyle = O5; g.globalAlpha = 0.9 * pz;
        g.beginPath(); g.roundRect(W - 92, H * 0.2, 18, 64, 7); g.roundRect(W - 64, H * 0.2, 18, 64, 7); g.fill(); g.globalAlpha = 1;
        stamp(g, 'PAUSE.', t, t0 + 0.2, 22, H * 0.2 + 54, PAPER, 58);
      } else {
        // SPEAK. A word card flips.
        bg(g, 'cutout', 6, 'paper', W, H, s);
        echo(g, W * 0.3, H * 0.76, ES * 0.62, { armR: 0.55, mouth: 'grin', eyes: 'happy' });
        const fk = span(lt, 0.25, 0.6);
        const sx = Math.abs(Math.cos(fk * Math.PI));
        const front = fk > 0.5;
        g.save(); g.translate(W * 0.68, H * 0.5); g.rotate(0.06); g.scale(Math.max(0.02, sx), 1);
        g.fillStyle = front ? INK : '#2A2421'; g.strokeStyle = front ? '#A78BFA' : '#5A4F48'; g.lineWidth = 3;
        g.beginPath(); g.roundRect(-62, -86, 124, 172, 16); g.fill(); g.stroke();
        if (front) {
          if (window.UXArt) { g.save(); g.beginPath(); g.roundRect(-62, -86, 124, 96, 16); g.clip(); (window.UXArt.paintDrawn || window.UXArt.paint)(g, 'orbit', 'articulate', -62, -86, 124, 96, { tone: 'ember', grain: false }); g.restore(); }
          g.fillStyle = '#A78BFA'; g.font = `900 10px ${FONT}`; g.textAlign = 'left'; g.fillText('EPIC', -50, 32);
          g.fillStyle = '#fff'; g.font = `900 17px ${FONT}`; g.fillText('articulate', -50, 54);
        } else {
          g.fillStyle = '#5A4F48'; g.font = `900 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, 4);
        }
        g.restore();
        if (front) {
          for (let q = 0; q < 8; q++) {
            const ph = clamp((lt - 0.6) * 1.4 - q * 0.04, 0, 1);
            const a = q / 8 * Math.PI * 2;
            g.globalAlpha = 1 - ph; g.fillStyle = q % 2 ? O5 : INK;
            g.beginPath(); g.arc(W * 0.68 + Math.cos(a) * (70 + ph * 60), H * 0.5 + Math.sin(a) * (95 + ph * 60), 3.5, 0, 7); g.fill();
          }
          g.globalAlpha = 1;
        }
        stamp(g, 'SPEAK.', t, t0 + 0.2, 22, H * 0.2, INK, 58);
      }
      g.restore();
      // whip streaks between cuts
      if (whip > 0.02) {
        g.fillStyle = `rgba(255,255,255,${0.25 * whip})`;
        for (let j = 0; j < 9; j++) g.fillRect(0, rnd(i * 13 + j) * H, W, 2 + rnd(j) * 3);
      }
    } else if (t < 17.5) {
      // 5. The name, with its own echo.
      const lt = t - 13.0;
      bg(g, 'halo', 2, 'clear', W, H, s);
      const notes = [0.15, 0.4, 0.65];
      const NY = H * 0.3;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let j = 3; j >= 1; j--) {
        const k = span(lt, notes[j - 1], notes[j - 1] + 0.6);
        if (k <= 0) continue;
        const sc = 1 + j * 0.16 + k * 0.06;
        g.save(); g.translate(cx, NY); g.scale(sc, sc);
        g.globalAlpha = (0.42 - j * 0.1) * Math.min(1, k * 3);
        g.strokeStyle = O5; g.lineWidth = 1.5;
        g.font = `900 112px ${FONT}`; g.strokeText('ECHO', 0, 0);
        g.restore();
      }
      const k0 = span(lt, 0.15, 0.4);
      if (k0 > 0) {
        g.save(); g.translate(cx, NY); const sc = lerp(0.6, 1, back(k0)); g.scale(sc, sc);
        g.globalAlpha = Math.min(1, k0 * 2);
        g.fillStyle = PAPER; g.font = `900 112px ${FONT}`; g.fillText('ECHO', 0, 0);
        g.restore();
      }
      g.globalAlpha = 1;
      // Echo says hello
      const hop = lt > 3.6 ? Math.sin(clamp((lt - 3.6) / 0.45, 0, 1) * Math.PI) * 22 : 0;
      const wave = lt > 1.0 && lt < 2.6 ? Math.sin(lt * 14) * 7 : 0;
      const sq = lt > 3.6 && lt < 4.2 ? 1 + 0.08 * Math.sin((lt - 3.6) * 18) : 1;
      echo(g, cx, H * 0.84 - hop, ES * 0.85, { armR: lt > 1.0 && lt < 2.6 ? 1 : 0.15, wave, eyes: lt > 1.2 ? 'happy' : 'open', mouth: lt > 1.2 && lt < 3.4 ? 'talk' : 'grin', talk: 0.5 + 0.5 * Math.sin(lt * 34), sq, shadowK: 1 - hop / 60 });
      const line = lt < 2.6 ? typed('Hi! I\'m Echo.', t, 14.2, 16) : typed('Your speaking buddy.', t, 15.6, 18);
      if (line) bubble(g, cx - 6, H * 0.84 - 140 * ES * 0.85 - 50, 180, line, 1, cx + 20, { tailDir: -1, size: 19 });
    } else {
      // 6. The promise.
      const lt = t - 17.5;
      const up = 1 - easeOut(span(lt, 0, 0.45));
      g.save(); g.translate(0, up * H);
      bg(g, 'curve', 5, 'ink', W, H, s, true);
      g.fillStyle = 'rgba(20,17,16,.35)'; g.fillRect(0, 0, W, H);
      g.restore();
      const rise = (t0) => { const k = easeOut(span(t, t0, t0 + 0.5)); return [k, (1 - k) * 14]; };
      g.textAlign = 'center'; g.textBaseline = 'middle';
      let [k, dy] = rise(17.6);
      g.globalAlpha = k; g.fillStyle = PAPER; g.font = `800 25px ${FONT}`; g.fillText('Every great speaker', cx, H * 0.14 + dy);
      [k, dy] = rise(18.2);
      g.globalAlpha = k; g.fillText('started with one word.', cx, H * 0.14 + 34 + dy);
      [k, dy] = rise(19.4);
      g.globalAlpha = k; g.fillStyle = O5; g.font = `900 34px ${FONT}`; g.fillText('Let\'s find yours.', cx, H * 0.14 + 92 + dy);
      [k] = rise(19.8);
      g.globalAlpha = k * 0.6; g.fillStyle = PAPER; g.font = `800 11px ${FONT}`;
      g.fillText('U N S C R I P T E D   ·   N I T   T R I C H Y', cx, 44);
      g.globalAlpha = 1;
      const idle = Math.sin(t * 2.2) * 3;
      const blink = (t % 3.1) < 0.12;
      echo(g, cx, H * 0.8 + idle * 0.3, ES * 0.8, { eyes: blink ? 'closed' : 'open', mouth: lt > 2.2 ? 'grin' : 'smile', armR: lt > 2.0 && lt < 3.0 ? 0.9 : 0.1, wave: Math.sin(t * 12) * 5 });
      if (opts.button && lt > 2.8) {
        const bk = easeOut(span(lt, 2.8, 3.2));
        g.globalAlpha = bk;
        g.fillStyle = O5; g.beginPath(); g.roundRect(cx - 120, H - 92 + (1 - bk) * 20, 240, 56, 28); g.fill();
        g.fillStyle = '#fff'; g.font = `900 17px ${FONT}`; g.fillText('LET\'S GO  →', cx, H - 64 + (1 - bk) * 20);
        g.globalAlpha = 1;
      }
    }
    g.restore();
  }

  /* ───────── soundtrack (80 bpm, C major; scheduled from `at`) ───────── */
  function score(ac, out, at, from = 0) {
    // mix -> gentle compressor -> make-up gain, so it sounds full on a phone speaker
    const master = ac.createGain();
    master.gain.value = 0.62;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
    const makeup = ac.createGain();
    makeup.gain.value = 1.6;
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
    master.connect(comp).connect(makeup).connect(limit).connect(out);
    const T = (x) => at + x - from;
    const live = (x) => x >= from - 0.01;
    const note = (f, x, dur, type = 'triangle', vol = 0.18, attack = 0.008, dest = master) => {
      if (!live(x)) return;
      const o = ac.createOscillator(); const gn = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, T(x));
      gn.gain.setValueAtTime(0.0001, T(x));
      gn.gain.linearRampToValueAtTime(vol, T(x) + attack);
      gn.gain.exponentialRampToValueAtTime(0.0001, T(x) + dur);
      o.connect(gn).connect(dest); o.start(T(x)); o.stop(T(x) + dur + 0.05);
    };
    let noiseBuf = null;
    const noise = (x, dur, vol, type, freq, q = 1, sweep) => {
      if (!live(x)) return;
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate);
        const d = noiseBuf.getChannelData(0); let seed = 7;
        for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
      }
      const src = ac.createBufferSource(); src.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, T(x)); f.Q.value = q;
      if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, T(x) + dur);
      const gn = ac.createGain();
      gn.gain.setValueAtTime(vol, T(x)); gn.gain.exponentialRampToValueAtTime(0.0001, T(x) + dur);
      src.connect(f).connect(gn).connect(master); src.start(T(x)); src.stop(T(x) + dur + 0.05);
    };
    const kick = (x, vol = 0.7) => {
      if (!live(x)) return;
      const o = ac.createOscillator(); const gn = ac.createGain();
      o.frequency.setValueAtTime(130, T(x)); o.frequency.exponentialRampToValueAtTime(42, T(x) + 0.22);
      gn.gain.setValueAtTime(vol, T(x)); gn.gain.exponentialRampToValueAtTime(0.0001, T(x) + 0.32);
      o.connect(gn).connect(master); o.start(T(x)); o.stop(T(x) + 0.35);
    };
    const clap = (x, vol = 0.32) => { noise(x, 0.16, vol, 'bandpass', 1700, 0.9); noise(x + 0.012, 0.12, vol * 0.7, 'bandpass', 1100, 0.9); };
    const hat = (x, vol = 0.06) => noise(x, 0.035, vol, 'highpass', 7000, 0.7);
    const tapMic = (x) => { note(95, x, 0.16, 'sine', 0.55, 0.002); noise(x, 0.05, 0.25, 'lowpass', 900, 0.7); };
    const blip = (x, f0, f1, dur = 0.12) => {
      if (!live(x)) return;
      const o = ac.createOscillator(); const bp = ac.createBiquadFilter(); const gn = ac.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(f0, T(x)); o.frequency.exponentialRampToValueAtTime(f1, T(x) + dur);
      bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 2.2;
      gn.gain.setValueAtTime(0.0001, T(x)); gn.gain.linearRampToValueAtTime(0.16, T(x) + 0.015); gn.gain.exponentialRampToValueAtTime(0.0001, T(x) + dur);
      o.connect(bp).connect(gn).connect(master); o.start(T(x)); o.stop(T(x) + dur + 0.03);
    };
    const pad = (freqs, x, dur, vol = 0.05) => {
      if (!live(x)) return;
      freqs.forEach((f) => [1, 1.004].forEach((d) => {
        const o = ac.createOscillator(); const gn = ac.createGain(); const lp = ac.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = f * d;
        lp.type = 'lowpass'; lp.frequency.value = 900;
        gn.gain.setValueAtTime(0.0001, T(x)); gn.gain.linearRampToValueAtTime(vol, T(x) + Math.min(1.2, dur / 3));
        gn.gain.setValueAtTime(vol, T(x) + dur - 0.6); gn.gain.linearRampToValueAtTime(0.0001, T(x) + dur);
        o.connect(lp).connect(gn).connect(master); o.start(T(x)); o.stop(T(x) + dur + 0.05);
      }));
    };
    const N = (n) => 261.63 * Math.pow(2, n / 12); // semitones from middle C

    /*
     * One continuous piece at 80 bpm (a beat is 0.75 s, a bar 3 s, downbeats at 1, 4, 7 … 22 s).
     * Every scene cut lands on a beat: 2.5, 7, 8.5, 10, 11.5, 13, 17.5, 22. A pad and a bass line
     * run the whole way, the chords move every half bar or bar, and the drums change each section.
     */
    const beat = 0.75;
    const softPad = (freqs, x0, x1, vol) => { // overlapping, so chord changes never leave a gap
      const a = Math.max(0, x0 - 0.12), dur = x1 + 0.35 - a;
      if (!live(a)) return;
      freqs.forEach((f) => [1, 1.005].forEach((d) => {
        const o = ac.createOscillator(); const gn = ac.createGain(); const lp = ac.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = f * d;
        lp.type = 'lowpass'; lp.frequency.value = 820; lp.Q.value = 0.4;
        gn.gain.setValueAtTime(0.0001, T(a)); gn.gain.linearRampToValueAtTime(vol, T(a) + 0.3);
        gn.gain.setValueAtTime(vol, T(a) + dur - 0.42); gn.gain.linearRampToValueAtTime(0.0001, T(a) + dur);
        o.connect(lp).connect(gn).connect(master); o.start(T(a)); o.stop(T(a) + dur + 0.05);
      }));
    };
    // chords: [start, end, root (semitones from middle C), quality]
    const CH = [
      [0, 2.5, 0, 'M'], [2.5, 4.0, -3, 'm'], [4.0, 5.5, 5, 'M'], [5.5, 7.0, 7, 'M'],
      [7.0, 8.5, 0, 'M'], [8.5, 10.0, 7, 'M'], [10.0, 11.5, -3, 'm'], [11.5, 12.25, 5, 'M'], [12.25, 13.0, 7, 'M'],
      [13.0, 14.5, 0, 'M'], [14.5, 16.0, -3, 'm'], [16.0, 16.75, 5, 'M'], [16.75, 17.5, 7, 'M'],
      [17.5, 18.25, 0, 'M'], [18.25, 19.0, 4, 'm'], [19.0, 19.6, 5, 'M'], [19.6, 20.2, 7, 'M'], [20.2, 22.0, 0, 'M'],
    ];
    const tones = (root, q) => [root, root + (q === 'm' ? 3 : 4), root + 7];
    const inRange = (n, lo) => { while (n < lo) n += 12; while (n >= lo + 12) n -= 12; return n; };
    const chordAt = (x) => CH.find((c) => x >= c[0] - 1e-6 && x < c[1] - 1e-6) || CH[CH.length - 1];
    CH.forEach(([x0, x1, root, q]) => {
      const v = tones(root, q).map((n) => N(inRange(n, -10)));
      const vol = x0 >= 10.0 && x0 < 11.5 ? 0.04 : x0 < 2.5 ? 0.026 : x0 >= 20.2 ? 0.045 : 0.032;
      softPad(v, x0, x1 >= 22 ? 21.6 : x1, vol);
    });
    // bass: long notes in the intro, a pattern in the grooves, held through the pause
    const bassNote = (n, x, dur, vol = 0.15) => { note(N(n), x, dur, 'sawtooth', vol, 0.012); note(N(n + 12), x, dur, 'triangle', vol * 0.45, 0.012); };
    CH.forEach(([x0, x1, root]) => {
      if (x0 < 2.5) return;
      const r = inRange(root, -31);
      if ((x0 >= 7.0 && x0 < 10.0) || (x0 >= 11.5 && x0 < 13.0)) {
        for (let x = x0; x < x1 - 1e-6; x += beat) {
          const k = Math.round((x - 7.0) / beat) % 4;
          bassNote(k === 2 ? r + 7 : r, x, 0.5, k === 0 ? 0.16 : 0.11);
          if (k === 1 || k === 3) bassNote(r + 12, x + beat / 2, 0.22, 0.07);
        }
      } else if (x0 >= 13.0 && x0 < 17.5) {
        bassNote(r, x0, Math.min(1.4, x1 - x0) + 0.1, 0.13);
        if (x1 - x0 > 1.2) bassNote(r + 7, x0 + beat * 1.5, 0.5, 0.08);
      } else bassNote(r, x0, x1 - x0 + 0.15, x0 >= 10.0 && x0 < 11.5 ? 0.09 : 0.12);
    });
    // a plucked arpeggio carries the intro, the logo section and the end, so there is always a pulse
    const pluck = (n, x, vol) => { note(N(n), x, 0.42, 'triangle', vol, 0.004); note(N(n + 12), x, 0.18, 'sine', vol * 0.35, 0.002); };
    const arp = (x0, x1, v0, v1, step = beat / 2, lift = 12) => {
      for (let x = x0, i = 0; x < x1 - 1e-6; x += step, i++) {
        const [, , root, q] = chordAt(x), tt = tones(root, q).map((n) => inRange(n, lift - 2));
        const pat = [0, 1, 2, 1, 2, 0, 1, 2][i % 8];
        pluck(tt[pat] + (i % 8 === 6 ? 12 : 0), x, v0 + (v1 - v0) * ((x - x0) / Math.max(0.01, x1 - x0)));
      }
    };
    arp(0.25, 2.5, 0.025, 0.05);
    arp(2.5, 7.0, 0.055, 0.075);
    arp(13.0, 17.5, 0.05, 0.065, beat / 2, 19);
    arp(17.5, 20.2, 0.05, 0.04, beat / 2, 19);

    // drums, a little different in every section
    const shaker = (x, vol = 0.04) => noise(x, 0.05, vol, 'highpass', 5200, 0.6);
    const rim = (x, vol = 0.12) => noise(x, 0.04, vol, 'bandpass', 2600, 3);
    const openHat = (x, vol = 0.07) => noise(x, 0.22, vol, 'highpass', 6500, 0.6);
    const tom = (x, f, vol = 0.32) => { if (!live(x)) return; const o = ac.createOscillator(); const gn = ac.createGain(); o.frequency.setValueAtTime(f, T(x)); o.frequency.exponentialRampToValueAtTime(f * 0.6, T(x) + 0.2); gn.gain.setValueAtTime(vol, T(x)); gn.gain.exponentialRampToValueAtTime(0.0001, T(x) + 0.26); o.connect(gn).connect(master); o.start(T(x)); o.stop(T(x) + 0.3); };
    for (let x = 4.0; x < 7.0 - 1e-6; x += beat / 4) shaker(x, (Math.round((x - 4) / (beat / 4)) % 2 ? 0.022 : 0.04) * (0.6 + 0.4 * (x - 4) / 3));
    for (let x = 4.75; x < 7.0; x += beat * 2) rim(x);
    for (let x = 7.0; x < 10.0 - 1e-6; x += beat) {
      const k = Math.round((x - 7.0) / beat);
      kick(x, k % 2 ? 0.42 : 0.75); if (k % 4 === 3) kick(x + beat / 2, 0.38);
      if (k % 2) clap(x);
      hat(x + beat / 2, 0.06); hat(x + beat / 4, 0.03); hat(x + beat * 3 / 4, 0.03);
      if (k % 4 === 3) openHat(x + beat / 2);
    }
    for (let x = 11.5; x < 13.0 - 1e-6; x += beat) {
      const k = Math.round((x - 11.5) / beat);
      kick(x, k % 2 ? 0.45 : 0.75); if (k % 2) clap(x, 0.34);
      hat(x + beat / 2, 0.065); hat(x + beat / 4, 0.035); hat(x + beat * 3 / 4, 0.035);
    }
    [12.4375, 12.625, 12.8125].forEach((x, k) => tom(x, [220, 170, 130][k]));
    for (let x = 13.0; x < 16.0 - 1e-6; x += beat) {
      const k = Math.round((x - 13.0) / beat);
      if (k % 4 === 0) kick(x, 0.6); if (k % 4 === 2) clap(x, 0.24);
      hat(x + beat / 2, 0.045); if (k % 2) shaker(x + beat / 4, 0.03);
    }
    for (let i = 0; i < 12; i++) { const x = 16.0 + i * 0.125; rim(x, 0.04 + i * 0.012); }
    noise(16.0, 1.5, 0.12, 'bandpass', 500, 1.1, 5200);
    kick(17.5, 0.6); openHat(17.5, 0.09);
    for (let x = 17.5; x < 20.2 - 1e-6; x += beat) { if (x > 17.6) kick(x, 0.32); hat(x + beat / 2, 0.035); }
    noise(20.2, 1.6, 0.1, 'highpass', 4000, 0.5); kick(20.2, 0.55);

    // melody: it grows from the groove into the logo and resolves home at the end
    const mel = [
      [7.0, 4], [7.375, 7], [7.75, 9], [8.125, 7], [8.5, 11], [8.875, 9], [9.25, 7], [9.625, 2],
      [11.5, 9], [11.875, 12], [12.25, 11], [12.625, 14],
      [14.5, 12], [14.875, 16], [15.25, 15.999], [15.625, 12],
      [16.0, 9], [16.375, 12], [16.75, 14], [17.125, 17],
      [17.5, 16], [18.25, 19], [18.625, 16],
      [19.0, 17], [19.3, 16], [19.6, 14],
    ];
    mel.forEach(([x, n]) => note(N(Math.round(n) + 12), x, x >= 17.5 ? 0.62 : 0.34, 'triangle', x >= 14.5 && x < 16.0 ? 0.075 : 0.13));

    // sound effects tied to the pictures
    pad([N(-24)], 0, 2.6, 0.02);
    tapMic(0.5); tapMic(0.95);
    noise(2.5, 0.55, 0.22, 'bandpass', 500, 1.2, 2600);
    noise(3.0, 0.4, 0.12, 'bandpass', 2400, 1.4, 600);
    note(70, 3.3, 0.35, 'sine', 0.75, 0.003); note(330, 3.32, 0.22, 'sine', 0.12, 0.004);
    tapMic(4.75); tapMic(5.05);
    blip(5.22, 300, 420, 0.13); blip(5.42, 360, 300, 0.2);
    blip(6.12, 380, 470, 0.17); blip(6.47, 420, 560, 0.24);
    noise(6.7, 0.32, 0.2, 'highpass', 900, 0.8, 5000);
    noise(7.0, 0.9, 0.16, 'highpass', 6000, 0.6);
    [7.0, 8.5, 11.5].forEach((x) => noise(x - 0.12, 0.25, 0.14, 'bandpass', 1500, 1.3, 4500));
    for (let k = 0; k < 18; k++) clap(8.95 + rnd(k) * 0.9, 0.08 + rnd(k + 9) * 0.07); // HOLD THE ROOM: applause
    note(58, 10.35, 0.16, 'sine', 0.6, 0.004); note(52, 10.6, 0.16, 'sine', 0.45, 0.004); // PAUSE: heartbeat
    note(58, 11.1, 0.14, 'sine', 0.35, 0.004);
    noise(10.95, 0.55, 0.16, 'bandpass', 400, 1.1, 6000);
    [12.1, 12.16, 12.22, 12.28].forEach((x, k) => note(N(24 + [0, 4, 7, 12][k]), x, 0.4, 'sine', 0.07)); // SPEAK: card flip
    [[13.15, 7], [13.4, 12], [13.65, 16]].forEach(([x, n]) => { // the sonic logo, with its own echo (G–C–E)
      for (let r = 0; r < 4; r++) note(N(n + 12), x + r * 0.27, 0.5, 'triangle', 0.2 * Math.pow(0.42, r));
      note(N(n), x, 0.6, 'sine', 0.08);
    });
    blip(14.22, 420, 520, 0.12); blip(14.42, 480, 380, 0.22);
    blip(15.62, 360, 440, 0.12); blip(15.82, 400, 460, 0.12); blip(16.05, 460, 360, 0.24);
    [0, 4, 7, 12].forEach((n, k) => note(N(n + 12), 20.2 + k * 0.06, 1.6, 'triangle', 0.075, 0.01)); // home chord
    note(N(24), 20.2, 1.6, 'sine', 0.14, 0.004); note(N(31), 20.2, 1.2, 'sine', 0.05, 0.004); // bell for the button
    return master;
  }

  /* ───────── playing it in the app ───────── */
  let open = null;
  /** Starts loading the paintings the film shows (canvas size w x h). */
  function preload(w, h, ms) {
    if (!window.UXArt || !window.UXArt.ensure) return Promise.resolve(false);
    const H = h / (w / 360);
    return window.UXArt.ensure([['arches', 4, 360, H], ['waves', 9, 360, H], ['arches', 12, 360, H], ['cutout', 6, 360, H], ['halo', 2, 360, H], ['curve', 5, 360, H], ['orbit', 'articulate', 124, 96]], ms);
  }
  function play(o = {}) {
    if (open) return open;
    const el = document.createElement('div');
    el.className = 'ux-intro';
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#141110;touch-action:none;';
    el.innerHTML = `<canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas>
      <button type="button" data-skip style="position:absolute;top:calc(14px + env(safe-area-inset-top));right:14px;border:0;border-radius:999px;padding:9px 14px;background:rgba(255,255,255,.14);color:#F6F1EA;font:800 13px ${FONT.replace(/"/g, "'")};opacity:0;transition:opacity .4s">Skip</button>
      <button type="button" data-sound style="position:absolute;left:50%;bottom:calc(26px + env(safe-area-inset-bottom));transform:translateX(-50%);border:0;border-radius:999px;padding:10px 16px;background:rgba(255,255,255,.12);color:#F6F1EA;font:800 13px ${FONT.replace(/"/g, "'")};display:none">🔊 Tap for sound</button>
      <button type="button" data-go style="position:absolute;left:50%;bottom:calc(36px + env(safe-area-inset-bottom));transform:translate(-50%,20px);width:240px;height:56px;border:0;border-radius:28px;background:${O5};color:#fff;font:900 17px ${FONT.replace(/"/g, "'")};letter-spacing:.06em;opacity:0;pointer-events:none;transition:opacity .4s,transform .4s;box-shadow:0 10px 30px rgba(255,106,31,.45)">LET'S GO →</button>`;
    document.body.appendChild(el);
    const cv = el.querySelector('canvas');
    const g = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); };
    size();
    window.addEventListener('resize', size);

    let ac = null, started = 0, raf = 0, closed = false, music = null;
    const t0 = performance.now();
    // The audio clock leads once the music plays, so pictures and sound stay together.
    const now = () => (music && ac ? Math.max(0, ac.currentTime - started) : (performance.now() - t0) / 1000);
    const startMusic = (from) => {
      if (closed || music || !ac || from > DURATION - 1) return;
      started = ac.currentTime + 0.05 - from;
      music = score(ac, ac.destination, ac.currentTime + 0.05, from);
    };
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'running') startMusic(0);
      else ac.resume().then(() => startMusic(now())).catch(() => {});
    } catch (_) { ac = null; }
    const soundBtn = el.querySelector('[data-sound]');
    setTimeout(() => { if (!closed && ac && !music) soundBtn.style.display = 'block'; }, 900);
    soundBtn.addEventListener('click', () => {
      soundBtn.style.display = 'none';
      if (!ac) return;
      const at = now();
      ac.resume().then(() => startMusic(at)).catch(() => {});
    });
    const skip = el.querySelector('[data-skip]');
    const go = el.querySelector('[data-go]');
    setTimeout(() => { skip.style.opacity = '1'; }, 1200);

    const onPop = () => { if (open) close(true); };
    try { history.pushState({ ...(history.state || {}), introOverlay: 1 }, '', location.href); } catch (_) { /* ignore */ }
    window.addEventListener('popstate', onPop);

    function close(viaBack) {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('resize', size);
      if (!viaBack && history.state && history.state.introOverlay) { try { history.back(); } catch (_) { /* ignore */ } }
      if (music && ac) { try { music.gain.setTargetAtTime(0.0001, ac.currentTime, 0.12); } catch (_) { /* ignore */ } }
      el.style.transition = 'opacity .45s'; el.style.opacity = '0';
      setTimeout(() => { el.remove(); try { if (ac) ac.close(); } catch (_) { /* ignore */ } }, 500);
      open = null;
      if (typeof o.onDone === 'function') o.onDone();
    }
    skip.addEventListener('click', () => close(false));
    go.addEventListener('click', () => close(false));

    (function loop() {
      if (closed) return;
      const t = now();
      g.setTransform(1, 0, 0, 1, 0, 0);
      frame(g, Math.min(t, 600), cv.width, cv.height, {});
      if (t > 20.2 && go.style.opacity !== '1') { go.style.opacity = '1'; go.style.transform = 'translate(-50%,0)'; go.style.pointerEvents = 'auto'; skip.style.opacity = '0'; }
      raf = requestAnimationFrame(loop);
    })();
    open = { close };
    return open;
  }

  window.UXIntro = { play, frame, score, preload, DURATION, echo };
})();
