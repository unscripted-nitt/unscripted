// Word Forge: collect "power words" by using them out loud.
// Uses the phone's own speech-to-text (on-device on Android 12+). Without it,
// you pick the meaning, then say a sentence aloud to forge the card.
(function () {
  'use strict';
  const A = window.UXA;
  const W8 = { 1: { c: 70, r: 25, e: 5, l: 0 }, 2: { c: 40, r: 40, e: 15, l: 5 }, 3: { c: 20, r: 40, e: 28, l: 12 } };

  function lev(a, b) {
    const m = a.length, n = b.length;
    const d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function usesWord(text, word) {
    const toks = String(text).toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);
    const w = word.toLowerCase();
    const need = Math.max(4, w.length - 3);
    const hit = toks.some((t) => t === w || (t.length >= need && w.slice(0, need) === t.slice(0, need)) || (w.length >= 7 && lev(t, w) <= 2));
    return { hit, words: toks.length };
  }
  A.forgeMatch = usesWord;

  A.games.forge = {
    usesMic: false,
    how() {
      return A.device.speech
        ? ['A power word appears on a card.', 'Tap the mic and say a <b>sentence that uses it</b>.', 'Use it right and it\'s <b>forged</b> into your collection. Rarer words, more XP!']
        : ['A power word appears on a card. Pick what it means.', 'Then say a sentence using it, out loud.', 'Forge it into your collection. Rarer words, more XP!'];
    },
    create(api) {
      const o = api.opts;
      const st = A.state();
      const speech = !!A.device.speech;
      const weights = W8[o.diff || 1];
      const pickWord = (exclude) => {
        const roll = api.rng() * 100;
        let acc = 0, rar = 'c';
        for (const k of ['c', 'r', 'e', 'l']) { acc += weights[k]; if (roll < acc) { rar = k; break; } }
        let pool = A.WORDS.filter((w) => w.rarity === rar && !st.cards[w.word] && !exclude.includes(w.word));
        if (!pool.length) pool = A.WORDS.filter((w) => !exclude.includes(w.word) && !st.cards[w.word]);
        if (!pool.length) pool = A.WORDS.filter((w) => !exclude.includes(w.word));
        return A.pick(pool, api.rng);
      };
      const words = [];
      for (let i = 0; i < 3; i++) words.push(pickWord(words.map((w) => w.word)));
      const S = { i: 0, forged: [], xp: 0, tries: 0, over: false, strike: 0, glow: null, t0: performance.now(), listen: false, rms: 0, verified: 0 };
      // With the speech pack (offline speech-to-text), the quiz path checks the spoken sentence too.
      const pack = () => !!(A.inApp && A.Asr && A.Asr.state === 'ready');
      const parts = new A.Particles(160);
      api.hud.hideTimer();
      api.hud.score('0/3', 'FORGED');

      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;align-items:center;padding:calc(70px + env(safe-area-inset-top)) 18px calc(26px + env(safe-area-inset-bottom));';
      api.root.appendChild(box);
      const style = document.createElement('style');
      style.textContent = `.gf-card{width:min(78vw,300px);aspect-ratio:.72;perspective:1000px;margin-top:6px}
        .gf-in{position:relative;width:100%;height:100%;transition:transform .7s cubic-bezier(.2,.9,.3,1.2);transform-style:preserve-3d}.gf-card.flip .gf-in{transform:rotateY(180deg)}
        .gf-face{position:absolute;inset:0;border-radius:24px;backface-visibility:hidden;-webkit-backface-visibility:hidden;display:flex;flex-direction:column;padding:18px;overflow:hidden}
        .gf-back{background:repeating-linear-gradient(45deg,#2A2238 0 12px,#231C30 12px 24px);border:2px solid #4C3F66;align-items:center;justify-content:center;font-size:64px;font-weight:900;color:#5B4C78}
        .gf-front{transform:rotateY(180deg);background:var(--art,none) center top/100% 56% no-repeat,linear-gradient(180deg,#141110 50%,color-mix(in srgb,var(--rc) 30%,#141110));border:2px solid var(--rc);box-shadow:0 0 40px color-mix(in srgb,var(--rc) 45%,transparent)}
        .gf-front::after{content:'';position:absolute;left:0;right:0;top:40%;height:18%;background:linear-gradient(transparent,#141110);pointer-events:none}.gf-front>span{position:relative;z-index:1}
        .gf-front .rar{align-self:flex-start;background:rgba(14,12,11,.72);padding:4px 8px;border-radius:8px;color:var(--rc)}
        .gf-front .rar{font-size:11px;font-weight:900;letter-spacing:.18em;opacity:.9}.gf-front .wd{font-size:34px;font-weight:900;margin:auto 0 6px;letter-spacing:-.01em}
        .gf-front .mn{font-weight:700;font-size:15px;line-height:1.4;color:rgba(255,255,255,.88)}.gf-front .ex{margin-top:10px;font-size:13.5px;font-style:italic;color:rgba(255,255,255,.6);font-weight:600}
        .gf-front.forged::after{content:'FORGED';position:absolute;top:44%;left:50%;transform:translate(-50%,-50%) rotate(-14deg);border:4px solid #FDE68A;color:#FDE68A;font-size:30px;font-weight:900;padding:4px 14px;border-radius:12px;letter-spacing:.12em;animation:gaPop .45s cubic-bezier(.2,.9,.3,1.4) both;background:rgba(0,0,0,.35)}
        .gf-front.l::before,.gf-front.e::before{content:'';position:absolute;inset:-60%;background:linear-gradient(115deg,transparent 42%,rgba(255,255,255,.3) 50%,transparent 58%);animation:gaShine 2.6s ease-in-out infinite}
        .gf-ask{margin-top:16px;text-align:center;font-weight:800;font-size:16px;min-height:44px}
        .gf-mic{width:84px;height:84px;border-radius:50%;border:0;margin-top:auto;background:linear-gradient(140deg,#FBBF24,#F97316);display:grid;place-items:center;box-shadow:0 6px 0 #9A3412,0 0 0 calc(var(--r,0)*18px) rgba(251,191,36,.25);cursor:pointer;transition:box-shadow .1s}
        .gf-mic svg{width:38px;height:38px;fill:#fff}.gf-mic.on{background:linear-gradient(140deg,#F87171,#DC2626);box-shadow:0 6px 0 #7F1D1D,0 0 0 calc(var(--r,0)*18px) rgba(248,113,113,.3)}
        .gf-said{margin-top:10px;min-height:22px;text-align:center;color:#FDE68A;font-weight:700;font-size:14.5px}
        .gf-opts{width:100%;display:flex;flex-direction:column;gap:8px;margin-top:auto}.gf-opts .ga-btn{text-transform:none;letter-spacing:0;font-size:14.5px;min-height:50px;text-align:left;justify-content:flex-start;line-height:1.25;padding:8px 14px}`;
      api.root.appendChild(style);

      // Every word is its own abstract print (orange, black, cream), toned by rarity.
      function cardArt(w) {
        if (!window.UXArt) return '';
        const kinds = window.UXArt.kinds;
        const tone = { c: 'paper', r: 'ink', e: 'ember', l: 'ink' }[w.rarity] || 'ink';
        return '--art:' + window.UXArt.url(kinds[window.UXArt.hash(w.word) % kinds.length], w.word, { w: 300, h: 230, tone }).replace(/"/g, "'");
      }

      function showWord() {
        const w = words[S.i];
        const rc = A.RARITY[w.rarity];
        S.tries = 0;
        box.innerHTML = `<div class="gf-card"><div class="gf-in"><div class="gf-face gf-back">?</div>
          <div class="gf-face gf-front ${w.rarity}" style="--rc:${rc.color};${cardArt(w)}"><span class="rar">${rc.name.toUpperCase()} · ${A.esc(A.WORD_SETS[w.set])}</span><span class="wd">${A.esc(w.word)}</span><span class="mn">${A.esc(w.meaning)}</span><span class="ex">"${A.esc(w.example)}"</span></div></div></div>
          <div class="gf-ask"></div><div class="gf-said"></div><div class="gf-act" style="width:100%;display:flex;flex-direction:column;align-items:center;flex:1"></div>`;
        setTimeout(() => { const c = box.querySelector('.gf-card'); if (c) c.classList.add('flip'); api.sfx.whoosh(); api.haptic('click'); if (w.rarity === 'l' || w.rarity === 'e') { api.sfx.levelUp(); api.hud.float(rc.name + '!', rc.color, 30); } }, 350);
        setTimeout(() => (speech ? askSpeech(w) : askQuiz(w)), 1050);
      }
      function askSpeech(w) {
        box.querySelector('.gf-ask').innerHTML = `Tap the mic and use <b style="color:#FDE68A">"${A.esc(w.word)}"</b> in a sentence`;
        const act = box.querySelector('.gf-act');
        act.innerHTML = `<button class="gf-mic" aria-label="Speak">${A.icon('mic')}</button><button class="ga-link" data-skip style="margin-top:8px">Skip this word</button>`;
        const mic = act.querySelector('.gf-mic');
        mic.addEventListener('click', () => (S.listen ? stopListen() : listen(w, mic)));
        act.querySelector('[data-skip]').addEventListener('click', () => { stopListen(); next(false); });
      }
      let offSpeech = null;
      async function listen(w, mic) {
        S.listen = true; mic.classList.add('on');
        box.querySelector('.gf-said').textContent = 'Listening…';
        api.haptic('click');
        offSpeech = A.on('speech', (m) => {
          if (m.rms != null) { S.rms = A.clamp((m.rms + 2) / 12, 0, 1); mic.style.setProperty('--r', S.rms.toFixed(2)); return; }
          if (m.partial) box.querySelector('.gf-said').textContent = '"' + m.partial + '"';
          if (m.final != null || m.error) {
            stopListen();
            const texts = [m.final || ''].concat(m.alts || []);
            const best = texts.map((t) => ({ t, ...usesWord(t, w.word) })).sort((a, b) => (b.hit - a.hit) || (b.words - a.words))[0];
            if (m.error && !m.final) { box.querySelector('.gf-said').textContent = m.error === 'nomatch' ? 'I didn\'t catch that. Try again!' : 'Speech isn\'t available right now.'; if (m.error === 'unavailable') { askQuiz(w); } return; }
            box.querySelector('.gf-said').textContent = '"' + (best.t || '') + '"';
            // A real sentence that uses the word (not the word plus a few random ones).
            const sense = A.Judge ? A.Judge.sentence(best.t, w.word) : { ok: true };
            if (best.hit && best.words >= 4 && sense.ok) forge(w, 1, true);
            else {
              S.tries++;
              api.sfx.miss(); api.haptic('heavy');
              box.querySelector('.gf-ask').innerHTML = !best.hit ? `I didn't hear <b style="color:#FDE68A">"${A.esc(w.word)}"</b>. Try again!` : best.words < 4 ? 'Nice! Make it a <b>full sentence</b> (4+ words).' : 'That didn\'t sound like a sentence. Try <b>"I… because…"</b>';
              if (S.tries >= 3) box.querySelector('[data-skip]').textContent = 'Skip this word';
            }
          }
        });
        const r = await A.call('speechStart', { lang: 'en-IN' }, 6000);
        if (!r || !r.ok) { stopListen(); box.querySelector('.gf-said').textContent = 'Speech-to-text isn\'t available, so let\'s quiz instead.'; askQuiz(w); }
      }
      function stopListen() {
        if (!S.listen) return;
        S.listen = false;
        A.send('speechStop');
        if (offSpeech) { offSpeech(); offSpeech = null; }
        const mic = box.querySelector('.gf-mic');
        if (mic) { mic.classList.remove('on'); mic.style.setProperty('--r', 0); }
      }
      function askQuiz(w) {
        const others = A.shuffle(A.WORDS.filter((x) => x.word !== w.word), api.rng).slice(0, 3).map((x) => x.meaning);
        const opts = A.shuffle([w.meaning, ...others], api.rng);
        const front = box.querySelector('.gf-front');
        front.querySelector('.mn').style.visibility = 'hidden';
        front.querySelector('.ex').style.visibility = 'hidden';
        box.querySelector('.gf-ask').innerHTML = `What does <b style="color:#FDE68A">"${A.esc(w.word)}"</b> mean?`;
        const act = box.querySelector('.gf-act');
        act.innerHTML = `<div class="gf-opts">${opts.map((m) => `<button class="ga-btn ghost" data-m="${A.esc(m)}">${A.esc(m)}</button>`).join('')}</div>`;
        act.addEventListener('click', function pickOne(e) {
          const b = e.target.closest('[data-m]');
          if (!b) return;
          act.removeEventListener('click', pickOne);
          front.querySelector('.mn').style.visibility = 'visible';
          front.querySelector('.ex').style.visibility = 'visible';
          if (b.dataset.m === w.meaning) {
            b.classList.add('green'); api.sfx.good(); api.haptic('click');
            if (pack()) { askPack(w); return; }
            box.querySelector('.gf-ask').innerHTML = `Correct! Now say a sentence with <b style="color:#FDE68A">"${A.esc(w.word)}"</b> out loud.`;
            act.innerHTML = `<button class="ga-btn gold" data-done style="margin-top:auto">I said it ✓</button>`;
            act.querySelector('[data-done]').addEventListener('click', () => forge(w, 0.6, false));
          } else {
            b.style.setProperty('--c', '#7F1D1D'); api.sfx.miss(); api.haptic('heavy'); api.hud.shake();
            box.querySelector('.gf-ask').textContent = 'Not quite — read the meaning, it\'ll stick next time.';
            act.innerHTML = '<button class="ga-btn ghost" data-n style="margin-top:auto">Next word</button>';
            act.querySelector('[data-n]').addEventListener('click', () => next(false));
          }
        });
      }
      /* Speech pack: say the sentence, Echo listens (on the phone) and checks it. */
      function askPack(w) {
        box.querySelector('.gf-ask').innerHTML = `Correct! Tap the mic and use <b style="color:#FDE68A">"${A.esc(w.word)}"</b> in a sentence`;
        const act = box.querySelector('.gf-act');
        act.innerHTML = `<button class="gf-mic" aria-label="Speak">${A.icon('mic')}</button><button class="ga-link" data-skip style="margin-top:8px">Skip this word</button>`;
        const mic = act.querySelector('.gf-mic');
        mic.addEventListener('click', () => (S.listen ? packStop() : packListen(w, mic)));
        act.querySelector('[data-skip]').addEventListener('click', () => { packCancel(); next(false); });
      }
      async function packListen(w, mic) {
        S.listen = true; S.packWord = w; mic.classList.add('on');
        const said = box.querySelector('.gf-said');
        said.textContent = 'Listening… tap again when you\'re done';
        api.haptic('click');
        const ok = (A.Voice.on || await A.Voice.start()) && await A.Asr.start(null);
        if (!S.listen || S.over) { if (ok) A.Asr.cancel(); return; }
        if (!ok) {
          S.listen = false; mic.classList.remove('on');
          said.textContent = 'The mic didn\'t start.';
          const act = box.querySelector('.gf-act');
          act.innerHTML = `<button class="ga-btn gold" data-done style="margin-top:auto">I said it ✓</button>`;
          act.querySelector('[data-done]').addEventListener('click', () => forge(w, 0.6, false));
          return;
        }
        S.heardAt = performance.now(); S.packAt = performance.now();
        S.packOff = A.Asr.onUpdate(() => {
          const t = A.Asr.heard().map((x) => x.w).filter((x) => x !== '[unk]').join(' ');
          if (t) { said.textContent = '"' + t + '"'; S.heardAt = performance.now(); }
        });
        S.levelOff = A.Voice.onFrame((L) => mic.style.setProperty('--r', A.clamp(L.level || 0, 0, 1).toFixed(2)));
        // Stops by itself a moment after the words stop (or after 15 s).
        S.packTimer = setInterval(() => {
          const now = performance.now();
          if (now - S.packAt > 15000 || (A.Asr.heard().length >= 4 && now - S.heardAt > 1700)) packStop();
        }, 300);
      }
      function packQuiet() {
        clearInterval(S.packTimer);
        if (S.packOff) { S.packOff(); S.packOff = null; }
        if (S.levelOff) { S.levelOff(); S.levelOff = null; }
        const mic = box.querySelector('.gf-mic');
        if (mic) { mic.classList.remove('on'); mic.style.setProperty('--r', 0); }
      }
      function packCancel() {
        if (!S.listen) return;
        S.listen = false; packQuiet();
        A.Asr.cancel(); A.Voice.stop();
      }
      async function packStop() {
        if (!S.listen) return;
        S.listen = false; packQuiet();
        const said = box.querySelector('.gf-said');
        if (said) said.textContent = 'Checking…';
        const r = await A.Asr.stop();
        A.Voice.stop();
        if (S.over) return;
        const w = S.packWord;
        const text = (r.words || []).map((x) => x.w).filter((x) => x && x !== '[unk]').join(' ');
        const u = usesWord(text, w.word);
        const sense = A.Judge ? A.Judge.sentence(text, w.word) : { ok: true };
        if (said) said.textContent = text ? '"' + text + '"' : '';
        if (u.hit && u.words >= 4 && sense.ok) { forge(w, 1, true); return; }
        if (!u.hit && sense.ok && u.words >= 5) {
          // A real sentence, but the speech pack didn't catch the word itself (it may not know it).
          forge(w, 0.6, true);
          api.hud.float('Forged at 60%: say the word clearly for full XP', '#FDE68A', 40);
          return;
        }
        S.tries++;
        api.sfx.miss(); api.haptic('heavy');
        box.querySelector('.gf-ask').innerHTML = !text ? 'I didn\'t hear anything. Tap the mic and try again!' : u.words < 4 ? 'Nice! Make it a <b>full sentence</b> (4+ words).' : 'That didn\'t sound like a sentence. Try <b>"I… because…"</b>';
      }

      function forge(w, mult, verified) {
        if (verified) S.verified++;
        S.strike = 1.2;
        S.glow = A.RARITY[w.rarity].color;
        const xp = Math.round(A.RARITY[w.rarity].xp * mult);
        S.xp += xp;
        S.forged.push(w);
        const isNew = A.forgeCard(w.word);
        api.hud.score(`${S.forged.length}/3`, 'FORGED');
        const ask = box.querySelector('.gf-ask');
        if (ask) ask.innerHTML = isNew ? `<b style="color:#FDE68A">${A.esc(w.word)}</b> is in your collection ✨` : `Forged again — <b style="color:#FDE68A">${A.esc(w.word)}</b> is getting stronger 💪`;
        let k = 0;
        const hit = () => {
          api.sfx.forge(); api.haptic(k === 2 ? 'success' : 'click');
          const c = box.querySelector('.gf-card');
          if (c) { const r = c.getBoundingClientRect(); parts.burst(r.left + r.width / 2, r.bottom - 10, { n: 22, colors: ['#FDE68A', '#F97316', '#FFFFFF', S.glow], speed: 280, size: 3, gravity: 400 }); }
          if (++k < 3) setTimeout(hit, 230);
          else {
            const f = box.querySelector('.gf-front'); if (f) f.classList.add('forged');
            api.hud.float(`+${xp} XP`, '#FDE68A', 26);
            box.querySelector('.gf-act').innerHTML = `<button class="ga-btn" data-n style="margin-top:auto">${S.i < 2 ? 'Next word' : 'Finish'}</button>`;
            box.querySelector('[data-n]').addEventListener('click', () => next(true));
          }
        };
        hit();
      }
      function next() {
        S.i++;
        if (S.i >= words.length) finish(); else showWord();
      }

      function update(dt) { S.strike = Math.max(0, S.strike - dt); parts.update(dt); }
      function draw(g, w, h, time) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#120C06'); bg.addColorStop(1, '#2E1A08');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // Furnace glow.
        const fg = g.createRadialGradient(w / 2, h * 1.02, 20, w / 2, h * 1.02, h * 0.7);
        fg.addColorStop(0, `rgba(249,115,22,${0.45 + Math.sin(time * 3) * 0.05 + S.strike * 0.2})`); fg.addColorStop(1, 'rgba(249,115,22,0)');
        g.fillStyle = fg; g.fillRect(0, 0, w, h);
        if (S.glow && S.strike > 0) {
          const cg = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.4, w * 0.8);
          cg.addColorStop(0, S.glow + '55'); cg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = cg; g.fillRect(0, 0, w, h);
        }
        if (Math.random() < 0.3) parts.burst(Math.random() * w, h + 5, { n: 1, colors: ['#FDBA74', '#F97316'], speed: 60, gravity: -50, ttl: 2.5, size: 2, angle: -Math.PI / 2, spread: 0.5 });
        parts.draw(g);
      }
      function finish() {
        if (S.over) return;
        S.over = true;
        stopListen(); packCancel();
        const n = S.forged.length;
        const rare = S.forged.some((w) => w.rarity !== 'c');
        const rarest = S.forged.reduce((b, w) => ('crel'.indexOf(w.rarity) > 'crel'.indexOf(b) ? w.rarity : b), 'c');
        const tg = o.target || {};
        api.end({
          score: S.xp * 10, stars: n, speakSec: n * 6, goalMet: (tg.forged ? n >= tg.forged : true) && (tg.rare ? rare : true),
          s2: n + 0.15 * 'crel'.indexOf(rarest) * (n ? 1 : 0),
          metrics: [{ label: 'words forged', value: `${n}/3` }, { label: 'rarest', value: n ? A.RARITY[rarest].name : '—' }, { label: 'collection', value: `${Object.keys(A.state().cards).length}/${A.WORDS.length}` }],
          skills: { vocabulary: n / 3 },
          title: 'Word Forge',
          fv: n && S.verified >= n ? 1 : 0, // every forged word was said out loud and checked
        });
      }
      const stage = api.stage({ update, draw });
      return { start() { stage.start(); showWord(); }, stop() { stopListen(); packCancel(); stage.stop(); box.remove(); style.remove(); } };
    },
  };
})();
