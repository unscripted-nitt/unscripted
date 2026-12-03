// Pace Racer: your speaking pace drives the car.
// Straights: read briskly. Corners: slow down and emphasise. Pit stops: pause.
// Stay inside the green zone on the speedometer.
(function () {
  'use strict';
  const A = window.UXA;
  const BAND = { s: [125, 180], c: [85, 132] };
  const sylCount = (t) => Math.max(1, Math.round((t.toLowerCase().match(/[aeiouy]+/g) || []).length * 0.95));

  A.games.racer = {
    // The words speech-to-text should expect: the lines of every track.
    asrWords() {
      if (!A.Judge) return null;
      return [...new Set(A.PACE_TRACKS.flatMap((tr) => tr.flatMap(([, t]) => A.Judge.tokens(t))))].concat(['[unk]']);
    },
    how() {
      return ['Read the line in the middle of the screen out loud. It drives your car.', '<b>Straights</b>: a brisk, steady pace. <b>Corners</b>: slow down and stress the words.', 'At a <b>pit stop</b>, pause for a full second. Keep the needle in the green!'];
    },
    create(api) {
      const o = api.opts;
      const maxMs = (o.duration || 120) * 1000;
      const tracks = A.shuffle(A.PACE_TRACKS, api.rng);
      const S = { t: 0, track: 0, seg: 0, segs: [], segSyl: 0, segNeed: 1, pace: 0, shown: 0, inZone: 0, timed: 0, over: false, road: 0, curve: 0, drift: 0, pit: null, pits: 0, pitsOk: 0, segsDone: 0, laps: 0, syl: [], ring: new Uint8Array(150), fi: 0, moments: [] };
      const parts = new A.Particles(120);
      // Teleprompter at eye level: the line, the next line, and the pace bar right under it.
      const tp = document.createElement('div');
      tp.className = 'gr-tp';
      tp.innerHTML = '<span class="gr-tag"></span><div class="gr-line"></div><div class="gr-pace"><i class="zone"></i><i class="needle"></i><b></b></div><div class="gr-next"></div>';
      api.root.appendChild(tp);
      const css = document.createElement('style');
      css.textContent = `.gr-tp{position:absolute;left:14px;right:14px;top:22%;z-index:3;padding:16px 16px 14px;border-radius:24px;background:rgba(6,20,12,.72);border:1px solid rgba(255,255,255,.1);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);text-align:center}
        .gr-tag{display:inline-block;padding:4px 10px;border-radius:100px;font-size:11px;font-weight:900;letter-spacing:.12em;background:rgba(255,255,255,.12);color:#D1FAE5}
        .gr-tag.c{background:#B45309;color:#FEF3C7}.gr-tag.t{background:#0369A1;color:#E0F2FE}
        .gr-line{margin-top:10px;font-size:22px;line-height:1.45;font-weight:800;color:#fff;min-height:64px;animation:grIn .35s}
        .gr-w{font-style:normal;transition:color .15s}.gr-w.said{color:#86EFAC}
        @keyframes grIn{from{opacity:0;transform:translateY(10px)}}
        .gr-next{margin-top:6px;font-size:14px;font-weight:700;color:rgba(255,255,255,.4);min-height:20px}
        .gr-pace{position:relative;height:16px;margin:14px 6px 26px;border-radius:8px;background:rgba(255,255,255,.12)}
        .gr-pace .zone{position:absolute;top:0;bottom:0;border-radius:8px;background:rgba(34,197,94,.55);transition:left .4s,width .4s}
        .gr-pace .needle{position:absolute;top:-5px;width:6px;height:26px;margin-left:-3px;border-radius:3px;background:#fff;box-shadow:0 0 8px rgba(255,255,255,.7);transition:left .12s linear}
        .gr-pace.out .needle{background:#F87171;box-shadow:0 0 10px #F87171}
        .gr-pace b{position:absolute;left:0;right:0;top:21px;text-align:center;font-size:12px;font-weight:900;color:rgba(255,255,255,.75)}`;
      api.root.appendChild(css);
      const tpTag = tp.querySelector('.gr-tag'), tpLine = tp.querySelector('.gr-line'), tpNext = tp.querySelector('.gr-next');
      const tpPace = tp.querySelector('.gr-pace'), tpZone = tp.querySelector('.zone'), tpNeedle = tp.querySelector('.needle'), tpWpm = tp.querySelector('.gr-pace b');
      const toPct = (v) => A.clamp(v / 240, 0, 1) * 100;

      function loadTrack() {
        S.segs = tracks[S.track % tracks.length].map(([k, text]) => ({ k, text }));
        S.seg = 0;
        startSeg();
      }
      // Content: the car only moves on for the words on screen (offline speech-to-text).
      const asr = api.asr || null;
      S.checked = 0; S.onScript = 0; S.offLines = 0;
      function follow() {
        if (!asr || !S.follow) return;
        const heard = asr.heard();
        S.al = S.follow.align(heard.slice(S.wordBase).map((x) => x.w));
        S.heardTokens = heard.length - S.wordBase;
        const ws = tpLine.querySelectorAll('.gr-w');
        for (let i = 0; i < ws.length; i++) ws[i].classList.toggle('said', i < S.al.pos);
      }
      const offAsr = asr ? asr.onUpdate(follow) : () => {};
      // Has the reader said enough of this line's words? (true when there's nothing to check)
      function lineRead() {
        if (!asr || !asr.on || !S.follow || (S.heardTokens || 0) < 3) return true;
        return S.al.matched / Math.max(1, S.al.total) >= 0.5;
      }
      const onScriptNow = () => !asr || !asr.on || !S.follow || (S.heardTokens || 0) < 3 || S.al.matched >= Math.max(1, S.al.extra * 0.8);
      function startSeg() {
        const sg = S.segs[S.seg];
        S.follow = sg.k !== 't' && A.Judge ? A.Judge.follower(sg.text) : null;
        S.wordBase = asr ? asr.heard().length : 0;
        S.al = { pos: 0, matched: 0, extra: 0, total: 1 };
        S.heardTokens = 0;
        S.warned = false;
        S.segJudged = false;
        S.segSyl = 0;
        S.segNeed = sg.k === 't' ? 0 : sylCount(sg.text);
        S.pit = sg.k === 't' ? { start: S.t, ok: false } : null;
        tpTag.textContent = sg.k === 's' ? 'STRAIGHT · BRISK PACE' : sg.k === 'c' ? 'CORNER · SLOW & STRONG' : 'PIT STOP · PAUSE';
        tpTag.className = 'gr-tag ' + sg.k;
        if (sg.k === 't') tpLine.textContent = '⏸  Pause for one second…';
        else tpLine.innerHTML = sg.text.split(/\s+/).map((w) => `<i class="gr-w">${A.esc(w)}</i>`).join(' ');
        tpLine.style.animation = 'none'; void tpLine.offsetWidth; tpLine.style.animation = '';
        const nx = S.segs[S.seg + 1];
        tpNext.textContent = nx ? (nx.k === 't' ? 'Next: pit stop' : nx.text.split(' ').slice(0, 6).join(' ') + '…') : 'Next: new lap';
        const band = BAND[sg.k];
        tpPace.style.visibility = band ? 'visible' : 'hidden';
        if (band) { tpZone.style.left = toPct(band[0]) + '%'; tpZone.style.width = (toPct(band[1]) - toPct(band[0])) + '%'; }
        if (sg.k === 'c') api.haptic('tick');
      }
      // A line that wasn't the script (counted once per line).
      function offLine() {
        S.checked++; S.segJudged = true;
        if (++S.offLines === 2) S.moments.push({ t: S.t, cls: 'mistake', title: 'Words off the script', text: 'The car follows the words on screen. Read each line as written.', kind: 'offscript' });
      }
      function nextSeg() {
        // Score the line we're leaving: was it the script?
        const sg = S.segs[S.seg];
        if (sg && sg.k !== 't' && !S.segJudged && asr && asr.on && S.follow && (S.heardTokens || 0) >= 3 && S.t >= api.warmMs) {
          if (S.al.matched / Math.max(1, S.al.total) >= 0.5) { S.checked++; S.onScript++; } else offLine();
        }
        S.segsDone++;
        S.seg++;
        if (S.seg >= S.segs.length) { S.laps++; S.track++; api.hud.float('Lap complete!', '#86EFAC', 36); api.sfx.good(); loadTrack(); }
        else startSeg();
      }

      const offEvent = api.onEvent((e) => {
        if (S.over) return;
        if (e.type === 'syllable') { S.syl.push(e.t); S.segSyl++; }
        const sg = S.segs[S.seg];
        if (!sg) return;
        if (e.type === 'speechEnd' && sg.k !== 't' && S.segSyl >= S.segNeed * 0.8) {
          if (lineRead()) nextSeg();
          else if (!S.warned) {
            S.warned = true; api.hud.float('Read the line on screen!', '#FCA5A5', 48); api.sfx.miss();
            if (S.t >= api.warmMs) offLine();
          }
        }
      });
      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        S.t = L.t;
        S.ring[S.fi++ % S.ring.length] = L.speaking ? 1 : 0;
        S.sil = L.speaking ? 0 : L.silenceMs;
        while (S.syl.length && S.syl[0] < L.t - 3000) S.syl.shift();
        const sg = S.segs[S.seg];
        if (!sg) return;
        // Pace over the last 3 seconds of talking.
        let sp = 0;
        for (let i = 0; i < S.ring.length; i++) sp += S.ring[i];
        const talkMs = sp * 20;
        S.pace = talkMs > 900 && S.syl.length >= 2 ? (S.syl.length / (talkMs / 60000)) / 1.5 : (L.speaking ? S.pace : S.pace * 0.97);
        if (sg.k === 't') {
          if (!L.speaking && L.silenceMs >= 1000 && !S.pit.ok) {
            S.pit.ok = true; S.pitsOk++; S.pits++;
            api.hud.float('Perfect pit stop!', '#86EFAC', 40); api.sfx.perfect(); api.haptic('success');
            S.moments.push({ t: L.t, cls: 'great', title: 'Clean pit stop', text: 'A full, confident pause between sections.' });
            setTimeout(() => { if (!S.over) nextSeg(); }, 250);
          } else if (L.speaking && L.t - S.pit.start > 3500 && !S.pit.ok) {
            S.pit.ok = true; S.pits++;
            api.hud.float('Missed the pit stop', '#FCA5A5', 40); api.sfx.miss();
            S.moments.push({ t: L.t, cls: 'inaccuracy', title: 'Skipped a pause', text: 'You talked straight through the pit stop. Give your audience a breath between sections.', fix: 'pause' });
            nextSeg();
          }
        } else if (L.speaking && S.pace > 0) {
          const [lo, hi] = BAND[sg.k];
          // Pace only counts while you're reading the script.
          if (L.t >= api.warmMs) { S.timed += 20; if (S.pace >= lo && S.pace <= hi && onScriptNow()) S.inZone += 20; }
          // Long readings: move on if they've clearly finished the words (or have gone far past them).
          if (S.segSyl >= S.segNeed * 1.4 && lineRead()) nextSeg();
          else if (S.segSyl >= S.segNeed * 2.4) nextSeg();
        }
        if (L.t >= maxMs) api.wrapUp(finish);
      });

      function update(dt) {
        if (S.over) return;
        api.hud.timer(1 - S.t / maxMs);
        S.shown += (S.pace - S.shown) * Math.min(1, dt * 4);
        const sg = S.segs[S.seg];
        const band = sg && BAND[sg.k];
        const out = band && S.shown > 0 ? (S.shown < band[0] ? -1 : S.shown > band[1] ? 1 : 0) : 0;
        S.drift += ((out ? 1 : 0) - S.drift) * Math.min(1, dt * 3);
        const speed = sg && sg.k === 't' ? 40 : 60 + S.shown * 2.2;
        S.road += speed * dt;
        const targetCurve = sg && sg.k === 'c' ? 1 : 0;
        S.curve += (targetCurve - S.curve) * Math.min(1, dt * 1.2);
        if (S.drift > 0.5 && Math.random() < 0.4) parts.burst(api.root.clientWidth / 2 + (Math.random() - 0.5) * 50, api.root.clientHeight * 0.86, { n: 1, colors: ['rgba(203,213,225,.7)'], speed: 40, gravity: -30, ttl: 0.8, size: 8 });
        const pct = S.timed ? Math.round(S.inZone / S.timed * 100) : 0;
        api.hud.score(S.t < api.warmMs ? '—' : pct + '%', S.t < api.warmMs ? 'WARM-UP' : 'IN THE ZONE');
        tpNeedle.style.left = toPct(S.shown) + '%';
        tpPace.classList.toggle('out', !!out);
        tpWpm.textContent = S.shown > 5 ? `${Math.round(S.shown)} wpm${out > 0 ? ' · slow down' : out < 0 ? ' · pick it up' : ''}` : '';
        S.outState = out;
        parts.update(dt);
      }
      function draw(g, w, h, time) {
        const hy = h * 0.6;
        const sky = g.createLinearGradient(0, 0, 0, hy);
        sky.addColorStop(0, '#0B1E14'); sky.addColorStop(1, '#2F6B45');
        g.fillStyle = sky; g.fillRect(0, 0, w, hy);
        // Sun + hills.
        g.fillStyle = 'rgba(254,240,138,.5)'; g.beginPath(); g.arc(w * 0.84 - S.curve * 40, hy - 8, 34, Math.PI, 0); g.fill();
        g.fillStyle = '#14532D';
        g.beginPath(); g.moveTo(0, hy);
        for (let x = 0; x <= w; x += 20) g.lineTo(x, hy - 18 - Math.sin((x + S.curve * 80) / 60) * 12);
        g.lineTo(w, hy); g.closePath(); g.fill();
        // Road in perspective, bending on corners.
        const rows = 40;
        const bend = (z) => S.curve * (1 - z) * (1 - z) * w * 0.45 * Math.sin(time * 0.2 + 1);
        for (let i = 0; i < rows; i++) {
          const z0 = i / rows, z1 = (i + 1) / rows;
          const y0 = hy + (h - hy) * z0 * z0, y1 = hy + (h - hy) * z1 * z1;
          const rw0 = w * (0.04 + 0.9 * z0 * z0), rw1 = w * (0.04 + 0.9 * z1 * z1);
          const cx0 = w / 2 + bend(z0), cx1 = w / 2 + bend(z1);
          const band = Math.floor((S.road * 0.08 + (1 - z0) * 18)) % 2;
          g.fillStyle = band ? '#1F6B3A' : '#1A5C31';
          g.fillRect(0, y0, w, y1 - y0 + 1);
          g.fillStyle = band ? '#E5E7EB' : '#DC2626';
          g.beginPath(); g.moveTo(cx0 - rw0 * 0.56, y0); g.lineTo(cx0 + rw0 * 0.56, y0); g.lineTo(cx1 + rw1 * 0.56, y1); g.lineTo(cx1 - rw1 * 0.56, y1); g.closePath(); g.fill();
          g.fillStyle = band ? '#3F3F46' : '#36363D';
          g.beginPath(); g.moveTo(cx0 - rw0 * 0.5, y0); g.lineTo(cx0 + rw0 * 0.5, y0); g.lineTo(cx1 + rw1 * 0.5, y1); g.lineTo(cx1 - rw1 * 0.5, y1); g.closePath(); g.fill();
          if (band) { g.fillStyle = '#FDE68A'; g.fillRect(cx0 - rw0 * 0.015, y0, rw0 * 0.03, y1 - y0 + 1); }
        }
        // The pit stop gantry rolls towards you while you pause.
        const sg = S.segs[S.seg];
        if (sg && sg.k === 't' && S.pit) {
          const k = A.clamp((S.t - S.pit.start) / 1400, 0, 1);
          const z = 0.18 + 0.42 * A.ease.out(k);
          const y = hy + (h - hy) * z * z, rw = w * (0.04 + 0.9 * z * z), cx = w / 2 + bend(z);
          const ph = rw * 0.62, bh = Math.max(14, rw * 0.16);
          g.fillStyle = '#94A3B8';
          g.fillRect(cx - rw * 0.6 - 3, y - ph, 6, ph); g.fillRect(cx + rw * 0.6 - 3, y - ph, 6, ph);
          g.fillStyle = '#0369A1'; A.roundRect(g, cx - rw * 0.62, y - ph - bh, rw * 1.24, bh, 4); g.fill();
          g.fillStyle = '#E0F2FE'; g.font = `900 ${Math.round(bh * 0.62)}px DM Sans, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('PIT STOP · PAUSE', cx, y - ph - bh / 2 + 1);
          g.textBaseline = 'alphabetic';
          // How much of the one-second pause is done.
          const fill = S.pit.ok ? 1 : A.clamp((S.sil || 0) / 1000, 0, 1);
          g.fillStyle = 'rgba(0,0,0,.45)'; A.roundRect(g, cx - rw * 0.4, y - ph + 6, rw * 0.8, 7, 3.5); g.fill();
          g.fillStyle = fill >= 1 ? '#4ADE80' : '#7DD3FC'; A.roundRect(g, cx - rw * 0.4, y - ph + 6, Math.max(7, rw * 0.8 * fill), 7, 3.5); g.fill();
        }
        // Car.
        const sway = S.drift * Math.sin(time * 9) * 14;
        drawCar(g, w / 2 + sway, h * 0.84, S.drift * Math.sin(time * 9) * 0.12);
        parts.draw(g);
      }
      function drawCar(g, x, y, rot) {
        g.save(); g.translate(x, y); g.rotate(rot);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(0, 26, 62, 12, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#111827'; A.roundRect(g, -58, 4, 22, 26, 6); g.fill(); A.roundRect(g, 36, 4, 22, 26, 6); g.fill();
        const body = g.createLinearGradient(0, -30, 0, 24);
        body.addColorStop(0, '#4ADE80'); body.addColorStop(1, '#15803D');
        g.fillStyle = body; A.roundRect(g, -54, -16, 108, 38, 14); g.fill();
        g.fillStyle = '#166534'; A.roundRect(g, -36, -38, 72, 28, 12); g.fill();
        g.fillStyle = 'rgba(186,230,253,.85)'; A.roundRect(g, -30, -34, 60, 18, 8); g.fill();
        g.fillStyle = '#F87171'; A.roundRect(g, -50, 2, 18, 8, 4); g.fill(); A.roundRect(g, 32, 2, 18, 8, 4); g.fill();
        g.fillStyle = '#052E16'; g.font = '900 12px DM Sans, sans-serif'; g.textAlign = 'center'; g.fillText('UNSCRIPTED', 0, 18);
        g.restore();
      }
      function finish() {
        if (S.over) return;
        S.over = true;
        const zone = S.timed ? Math.round(S.inZone / S.timed * 100) : 0;
        const stars = S.timed < 15000 ? Math.min(1, zone >= 55 ? 1 : 0) : zone >= 82 ? 3 : zone >= 70 ? 2 : zone >= 55 ? 1 : 0;
        const v = api.voice.summary() || {};
        const tg = o.target || {};
        api.end({
          content: A.Judge ? A.Judge.reading(S.checked, S.onScript) : null,
          score: Math.round(zone * 8 + S.segsDone * 30 + S.pitsOk * 50), stars, zone, goalMet: tg.zone ? zone >= tg.zone && S.timed >= 15000 : true,
          s2: S.timed < 15000 ? Math.min(1, A.cstar(zone, [55, 70, 82])) : A.cstar(zone, [55, 70, 82]),
          metrics: [{ label: 'in the zone', value: zone + '%' }, { label: 'average pace', value: (v.wpm || Math.round(S.shown)) + ' wpm' }, { label: 'pit stops', value: `${S.pitsOk}/${S.pits}` }],
          skills: { pace: zone / 100, pauses: S.pits ? S.pitsOk / S.pits : 0.5 },
          moments: S.moments.slice(0, 4),
        });
      }
      const stage = api.stage({ update, draw });
      return { start() { loadTrack(); stage.start(); }, stop() { offEvent(); offFrame(); offAsr(); stage.stop(); tp.remove(); css.remove(); } };
    },
  };
})();
