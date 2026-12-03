// Voice Flight: talk freely about a topic and the plane rides your voice.
//
// Three lanes. Your normal voice holds the middle lane, a BIG voice climbs to
// the top lane and a soft voice dips to the bottom one. The plane follows the
// energy of whole phrases (a slow average of your loudness relative to your own
// normal level), with a dead zone and a short delay before changing lanes, so
// the natural up-and-down of syllables never shakes it. Pauses keep it level.
//
// Nothing to read: your eyes stay on the plane. Obstacles are announced well in
// advance with a clear "GO BIG" / "GO SOFT" sign.
//
// Boss: The Monotone Dragon. Dodge its fireballs, fly through the golden rings
// with a big voice to fire back, and don't feed it a flat voice.
(function () {
  'use strict';
  const A = window.UXA;
  const LANES = [0.3, 0.52, 0.74]; // high, mid, low (fraction of height)
  const PX_PER_M = 8;
  const E_RATE = 0.045; // phrase-energy smoothing per voiced 20 ms frame (~0.45 s of voice)
  const LANE_DELAY = 320; // ms a new lane must be wanted before the plane moves

  A.games.flight = {
    how(o) {
      if (o.boss === 'dragon') return [
        'Talk about the topic. A <b>big voice</b> climbs, a <b>soft voice</b> dips.',
        'Dodge the fireballs. Fly through <b>golden rings</b> with a big voice to strike back.',
        'A flat voice <b>heals</b> the dragon. Keep your voice lively!',
      ];
      return [
        'Just talk about the topic. Your <b>normal voice</b> keeps the plane level.',
        'Say a line <b>BIG</b> to climb over towers. Go <b>soft</b> to slip under storms.',
        'A lively voice flies faster and collects more stars.',
      ];
    },
    create(api) {
      const o = api.opts;
      const boss = o.boss === 'dragon';
      const diff = o.diff || 1;
      const dur = (o.duration || 90) * 1000;
      const gapS = boss ? [5, 6.5] : diff === 1 ? [7, 9] : diff === 2 ? [5.5, 7] : [4.5, 6];
      const r = api.rng;
      let topic = A.pick(A.TOPICS, r);
      const S = {
        t: 0, dist: 0, speed: 0, lane: 1, cand: 1, candSince: 0, y: LANES[1], vy: 0,
        base: null, seed: [], E: 0, speaking: false, silence: 0, expressive: 0, exprMs: 0, talkMs: 0, flat: false,
        hearts: 3, inv: 0, crashes: 0, cleared: 0, lastCrashT: 0, stars: 0, score: 0,
        obs: [], items: [], rings: [], fire: [], shots: [], nextSpawn: 0,
        dragon: boss ? { hp: 6, max: 6, lane: 1, y: LANES[1], charge: 0, chargeLane: 1, nextFire: 14000, flatMs: 0, hit: 0 } : null,
        over: false, moments: [], warmShown: false, trail: [], meterE: 0, lastT: 0,
      };
      const parts = new A.Particles(140);
      S.nextSpawn = api.warmMs + 2000;

      // The topic sits at the top, small. Tap it for a different one.
      const top = document.createElement('div');
      top.className = 'ga-topic';
      top.innerHTML = `<small>TALK ABOUT · TAP TO CHANGE</small><span>${A.esc(topic)}</span>`;
      top.addEventListener('click', () => { topic = A.pick(A.TOPICS, r); top.querySelector('span').textContent = topic; api.haptic('tick'); if (api.setTopic) api.setTopic(topic); });
      api.root.appendChild(top);
      if (api.setTopic) api.setTopic(topic);

      const W = () => api.root.clientWidth, H = () => api.root.clientHeight;
      const px = () => W() * 0.26;

      /* ---------- voice → lane ---------- */
      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        const dtMs = S.lastT ? L.t - S.lastT : 20;
        S.lastT = L.t;
        S.t = L.t;
        S.speaking = L.speaking;
        if (L.speaking) S.talkMs += dtMs;
        if (L.speaking && L.voiced) {
          // First learn your normal level (median of your first ~1.2 s of voice,
          // the plane holds the middle meanwhile), then follow the energy of
          // whole phrases relative to it.
          if (S.base == null) {
            S.seed.push(L.db);
            if (S.seed.length >= 60) { const v = S.seed.slice().sort((a, b) => a - b); S.base = v[30]; }
          } else {
            S.base += (L.db - S.base) * 0.003;
            const rel = A.clamp(L.db - S.base, -12, 12);
            S.E += (rel - S.E) * E_RATE;
          }
          S.silence = 0;
        } else if (!L.speaking) {
          S.silence = L.silenceMs;
          // A long silence drifts back to the middle.
          if (S.silence > 3500) S.E *= 0.985;
        }
        // Expressive pitch = faster and sparkly; flat = slower.
        S.flat = !!L.monotone;
        if (L.speaking && L.variety > 2.2) { S.expressive = Math.min(1, S.expressive + 0.03); S.exprMs += dtMs; } else S.expressive *= 0.985;
        // Lane with a dead zone, hysteresis and a short delay.
        let want = S.lane;
        if (S.lane === 1) want = S.E > 3.6 ? 0 : S.E < -3.6 ? 2 : 1;
        else if (S.lane === 0) want = S.E < 2 ? (S.E < -3.6 ? 2 : 1) : 0;
        else want = S.E > -2 ? (S.E > 3.6 ? 0 : 1) : 2;
        if (want !== S.cand) { S.cand = want; S.candSince = L.t; }
        if (S.cand !== S.lane && L.t - S.candSince >= LANE_DELAY) {
          S.lane = S.cand;
          api.sfx.whoosh(); api.haptic('tick');
        }
        if (boss) {
          const d = S.dragon;
          if (L.monotone && L.speaking) {
            d.flatMs += dtMs;
            if (d.flatMs > 5000) { d.flatMs = 0; if (d.hp < d.max) { d.hp++; api.hud.float('Your flat voice fed the dragon!', '#86EFAC', 30); api.sfx.miss(); } }
          } else d.flatMs = Math.max(0, d.flatMs - dtMs);
        }
        if (!S.warmShown && L.t > 1500 && L.t < api.warmMs) { S.warmShown = true; api.hud.card('Warm up — just talk', 'FIRST 10 SECONDS', 2200); }
        if (L.t >= dur && !S.over) api.wrapUp(() => finish(false));
      });

      /* ---------- spawning ---------- */
      function spawn() {
        // Spawned off-screen: the GO BIG / GO SOFT sign shows ~1 s before the obstacle does.
        const x = W() + 180;
        if (boss) {
          // Golden ring in the top lane: fly through it with a big voice.
          S.rings.push({ x: x + 40, lane: 0, got: false, a: 0 });
          return;
        }
        const roll = r();
        let kind = roll < 0.45 ? 'tower' : roll < 0.8 ? 'storm' : 'flock';
        if (diff === 1 && kind === 'flock' && r() < 0.5) kind = 'tower';
        S.obs.push({ x, kind, w: kind === 'flock' ? 70 : 50, passed: false });
        // Stars in the lane it wants you to use, then back in the middle.
        const lane = kind === 'tower' ? 0 : kind === 'storm' ? 2 : r() < 0.5 ? 0 : 2;
        for (let i = 0; i < 4; i++) S.items.push({ x: x - 30 + i * 34, lane, got: false, a: r() * 6 });
        for (let i = 0; i < 3; i++) S.items.push({ x: x + 180 + i * 34, lane: 1, got: false, a: r() * 6 });
      }
      const blocks = (ob) => (ob.kind === 'tower' ? [1, 2] : ob.kind === 'storm' ? [0, 1] : [1]);
      const laneOfY = (yf) => (yf < (LANES[0] + LANES[1]) / 2 ? 0 : yf < (LANES[1] + LANES[2]) / 2 ? 1 : 2);

      function hit(why, safeLane) {
        if (S.inv > 0 || S.over) return;
        S.hearts--; S.crashes++; S.inv = 2; S.lastCrashT = S.t;
        api.hud.shake(); api.sfx.boom(); api.haptic('heavy');
        api.hud.float(why, '#FCA5A5', 36);
        parts.burst(px(), S.y * H(), { n: 22, colors: ['#FB923C', '#FDE047', '#F8FAFC'], speed: 200 });
        if (S.moments.length < 6) {
          S.moments.push({
            t: S.t, cls: 'mistake', fix: 'flight', kind: 'flat',
            title: why === 'Crashed!' ? 'Needed a bigger voice' : why === 'Storm!' ? 'Needed a softer voice' : 'Hit by fire',
            text: why === 'Crashed!' ? 'Say your key line BIG, from your chest, to climb.' : why === 'Storm!' ? 'Drop to a soft, close voice for a moment. Contrast keeps people listening.' : 'Change your volume as soon as you see the warning.',
          });
        }
        if (safeLane != null) { S.lane = safeLane; S.cand = safeLane; S.y = LANES[safeLane]; S.vy = 0; S.E = safeLane === 0 ? 4.5 : safeLane === 2 ? -4.5 : 0; }
        if (S.hearts <= 0) finish(false);
      }

      /* ---------- update ---------- */
      function update(dt) {
        if (S.over) return;
        const w = W(), h = H();
        api.hud.timer(1 - S.t / dur);
        // Plane follows its lane on a smooth spring.
        const ty = LANES[S.lane];
        const k = 26, c = 2 * Math.sqrt(k);
        S.vy += (k * (ty - S.y) - c * S.vy) * dt;
        S.y += S.vy * dt;
        // Speed: talking flies, silence glides, a lively voice boosts.
        const target = !S.speaking && S.silence > 400 ? 8 : 15 + S.expressive * 5 - (S.flat ? 3 : 0);
        S.speed += (target - S.speed) * Math.min(1, dt * 1.5);
        if (S.inv > 0) S.inv -= dt;
        const dm = S.speed * dt;
        S.dist += dm;
        const shift = dm * PX_PER_M;
        // Hearts come back after 25 s without a crash.
        if (S.hearts < 3 && S.t - S.lastCrashT > 25000) { S.hearts++; S.lastCrashT = S.t; api.hud.float('+1 ❤', '#FCA5A5', 40); api.sfx.good(); }
        // Spawn after the warm-up.
        if (S.t >= S.nextSpawn) { spawn(); S.nextSpawn = S.t + (gapS[0] + r() * (gapS[1] - gapS[0])) * 1000; }
        const pX = px(), pY = S.y * h, planeLane = laneOfY(S.y);
        for (const ob of S.obs) {
          ob.x -= shift;
          if (!ob.passed && ob.x < pX + 20 && ob.x + ob.w > pX - 20 && blocks(ob).includes(planeLane)) {
            const safe = ob.kind === 'tower' ? 0 : ob.kind === 'storm' ? 2 : (S.E >= 0 ? 0 : 2);
            hit(ob.kind === 'tower' ? 'Crashed!' : ob.kind === 'storm' ? 'Storm!' : 'Birds!', safe);
            ob.passed = true;
          }
          if (!ob.passed && ob.x + ob.w < pX - 20) {
            ob.passed = true; S.cleared++;
            S.score += 30;
            api.sfx.good(); api.haptic('click');
            api.hud.float(ob.kind === 'tower' ? 'Big voice!' : ob.kind === 'storm' ? 'Smooth and soft!' : 'Nice dodge!', '#86EFAC', 30);
            if (S.moments.length < 6 && ob.kind !== 'flock' && S.cleared % 3 === 1) S.moments.push({ t: S.t, cls: 'great', title: ob.kind === 'tower' ? 'Big voice, right on time' : 'Soft voice, right on time', text: 'You changed your volume on purpose. That contrast keeps an audience awake.' });
          }
        }
        S.obs = S.obs.filter((ob) => ob.x > -120);
        for (const it of S.items) {
          it.x -= shift; it.a += dt * 3;
          if (!it.got && Math.abs(it.x - pX) < 22 && Math.abs(LANES[it.lane] * h - pY) < 30) {
            it.got = true; S.stars++; S.score += 10 + Math.round(S.expressive * 10);
            api.sfx.coin(); api.haptic('tick');
            parts.burst(it.x, LANES[it.lane] * h, { n: 8, colors: ['#FDE047', '#FFFFFF'], speed: 120, shape: 'star', size: 3 });
          }
        }
        S.items = S.items.filter((it) => it.x > -40 && !it.got);
        // Trail.
        S.trail.push({ x: pX - 16, y: pY, a: 1, s: S.expressive });
        for (const p of S.trail) { p.x -= shift; p.a -= dt * 1.6; }
        S.trail = S.trail.filter((p) => p.a > 0);
        if (S.expressive > 0.6 && !A.prefs.lite && Math.random() < 0.35) parts.burst(pX - 18, pY, { n: 1, colors: ['#FDE047', '#F0ABFC', '#7DD3FC'], speed: 50, ttl: 0.6, size: 3, shape: 'star' });
        if (boss) updateDragon(dt, shift, pX, pY, planeLane);
        S.meterE += (S.E - S.meterE) * Math.min(1, dt * 8);
        api.hud.score(boss ? `${S.dragon.hp}` : Math.round(S.dist) + ' m', boss ? 'DRAGON HP' : 'DISTANCE');
        parts.update(dt);
      }

      function updateDragon(dt, shift, pX, pY, planeLane) {
        const d = S.dragon, w = W(), h = H();
        d.y += (LANES[d.lane] - d.y) * Math.min(1, dt * 2);
        if (d.hit > 0) d.hit -= dt;
        // Charge (eyes glow, lane highlighted) then breathe a fireball down that lane.
        if (d.charge > 0) {
          d.charge -= dt;
          if (d.charge <= 0) { S.fire.push({ x: w * 0.82, lane: d.chargeLane, r: 18 }); api.sfx.roar(); api.haptic('heavy'); }
        } else if (S.t >= d.nextFire && S.t > api.warmMs) {
          d.lane = Math.floor(r() * 3); d.chargeLane = d.lane; d.charge = 2.0;
          d.nextFire = S.t + 4200 + r() * 2200;
        }
        for (const f of S.fire) {
          f.x -= (shift + 260 * dt);
          if (!f.done && Math.abs(f.x - pX) < 26 && planeLane === f.lane) { f.done = true; hit('Burned!', f.lane === 1 ? (S.E >= 0 ? 0 : 2) : 1); }
          if (!f.done && f.x < pX - 40) { f.done = true; api.hud.float('Dodged!', '#86EFAC', 34); }
        }
        S.fire = S.fire.filter((f) => f.x > -50);
        // Rings: fly through with a big voice to fire a bolt at the dragon.
        for (const g of S.rings) {
          g.x -= shift; g.a += dt * 4;
          if (!g.got && Math.abs(g.x - pX) < 26 && planeLane === g.lane) {
            g.got = true;
            S.shots.push({ x: pX + 20, y: pY });
            api.sfx.perfect(); api.haptic('success');
          }
        }
        S.rings = S.rings.filter((g) => g.x > -60 && !g.got);
        for (const sh of S.shots) {
          sh.x += 520 * dt; sh.y += (d.y * h - sh.y) * Math.min(1, dt * 5);
          if (!sh.done && sh.x > w * 0.8) {
            sh.done = true;
            d.hp--; d.hit = 0.5; S.score += 100;
            api.hud.shake(); api.sfx.boom(); api.haptic('heavy');
            parts.burst(w * 0.84, d.y * h, { n: 28, colors: ['#FDE047', '#86EFAC', '#FFFFFF'], speed: 260 });
            api.hud.float(d.hp > 0 ? 'Direct hit!' : 'FINAL BLOW!', '#FDE047', 28);
            if (d.hp <= 0) { api.slowmo(1600); setTimeout(() => finish(true), 1300); }
          }
        }
        S.shots = S.shots.filter((sh) => !sh.done);
      }

      /* ---------- draw ---------- */
      function draw(g, w, h, time) {
        const sky = g.createLinearGradient(0, 0, 0, h);
        if (boss) { sky.addColorStop(0, '#052E16'); sky.addColorStop(1, '#0A1B12'); } else { sky.addColorStop(0, '#0E4A6E'); sky.addColorStop(1, '#0A1B2E'); }
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        // Parallax clouds and hills.
        const off = S.dist * PX_PER_M;
        g.fillStyle = 'rgba(255,255,255,.08)';
        for (let i = 0; i < 6; i++) {
          const x = ((i * 120 - off * 0.25) % (w + 160) + w + 160) % (w + 160) - 80, y = h * (0.12 + (i % 3) * 0.05);
          g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.arc(x + 22, y - 8, 22, 0, Math.PI * 2); g.arc(x + 46, y, 18, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = boss ? '#0B2416' : '#0C2D4A';
        g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.88 - Math.sin((x + off * 0.5) / 70) * 14 - Math.sin((x + off * 0.5) / 23) * 5);
        g.lineTo(w, h); g.closePath(); g.fill();
        // Lane guides.
        g.setLineDash([6, 10]); g.lineWidth = 1.5;
        LANES.forEach((yf, i) => { g.strokeStyle = i === S.lane ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(0, yf * h); g.lineTo(w, yf * h); g.stroke(); });
        g.setLineDash([]);
        // Obstacles.
        for (const ob of S.obs) {
          if (ob.kind === 'tower') {
            const topY = (LANES[0] + LANES[1]) / 2 * h + 6;
            g.fillStyle = '#16324F'; A.roundRect(g, ob.x, topY, ob.w, h - topY, 6); g.fill();
            g.fillStyle = '#1E4268'; g.fillRect(ob.x + ob.w - 10, topY, 10, h - topY);
            g.fillStyle = 'rgba(253,230,138,.8)';
            for (let yy = topY + 16; yy < h - 30; yy += 26) { g.fillRect(ob.x + 10, yy, 9, 9); g.fillRect(ob.x + 27, yy, 9, 9); }
            g.fillStyle = '#EF4444'; g.beginPath(); g.arc(ob.x + ob.w / 2, topY - 4, 4 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2); g.fill();
          } else if (ob.kind === 'storm') {
            const botY = (LANES[1] + LANES[2]) / 2 * h - 6;
            g.fillStyle = 'rgba(71,85,105,.95)';
            g.fillRect(ob.x - 10, 0, ob.w + 20, botY - 24);
            for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(ob.x + i * (ob.w / 3), botY - 24, 22, 0, Math.PI * 2); g.fill(); }
            if (Math.sin(time * 9 + ob.x) > 0.7) {
              g.strokeStyle = '#FDE047'; g.lineWidth = 3;
              g.beginPath(); g.moveTo(ob.x + ob.w / 2, botY - 10); g.lineTo(ob.x + ob.w / 2 - 8, botY + 10); g.lineTo(ob.x + ob.w / 2 + 4, botY + 10); g.lineTo(ob.x + ob.w / 2 - 6, botY + 30); g.stroke();
            }
          } else {
            const y = LANES[1] * h;
            g.fillStyle = '#0F172A';
            for (let i = 0; i < 5; i++) {
              const bx = ob.x + i * 14, by = y + Math.sin(time * 8 + i) * 6 + (i % 2) * 10 - 8;
              const f = Math.sin(time * 14 + i) * 5;
              g.beginPath(); g.moveTo(bx - 7, by - f); g.lineTo(bx, by); g.lineTo(bx + 7, by - f); g.lineTo(bx, by + 2); g.closePath(); g.fill();
            }
          }
        }
        // Stars.
        for (const it of S.items) { g.fillStyle = '#FDE047'; A.drawStar(g, it.x, LANES[it.lane] * h, 8, 3.6, it.a); }
        if (boss) drawDragonFight(g, w, h, time);
        // Trail.
        for (const p of S.trail) {
          g.fillStyle = p.s > 0.5 ? `rgba(240,171,252,${p.a * 0.5})` : `rgba(186,230,253,${p.a * 0.45})`;
          g.beginPath(); g.arc(p.x, p.y, 3 + (1 - p.a) * 5, 0, Math.PI * 2); g.fill();
        }
        // Plane.
        const pX = px(), pY = S.y * h;
        if (!(S.inv > 0 && Math.floor(time * 12) % 2)) drawPlane(g, pX, pY, A.clamp(-S.vy * 1.6, -0.4, 0.4), S.flat);
        parts.draw(g);
        // Warning sign for the next obstacle, right where you look.
        const ob = S.obs.find((x) => !x.passed && x.x > pX);
        if (ob && ob.kind !== 'flock' && ob.x - pX < w * 1.25) {
          const need = ob.kind === 'tower' ? 0 : 2;
          const ok = laneOfY(S.y) === need;
          const up = need === 0;
          const bx = Math.min(w - 100, Math.max(pX + 40, ob.x - 10)), by = up ? LANES[0] * h - 46 : LANES[2] * h + 30;
          const pulse = ok ? 1 : 1 + Math.sin(time * 10) * 0.08;
          g.save(); g.translate(bx, by); g.scale(pulse, pulse);
          g.fillStyle = ok ? 'rgba(34,197,94,.92)' : up ? 'rgba(234,179,8,.95)' : 'rgba(56,189,248,.95)';
          A.roundRect(g, -2, -14, 96, 28, 14); g.fill();
          g.fillStyle = '#0B1220'; g.font = '900 13px DM Sans, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(ok ? '✓ GOOD' : up ? '▲ GO BIG' : '▼ GO SOFT', 46, 1);
          g.restore(); g.textBaseline = 'alphabetic';
        }
        drawMeter(g, w, h);
        for (let i = 0; i < 3; i++) { g.fillStyle = i < S.hearts ? '#F43F5E' : 'rgba(255,255,255,.18)'; heart(g, 22 + i * 22, h - 92, 8); }
        if (S.t < api.warmMs) {
          g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '800 13px DM Sans, sans-serif'; g.textAlign = 'center';
          g.fillText(`Warming up… ${Math.ceil((api.warmMs - S.t) / 1000)}`, w / 2, h * 0.9);
        }
      }

      // Voice meter on the left: where your phrase energy sits right now.
      function drawMeter(g, w, h) {
        const x = 14, y0 = LANES[0] * h - 30, y1 = LANES[2] * h + 30;
        const m1 = (LANES[0] + LANES[1]) / 2 * h, m2 = (LANES[1] + LANES[2]) / 2 * h;
        g.fillStyle = 'rgba(0,0,0,.35)'; A.roundRect(g, x - 5, y0, 10, y1 - y0, 5); g.fill();
        [[y0, m1, '#EAB308'], [m1, m2, 'rgba(255,255,255,.45)'], [m2, y1, '#38BDF8']].forEach(([a, b, c], i) => {
          g.fillStyle = c; g.globalAlpha = i === S.lane ? 0.95 : 0.3; A.roundRect(g, x - 3, a + 2, 6, b - a - 4, 3); g.fill();
        });
        g.globalAlpha = 1;
        // Scaled so the dot crosses into a coloured zone exactly when the plane will switch lanes (±3.6).
        const yE = A.clamp(LANES[1] * h - (S.meterE / 7.2) * (LANES[1] - LANES[0]) * h, y0 + 4, y1 - 4);
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x, yE, 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '900 9px DM Sans, sans-serif'; g.textAlign = 'left';
        g.fillText('BIG', x + 10, y0 + 10); g.fillText('SOFT', x + 10, y1 - 4);
      }

      function drawDragonFight(g, w, h, time) {
        const d = S.dragon;
        const dx = w * 0.84, dy = d.y * h + Math.sin(time * 2) * 6;
        if (d.charge > 0) {
          // The lane it's about to burn glows red.
          g.fillStyle = `rgba(239,68,68,${0.12 + 0.1 * Math.sin(time * 20)})`;
          g.fillRect(0, LANES[d.chargeLane] * h - 26, w, 52);
        }
        for (const f of S.fire) {
          const fy = LANES[f.lane] * h;
          const grd = g.createRadialGradient(f.x, fy, 2, f.x, fy, f.r + 10);
          grd.addColorStop(0, '#FEF08A'); grd.addColorStop(0.5, '#FB923C'); grd.addColorStop(1, 'rgba(239,68,68,0)');
          g.fillStyle = grd; g.beginPath(); g.arc(f.x, fy, f.r + 10, 0, Math.PI * 2); g.fill();
        }
        for (const gr of S.rings) {
          const gy = LANES[gr.lane] * h;
          g.strokeStyle = '#FDE047'; g.lineWidth = 5; g.shadowColor = '#FDE047'; g.shadowBlur = 14;
          g.beginPath(); g.ellipse(gr.x, gy, 12, 26, 0, 0, Math.PI * 2); g.stroke(); g.shadowBlur = 0;
        }
        for (const sh of S.shots) { g.fillStyle = '#FDE047'; g.beginPath(); g.arc(sh.x, sh.y, 7, 0, Math.PI * 2); g.fill(); }
        g.save();
        if (d.hit > 0) { g.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8); g.globalAlpha = 0.6 + 0.4 * Math.sin(time * 40); }
        if (A.Cine) A.Cine.drawBoss('dragon', g, dx, dy, Math.min(w, h) * 0.13, { t: time * 1000, flap: time * 9, mouth: d.charge > 0 ? 0.7 : 0.1 });
        else { g.fillStyle = '#DC2626'; g.beginPath(); g.arc(dx, dy, Math.min(w, h) * 0.1, 0, Math.PI * 2); g.fill(); }
        g.restore();
        const bw = w * 0.5, bx = w * 0.25, by = h - 120;
        g.fillStyle = 'rgba(0,0,0,.45)'; A.roundRect(g, bx, by, bw, 12, 6); g.fill();
        g.fillStyle = '#22C55E'; A.roundRect(g, bx, by, Math.max(12, bw * (d.hp / d.max)), 12, 6); g.fill();
        g.fillStyle = '#fff'; g.font = '900 10px DM Sans, sans-serif'; g.textAlign = 'center'; g.fillText('MONOTONE DRAGON', w / 2, by - 4);
      }

      function heart(g, x, y, s) {
        g.beginPath(); g.moveTo(x, y + s * 0.9);
        g.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.4);
        g.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9); g.fill();
      }
      function drawPlane(g, x, y, tilt, flat) {
        g.save(); g.translate(x, y); g.rotate(tilt);
        g.fillStyle = flat ? '#94A3B8' : '#F8FAFC';
        g.beginPath(); g.moveTo(26, 0); g.quadraticCurveTo(10, -9, -18, -6); g.lineTo(-22, 0); g.lineTo(-18, 6); g.quadraticCurveTo(10, 9, 26, 0); g.fill();
        g.fillStyle = flat ? '#64748B' : '#38BDF8';
        g.beginPath(); g.moveTo(4, -3); g.lineTo(-8, -22); g.lineTo(-14, -22); g.lineTo(-8, -3); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(4, 3); g.lineTo(-8, 18); g.lineTo(-13, 18); g.lineTo(-8, 3); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-16, -4); g.lineTo(-24, -14); g.lineTo(-26, -14); g.lineTo(-22, -2); g.closePath(); g.fill();
        g.fillStyle = '#0EA5E9'; g.beginPath(); g.ellipse(12, -2, 6, 3, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }

      /* ---------- end ---------- */
      function finish(won) {
        if (S.over) return;
        S.over = true;
        const tg = o.target || {};
        const scale = dur / 90000;
        const dist = Math.round(S.dist);
        let stars = dist >= 1000 * scale && S.crashes <= 1 ? 3 : dist >= 700 * scale ? 2 : dist >= 400 * scale ? 1 : 0;
        if (S.hearts <= 0) stars = Math.min(stars, 1);
        if (boss) stars = won ? 3 : 0;
        const goalMet = boss ? won : (tg.distance ? dist >= tg.distance : true) && (tg.stars ? S.stars >= tg.stars : true);
        const exprPct = S.talkMs ? Math.round(S.exprMs / S.talkMs * 100) : 0;
        if (exprPct >= 45 && S.talkMs > 20000) S.moments.push({ t: Math.min(S.t, dur) * 0.6, cls: 'brilliant', title: 'Lively voice', text: `Your pitch moved with feeling ${exprPct}% of the time. That's what keeps a room listening.` });
        api.end({
          score: Math.max(0, Math.round(S.score + dist)), stars, goalMet, win: won, distance: dist,
          s2: boss ? (won ? 3 + Math.max(0, S.hearts) * 0.15 : Math.min(1, dist / (1000 * scale))) : Math.max(0, A.cstar(dist, [400 * scale, 700 * scale, 1000 * scale]) - 0.15 * Math.max(0, S.crashes - 1) - (S.hearts <= 0 ? 1 : 0)),
          scoreLabel: boss ? (won ? 'DRAGON DEFEATED' : 'THE DRAGON ESCAPED') : `${dist} M FLOWN`,
          metrics: [{ label: 'metres', value: dist }, { label: 'stars', value: S.stars }, { label: 'lively voice', value: exprPct + '%' }],
          skills: { variety: A.clamp(exprPct / 60, 0, 1), projection: A.clamp((S.cleared - S.crashes * 0.5) / Math.max(3, S.cleared + S.crashes), 0, 1) },
          moments: S.moments,
        });
      }

      const stage = api.stage({ update, draw });
      return {
        start() { stage.start(); api.hud.score(boss ? `${S.dragon.hp}` : '0 m', boss ? 'DRAGON HP' : 'DISTANCE'); },
        stop() { offFrame(); stage.stop(); top.remove(); },
      };
    },
  };
})();
