// Living Audience: a cartoon crowd reacts to you live.
// A lively, clear voice (and, with the camera, looking at them) wins the room;
// a flat voice, fillers, mumbling or long silences lose it.
// Boss mode: The Heckler interrupts three times — keep your cool.
(function () {
  'use strict';
  const A = window.UXA;
  const SKIN = ['#F2C9A0', '#E0AC7E', '#C68A5E', '#A0663D', '#7A4A2A', '#5C3820'];
  const HAIR = ['#1F1611', '#3B2416', '#5B3A22', '#8A5A2B', '#C9A26B', '#2B2B33', '#6B2E2E'];
  const SHIRT = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#64748B', '#E11D48'];

  A.games.audience = {
    wantsCamera: true,
    how(o) {
      if (o.boss === 'heckler') return ['Talk about your topic to the crowd.', 'Three times, <b>the Heckler</b> will stand up and interrupt.', 'Answer straight away and stay calm — no "ums"!', 'Handle 2 of 3 and keep the room above 60% to win.'];
      return ['Talk to the crowd about the topic at the top.', 'A <b>lively, clear voice</b> wins them over.', 'Fillers, mumbling and a flat voice lose them — watch for phones! 📱', 'Hold a <b>pause after a strong line</b> and they lean in.'];
    },
    create(api) {
      const o = api.opts;
      const heckler = o.boss === 'heckler';
      const tough = o.diff >= 3 || heckler;
      const dur = (o.duration || (o.diff === 1 ? 45 : 60)) * 1000;
      const topic = o.topic || A.pick(A.TOPICS, api.rng);
      const r = A.rng(Date.now() & 0xffff);
      const S = { t: 0, att: 50, sum: 0, n: 0, peak: 50, over: false, lv: 0, eye: 0, eyeN: 0, eyeOn: false, away: 0, absent: 0, lastPower: -9999, claps: 0, ooh: 0, murmur: 0, heck: null, heckles: [], handled: 0, moments: [], fillers: 0 };
      const parts = new A.Particles(140);
      let cam = api.face; // null when playing voice-only
      // Build the crowd: back row smallest.
      const rows = [{ y: 0.31, s: 0.62, n: 7 }, { y: 0.49, s: 0.8, n: 6 }, { y: 0.68, s: 1.0, n: 5 }];
      const people = [];
      rows.forEach((row, ri) => {
        for (let i = 0; i < row.n; i++) {
          people.push({
            row: ri, x: (i + 0.5 + (ri === 1 ? 0.25 : 0) - (ri === 1 ? 0.125 : 0)) / row.n, y: row.y, s: row.s,
            skin: A.pick(SKIN, r), hair: A.pick(HAIR, r), shirt: A.pick(SHIRT, r), style: Math.floor(r() * 5), glasses: r() < 0.22,
            off: (r() - 0.5) * 0.3, blink: r() * 4, e: 0.5, tilt: 0, clap: 0, stand: 0,
          });
        }
      });
      if (heckler) {
        const at = [dur * 0.24, dur * 0.5, dur * 0.76];
        const qs = A.shuffle(A.HECKLES, r);
        S.heckles = at.map((t, i) => ({ at: t, q: qs[i], who: people[people.length - 1 - Math.floor(r() * 9)] }));
      }
      api.hud.prompt(A.esc(topic), heckler ? 'TOPIC · WATCH OUT FOR THE HECKLER' : 'TALK TO THE CROWD ABOUT');
      setTimeout(() => api.hud.clearPrompt && document.body.contains(api.root) && shrinkPrompt(), 6000);
      function shrinkPrompt() { const p = api.root.querySelector('.ga-prompt'); if (p) { p.style.fontSize = '14px'; p.style.padding = '8px 12px'; } }

      const offEvent = api.onEvent((e) => {
        if (S.over) return;
        if (e.type === 'filler') {
          S.fillers++;
          S.att = Math.max(0, S.att - 5); S.murmur = 1;
          api.sfx.murmur(); api.haptic('click');
          api.hud.float('*murmur*', '#F9A8D4', 60);
        } else if (e.type === 'pause' && e.kind === 'power' && S.lastLively > e.t0 - 2500) {
          S.att = Math.min(100, S.att + 5); S.ooh = 1; S.lastPower = S.t;
          api.hud.float('Ooh…', '#FBCFE8', 30);
          S.moments.push({ t: e.t0, cls: 'brilliant', title: 'The room leaned in', text: 'You paused right after a lively line and the crowd hung on your next word.' });
        } else if (e.type === 'deadAir') {
          S.att = Math.max(0, S.att - 6);
        }
      });
      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        S.t = L.t;
        S.lv = L.speaking ? L.level : S.lv * 0.92;
        const vn = A.clamp((L.variety - 1.0) / 2.0, 0, 1);
        let d = tough ? -2.6 : -1.6;
        if (L.speaking) {
          d += (3.2 + 4 * vn) * (tough ? 0.85 : 1);
          if (L.level < 0.22) d -= 3;
          if (vn > 0.5) S.lastLively = L.t;
        } else if (L.silenceMs > 2500) d -= 7;
        if (L.monotone) d -= 4;
        // Eye contact from the camera (if on). If the camera can't see a face in
        // the first 6 s (phone held low, dark room) or the face model fails,
        // fall back to voice only instead of punishing the speaker.
        if (cam && !cam.seen && (cam.failed || L.t > (cam.waiting ? 25000 : 6000))) {
          cam.stop(); // save the battery
          cam = null; S.eyeN = 0; S.eye = 0;
          api.hud.float('Can\'t see you — voice only', 'rgba(255,255,255,.8)', 22);
        }
        const f = cam && cam.last;
        const fresh = f && performance.now() - f.at < 1500;
        if (cam && fresh) {
          const facing = f.present && Math.abs(f.yaw) < 20 && Math.abs(f.pitch) < 18;
          S.eyeOn = facing;
          S.eyeN++; if (facing) S.eye++;
          if (facing) { d += 2.5; S.away = 0; S.absent = 0; if (f.smile > 0.6) d += 0.6; }
          else if (f.present) { S.away += 20; S.absent = 0; if (S.away > 1200) d -= 5; }
          else { S.absent += 20; if (S.absent > 1500) d -= 3; }
        } else S.eyeOn = false;
        S.att = A.clamp(S.att + d * 0.02, 0, 100);
        S.sum += S.att; S.n++;
        S.peak = Math.max(S.peak, S.att);
        // The Heckler.
        for (const h of S.heckles) {
          if (!h.shown && L.t >= h.at) {
            h.shown = true; h.t0 = L.t; h.f0 = S.fillers; h.maxSil = 0; h.spoke = false;
            h.who.stand = 1; S.heck = h;
            api.hud.card(`"${h.q}"`, 'HECKLER', 2600);
            api.sfx.murmur();
          }
          if (h.shown && !h.done) {
            if (L.speaking) h.spoke = true;
            if (L.t - h.t0 > 600) h.maxSil = Math.max(h.maxSil, L.silenceMs);
            if (L.t - h.t0 > 4500) {
              h.done = true; h.who.stand = 0; S.heck = null;
              h.ok = h.spoke && h.maxSil < 2600 && S.fillers - h.f0 <= 1;
              if (h.ok) {
                S.handled++; S.att = Math.min(100, S.att + 10); S.claps = 1.6;
                api.hud.float('Heckler hushed! 👏', '#86EFAC', 36); api.sfx.cheer(); api.haptic('success');
                S.moments.push({ t: h.t0, cls: 'great', title: 'Handled the heckler', text: `"${h.q}" — you answered calmly and kept going.` });
              } else {
                S.att = Math.max(0, S.att - 15); S.murmur = 1.5;
                api.hud.float('The heckler wins this one', '#FCA5A5', 36); api.sfx.fail(); api.haptic('heavy');
                S.moments.push({ t: h.t0, cls: 'mistake', title: 'Rattled by the heckler', text: `"${h.q}" — answer right away, even with a short line: "Great question. Here's why…"`, fix: 'hotseat' });
              }
            }
          }
        }
        if (L.t >= dur) finish();
      });

      function update(dt) {
        if (S.over) return;
        api.hud.timer(1 - S.t / dur);
        api.hud.score(Math.round(S.att) + '%', 'ROOM');
        S.ooh = Math.max(0, S.ooh - dt * 0.8);
        S.murmur = Math.max(0, S.murmur - dt * 0.9);
        if (S.claps > 0) {
          S.claps = Math.max(0, S.claps - dt);
          if (Math.random() < 0.5) {
            const p = A.pick(people);
            parts.burst(p.x * W, (p.y + 0.06 * p.s) * H, { n: 3, colors: ['#FDE68A', '#FBCFE8', '#FFFFFF'], speed: 80, ttl: 0.5, size: 3, gravity: 60 });
          }
        }
        const time = S.t / 1000;
        for (const p of people) {
          const noise = Math.sin(time * 0.7 + p.x * 9 + p.row * 3) * 0.08;
          const target = A.clamp(S.att / 100 + p.off + noise, 0, 1);
          p.e += (target - p.e) * Math.min(1, dt * 1.6);
          p.blink -= dt;
          if (p.blink < -0.12) p.blink = 2 + Math.random() * 4;
          p.tilt += ((p.e < 0.4 ? Math.sin(time * 0.5 + p.x * 7) * 0.22 : 0) - p.tilt) * Math.min(1, dt * 2);
          p.clap = S.claps > 0 && p.e > 0.45 ? (p.clap + dt * 14) : 0;
        }
        parts.update(dt);
      }
      let W = 360, H = 640;
      function draw(g, w, h, time) {
        W = w; H = h;
        // Hall.
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#1B0717'); bg.addColorStop(0.6, '#3A0F33'); bg.addColorStop(1, '#14050F');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // Warm house lights that brighten with attention.
        const glow = g.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.45, w * 0.9);
        glow.addColorStop(0, `rgba(244,114,182,${0.06 + S.att / 100 * 0.22})`); glow.addColorStop(1, 'rgba(244,114,182,0)');
        g.fillStyle = glow; g.fillRect(0, 0, w, h);
        // Rows of seats.
        rows.forEach((row) => {
          g.fillStyle = 'rgba(0,0,0,.35)';
          A.roundRect(g, w * 0.02, (row.y + 0.07 * row.s) * h, w * 0.96, 22 * row.s, 10); g.fill();
        });
        for (const p of people) drawPerson(g, p, time);
        parts.draw(g);
        // Stage edge (you are here).
        g.fillStyle = '#2B0B24'; g.fillRect(0, h * 0.84, w, h * 0.16);
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, h * 0.84, w, 3);
        // Room meter.
        const mx = w * 0.08, my = h * 0.86, mw = w * 0.84;
        g.fillStyle = 'rgba(0,0,0,.4)'; A.roundRect(g, mx, my, mw, 12, 6); g.fill();
        const mg = g.createLinearGradient(mx, 0, mx + mw, 0);
        mg.addColorStop(0, '#EF4444'); mg.addColorStop(0.5, '#FACC15'); mg.addColorStop(1, '#22C55E');
        g.fillStyle = mg; A.roundRect(g, mx, my, Math.max(12, mw * S.att / 100), 12, 6); g.fill();
        if (cam) {
          g.fillStyle = S.eyeOn ? '#86EFAC' : 'rgba(255,255,255,.4)';
          g.font = '800 12px DM Sans, sans-serif'; g.textAlign = 'left';
          g.fillText(S.eyeOn ? '👁 Eye contact' : cam.seen ? '👁 Look at the crowd' : '👁 Getting the camera ready…', mx, my - 8);
        }
      }
      function drawPerson(g, p, time) {
        const s = p.s * Math.min(W, H * 0.6) / 300;
        const x = p.x * W;
        const lean = p.e > 0.75 ? 1 : 0;
        const nod = p.e > 0.75 ? Math.sin(time * 5 + p.x * 10) * 1.5 : 0;
        const stand = p.stand ? -26 * s : 0;
        const y = p.y * H + stand + nod;
        g.save();
        g.translate(x, y);
        if (p.stand) { g.shadowColor = '#EF4444'; g.shadowBlur = 20; }
        // Body.
        g.fillStyle = p.shirt;
        g.beginPath(); g.moveTo(-26 * s, 40 * s); g.quadraticCurveTo(-24 * s, 12 * s, 0, 10 * s); g.quadraticCurveTo(24 * s, 12 * s, 26 * s, 40 * s); g.closePath(); g.fill();
        g.shadowBlur = 0;
        // Head (leans in when engaged, tilts when bored).
        g.save();
        g.translate(0, (lean ? 2 : 0) * s);
        g.rotate(p.tilt);
        const hs = (lean ? 1.05 : 1) * s;
        g.fillStyle = p.skin;
        g.beginPath(); g.arc(-15 * hs, -4 * hs, 4 * hs, 0, Math.PI * 2); g.arc(15 * hs, -4 * hs, 4 * hs, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(0, -6 * hs, 15 * hs, 17 * hs, 0, 0, Math.PI * 2); g.fill();
        // Hair.
        g.fillStyle = p.hair;
        if (p.style === 0) { g.beginPath(); g.ellipse(0, -16 * hs, 15.5 * hs, 9 * hs, 0, Math.PI, 0); g.fill(); }
        else if (p.style === 1) { g.beginPath(); g.ellipse(0, -14 * hs, 16 * hs, 11 * hs, 0, Math.PI, 0); g.fill(); g.fillRect(-16 * hs, -14 * hs, 5 * hs, 22 * hs); g.fillRect(11 * hs, -14 * hs, 5 * hs, 22 * hs); }
        else if (p.style === 2) { for (let k = -2; k <= 2; k++) { g.beginPath(); g.arc(k * 6 * hs, -19 * hs + Math.abs(k) * 2 * hs, 6 * hs, 0, Math.PI * 2); g.fill(); } }
        else if (p.style === 3) { g.beginPath(); g.ellipse(0, -16 * hs, 15 * hs, 8 * hs, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(0, -26 * hs, 6 * hs, 0, Math.PI * 2); g.fill(); }
        // Phone glow when lost.
        const lost = p.e < 0.25;
        if (lost) { g.fillStyle = 'rgba(96,165,250,.28)'; g.beginPath(); g.ellipse(0, -2 * hs, 14 * hs, 15 * hs, 0, 0, Math.PI * 2); g.fill(); }
        // Eyes.
        const ey = -7 * hs;
        const blink = p.blink < 0;
        g.strokeStyle = '#1D1420'; g.fillStyle = '#1D1420'; g.lineCap = 'round'; g.lineWidth = 2 * hs;
        if (blink || p.e < 0.1) {
          g.beginPath(); g.moveTo(-8 * hs, ey); g.lineTo(-3 * hs, ey); g.moveTo(3 * hs, ey); g.lineTo(8 * hs, ey); g.stroke();
        } else if (lost) {
          g.beginPath(); g.arc(-5.5 * hs, ey + 2 * hs, 1.8 * hs, 0, Math.PI * 2); g.arc(5.5 * hs, ey + 2 * hs, 1.8 * hs, 0, Math.PI * 2); g.fill();
        } else if (p.e < 0.42) {
          g.beginPath(); g.moveTo(-8.5 * hs, ey); g.lineTo(-2.5 * hs, ey + 1); g.moveTo(2.5 * hs, ey + 1); g.lineTo(8.5 * hs, ey); g.stroke();
          g.beginPath(); g.arc(-5.5 * hs, ey + 1.5 * hs, 1.5 * hs, 0, Math.PI); g.arc(5.5 * hs, ey + 1.5 * hs, 1.5 * hs, 0, Math.PI); g.fill();
        } else {
          const big = p.e > 0.75 ? 1.25 : 1;
          g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-5.5 * hs, ey, 3.6 * hs * big, 4 * hs * big, 0, 0, Math.PI * 2); g.ellipse(5.5 * hs, ey, 3.6 * hs * big, 4 * hs * big, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#1D1420'; g.beginPath(); g.arc(-5.2 * hs, ey + 0.5 * hs, 2.1 * hs, 0, Math.PI * 2); g.arc(5.8 * hs, ey + 0.5 * hs, 2.1 * hs, 0, Math.PI * 2); g.fill();
        }
        if (p.glasses && !lost) { g.strokeStyle = '#111'; g.lineWidth = 1.4 * hs; g.beginPath(); g.arc(-5.5 * hs, ey, 5 * hs, 0, Math.PI * 2); g.moveTo(10.5 * hs, ey); g.arc(5.5 * hs, ey, 5 * hs, 0, Math.PI * 2); g.moveTo(-0.5 * hs, ey); g.lineTo(0.5 * hs, ey); g.stroke(); }
        // Mouth.
        g.strokeStyle = '#7F1D1D'; g.lineWidth = 2 * hs; g.fillStyle = '#7F1D1D';
        const my = 4 * hs;
        const yawn = p.e < 0.4 && p.e > 0.25 && Math.sin(time * 0.9 + p.x * 13) > 0.92;
        if (p.stand) { g.beginPath(); g.ellipse(0, my + 1 * hs, 4 * hs, 3.4 * hs, 0, 0, Math.PI * 2); g.fill(); }
        else if (yawn) { g.beginPath(); g.ellipse(0, my + 1 * hs, 3.2 * hs, 4.6 * hs, 0, 0, Math.PI * 2); g.fill(); }
        else if (S.ooh > 0.3 && p.e > 0.5) { g.beginPath(); g.ellipse(0, my + 1 * hs, 2.6 * hs, 3 * hs, 0, 0, Math.PI * 2); g.fill(); }
        else if (p.e > 0.68) { g.beginPath(); g.arc(0, my - 2 * hs, 5 * hs, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
        else if (p.e > 0.4) { g.beginPath(); g.moveTo(-4 * hs, my + 1 * hs); g.lineTo(4 * hs, my + 1 * hs); g.stroke(); }
        else { g.beginPath(); g.arc(0, my + 5 * hs, 4.5 * hs, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke(); }
        g.restore();
        // Phone in hand.
        if (lost) {
          g.fillStyle = '#0F172A'; A.roundRect(g, -7 * s, 18 * s, 14 * s, 20 * s, 3 * s); g.fill();
          g.fillStyle = '#60A5FA'; A.roundRect(g, -5.5 * s, 20 * s, 11 * s, 15 * s, 2 * s); g.fill();
        }
        // Clapping hands.
        if (p.clap) {
          const sep = Math.abs(Math.sin(p.clap)) * 8 * s;
          g.fillStyle = p.skin;
          g.beginPath(); g.arc(-sep - 4 * s, 24 * s, 5 * s, 0, Math.PI * 2); g.arc(sep + 4 * s, 24 * s, 5 * s, 0, Math.PI * 2); g.fill();
        }
        if (p.stand) {
          g.fillStyle = '#EF4444'; g.font = `900 ${Math.round(14 * s)}px DM Sans, sans-serif`; g.textAlign = 'center';
          g.fillText('!', 0, -36 * s);
        }
        g.restore();
      }

      function finish() {
        if (S.over) return;
        S.over = true;
        const avg = S.n ? Math.round(S.sum / S.n) : 0;
        const v = api.voice.summary() || {};
        const eyePct = cam && S.eyeN ? Math.round(S.eye / S.eyeN * 100) : null;
        const win = heckler ? S.handled >= 2 && avg >= 60 : false;
        let stars = avg >= 82 ? 3 : avg >= 70 ? 2 : avg >= 55 ? 1 : 0;
        if (heckler) stars = win ? (S.handled === 3 ? 3 : 2) : 0;
        if (avg >= 75) A.sfx.cheer();
        const tg = o.target || {};
        api.end({
          score: Math.round(avg * 10 + S.handled * 100 + (S.peak >= 95 ? 50 : 0)), stars, win, attention: avg,
          goalMet: tg.attention ? avg >= tg.attention : true,
          scoreLabel: `YOU HELD ${avg}% OF THE ROOM`,
          metrics: [{ label: 'room held', value: avg + '%' }, heckler ? { label: 'heckles handled', value: `${S.handled}/3` } : { label: 'peak', value: Math.round(S.peak) + '%' }, eyePct != null ? { label: 'eye contact', value: eyePct + '%' } : { label: 'fillers', value: (v.fillers || []).length }],
          skills: { presence: avg / 100, variety: A.clamp(((v.variety || 0) - 0.8) / 2.4, 0, 1), projection: A.clamp(v.levelAvg || 0, 0, 1) },
          moments: S.moments.slice(0, 5),
        });
      }
      const stage = api.stage({ update, draw });
      return { start() { stage.start(); }, stop() { offEvent(); offFrame(); stage.stop(); } };
    },
  };
})();
