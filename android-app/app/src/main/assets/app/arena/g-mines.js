// Filler Minefield: talk on a topic and walk Echo across a minefield.
// Speaking moves you forward; every "um"/"uh" sets off a mine.
// Clean speaking builds a combo multiplier.
(function () {
  'use strict';
  const A = window.UXA;

  A.games.mines = {
    how() {
      return ['Talk about the topic. Every second you speak walks Echo towards the flag.', 'Each <b>"um"</b> or <b>"uh"</b> sets off a mine. 💥', 'Speak cleanly for a <b>×5 combo</b>. Pause silently instead of filling the gap.'];
    },
    create(api) {
      const o = api.opts;
      // Real speech is ~65% voiced, so the flag sits about one round-length away.
      const secs = o.duration || 120;
      const need = secs * 0.62 * 1000; // speaking ms to reach the flag
      const limit = secs * 1.5 * 1000; // then wrap up, whatever happens
      const topic = o.topic || A.pick(A.TOPICS, api.rng);
      if (api.setTopic) api.setTopic(topic);
      const S = { t: 0, speak: 0, prog: 0, mult: 1, clean: 0, score: 0, fillers: 0, booms: [], over: false, sit: 0, step: 0, lv: 0, knock: 0, best: 1, moments: [] };
      const parts = new A.Particles(160);
      let W = 360, H = 640, field = null, mines = [];
      const r0 = A.rng(7);

      function makeField() {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 256;
        const g = c.getContext('2d');
        g.fillStyle = '#1F4D2B'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 420; i++) {
          g.fillStyle = r0() < 0.5 ? 'rgba(74,140,70,.45)' : 'rgba(20,60,30,.5)';
          const x = r0() * 256, y = r0() * 256;
          g.fillRect(x, y, 2, 5 + r0() * 6);
        }
        for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(250,204,21,.5)'; g.beginPath(); g.arc(r0() * 256, r0() * 256, 2, 0, Math.PI * 2); g.fill(); }
        field = g.createPattern(c, 'repeat');
        mines = Array.from({ length: 40 }, (_, i) => ({ p: i / 40 + r0() * 0.02, side: r0() < 0.5 ? -1 : 1, off: 0.12 + r0() * 0.22 }));
      }

      const top = document.createElement('div');
      top.className = 'ga-topic';
      top.innerHTML = `<small>YOUR TOPIC</small><span>${A.esc(topic)}</span>`;
      api.root.appendChild(top);
      const offEvent = api.onEvent((e) => {
        if (S.over || e.type !== 'filler') return;
        S.fillers++;
        // Warm-up: the mine still pops (so you notice) but costs nothing.
        if (S.t < api.warmMs) { api.sfx.pop(); api.hud.float('Filler! (warm-up, no penalty)', '#FDBA74', 52); return; }
        S.mult = 1; S.clean = 0;
        S.score = Math.max(0, S.score - 100);
        S.knock = 1;
        S.prog = Math.max(0, S.prog - 0.025);
        S.booms.push({ t: 0 });
        api.sfx.boom(); api.haptic('heavy'); api.hud.shake();
        api.hud.float(A.pick(['💥 Um!', '💥 Uh!', '💥 Filler!']), '#FDBA74', 52);
        const cx = W / 2 + Math.sin(S.prog * 18) * W * 0.14, cy = H * 0.66;
        parts.burst(cx, cy, { n: 34, colors: ['#78350F', '#A16207', '#FDBA74', '#FFFFFF', '#F97316'], speed: 260, size: 5 });
      });
      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        S.t = L.t;
        S.lv = L.speaking ? L.level : S.lv * 0.9;
        if (L.speaking) {
          S.speak += 20;
          S.clean += 20;
          S.prog = Math.min(1, S.prog + 20 / need);
          S.score += 0.2 * S.mult;
          S.step += 0.02;
          S.sit = Math.max(0, S.sit - 0.05);
          if (S.clean >= 5000 && S.mult < 5) {
            S.mult++; S.clean = 0; S.best = Math.max(S.best, S.mult);
            api.hud.float(`COMBO ×${S.mult}`, '#FDE68A', 44); api.sfx.good(); api.haptic('click');
          }
        } else if (L.silenceMs > 2500) S.sit = Math.min(1, S.sit + 0.03);
        if (S.prog >= 1) finish(true);
        if (L.t >= limit) api.wrapUp(() => finish(false));
      });

      function update(dt) {
        if (S.over) return;
        api.hud.timer(1 - S.prog);
        api.hud.score(Math.round(S.score), `×${S.mult}`);
        S.knock = Math.max(0, S.knock - dt * 2.5);
        S.booms.forEach((b) => { b.t += dt; });
        S.booms = S.booms.filter((b) => b.t < 0.7);
        parts.update(dt);
      }
      function draw(g, w, h, time) {
        W = w; H = h;
        if (!field) makeField();
        const L = h * 5;
        const camY = S.prog * L;
        g.save();
        g.translate(0, (camY % 256));
        g.fillStyle = field; g.fillRect(0, -256, w, h + 512);
        g.restore();
        // Trail.
        const pathX = (p) => w / 2 + Math.sin(p * 18) * w * 0.14;
        const yOf = (p) => h * 0.66 - (p - S.prog) * L;
        g.strokeStyle = '#8B6B43'; g.lineWidth = 46; g.lineCap = 'round';
        g.beginPath();
        for (let p = Math.max(0, S.prog - 0.2); p <= Math.min(1.02, S.prog + 0.2); p += 0.004) { const y = yOf(p); const x = pathX(p); p === Math.max(0, S.prog - 0.2) ? g.moveTo(x, y) : g.lineTo(x, y); }
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2; g.setLineDash([6, 14]); g.stroke(); g.setLineDash([]);
        // Mines (mounds) beside the trail.
        for (const m of mines) {
          const y = yOf(m.p);
          if (y < -30 || y > h + 30) continue;
          const x = pathX(m.p) + m.side * w * m.off;
          g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y + 4, 14, 6, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#6B4F2E'; g.beginPath(); g.ellipse(x, y, 12, 7, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#EF4444'; g.globalAlpha = 0.5 + 0.5 * Math.sin(time * 4 + m.p * 40); g.beginPath(); g.arc(x, y - 3, 2.5, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        }
        // Flag.
        const fy = yOf(1);
        if (fy > -80) {
          const fx = pathX(1);
          g.fillStyle = '#E5E7EB'; g.fillRect(fx - 2, fy - 70, 4, 72);
          g.fillStyle = '#22C55E';
          g.beginPath(); g.moveTo(fx + 2, fy - 70); g.quadraticCurveTo(fx + 26, fy - 64 + Math.sin(time * 6) * 4, fx + 46, fy - 58); g.lineTo(fx + 2, fy - 44); g.closePath(); g.fill();
        }
        // Echo.
        const cx = pathX(S.prog), cy = h * 0.66;
        if (S.mult > 1) {
          g.strokeStyle = `rgba(253,230,138,${0.25 + 0.1 * S.mult})`; g.lineWidth = 3 + S.mult;
          g.beginPath(); g.arc(cx, cy - 10, 30 + Math.sin(time * 8) * 3, 0, Math.PI * 2); g.stroke();
        }
        const hop = S.sit > 0.5 ? 0 : Math.abs(Math.sin(S.step * 9)) * 8 * Math.min(1, S.lv * 2);
        drawEcho(g, cx + (S.knock ? Math.sin(time * 60) * 6 * S.knock : 0), cy - hop, S.sit, S.knock, time);
        // Explosions.
        for (const b of S.booms) {
          const k = b.t / 0.7;
          g.globalAlpha = 1 - k;
          g.fillStyle = '#FDE68A'; g.beginPath(); g.arc(cx, cy, 20 + k * 70, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#F97316'; g.beginPath(); g.arc(cx, cy, 10 + k * 46, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
        parts.draw(g);
        // Side progress.
        g.fillStyle = 'rgba(0,0,0,.35)'; A.roundRect(g, w - 18, h * 0.3, 8, h * 0.4, 4); g.fill();
        g.fillStyle = '#22C55E'; A.roundRect(g, w - 18, h * 0.7 - h * 0.4 * S.prog, 8, h * 0.4 * S.prog, 4); g.fill();
      }
      function drawEcho(g, x, y, sit, knock, time) {
        g.save(); g.translate(x, y);
        g.scale(1 + sit * 0.12, 1 - sit * 0.15);
        g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(0, 22, 16, 5, 0, 0, Math.PI * 2); g.fill();
        const gr = g.createLinearGradient(0, -30, 0, 18);
        gr.addColorStop(0, '#FFB27E'); gr.addColorStop(1, '#FF570E');
        g.fillStyle = gr; A.roundRect(g, -16, -32, 32, 46, 16); g.fill();
        g.fillStyle = '#2A1B24'; g.fillRect(-16, 6, 32, 4);
        g.fillStyle = '#3B2A36'; g.fillRect(-3, 14, 6, 8);
        if (sit > 0.5) {
          g.strokeStyle = '#1D1420'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-10, -12); g.lineTo(-3, -12); g.moveTo(3, -12); g.lineTo(10, -12); g.stroke();
          g.fillStyle = '#fff'; g.font = '900 12px DM Sans, sans-serif'; g.fillText('z', 18, -30 - Math.sin(time * 3) * 3);
        } else if (knock > 0.2) {
          g.strokeStyle = '#1D1420'; g.lineWidth = 2.5;
          [[-7, -12], [7, -12]].forEach(([ex, ey]) => { g.beginPath(); g.moveTo(ex - 3, ey - 3); g.lineTo(ex + 3, ey + 3); g.moveTo(ex + 3, ey - 3); g.lineTo(ex - 3, ey + 3); g.stroke(); });
        } else {
          g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-7, -12, 4.5, 5.5, 0, 0, Math.PI * 2); g.ellipse(7, -12, 4.5, 5.5, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#1D1420'; g.beginPath(); g.arc(-6, -11, 2.4, 0, Math.PI * 2); g.arc(8, -11, 2.4, 0, Math.PI * 2); g.fill();
        }
        g.strokeStyle = '#1D1420'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, -3, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        g.restore();
      }
      function finish(reached) {
        if (S.over) return;
        S.over = true;
        if (reached) { api.sfx.cheer(); api.haptic('celebrate'); }
        const f = S.fillers;
        let stars = !reached ? (S.prog > 0.6 && f <= 2 ? 1 : 0) : f === 0 ? 3 : f <= 2 ? 2 : f <= 4 ? 1 : 0;
        const tg = o.target || {};
        const goalMet = reached && (tg.maxFillers == null || f <= tg.maxFillers);
        const perMin = f / Math.max(0.3, S.speak / 60000);
        api.end({
          score: Math.round(S.score + (reached ? 300 : 0)), stars, goalMet,
          s2: reached ? Math.max(0, 3.4 - f * 0.5 - Math.min(0.4, perMin * 0.05)) : Math.max(0, Math.min(1.2, S.prog * 1.4 - f * 0.1)),
          metrics: [{ label: 'fillers', value: f }, { label: 'best combo', value: '×' + S.best }, { label: reached ? 'reached the flag' : 'of the way', value: reached ? '✓' : Math.round(S.prog * 100) + '%' }],
          skills: { fluency: A.clamp(1 - perMin / 8, 0, 1), impromptu: A.clamp(S.speak / Math.max(1, S.t), 0, 1) },
          title: 'Filler Minefield',
        });
      }
      const stage = api.stage({ update, draw });
      stage.onResize = () => { field = null; };
      return { start() { stage.start(); api.hud.card(topic, 'YOUR TOPIC', 2200); }, stop() { offEvent(); offFrame(); stage.stop(); top.remove(); } };
    },
  };
})();
