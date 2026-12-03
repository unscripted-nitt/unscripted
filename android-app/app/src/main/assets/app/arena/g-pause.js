// Pause Rhythm: read a script and hold each pause for the right length.
// "|" = short pause (about half a second), "||" = dramatic pause (about a second).
// Boss mode: The Clock — talk for exactly 60 seconds; the clock hides after 30.
(function () {
  'use strict';
  const A = window.UXA;
  const WIN = {
    short: { perfect: [0.35, 0.95], good: [0.22, 1.4] },
    long: { perfect: [0.85, 2.0], good: [0.6, 2.7] },
  };

  function parse(script) {
    const out = [];
    const re = /\s*(\|\||\|)\s*/g;
    let last = 0, m;
    while ((m = re.exec(script))) {
      out.push({ text: script.slice(last, m.index).trim(), pause: m[1] === '||' ? 'long' : 'short' });
      last = re.lastIndex;
    }
    out.push({ text: script.slice(last).trim(), pause: 'end' });
    return out.filter((p) => p.text);
  }
  const syllables = (t) => (t.toLowerCase().match(/[aeiouy]+/g) || []).length;
  const hexA = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

  A.games.pause = {
    // The words speech-to-text should expect (reading rounds follow the script).
    asrWords(o) {
      if (o.boss === 'clock' || !A.Judge) return null;
      return [...new Set(A.PAUSE_SCRIPTS.flatMap((t) => A.Judge.tokens(t.replace(/\|/g, ' '))))].concat(['[unk]']);
    },
    how(o) {
      if (o.boss === 'clock') return ['Talk about the topic for <b>exactly 60 seconds</b>.', 'The clock is visible for the first 30 seconds…', '…then it hides. Trust your sense of time.', 'Stop talking when you think you hit 60. Finish within 3 seconds to win!'];
      return ['Read the script out loud, one phrase at a time.', 'At each <b>❙</b> gate, pause briefly. At <b>❙❙</b>, hold a <b>dramatic pause</b>.', 'The gate fills while you hold. Start again when it glows for a PERFECT!'];
    },
    create(api) {
      if (api.opts.boss === 'clock') return clockGame(api);
      const o = api.opts;
      const dur = (o.duration || 120) * 1000;
      const scripts = A.shuffle(A.PAUSE_SCRIPTS, api.rng);
      const S = { t: 0, script: 0, phrases: [], i: 0, state: 'await', speakStart: 0, pauseStart: 0, combo: 0, best: 0, score: 0, perfect: 0, good: 0, miss: 0, judged: 0, over: false, lv: 0, ringFlash: 0, flashColor: '#A78BFA', moments: [] };
      const parts = new A.Particles(120);
      const panel = document.createElement('div');
      panel.className = 'gp-panel';
      panel.innerHTML = '<div class="gp-script"></div><div class="gp-hint"></div><div class="gp-combo"></div>';
      // The script sits at eye level and the pause feedback happens inside it,
      // so there is only one place to look.
      panel.style.cssText = 'position:absolute;left:14px;right:14px;top:27%;z-index:3;';
      api.root.appendChild(panel);
      const style = document.createElement('style');
      style.textContent = `.gp-script{padding:20px 16px 18px;border-radius:24px;background:rgba(14,10,26,.62);border:1px solid rgba(255,255,255,.1);font-weight:800;font-size:23px;line-height:1.7;text-align:center;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
        .gp-w{font-style:normal;transition:color .15s}.gp-p.cur .gp-w.said{color:#FDE68A}.gp-p .gp-w.said{text-decoration:underline 2px rgba(253,230,138,.5);text-underline-offset:5px}
        .gp-p{color:rgba(255,255,255,.34);transition:color .2s,text-shadow .2s}.gp-p.cur{color:#fff;text-shadow:0 0 18px rgba(167,139,250,.9)}.gp-p.done{color:rgba(255,255,255,.6)}
        .gp-m{--k:0;position:relative;display:inline-grid;place-items:center;width:34px;height:34px;margin:0 6px;border-radius:50%;font-size:13px;font-weight:900;color:#E9D5FF;vertical-align:-8px;
          background:radial-gradient(circle,#1C1233 55%,transparent 57%),conic-gradient(#fff calc(var(--k)*100%),rgba(167,139,250,.25) 0);transition:transform .15s}
        .gp-m.long{width:40px;height:40px;color:#F5D0FE}
        .gp-m.next{box-shadow:0 0 0 3px rgba(167,139,250,.35)}
        .gp-m.hold{transform:scale(1.15)}
        .gp-m.ready{background:radial-gradient(circle,#6D28D9 55%,transparent 57%),conic-gradient(#C4B5FD calc(var(--k)*100%),rgba(167,139,250,.25) 0);box-shadow:0 0 22px #A78BFA}
        .gp-m.perfect{background:#8B5CF6;color:#fff;animation:gpPop .4s}.gp-m.good{background:#3B82F6;color:#fff;animation:gpPop .4s}.gp-m.miss{background:#7F1D1D;color:#FCA5A5;animation:gpShake .35s}
        @keyframes gpPop{50%{transform:scale(1.45)}}@keyframes gpShake{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
        .gp-hint{text-align:center;margin-top:12px;font-weight:900;font-size:14px;letter-spacing:.12em;color:rgba(255,255,255,.7);min-height:20px}
        .gp-combo{text-align:center;margin-top:4px;font-weight:900;font-size:15px;color:#C4B5FD;letter-spacing:.08em;min-height:22px}`;
      api.root.appendChild(style);

      // Content: follow the reader word by word (offline speech-to-text, if the speech pack is in).
      const asr = api.asr && api.asr.on !== undefined ? api.asr : null;
      S.checked = 0; S.onScript = 0; S.al = { pos: 0, matched: 0, extra: 0 };
      function follow() {
        if (!asr || !S.follow) return;
        const heard = asr.heard();
        S.al = S.follow.align(heard.slice(S.wordBase).map((x) => x.w));
        S.heardTokens = heard.length - S.wordBase;
        // light up the words heard so far
        const ws = panel.querySelectorAll('.gp-w');
        for (let i = 0; i < ws.length; i++) ws[i].classList.toggle('said', i < S.al.pos);
      }
      const offAsr = asr ? asr.onUpdate(follow) : () => {};
      function loadScript() {
        const text = scripts[S.script % scripts.length];
        S.phrases = parse(text);
        S.i = 0; S.state = 'await';
        if (A.Judge) {
          S.follow = A.Judge.follower(text);
          let n = 0;
          S.phrases.forEach((p) => { p.from = n; n += A.Judge.tokens(p.text).length; p.to = n; });
        }
        S.wordBase = asr ? asr.heard().length : 0;
        S.al = { pos: 0, matched: 0, extra: 0 };
        renderScript();
      }
      function renderScript() {
        let wi = 0;
        $('.gp-script', panel).innerHTML = S.phrases.map((p, k) => {
          const cls = k < S.i ? 'done' : k === S.i ? 'cur' : '';
          const mark = p.pause === 'end' ? '' : `<span class="gp-m ${p.pause === 'long' ? 'long' : ''} ${p.res || ''} ${k === S.i ? 'next' : ''}" data-k="${k}">${p.pause === 'long' ? '❙❙' : '❙'}</span>`;
          const words = p.text.split(/\s+/).map((w) => `<i class="gp-w${wi++ < S.al.pos ? ' said' : ''}">${A.esc(w)}</i>`).join(' ');
          return `<span class="gp-p ${cls}">${words}</span>${mark}`;
        }).join(' ');
        $('.gp-combo', panel).textContent = S.combo >= 2 ? `COMBO ×${S.combo}` : '';
      }
      /**
       * A gate counts only if the phrase before it was read. Speech-to-text runs a
       * moment behind, so the check happens shortly after the pause is judged.
       */
      function checkWords(k, res, gained, at) {
        if (!asr || !asr.on || !S.follow || at < api.warmMs) return;
        const p = S.phrases[k];
        if (!p || p.to == null) return;
        const script = S.script;
        setTimeout(() => {
          if (S.over || script !== S.script || (S.heardTokens || 0) < 2) return; // nothing heard yet: can't judge
          S.checked++;
          const need = p.to - Math.max(1, Math.round((p.to - p.from) * 0.45));
          if (S.al.pos >= need) { S.onScript++; return; }
          // Wrong words: no credit for this gate.
          if (res !== 'miss') { S.score = Math.max(0, S.score - gained); if (res === 'perfect') S.perfect--; else S.good--; S.miss++; S.combo = 0; }
          p.res = 'miss';
          S.offScript = (S.offScript || 0) + 1;
          api.hud.float('READ THE LINE!', '#FCA5A5', 20); api.sfx.miss();
          api.hud.score(S.score, 'SCORE');
          if (S.offScript === 2) S.moments.push({ t: at, cls: 'mistake', title: 'Words off the script', text: 'What you said didn\'t match the line. Read the words on screen, then pause.', kind: 'offscript' });
          renderScript();
        }, 900);
      }
      const gateEl = () => panel.querySelector(`.gp-m[data-k="${S.i}"]`);
      function gatePos() {
        const el = gateEl();
        if (!el) return [api.root.clientWidth / 2, api.root.clientHeight * 0.4];
        const a = el.getBoundingClientRect(), b = api.root.getBoundingClientRect();
        return [a.left - b.left + a.width / 2, a.top - b.top + a.height / 2];
      }
      const $ = (s, r) => r.querySelector(s);

      function judge(kind, elapsed) {
        const p = S.phrases[S.i];
        const k = S.i;
        const scoreBefore = S.score;
        S.judged++;
        let res;
        if (kind === 'rushed') res = 'miss';
        else if (kind === 'long') res = 'miss';
        else {
          const w = WIN[p.pause];
          res = elapsed >= w.perfect[0] && elapsed <= w.perfect[1] ? 'perfect' : elapsed >= w.good[0] && elapsed <= w.good[1] ? 'good' : 'miss';
        }
        p.res = res;
        const [cx, cy] = gatePos();
        if (res === 'perfect') {
          S.perfect++; S.combo++; S.score += Math.round(100 * (1 + S.combo * 0.1));
          api.hud.float('PERFECT!', '#C4B5FD', 20); api.sfx.perfect(); api.haptic('success');
          parts.burst(cx, cy, { n: 26, colors: ['#C4B5FD', '#F5D0FE', '#FFFFFF', '#818CF8'], speed: 240, shape: 'star', size: 4 });
          S.flashColor = '#A78BFA'; S.ringFlash = 1;
          if (p.pause === 'long') {
            S.moments.push({ t: S.t * 1000, cls: 'brilliant', title: 'Perfect dramatic pause', text: 'You held the silence with confidence. That\'s how you make a line land.' });
            // Nailed a dramatic pause: time slows for a moment (not too often).
            if (S.t - (S.lastSlow || -99) > 10) { S.lastSlow = S.t; api.slowmo(1200); }
          }
        } else if (res === 'good') {
          S.good++; S.combo++; S.score += Math.round(60 * (1 + S.combo * 0.1));
          api.hud.float('GOOD', '#93C5FD', 20); api.sfx.good(); api.haptic('click');
          S.flashColor = '#60A5FA'; S.ringFlash = 1;
        } else {
          S.miss++; S.combo = 0;
          const txt = kind === 'rushed' ? 'RUSHED' : kind === 'long' ? 'TOO LONG' : elapsed < WIN[p.pause].good[0] ? 'TOO SHORT' : 'TOO LONG';
          api.hud.float(txt, '#FCA5A5', 20); api.sfx.miss(); api.haptic('heavy');
          S.flashColor = '#EF4444'; S.ringFlash = 1;
          if (kind === 'rushed') S.moments.push({ t: S.t * 1000, cls: 'inaccuracy', title: 'Rushed through a pause', text: 'You kept going where a pause was marked. Stop, breathe, then continue.', fix: 'pause' });
        }
        S.best = Math.max(S.best, S.combo);
        api.hud.score(S.score, 'SCORE');
        if (kind === 'pause') checkWords(k, res, S.score - scoreBefore, S.t * 1000);
        S.i++;
        if (S.i >= S.phrases.length) { S.script++; loadScript(); } else renderScript();
      }

      const offEvent = api.onEvent((e) => {
        if (S.over) return;
        const p = S.phrases[S.i];
        if (!p) return;
        if (e.type === 'speechStart') {
          if (S.state === 'await') { S.state = 'speaking'; S.speakStart = e.t; }
          else if (S.state === 'pausing') {
            const elapsed = (e.t - S.pauseStart) / 1000;
            judge('pause', elapsed);
            S.state = 'speaking'; S.speakStart = e.t;
          }
        } else if (e.type === 'speechEnd') {
          if (S.state !== 'speaking') return;
          if (e.t - S.speakStart < 300) return; // a blip, not the phrase
          if (p.pause === 'end') {
            S.i++;
            S.state = 'await';
            if (S.i >= S.phrases.length) { S.script++; loadScript(); api.hud.float('Next script!', '#E9D5FF', 40); } else renderScript();
          } else {
            S.state = 'pausing'; S.pauseStart = e.t;
          }
        }
      });
      const offFrame = api.onFrame((L) => {
        if (S.over) return;
        S.lv = L.speaking ? L.level : S.lv * 0.9;
        S.t = L.t / 1000;
        const p = S.phrases[S.i];
        if (!p) return;
        if (S.state === 'speaking' && p.pause !== 'end') {
          const expect = syllables(p.text) / 4.0 + 0.9;
          // During the warm-up a rushed pause just moves you on, without a miss.
          if ((L.t - S.speakStart) / 1000 > expect * 1.9) {
            if (L.t < api.warmMs) { S.i++; if (S.i >= S.phrases.length) { S.script++; loadScript(); } else renderScript(); }
            else judge('rushed');
            S.speakStart = L.t;
          }
        }
        if (S.state === 'pausing') {
          const el = (L.t - S.pauseStart) / 1000;
          if (el > WIN[p.pause].good[1] + 0.4) { judge('long'); S.state = 'await'; }
        }
      });

      function update(dt) {
        if (S.over) return;
        api.hud.timer(1 - (S.t * 1000) / dur);
        if (S.t * 1000 >= dur) api.wrapUp(finish);
        S.ringFlash = Math.max(0, S.ringFlash - dt * 2.2);
        // The gate you're at fills while you hold the pause, and glows when it's time to go on.
        const p = S.phrases[S.i];
        const el = gateEl();
        const hint = $('.gp-hint', panel);
        if (p && el) {
          if (S.state === 'pausing') {
            const w = WIN[p.pause];
            const elap = Math.max(0, S.t - S.pauseStart / 1000);
            el.style.setProperty('--k', Math.min(1, elap / w.perfect[0]).toFixed(3));
            el.classList.add('hold');
            const ready = elap >= w.perfect[0] && elap <= w.perfect[1];
            el.classList.toggle('ready', ready);
            hint.textContent = ready ? 'NOW — GO ON' : elap > w.perfect[1] ? 'KEEP GOING!' : 'HOLD…';
          } else {
            el.style.setProperty('--k', '0');
            el.classList.remove('hold', 'ready');
            hint.textContent = p.pause === 'end' ? 'FINISH THE LINE' : 'SPEAK…';
          }
        }
        parts.update(dt);
      }
      function draw(g, w, h, time) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#120B26'); bg.addColorStop(1, '#2A1458');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // Soft equalizer waves reacting to the voice.
        g.strokeStyle = 'rgba(167,139,250,.18)'; g.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          for (let x = 0; x <= w; x += 12) {
            const y = h * 0.86 + Math.sin(x / 40 + time * (1.2 + k * 0.4) + k) * (8 + S.lv * 30) * (1 - k * 0.25);
            x ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.stroke();
        }
        // A soft glow behind the script while you hold a pause.
        if (S.state === 'pausing' || S.ringFlash > 0) {
          const gl = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.4, w * 0.8);
          gl.addColorStop(0, S.ringFlash > 0 ? hexA(S.flashColor, 0.25 * S.ringFlash) : 'rgba(167,139,250,.12)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gl; g.fillRect(0, 0, w, h);
        }
        parts.draw(g);
      }
      function finish() {
        if (S.over) return;
        S.over = true;
        const total = Math.max(1, S.judged);
        const acc = Math.round((S.perfect + S.good * 0.6) / total * 100);
        const hits = S.perfect + S.good;
        let stars = acc >= 85 ? 3 : acc >= 65 ? 2 : acc >= 40 ? 1 : 0;
        if (S.judged < 3) stars = Math.min(stars, 1);
        const tg = o.target || {};
        const goalMet = (tg.perfect ? S.perfect >= tg.perfect : true) && (tg.good ? hits >= tg.good : true);
        api.end({
          content: A.Judge ? A.Judge.reading(S.checked, S.onScript) : null,
          score: S.score, stars, goalMet, perfectPauses: S.perfect,
          s2: S.judged < 3 ? Math.min(1, A.cstar(acc, [40, 65, 85])) : A.cstar(acc, [40, 65, 85]),
          metrics: [{ label: 'perfect pauses', value: S.perfect }, { label: 'pause accuracy', value: acc + '%' }, { label: 'best combo', value: '×' + S.best }],
          skills: { pauses: acc / 100, pace: A.clamp(hits / Math.max(3, total), 0, 1) },
          moments: S.moments.slice(0, 5),
        });
      }
      const stage = api.stage({ update, draw });
      return {
        start() { loadScript(); stage.start(); api.hud.score(0, 'SCORE'); },
        stop() { offEvent(); offFrame(); offAsr(); stage.stop(); panel.remove(); style.remove(); },
      };
    },
  };

  /* ───────────── The Clock (boss) ───────────── */
  function clockGame(api) {
    const topic = A.pick(A.TOPICS, api.rng);
    if (api.setTopic) api.setTopic(topic);
    const S = { t: 0, over: false, lastEnd: 0, spoke: 0, lv: 0, hid: false };
    const top = document.createElement('div');
    top.className = 'ga-topic';
    top.innerHTML = `<small>TALK FOR EXACTLY 60 SECONDS ABOUT</small><span>${A.esc(topic)}</span>`;
    api.root.appendChild(top);
    api.hud.hideTimer();
    const parts = new A.Particles(80);
    const offFrame = api.onFrame((L) => {
      if (S.over) return;
      S.t = L.t / 1000;
      S.lv = L.speaking ? L.level : S.lv * 0.9;
      if (L.speaking) S.spoke += 0.02;
      if (!L.speaking && api.voice.analyzer && api.voice.analyzer.lastSpeechEndT > 0) S.lastEnd = api.voice.analyzer.lastSpeechEndT / 1000;
      if (S.t > 30 && !S.hid) { S.hid = true; api.hud.float('The Clock is hiding!', '#FDE68A', 30); api.sfx.whoosh(); api.haptic('heavy'); }
      if (S.t > 40 && !L.speaking && L.silenceMs > 2000 && S.spoke > 20) finish();
      if (S.t > 80) finish();
    });
    function update(dt) { parts.update(dt); api.hud.score(S.hid ? '??' : Math.floor(S.t) + 's', 'TIME'); }
    function draw(g, w, h, time) {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1C1406'); bg.addColorStop(1, '#3D2A07');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h * 0.58, R = Math.min(w, h) * 0.3;
      g.fillStyle = '#FEF3C7'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#B45309'; g.lineWidth = 10; g.stroke();
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        g.strokeStyle = '#78350F'; g.lineWidth = i % 3 === 0 ? 5 : 2;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.82, cy + Math.sin(a) * R * 0.82); g.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); g.stroke();
      }
      if (!S.hid) {
        const a = -Math.PI / 2 + (S.t / 60) * Math.PI * 2;
        g.strokeStyle = '#DC2626'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78); g.stroke();
      } else {
        // Fog and question marks while it hides.
        g.fillStyle = 'rgba(28,20,6,.82)'; g.beginPath(); g.arc(cx, cy, R * 0.86, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#FDE68A'; g.font = `900 ${Math.round(R * 0.7)}px DM Sans, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.globalAlpha = 0.6 + 0.4 * Math.sin(time * 3); g.fillText('?', cx, cy + 6); g.globalAlpha = 1;
      }
      g.fillStyle = '#78350F'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
      // Eyes on the clock (it's a character).
      g.fillStyle = '#1D1420';
      const look = Math.sin(time * 1.3) * 4;
      g.beginPath(); g.arc(cx - R * 0.3 + look, cy - R * 1.15, 6, 0, Math.PI * 2); g.arc(cx + R * 0.3 + look, cy - R * 1.15, 6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#FDE68A'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy - R * 1.15, R * 0.55, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      // Voice ripple.
      g.strokeStyle = `rgba(253,230,138,${0.15 + S.lv * 0.4})`; g.lineWidth = 3;
      g.beginPath(); g.arc(cx, cy, R + 10 + S.lv * 26, 0, Math.PI * 2); g.stroke();
      parts.draw(g);
    }
    function finish() {
      if (S.over) return;
      S.over = true;
      const end = S.lastEnd || S.t;
      const off = Math.abs(end - 60);
      const win = off <= 3;
      if (win) api.slowmo(1200);
      const stars = off <= 1 ? 3 : off <= 2 ? 2 : off <= 3 ? 1 : 0;
      const v = api.voice.summary() || {};
      api.end({
        score: Math.max(0, Math.round(1000 - off * 120)), stars, win, goalMet: win,
        s2: Math.max(0, Math.min(3.5, 4 - off)),
        scoreLabel: `YOU STOPPED AT ${end.toFixed(1)} S`,
        metrics: [{ label: 'finished at', value: end.toFixed(1) + ' s' }, { label: 'off by', value: off.toFixed(1) + ' s' }, { label: 'fillers', value: (v.fillers || []).length }],
        skills: { impromptu: A.clamp(1 - off / 10, 0, 1), pauses: A.clamp(1 - off / 8, 0, 1) },
        moments: [{ t: end * 1000, cls: win ? 'brilliant' : 'mistake', title: win ? 'Landed on time' : `Off by ${off.toFixed(1)} s`, text: win ? 'Your internal clock is sharp. Timers love you.' : 'Practise with a timer: notice how many points fit in a minute.' }],
      });
    }
    const stage = api.stage({ update, draw });
    return { start() { stage.start(); api.hud.card(topic, 'YOUR TOPIC', 2400); }, stop() { offFrame(); stage.stop(); top.remove(); } };
  }
})();
