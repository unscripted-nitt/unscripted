// Hot Seat: spin for a surprise topic, think for a few seconds, then speak.
// Curveball cards land mid-speech; "Land it in 10 seconds!" asks for a clean finish.
// Also runs the Daily Mic Drop (one topic for everyone) and the Blank Mind boss.
(function () {
  'use strict';
  const A = window.UXA;
  const COLORS = ['#EF4444', '#F97316', '#F59E0B', '#22C55E', '#14B8A6', '#3B82F6', '#8B5CF6', '#EC4899'];

  A.games.hotseat = {
    how(o) {
      if (o.boss === 'blank') return ['No preparation. The topic appears and the clock starts.', 'Silence feeds <b>the fog</b> and fillers thicken it. Keep talking to push it back.', 'Survive 60 seconds without the fog filling the screen!'];
      if (o.mode === 'micdrop') return ['Everyone gets the same prompt today. Think for a few seconds.', 'Speak like a real Table Topic: <b>green light at 1:00</b>, red at 2:00.', 'Stop any time after green. Then share your result grid!'];
      return ['Spin the wheel for a surprise topic, then think for a few seconds.', 'Speak like a real Table Topic: <b>green light at 1:00</b>, yellow 1:30, red 2:00.', 'Adapt to <b>curveball</b> cards. Finish any time after green — just pause to end.'];
    },
    create(api) {
      const o = api.opts;
      const blank = o.boss === 'blank';
      const micdrop = o.mode === 'micdrop';
      // Table Topics timing: green at 1:00, yellow at 1:30, red at 2:00.
      const GREEN = 60000, YELLOW = 90000, RED = 120000;
      const dur = blank ? 60000 : RED;
      const prep = blank ? 0 : micdrop ? 8000 : o.diff >= 2 ? 6000 : 10000;
      const topic = o.topic || A.pick(A.TOPICS, api.rng);
      if (api.setTopic) api.setTopic(topic);
      const S = {
        phase: blank ? 'reveal' : micdrop ? 'reveal' : 'spin', p0: performance.now(), spin: 0, spinV: 0, t: 0, startT: 0, speakT0: 0,
        cards: [], landed: false, landShown: false, redShown: false, fog: 0, over: false, lv: 0, lights: 0, moments: [], early: false,
        curves: [], frames: [], fillers: [], ripples: [], flash: 0,
      };
      const parts = new A.Particles(120);
      const r = api.rng;
      if (!blank && !micdrop) {
        const pool = A.shuffle(A.CURVEBALLS, r);
        S.curves = [{ at: 30000, c: pool[0] }, { at: 52000, c: pool[1] }];
        if (o.mode === 'workout') S.curves = [S.curves[0]];
      }
      let readyBtn = null;
      api.lockMic(true);
      api.hud.micText(blank ? 'Speak now!' : 'Get ready…');
      api.hud.hideTimer();

      function beginPrep() {
        S.phase = 'prep'; S.p0 = performance.now();
        api.hud.prompt(`<span style="font-size:22px">${A.esc(topic)}</span>`, micdrop ? `MIC DROP #${A.micdropNum()}` : 'YOUR TOPIC');
        api.sfx.pop(); api.haptic('click');
        readyBtn = document.createElement('button');
        readyBtn.className = 'ga-btn green sm';
        readyBtn.textContent = 'I\'m ready — start!';
        readyBtn.style.cssText = 'position:absolute;z-index:4;left:20%;right:20%;width:60%;bottom:calc(80px + env(safe-area-inset-bottom))';
        readyBtn.addEventListener('click', beginSpeak);
        api.root.appendChild(readyBtn);
        api.hud.micText('Think…');
      }
      function beginSpeak() {
        if (S.phase === 'speak') return;
        if (readyBtn) { readyBtn.remove(); readyBtn = null; }
        S.phase = 'speak';
        api.voice.startRound();
        S.speakT0 = performance.now();
        const pr = api.hud.prompt(`<span style="font-size:19px">${A.esc(topic)}</span>`, 'SPEAK NOW');
        pr.classList.add('focus'); // right above the orb: one place to look
        api.lockMic(false);
        api.sfx.beep(true); api.haptic('heavy');
        const tb = api.root.querySelector('.ga-timer');
        if (tb) tb.style.visibility = 'visible';
      }

      const offEvent = api.onEvent((e) => {
        if (S.phase !== 'speak' || S.over) return;
        if (e.type === 'syllable' && S.ripples.length < 10) S.ripples.push(performance.now());
        if (e.type === 'filler') {
          S.fillers.push(e.t);
          S.flash = 1;
          if (blank) { S.fog = Math.min(1, S.fog + 0.12); api.haptic('heavy'); }
        }
      });
      const offFrame = api.onFrame((L) => {
        S.lv = L.speaking ? L.level : S.lv * 0.9;
        if (S.phase !== 'speak' || S.over) return;
        S.t = L.t;
        S.frames.push(L.speaking ? 1 : 0);
        // Curveballs.
        for (const c of S.curves) {
          if (!c.shown && L.t >= c.at) {
            c.shown = true; c.t0 = L.t; c.maxSil = 0; c.fill0 = S.fillers.length; c.var = [];
            api.hud.card(c.c.text, 'CURVEBALL', 2200);
          }
          if (c.shown && !c.done) {
            if (L.t - c.t0 < 4500) c.maxSil = Math.max(c.maxSil, L.silenceMs);
            if (L.t - c.t0 < 6500 && L.voiced) c.var.push(L.variety);
            if (L.t - c.t0 >= 6500) {
              c.done = true;
              const varOk = c.c.kind !== 'variety' || (c.var.length && c.var.reduce((a, b) => a + b, 0) / c.var.length >= 1.5);
              c.ok = c.maxSil < 2200 && S.fillers.length - c.fill0 <= 1 && varOk;
              if (c.ok) { api.hud.float('Handled it!', '#86EFAC', 30); api.sfx.good(); S.moments.push({ t: c.t0, cls: 'great', title: 'Curveball handled', text: `"${c.c.text}" — you adapted without losing your flow.` }); }
              else S.moments.push({ t: c.t0, cls: 'inaccuracy', title: 'Curveball wobble', text: `"${c.c.text}" threw you a little. Pause, breathe, then pivot.`, fix: 'hotseat' });
            }
          }
        }
        // Land it.
        if (!blank) {
          if (!S.greenShown && L.t >= GREEN) { S.greenShown = true; api.hud.float('Green light! Finish whenever you\'re ready', '#86EFAC', 30); api.sfx.good(); api.haptic('success'); }
          if (!S.landShown && L.t >= YELLOW) { S.landShown = true; api.hud.card('Start wrapping up', 'YELLOW LIGHT', 1600); }
          if (!S.redShown && L.t >= RED) { S.redShown = true; api.hud.card(A.LAND_IT.text, 'RED LIGHT', 1600); }
          // After green, a clear pause ends your speech, like stepping off stage.
          if (L.t >= GREEN && !L.speaking && L.silenceMs > 1800) {
            S.landed = L.t <= RED + 3000;
            if (S.landed) { api.hud.float('Clean landing! 🛬', '#86EFAC', 36); api.sfx.perfect(); api.haptic('success'); }
            finish(false);
            return;
          }
          // Stopped well before the green light.
          if (L.t < GREEN && L.t > 15000 && !L.speaking && L.silenceMs > 7000) { S.early = true; finish(false); return; }
          if (L.t >= RED + 15000) { finish(false); return; }
        }
        // The Blank Mind's fog.
        if (blank) {
          if (L.speaking) S.fog = Math.max(0, S.fog - 0.0042);
          else if (L.silenceMs > 800) S.fog = Math.min(1, S.fog + 0.0065);
          if (S.fog >= 1) { finish(true); return; }
        }
        if (blank && L.t >= dur) finish(false);
      });

      function update(dt) {
        const now = performance.now();
        if (S.phase === 'spin') {
          const el = (now - S.p0) / 1000;
          const v = el < 0.15 ? 0 : Math.max(0, 14 * (1 - (el - 0.15) / 2.4));
          S.spin += v * dt;
          if (el > 0.15 && el < 0.2 && !S.spun) { S.spun = true; api.sfx.whoosh(); }
          if (Math.floor(S.spin * 8 / (Math.PI * 2)) !== S.lastTick && v > 0.5) { S.lastTick = Math.floor(S.spin * 8 / (Math.PI * 2)); api.sfx.tick(); }
          if (el > 2.7) beginPrep();
        } else if (S.phase === 'reveal') {
          if ((now - S.p0) > 900) { if (blank) { api.hud.prompt(`<span style="font-size:20px">${A.esc(topic)}</span>`, 'NO PREP — GO!'); beginSpeak(); } else beginPrep(); }
        } else if (S.phase === 'prep') {
          const left = prep - (now - S.p0);
          api.hud.score(Math.max(0, Math.ceil(left / 1000)) + 's', 'THINK');
          if (left <= 0) beginSpeak();
        } else if (S.phase === 'speak' && !S.over) {
          api.hud.timer(blank ? 1 - S.t / dur : Math.max(0, 1 - S.t / RED));
          const el = Math.floor(S.t / 1000);
          api.hud.score(blank ? Math.round((1 - S.fog) * 100) + '%' : `${Math.floor(el / 60)}:${String(el % 60).padStart(2, '0')}`, blank ? 'CLARITY' : 'TIME');
          S.lights = blank ? 0 : S.t >= RED ? 3 : S.t >= YELLOW ? 2 : S.t >= GREEN ? 1 : 0;
        }
        parts.update(dt);
      }

      function draw(g, w, h, time) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#1A0707'); bg.addColorStop(1, '#3B0D0D');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // Sweeping spotlights.
        for (let k = 0; k < 2; k++) {
          const a = Math.sin(time * 0.5 + k * 2) * 0.35 + (k ? 0.3 : -0.3);
          g.save(); g.translate(w * (k ? 0.85 : 0.15), -20); g.rotate(a);
          const gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, 'rgba(255,237,213,.22)'); gr.addColorStop(1, 'rgba(255,237,213,0)');
          g.fillStyle = gr; g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.lineTo(120, h * 1.1); g.lineTo(-120, h * 1.1); g.closePath(); g.fill();
          g.restore();
        }
        // Stage floor + audience heads.
        g.fillStyle = '#2A0A0A'; g.fillRect(0, h * 0.8, w, h * 0.2);
        g.fillStyle = '#120404';
        for (let i = 0; i < 9; i++) { const x = (i + 0.5) * w / 9; g.beginPath(); g.arc(x, h * 0.93 + (i % 2) * 6, w / 22, Math.PI, 0); g.fill(); g.beginPath(); g.arc(x, h * 0.87 + (i % 2) * 6, w / 40, 0, Math.PI * 2); g.fill(); }
        // The stage hears you: a voice orb that pulses with every syllable,
        // a ring for the time used and contest timing lights.
        if (S.phase === 'speak') {
          const now = performance.now();
          const cx = w / 2, cy = h * 0.6, R = Math.min(w * 0.36, h * 0.17);
          const f = A.clamp(S.t / dur, 0, 1);
          const ringCol = blank ? '#E2E8F0' : ['#22C55E', '#22C55E', '#FACC15', '#EF4444'][S.lights];
          g.lineCap = 'round';
          g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,.07)';
          g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = ringCol; g.shadowColor = ringCol; g.shadowBlur = 14;
          g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke();
          g.shadowBlur = 0;
          // Ripples, one per syllable.
          S.ripples = S.ripples.filter((t0) => now - t0 < 800);
          for (const t0 of S.ripples) {
            const k = (now - t0) / 800;
            g.strokeStyle = `rgba(253,186,116,${(1 - k) * 0.55})`; g.lineWidth = 3;
            g.beginPath(); g.arc(cx, cy, R * (0.36 + k * 0.56), 0, Math.PI * 2); g.stroke();
          }
          // The orb (flashes red on a filler).
          S.flash = Math.max(0, S.flash - 0.04);
          const oR = R * 0.34 * (1 + S.lv * 0.38);
          const og = g.createRadialGradient(cx - oR * 0.3, cy - oR * 0.3, oR * 0.1, cx, cy, oR);
          og.addColorStop(0, S.flash > 0.05 ? '#FECACA' : '#FED7AA');
          og.addColorStop(1, S.flash > 0.05 ? '#DC2626' : '#EA580C');
          g.fillStyle = og; g.shadowColor = S.flash > 0.05 ? '#EF4444' : '#FB923C'; g.shadowBlur = 24 + S.lv * 30;
          g.beginPath(); g.arc(cx, cy, oR, 0, Math.PI * 2); g.fill();
          g.shadowBlur = 0;
          // Mic glyph.
          const m = oR * 0.42;
          g.fillStyle = '#fff';
          A.roundRect(g, cx - m * 0.38, cy - m * 0.95, m * 0.76, m * 1.3, m * 0.38); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, m * 0.16);
          g.beginPath(); g.arc(cx, cy - m * 0.1, m * 0.62, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
          g.beginPath(); g.moveTo(cx, cy + m * 0.52); g.lineTo(cx, cy + m * 0.85); g.stroke();
          if (S.flash > 0.4) { g.fillStyle = '#FCA5A5'; g.font = '900 18px DM Sans, sans-serif'; g.textAlign = 'center'; g.fillText('um!', cx + R * 0.62, cy - R * 0.62); }
          // Timing lights (green / yellow / red), like a speech contest.
          if (!blank) {
            ['#22C55E', '#FACC15', '#EF4444'].forEach((c, i) => {
              const on = S.lights > i;
              g.fillStyle = on ? c : 'rgba(255,255,255,.1)';
              if (on) { g.shadowColor = c; g.shadowBlur = 16; }
              g.beginPath(); g.arc(cx + (i - 1) * 30, cy + R + 34, 9, 0, Math.PI * 2); g.fill();
              g.shadowBlur = 0;
            });
          }
        }
        if (S.phase === 'spin') drawWheel(g, w / 2, h * 0.5, Math.min(w, h) * 0.34);
        if (S.phase === 'prep') {
          // Burning fuse.
          const left = Math.max(0, prep - (performance.now() - S.p0)) / prep;
          const y = h * 0.62;
          g.strokeStyle = 'rgba(255,255,255,.15)'; g.lineWidth = 6; g.lineCap = 'round';
          g.beginPath(); g.moveTo(w * 0.15, y); g.lineTo(w * 0.85, y); g.stroke();
          g.strokeStyle = '#FDBA74'; g.beginPath(); g.moveTo(w * 0.15, y); g.lineTo(w * 0.15 + w * 0.7 * left, y); g.stroke();
          const sx = w * 0.15 + w * 0.7 * left;
          if (Math.random() < 0.8) parts.burst(sx, y, { n: 2, colors: ['#FDE68A', '#F97316', '#FFFFFF'], speed: 90, ttl: 0.4, size: 2.5 });
        }
        // Voice glow on stage.
        if (S.phase === 'speak') {
          const rg = g.createRadialGradient(w / 2, h * 0.8, 10, w / 2, h * 0.8, w * 0.6);
          rg.addColorStop(0, `rgba(251,146,60,${0.12 + S.lv * 0.35})`); rg.addColorStop(1, 'rgba(251,146,60,0)');
          g.fillStyle = rg; g.fillRect(0, h * 0.4, w, h * 0.6);
        }
        parts.draw(g);
        if (blank && S.fog > 0) {
          g.fillStyle = `rgba(226,232,240,${S.fog * 0.92})`;
          g.fillRect(0, 0, w, h);
          g.fillStyle = `rgba(148,163,184,${S.fog * 0.6})`;
          for (let i = 0; i < 6; i++) { g.beginPath(); g.arc((i * 97 + time * 30) % (w + 100) - 50, h * (0.2 + 0.12 * i), 80, 0, Math.PI * 2); g.fill(); }
        }
      }
      function drawWheel(g, cx, cy, R) {
        const n = 8;
        g.save(); g.translate(cx, cy); g.rotate(S.spin);
        for (let i = 0; i < n; i++) {
          g.fillStyle = COLORS[i];
          g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, i * Math.PI * 2 / n, (i + 1) * Math.PI * 2 / n); g.closePath(); g.fill();
          g.save(); g.rotate((i + 0.5) * Math.PI * 2 / n); g.fillStyle = 'rgba(255,255,255,.9)';
          g.font = '900 15px DM Sans, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
          g.fillText(['STORY', 'OPINION', 'WHAT IF', 'CAMPUS', 'TECH', 'FOOD', 'FUTURE', 'WILD'][i], R - 14, 0); g.restore();
        }
        g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill();
        g.restore();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - R - 4); g.lineTo(cx - 14, cy - R - 28); g.lineTo(cx + 14, cy - R - 28); g.closePath(); g.fill();
      }

      function finish(lostToFog) {
        if (S.over) return;
        S.over = true;
        const v = api.voice.summary() || { speakMs: 0, durMs: 1, fillers: [], pauses: [], variety: 0, wpm: 0 };
        const speakPhase = Math.max(1, blank ? Math.min(v.durMs, dur) : v.durMs);
        const coverage = v.speakMs / speakPhase;
        const spoke = S.t;
        if (!blank) {
          if (S.landed && spoke >= GREEN) S.moments.push({ t: spoke, cls: 'great', title: 'Landed within the lights', text: `You finished at ${Math.floor(spoke / 60000)}:${String(Math.floor(spoke / 1000) % 60).padStart(2, '0')}, between green and red. That's contest timing.` });
          else if (S.early) S.moments.push({ t: spoke, cls: 'mistake', title: 'Stopped before the green light', text: 'Aim for at least a minute. Add an example or a story to fill it.', fix: 'hotseat', kind: 'dead' });
          else if (spoke > RED + 3000) S.moments.push({ t: RED, cls: 'inaccuracy', title: 'Ran past the red light', text: 'When the red light shows, finish your sentence and stop.' });
        }
        const fpm = v.fillers.length / Math.max(0.25, v.speakMs / 60000);
        const wpm = v.wpm || 0;
        const paceOk = wpm >= 110 && wpm <= 180 ? 1 : wpm >= 90 && wpm <= 205 ? 0.5 : 0;
        const varS = A.clamp((v.variety - 0.8) / 2, 0, 1);
        const shown = S.curves.filter((c) => c.done);
        const handled = shown.filter((c) => c.ok).length;
        const curveS = shown.length ? handled / shown.length : 1;
        const power = v.pauses.filter((p) => p.kind === 'power').length;
        let score = 300 * A.clamp((coverage - 0.3) / 0.55, 0, 1) + 250 * A.clamp(1 - fpm / 8, 0, 1) + 150 * paceOk + 100 * varS + 100 * curveS + (S.landed || blank ? 100 : 0);
        score = Math.round(score);
        const win = blank ? !lostToFog : false;
        let stars = score >= 850 ? 3 : score >= 700 ? 2 : score >= 500 ? 1 : 0;
        if (S.early) stars = Math.min(stars, 1);
        if (blank) stars = win ? (S.fog < 0.3 ? 3 : S.fog < 0.6 ? 2 : 1) : 0;
        if (win) api.slowmo(1200);
        const sq = (good, ok) => (good ? '🟩' : ok ? '🟨' : '🟥');
        const grid = sq(v.fillers.length === 0, v.fillers.length <= 2) + sq(paceOk === 1, paceOk > 0) + sq(power >= 2, power >= 1) + sq(v.variety >= 2, v.variety >= 1.3) + sq(S.landed, coverage > 0.6);
        const tg = o.target || {};
        const goalMet = (tg.coverage ? coverage * 100 >= tg.coverage : true) && (tg.curveballs ? handled >= tg.curveballs : true) && (tg.minSecs ? spoke >= tg.minSecs * 1000 : true);
        const res = {
          score, stars, win, goalMet, grid, allCurveballs: shown.length >= 2 && handled === shown.length,
          s2: blank ? (win ? 3.6 - Math.min(1.5, S.fog * 2) : 0.5) : S.early ? Math.min(1.5, A.cstar(score, [500, 700, 850])) : A.cstar(score, [500, 700, 850]),
          title: micdrop ? `Mic Drop #${A.micdropNum()}` : blank ? 'The Blank Mind' : 'Hot Seat',
          metrics: blank ? [{ label: 'fog cleared', value: Math.round((1 - S.fog) * 100) + '%' }, { label: 'talk time', value: Math.round(coverage * 100) + '%' }, { label: 'fillers', value: v.fillers.length }]
            : [{ label: 'spoke for', value: `${Math.floor(spoke / 60000)}:${String(Math.floor(spoke / 1000) % 60).padStart(2, '0')}` }, { label: 'fillers', value: v.fillers.length }, { label: micdrop ? 'your grid' : 'curveballs', value: micdrop ? grid : `${handled}/${shown.length || 0}` }],
          skills: { impromptu: A.clamp(coverage, 0, 1) * 0.6 + curveS * 0.4, fluency: A.clamp(1 - fpm / 8, 0, 1), pace: paceOk },
          moments: S.moments,
        };
        if (micdrop) res.share = () => A.shareMicDrop({ n: A.micdropNum(), grid, score });
        api.end(res);
      }

      const stage = api.stage({ update, draw });
      return {
        start() { stage.start(); if (micdrop || blank) { api.hud.prompt('<span style="font-size:20px">Today\'s prompt is…</span>', micdrop ? 'DAILY MIC DROP' : 'THE BLANK MIND'); } },
        stop() { offEvent(); offFrame(); stage.stop(); if (readyBtn) readyBtn.remove(); },
      };
    },
  };
})();
