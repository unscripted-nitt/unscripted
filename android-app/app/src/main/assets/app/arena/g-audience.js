// Living Audience: five people react to you, live.
// A lively, clear voice (and, with the camera, looking at them) wins the room;
// a flat voice, fillers, mumbling or long silences lose it.
//
// Few people, drawn big, so every face reads clearly. Each has a personality:
// they blink, look around, whisper to each other, check their phones, yawn,
// cross their arms… or lean in, nod, gasp at a power pause, do the wave and
// give you a standing ovation at 100%.
//
// Boss: The Heckler (the skeptic in the back) stands up three times. Answer
// straight away, calmly, without "um"s.
(function () {
  'use strict';
  const A = window.UXA;
  const TAU = Math.PI * 2;

  // The cast. x/y are fractions of the stage; s is scale.
  const CAST = [
    { name: 'Riya', kind: 'eager', x: 0.18, y: 0.66, s: 1, skin: '#C68642', hair: '#1F1209', style: 'long', shirt: '#F472B6', glasses: false },
    { name: 'Arjun', kind: 'phone', x: 0.5, y: 0.68, s: 1.06, skin: '#8D5524', hair: '#140C07', style: 'short', shirt: '#38BDF8', glasses: false },
    { name: 'Meera', kind: 'friendly', x: 0.82, y: 0.66, s: 1, skin: '#E0AC69', hair: '#5B3A22', style: 'bun', shirt: '#FACC15', glasses: true },
    { name: 'Vikram', kind: 'skeptic', x: 0.33, y: 0.43, s: 0.84, skin: '#A0663D', hair: '#2B2B33', style: 'cap', shirt: '#EF4444', glasses: false },
    { name: 'Sana', kind: 'sleepy', x: 0.67, y: 0.43, s: 0.84, skin: '#F1C27D', hair: '#3B2416', style: 'curly', shirt: '#A78BFA', glasses: false },
  ];
  const OFFSET = { eager: 0.12, friendly: 0.08, phone: -0.05, sleepy: -0.08, skeptic: -0.14 };

  A.games.audience = {
    wantsCamera: true,
    how(o) {
      if (o.boss === 'heckler') return [
        'Talk about your topic to the room.',
        'Three times, <b>the Heckler</b> stands up and interrupts. Answer straight away!',
        'Stay calm, no "ums". Handle 2 of 3 and keep the room above 60%.',
      ];
      return [
        'Talk to the room about the topic at the top.',
        'A <b>lively, clear voice</b> wins them over. Fillers and a flat voice lose them.',
        'Hold a <b>pause after a strong line</b> and watch them lean in.',
      ];
    },
    create(api) {
      const o = api.opts;
      const heckler = o.boss === 'heckler';
      const tough = o.diff >= 3 || heckler;
      const dur = (o.duration || 90) * 1000;
      const r = api.rng;
      let topic = o.topic || A.pick(A.TOPICS, r);
      const S = {
        t: 0, att: 50, sum: 0, n: 0, peak: 50, over: false, lv: 0, lastLively: -9999,
        eye: 0, eyeN: 0, eyeOn: false, away: 0, absent: 0,
        lastSlow: -99999, waveAt: -99999, waveT: -1, ovation: false, ovT: 0, gaspT: -1, confused: 0,
        whisper: null, nextWhisper: 9000, heck: null, heckles: [], handled: 0, moments: [], fillers: 0, wince: 0,
      };
      const parts = new A.Particles(160);
      let cam = api.face;
      const people = CAST.map((c, i) => ({
        ...c, i, e: 0.5, blink: 1 + r() * 3, blinkOn: 0, look: 0, lookT: 0, lean: 0, nod: 0, stand: 0,
        pose: 'rest', poseT: 0, next: 2 + r() * 3, joy: 0, gasp: 0, armsUp: 0, yawn: 0, phone: 0, whisper: 0, confused: 0, blush: 0,
      }));
      const skeptic = people.find((p) => p.kind === 'skeptic');

      const top = document.createElement('div');
      top.className = 'ga-topic';
      top.innerHTML = `<small>${heckler ? 'TOPIC · WATCH OUT FOR THE HECKLER' : 'TALK TO THE ROOM ABOUT · TAP TO CHANGE'}</small><span>${A.esc(topic)}</span>`;
      if (!heckler) top.addEventListener('click', () => { topic = A.pick(A.TOPICS, r); top.querySelector('span').textContent = topic; api.haptic('tick'); if (api.setTopic) api.setTopic(topic); });
      api.root.appendChild(top);
      if (api.setTopic) api.setTopic(topic);

      if (heckler) {
        const at = [dur * 0.22, dur * 0.5, dur * 0.76];
        const qs = A.shuffle(A.HECKLES, r);
        S.heckles = at.map((t, i) => ({ at: t, q: qs[i] }));
      }

      const offEvent = api.onEvent((e) => {
        if (S.over) return;
        if (e.type === 'filler') {
          S.fillers++;
          if (S.t > api.warmMs) S.att = Math.max(0, S.att - 5);
          S.wince = 1;
          api.sfx.murmur(); api.haptic('click');
        } else if (e.type === 'pause' && e.kind === 'power' && S.lastLively > e.t0 - 2500) {
          S.att = Math.min(100, S.att + 6);
          S.gaspT = 0;
          if (S.t - S.lastSlow > 12000) { S.lastSlow = S.t; api.slowmo(1500, 'POWER PAUSE'); } else api.sfx.ooh();
          if (S.moments.length < 6) S.moments.push({ t: e.t0, cls: 'brilliant', title: 'The room leaned in', text: 'You paused right after a lively line and the whole room hung on your next word.' });
        } else if (e.type === 'deadAir') {
          S.att = Math.max(0, S.att - 6);
          S.confused = 2;
        }
      });

      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        S.t = L.t;
        S.lv = L.speaking ? L.level : S.lv * 0.92;
        const warm = L.t < api.warmMs;
        const vn = A.clamp((L.variety - 1.0) / 2.0, 0, 1);
        let d = tough ? -2.6 : -1.6;
        if (L.speaking) {
          d += (3.2 + 4 * vn) * (tough ? 0.85 : 1);
          if (L.level < 0.22) d -= 3;
          if (vn > 0.5) S.lastLively = L.t;
        } else if (L.silenceMs > 2500) d -= 7;
        if (L.monotone) d -= 4;
        // Eye contact from the camera, with a voice-only fallback.
        if (cam && !cam.seen && (cam.failed || L.t > (cam.waiting ? 25000 : 6000))) {
          cam.stop(); cam = null; S.eyeN = 0; S.eye = 0;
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
        // The warm-up never loses the room.
        if (warm) d = Math.max(d, 0.5);
        S.att = A.clamp(S.att + d * 0.02, 0, 100);
        S.sum += S.att; S.n++;
        S.peak = Math.max(S.peak, S.att);
        // The wave when you win the room; a standing ovation at the top.
        if (S.att >= 90 && L.t - S.waveAt > 15000) { S.waveAt = L.t; S.waveT = 0; api.sfx.cheer(); api.haptic('success'); api.hud.float('The wave! 🙌', '#FDE68A', 28); }
        if (!S.ovation && S.att >= 98) {
          S.ovation = true; S.ovT = 0;
          api.sfx.cheer(); api.haptic('celebrate'); A.confetti(0.8);
          api.hud.float('STANDING OVATION!', '#FDE68A', 26);
          if (S.moments.length < 6) S.moments.push({ t: L.t, cls: 'brilliant', title: 'Standing ovation', text: 'You had the whole room with you. That\'s presence.' });
        } else if (S.ovation && S.att < 90) S.ovation = false;
        // The Heckler.
        for (const h of S.heckles) {
          if (!h.shown && L.t >= h.at) {
            h.shown = true; h.t0 = L.t; h.f0 = S.fillers; h.maxSil = 0; h.spoke = false;
            S.heck = h; api.sfx.murmur(); api.haptic('heavy');
          }
          if (h.shown && !h.done) {
            if (L.speaking && L.t - h.t0 > 900) h.spoke = true;
            if (L.t - h.t0 > 1200) h.maxSil = Math.max(h.maxSil, L.silenceMs);
            if (L.t - h.t0 > 5200) {
              h.done = true; S.heck = null;
              h.ok = h.spoke && h.maxSil < 2600 && S.fillers - h.f0 <= 1;
              if (h.ok) {
                S.handled++; S.att = Math.min(100, S.att + 10); skeptic.blush = 1.5;
                api.hud.float('Heckler hushed! 👏', '#86EFAC', 36); api.sfx.cheer(); api.haptic('success');
                api.hud.shake();
                S.moments.push({ t: h.t0, cls: 'great', title: 'Handled the heckler', text: `"${h.q}" — you answered calmly and kept going.` });
              } else {
                S.att = Math.max(0, S.att - 15);
                api.hud.float('The heckler wins this one', '#FCA5A5', 36); api.sfx.fail(); api.haptic('heavy');
                S.moments.push({ t: h.t0, cls: 'mistake', title: 'Rattled by the heckler', text: `"${h.q}" — answer right away, even with a short line: "Great question. Here's why…"`, fix: 'hotseat' });
              }
            }
          }
        }
        if (L.t >= dur && !S.over) api.wrapUp(finish);
      });

      /* ---------- behaviour ---------- */
      // Content, live: the room follows what you say, not just how (offline speech-to-text).
      // Nonsense gets puzzled looks; mentions of the topic make people lean in.
      const asr = api.asr || null;
      let lastHeard = 0, nextSense = 6000;
      function senseCheck() {
        if (!asr || !asr.on || !A.Judge || S.t < nextSense) return;
        nextSense = S.t + 4000;
        const heard = asr.heard();
        if (heard.length - lastHeard < 6) return;
        const recent = heard.slice(-22).map((x) => A.Judge.norm(x.w)).filter((w) => w && w !== '[unk]');
        lastHeard = heard.length;
        if (recent.length < 8) return;
        const fn = recent.filter((w) => A.Judge.isFunc(w)).length / recent.length;
        const lex = A.Judge.topicLexicon(topic);
        const onTopic = recent.some((w) => lex.keys.has(A.Judge.stem(w)) || lex.related.has(A.Judge.stem(w)));
        if (fn < 0.12) {
          // Words, but no sentences: the room is lost.
          S.att = Math.max(0, S.att - 8);
          S.confused = 3;
          if (!S.nonsenseNoted && S.moments.length < 6) { S.nonsenseNoted = true; S.moments.push({ t: S.t, cls: 'mistake', title: 'The room got lost', text: 'Those were separate words, not sentences, so the audience couldn\'t follow.', kind: 'random' }); }
        } else if (onTopic && S.t > api.warmMs) {
          S.att = Math.min(100, S.att + 2);
        }
      }

      function update(dt) {
        if (S.over) return;
        senseCheck();
        api.hud.timer(1 - S.t / dur);
        api.hud.score(Math.round(S.att) + '%', 'ROOM');
        const time = S.t / 1000;
        S.wince = Math.max(0, S.wince - dt * 1.5);
        S.confused = Math.max(0, S.confused - dt);
        if (S.waveT >= 0) { S.waveT += dt; if (S.waveT > 2.2) S.waveT = -1; }
        if (S.gaspT >= 0) { S.gaspT += dt; if (S.gaspT > 1.8) S.gaspT = -1; }
        if (S.ovation) S.ovT += dt;
        // Bored people whisper to each other now and then.
        if (!S.whisper && S.att < 45 && S.t > S.nextWhisper) {
          const pair = r() < 0.5 ? [people[0], people[3]] : [people[2], people[4]];
          S.whisper = { a: pair[0], b: pair[1], t: 0 };
          S.nextWhisper = S.t + 7000 + r() * 5000;
        }
        if (S.whisper) { S.whisper.t += dt; if (S.whisper.t > 2.2) S.whisper = null; }
        for (const p of people) {
          const noise = Math.sin(time * 0.6 + p.i * 2.1) * 0.06;
          const target = A.clamp(S.att / 100 + OFFSET[p.kind] + noise, 0, 1);
          p.e += (target - p.e) * Math.min(1, dt * 1.4);
          // Blink every few seconds.
          p.blink -= dt;
          if (p.blink <= 0) { p.blinkOn = 0.13; p.blink = 2 + r() * 4; }
          if (p.blinkOn > 0) p.blinkOn -= dt;
          // Idle behaviour chosen from how engaged they are.
          p.poseT += dt; p.next -= dt;
          if (p.next <= 0) {
            p.next = 2.5 + r() * 3.5;
            const e = p.e;
            if (e > 0.72) p.pose = r() < 0.5 ? 'nod' : 'rest';
            else if (e > 0.45) p.pose = r() < 0.3 ? 'look' : 'rest';
            else if (p.kind === 'phone') p.pose = 'phone';
            else if (p.kind === 'sleepy') p.pose = r() < 0.6 ? 'yawn' : 'look';
            else if (p.kind === 'skeptic') p.pose = 'arms';
            else p.pose = r() < 0.6 ? 'look' : 'rest';
            p.poseT = 0;
            if (p.pose === 'look') p.lookT = (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.4);
          }
          const engaged = p.e > 0.7;
          const sm = Math.min(1, dt * 5);
          p.lean += ((engaged ? 1 : p.e < 0.3 ? -0.6 : 0) - p.lean) * Math.min(1, dt * 2);
          p.joy += ((p.e - 0.45) * 2 - p.joy) * sm;
          p.look += ((p.pose === 'look' ? p.lookT : 0) - p.look) * sm;
          p.phone += ((p.pose === 'phone' && p.e < 0.45 ? 1 : 0) - p.phone) * sm;
          p.yawn = p.pose === 'yawn' && p.e < 0.45 ? Math.max(0, Math.sin(Math.min(1, p.poseT / 1.6) * Math.PI)) : p.yawn * 0.85;
          p.nod = p.pose === 'nod' ? Math.sin(p.poseT * 7) * Math.max(0, 1 - p.poseT / 1.5) : 0;
          // Big moments override idle behaviour.
          const order = [3, 0, 1, 2, 4].indexOf(p.i);
          const g0 = S.gaspT >= 0 ? A.clamp((S.gaspT - order * 0.12) / 0.25, 0, 1) * A.clamp((1.8 - S.gaspT) / 0.5, 0, 1) : 0;
          p.gasp += (g0 - p.gasp) * Math.min(1, dt * 10);
          const w0 = S.waveT >= 0 ? Math.max(0, Math.sin(A.clamp((S.waveT - p.x * 1.2) / 0.6, 0, 1) * Math.PI)) : 0;
          const ov = S.ovation ? 1 : 0;
          p.armsUp += (Math.max(w0, ov) - p.armsUp) * Math.min(1, dt * 10);
          const standing = ov || (S.heck && p === skeptic) ? 1 : w0 * 0.5;
          p.stand += (standing - p.stand) * Math.min(1, dt * 4);
          p.whisper = S.whisper && (S.whisper.a === p || S.whisper.b === p) ? Math.min(1, p.whisper + dt * 4) : Math.max(0, p.whisper - dt * 4);
          p.confused = S.confused > 0 && (p.i === 1 || p.i === 4) ? Math.min(1, p.confused + dt * 4) : Math.max(0, p.confused - dt * 3);
          p.blush = Math.max(0, p.blush - dt * 0.4);
        }
        if (S.ovation && Math.random() < 0.3) parts.burst(W * (0.1 + Math.random() * 0.8), H * 0.3, { n: 2, colors: ['#FDE047', '#F472B6', '#38BDF8', '#86EFAC'], speed: 60, gravity: 80, ttl: 1.2, size: 4 });
        parts.update(dt);
      }

      /* ---------- drawing ---------- */
      let W = 360, H = 640;
      function draw(g, w, h, time) {
        W = w; H = h;
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#1A0716'); bg.addColorStop(0.55, '#3A0F33'); bg.addColorStop(1, '#140510');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // House lights brighten as you win the room.
        const glow = g.createRadialGradient(w / 2, h * 0.5, 20, w / 2, h * 0.5, w * 0.95);
        glow.addColorStop(0, `rgba(251,207,232,${0.05 + S.att / 100 * 0.22})`); glow.addColorStop(1, 'rgba(251,207,232,0)');
        g.fillStyle = glow; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.03)';
        for (let i = 0; i < 6; i++) g.fillRect(i * w / 6 + 6, h * 0.16, w / 6 - 12, h * 0.14);
        const u = Math.min(w, h * 0.62) / 320;
        // Back row, then front row (front overlaps back).
        [3, 4].forEach((i) => drawPerson(g, people[i], u, time));
        [0, 1, 2].forEach((i) => drawPerson(g, people[i], u, time));
        parts.draw(g);
        if (S.whisper && S.whisper.t > 0.3 && S.whisper.t < 2) {
          const a = S.whisper.a;
          bubble(g, a.x * w + 30 * u, a.y * h - 70 * u * a.s, 'psst…', u, 'rgba(255,255,255,.88)', '#4A1D3F', 110);
        }
        if (S.heck) {
          const p = skeptic;
          const k = A.clamp((S.t - S.heck.t0) / 400, 0, 1);
          g.save(); g.globalAlpha = k;
          bubble(g, p.x * w, p.y * h - 110 * u * p.s - p.stand * 40 * u, `"${S.heck.q}"`, u, '#FFFFFF', '#1D1420', w - 40);
          g.restore();
          const left = Math.max(0, 5.2 - (S.t - S.heck.t0) / 1000);
          g.fillStyle = '#FCA5A5'; g.font = '900 13px DM Sans, sans-serif'; g.textAlign = 'center';
          g.fillText(`Answer now · ${Math.ceil(left)}`, w / 2, h * 0.82);
        }
        g.fillStyle = '#2B0B24'; g.fillRect(0, h * 0.84, w, h * 0.16);
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, h * 0.84, w, 3);
        const mx = w * 0.08, my = h * 0.865, mw = w * 0.84;
        g.fillStyle = 'rgba(0,0,0,.4)'; A.roundRect(g, mx, my, mw, 12, 6); g.fill();
        const mg = g.createLinearGradient(mx, 0, mx + mw, 0);
        mg.addColorStop(0, '#EF4444'); mg.addColorStop(0.5, '#FACC15'); mg.addColorStop(1, '#22C55E');
        g.fillStyle = mg; A.roundRect(g, mx, my, Math.max(12, mw * S.att / 100), 12, 6); g.fill();
        if (cam) {
          g.fillStyle = S.eyeOn ? '#86EFAC' : 'rgba(255,255,255,.4)';
          g.font = '800 12px DM Sans, sans-serif'; g.textAlign = 'left';
          g.fillText(S.eyeOn ? '👁 Eye contact' : cam.seen ? '👁 Look at the room' : '👁 Getting the camera ready…', mx, my - 8);
        }
        if (S.t < api.warmMs) {
          g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '800 12px DM Sans, sans-serif'; g.textAlign = 'right';
          g.fillText('Warm-up', mx + mw, my - 8);
        }
      }

      function bubble(g, x, y, text, u, bgc, fg, maxW) {
        g.font = `800 ${Math.round(14 * Math.max(0.9, Math.min(1.2, u)))}px DM Sans, sans-serif`;
        const lines = wrap(g, text, maxW - 24);
        const lh = 18 * Math.max(0.9, Math.min(1.2, u));
        const bw = Math.min(maxW, Math.max(...lines.map((l) => g.measureText(l).width)) + 24), bh = lines.length * lh + 14;
        const bx = Math.max(10, Math.min(W - bw - 10, x - bw / 2)), by = y - bh;
        g.fillStyle = bgc; A.roundRect(g, bx, by, bw, bh, 14); g.fill();
        g.beginPath(); g.moveTo(x - 8, by + bh - 1); g.lineTo(x, by + bh + 10); g.lineTo(x + 8, by + bh - 1); g.closePath(); g.fill();
        g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
        lines.forEach((l, i) => g.fillText(l, bx + bw / 2, by + 7 + lh * (i + 0.5)));
        g.textBaseline = 'alphabetic';
      }
      function wrap(g, text, maxW) {
        const words = text.split(' '); const out = []; let line = '';
        for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
        if (line) out.push(line);
        return out;
      }

      function drawPerson(g, p, u0, time) {
        const u = u0 * p.s;
        const x = p.x * W, baseY = p.y * H;
        const y = baseY - p.stand * 46 * u + Math.sin(time * 1.3 + p.i) * 1.2 * u;
        const lean = p.lean * 5 * u;
        // Seat back.
        g.fillStyle = '#4C0F2A'; A.roundRect(g, x - 52 * u, baseY - 26 * u, 104 * u, 92 * u, 18 * u); g.fill();
        g.fillStyle = '#3A0B20'; A.roundRect(g, x - 52 * u, baseY + 44 * u, 104 * u, 22 * u, 8 * u); g.fill();
        // Torso.
        g.fillStyle = p.shirt;
        g.beginPath();
        g.moveTo(x - 44 * u, y + 70 * u); g.lineTo(x - 40 * u, y + 6 * u);
        g.quadraticCurveTo(x, y - 8 * u, x + 40 * u, y + 6 * u); g.lineTo(x + 44 * u, y + 70 * u); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x - 4 * u, y + 4 * u, 8 * u, 60 * u);
        const hx = x + lean * 0.6 + p.look * 2 * u, hy = y - 30 * u + lean + p.nod * 3 * u;
        const pose = arms(p, u, x, y, hx, hy, time);
        g.fillStyle = p.skin; g.fillRect(x - 8 * u, y - 10 * u, 16 * u, 14 * u);
        drawHead(g, p, hx, hy, u, time);
        drawArms(g, p, u, pose);
      }

      function arms(p, u, x, y, hx, hy, time) {
        const L = [x - 36 * u, y + 12 * u], R = [x + 36 * u, y + 12 * u];
        let lh = [x - 20 * u, y + 58 * u], rh = [x + 20 * u, y + 58 * u];
        let le = [x - 42 * u, y + 40 * u], re = [x + 42 * u, y + 40 * u];
        const up = p.armsUp;
        if (p.pose === 'arms' && p.e < 0.5 && up < 0.2) {
          lh = [x + 22 * u, y + 34 * u]; rh = [x - 22 * u, y + 30 * u]; le = [x - 36 * u, y + 40 * u]; re = [x + 36 * u, y + 38 * u];
        }
        if (p.phone > 0.05) {
          const k = p.phone;
          rh = [A.lerp(rh[0], x + 6 * u, k), A.lerp(rh[1], y + 22 * u, k)];
          lh = [A.lerp(lh[0], x - 8 * u, k), A.lerp(lh[1], y + 26 * u, k)];
        }
        if (p.whisper > 0.05) rh = [A.lerp(rh[0], hx + 26 * u, p.whisper), A.lerp(rh[1], hy + 10 * u, p.whisper)];
        if (p.gasp > 0.05) {
          lh = [A.lerp(lh[0], hx - 22 * u, p.gasp), A.lerp(lh[1], hy + 14 * u, p.gasp)];
          rh = [A.lerp(rh[0], hx + 22 * u, p.gasp), A.lerp(rh[1], hy + 14 * u, p.gasp)];
        }
        if (up > 0.02) {
          const ovn = S.ovation ? 1 : 0;
          // Ovation: clap above the head. The wave: arms up in a V.
          const clap = ovn ? Math.abs(Math.sin(time * 14 + p.i)) * 14 * u : 0;
          const tl = ovn ? [x - 5 * u - clap, y - 80 * u] : [x - 46 * u, y - 70 * u];
          const tr = ovn ? [x + 5 * u + clap, y - 80 * u] : [x + 46 * u, y - 70 * u];
          lh = [A.lerp(lh[0], tl[0], up), A.lerp(lh[1], tl[1], up)];
          rh = [A.lerp(rh[0], tr[0], up), A.lerp(rh[1], tr[1], up)];
          le = [A.lerp(le[0], x - (ovn ? 40 : 46) * u, up), A.lerp(le[1], y + (ovn ? -26 : -22) * u, up)];
          re = [A.lerp(re[0], x + (ovn ? 40 : 46) * u, up), A.lerp(re[1], y + (ovn ? -26 : -22) * u, up)];
        }
        return { L, R, le, re, lh, rh };
      }
      function drawArms(g, p, u, a) {
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (const [s, e, h] of [[a.L, a.le, a.lh], [a.R, a.re, a.rh]]) {
          g.strokeStyle = p.shirt; g.lineWidth = 16 * u;
          g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(e[0], e[1]); g.stroke();
          g.strokeStyle = p.skin; g.lineWidth = 12 * u;
          g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(h[0], h[1]); g.stroke();
          g.fillStyle = p.skin; g.beginPath(); g.arc(h[0], h[1], 8 * u, 0, TAU); g.fill();
        }
        if (p.phone > 0.3) {
          const [px2, py2] = a.rh;
          g.fillStyle = '#111827'; A.roundRect(g, px2 - 9 * u, py2 - 18 * u, 18 * u, 30 * u, 4 * u); g.fill();
          g.fillStyle = `rgba(125,211,252,${0.7 * p.phone})`; A.roundRect(g, px2 - 7 * u, py2 - 16 * u, 14 * u, 25 * u, 3 * u); g.fill();
        }
      }

      function drawHead(g, p, x, y, u, time) {
        const R = 30 * u;
        const tilt = (p.phone * 0.25 + p.whisper * 0.2 * (S.whisper && p === S.whisper.a ? 1 : -1)) + Math.sin(time * 0.8 + p.i) * 0.02;
        g.save(); g.translate(x, y); g.rotate(tilt);
        g.fillStyle = p.hair;
        if (p.style === 'long') { A.roundRect(g, -R * 1.05, -R * 0.6, R * 2.1, R * 2.0, R * 0.8); g.fill(); }
        if (p.style === 'curly') { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; g.beginPath(); g.arc(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.85 - R * 0.15, R * 0.36, 0, TAU); g.fill(); } }
        g.fillStyle = p.skin;
        g.beginPath(); g.arc(-R * 0.98, R * 0.08, R * 0.2, 0, TAU); g.arc(R * 0.98, R * 0.08, R * 0.2, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(0, 0, R, R * 1.06, 0, 0, TAU); g.fill();
        if (p.phone > 0.3) { g.fillStyle = `rgba(125,211,252,${0.18 * p.phone})`; g.beginPath(); g.ellipse(0, R * 0.2, R * 0.9, R * 0.8, 0, 0, TAU); g.fill(); }
        g.fillStyle = p.hair;
        if (p.style === 'short') { g.beginPath(); g.ellipse(0, -R * 0.62, R * 0.98, R * 0.52, 0, Math.PI, 0); g.fill(); g.fillRect(-R * 0.98, -R * 0.66, R * 1.96, R * 0.22); }
        if (p.style === 'long' || p.style === 'bun') { g.beginPath(); g.ellipse(0, -R * 0.55, R * 1.02, R * 0.6, 0, Math.PI, 0); g.fill(); }
        if (p.style === 'bun') { g.beginPath(); g.arc(0, -R * 1.18, R * 0.36, 0, TAU); g.fill(); }
        if (p.style === 'cap') {
          g.fillStyle = '#1E3A8A'; g.beginPath(); g.ellipse(0, -R * 0.6, R * 1.02, R * 0.58, 0, Math.PI, 0); g.fill();
          g.fillRect(-R * 0.2, -R * 0.66, R * 1.5, R * 0.16);
        }
        if (p.style === 'curly') { g.beginPath(); g.ellipse(0, -R * 0.62, R * 0.9, R * 0.45, 0, Math.PI, 0); g.fill(); }
        const joy = A.clamp(p.joy, -1, 1);
        const heckOn = !!S.heck;
        const wide = Math.max(p.gasp, heckOn && p !== skeptic ? 0.5 : 0, p.e > 0.8 ? 0.35 : 0);
        const closed = p.blinkOn > 0 || p.yawn > 0.5;
        const down = p.phone;
        const lookX = p.look * R * 0.12 + (heckOn && p !== skeptic ? A.clamp((skeptic.x - p.x) * 2, -1, 1) * R * 0.08 : 0);
        const lookY = down * R * 0.12 + (heckOn && p !== skeptic ? -R * 0.04 : 0);
        for (const sd of [-1, 1]) {
          const ex = sd * R * 0.36, ey = -R * 0.08;
          if (closed) {
            g.strokeStyle = '#1D1420'; g.lineWidth = 2.6 * u; g.lineCap = 'round';
            g.beginPath(); g.arc(ex, ey, R * 0.13, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
          } else {
            const ew = R * (0.16 + wide * 0.05), eh = R * (0.19 + wide * 0.07) * (down > 0.5 ? 0.6 : 1);
            g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(ex, ey, ew, eh, 0, 0, TAU); g.fill();
            g.fillStyle = '#1D1420'; g.beginPath(); g.arc(ex + lookX, ey + lookY, R * (0.09 + wide * 0.01), 0, TAU); g.fill();
            g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(ex + lookX + R * 0.035, ey + lookY - R * 0.04, R * 0.03, 0, TAU); g.fill();
            if (p.kind === 'sleepy' && p.e < 0.5) { g.fillStyle = p.skin; g.fillRect(ex - ew - 1, ey - eh - 1, ew * 2 + 2, eh * 2 * (0.5 - p.e) + 1); }
          }
        }
        if (p.glasses) {
          g.strokeStyle = '#1D1420'; g.lineWidth = 2.2 * u;
          g.beginPath(); g.arc(-R * 0.36, -R * 0.08, R * 0.25, 0, TAU); g.stroke();
          g.beginPath(); g.arc(R * 0.36, -R * 0.08, R * 0.25, 0, TAU); g.stroke();
          g.beginPath(); g.moveTo(-R * 0.11, -R * 0.1); g.lineTo(R * 0.11, -R * 0.1); g.stroke();
        }
        // Eyebrows: raised when delighted or surprised, slanted when doubtful.
        g.strokeStyle = '#1D1420'; g.lineWidth = 3.2 * u; g.lineCap = 'round';
        const skep = p.kind === 'skeptic' ? Math.max(0, 0.6 - p.e) + S.wince * 0.4 : S.wince * 0.2;
        const lift = (wide * 0.12 + Math.max(0, joy) * 0.04 + p.confused * 0.08) * R;
        for (const sd of [-1, 1]) {
          const bx = sd * R * 0.36, by = -R * 0.38 - lift;
          let ang = heckOn && p === skeptic ? 0.45 : skep * 0.5;
          if (p.kind === 'skeptic' && !heckOn && sd === 1) ang = -ang; // one raised eyebrow
          g.beginPath(); g.moveTo(bx - sd * R * 0.16, by - Math.sin(ang) * R * 0.12); g.lineTo(bx + sd * R * 0.14, by + Math.sin(ang) * R * 0.12); g.stroke();
        }
        const my = R * 0.42;
        g.lineWidth = 3 * u; g.strokeStyle = '#5B1A1A'; g.fillStyle = '#5B1A1A';
        if (p.yawn > 0.2) {
          g.beginPath(); g.ellipse(0, my + R * 0.02, R * 0.16, R * 0.12 + p.yawn * R * 0.16, 0, 0, TAU); g.fill();
        } else if (heckOn && p === skeptic) {
          const open = 0.5 + 0.5 * Math.abs(Math.sin(time * 10));
          g.beginPath(); g.ellipse(0, my, R * 0.2, R * 0.08 + open * R * 0.08, 0, 0, TAU); g.fill();
        } else if (p.gasp > 0.3 || heckOn) {
          g.beginPath(); g.ellipse(0, my, R * 0.11, R * 0.15, 0, 0, TAU); g.fill();
        } else if (joy > 0.55 || p.armsUp > 0.3) {
          g.beginPath(); g.moveTo(-R * 0.3, my - R * 0.05); g.quadraticCurveTo(0, my + R * 0.38, R * 0.3, my - R * 0.05); g.closePath(); g.fill();
          g.fillStyle = '#FFFFFF'; g.fillRect(-R * 0.2, my - R * 0.04, R * 0.4, R * 0.07);
        } else if (p.whisper > 0.5) {
          g.beginPath(); g.ellipse(R * 0.08, my, R * 0.08, R * 0.05, 0, 0, TAU); g.stroke();
        } else {
          const curve = A.clamp(joy, -0.7, 0.6) * R * 0.22;
          g.beginPath(); g.moveTo(-R * 0.24, my); g.quadraticCurveTo(0, my + curve, R * 0.24, my); g.stroke();
        }
        const blush = Math.max(0, joy - 0.3) * 0.6 + p.blush * 0.5;
        if (blush > 0.05) {
          g.fillStyle = `rgba(244,63,94,${Math.min(0.5, blush)})`;
          g.beginPath(); g.arc(-R * 0.6, R * 0.22, R * 0.13, 0, TAU); g.arc(R * 0.6, R * 0.22, R * 0.13, 0, TAU); g.fill();
        }
        g.restore();
        if (p.confused > 0.2) { g.fillStyle = `rgba(253,230,138,${p.confused})`; g.font = `900 ${Math.round(22 * u)}px DM Sans, sans-serif`; g.textAlign = 'center'; g.fillText('?', x + R * 0.9, y - R * 1.1); }
        if (p.kind === 'sleepy' && p.e < 0.25) { g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `900 ${Math.round(14 * u)}px DM Sans, sans-serif`; g.textAlign = 'left'; g.fillText('z', x + R + 4, y - R - ((time * 18) % 16)); }
      }

      /* ---------- end ---------- */
      function finish() {
        if (S.over) return;
        S.over = true;
        const avg = S.n ? Math.round(S.sum / S.n) : 0;
        const v = api.voice.summary() || {};
        const eyePct = cam && S.eyeN ? Math.round(S.eye / S.eyeN * 100) : null;
        const win = heckler ? S.handled >= 2 && avg >= 60 : false;
        let stars = avg >= 82 ? 3 : avg >= 70 ? 2 : avg >= 55 ? 1 : 0;
        if (heckler) stars = win ? (S.handled === 3 ? 3 : 2) : 0;
        const tg = o.target || {};
        api.end({
          score: Math.round(avg * 10 + S.handled * 100 + (S.peak >= 95 ? 50 : 0)), stars, win, attention: avg,
          s2: heckler ? (win ? 2 + Math.min(1.5, S.handled * 0.4) : Math.min(1, avg / 82)) : A.cstar(avg, [55, 70, 82]),
          goalMet: tg.attention ? avg >= tg.attention : true,
          scoreLabel: `YOU HELD ${avg}% OF THE ROOM`,
          metrics: [{ label: 'room held', value: avg + '%' }, heckler ? { label: 'heckles handled', value: `${S.handled}/3` } : { label: 'peak', value: Math.round(S.peak) + '%' }, eyePct != null ? { label: 'eye contact', value: eyePct + '%' } : { label: 'fillers', value: (v.fillers || []).length }],
          skills: { presence: avg / 100, variety: A.clamp(((v.variety || 0) - 0.8) / 2.4, 0, 1), projection: A.clamp(v.levelAvg || 0, 0, 1) },
          moments: S.moments.slice(0, 6),
        });
      }
      const stage = api.stage({ update, draw });
      return {
        start() { stage.start(); api.hud.card(topic, heckler ? 'YOUR TOPIC' : 'TALK TO THE ROOM ABOUT', 2400); },
        stop() { offEvent(); offFrame(); stage.stop(); top.remove(); },
      };
    },
  };
})();
