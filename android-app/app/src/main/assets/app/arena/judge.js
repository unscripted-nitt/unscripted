/*
 * Unscripted Arena: judging what was said (on the phone, from the speech-to-text words).
 *
 *  - Free talk: does it make sense as English (not a string of random words), is it
 *    on the topic, and is there something in it? No AI service: word-order patterns,
 *    function words, topic words and their themes, repetition.
 *  - Reading games: follows the reader through the script (fuzzy, word by word).
 *  - Signals for fair play: phrasing that reads like a chatbot's, reading-style delivery.
 *
 * Kept deliberately forgiving: speech-to-text on a phone mishears words, accents
 * differ, and a real speaker should never be punished for that.
 */
(function () {
  'use strict';
  const A = (window.UXA = window.UXA || {});

  // The small words that hold English sentences together.
  const FUNC = new Set(('a an the this that these those there here it its it\'s i me my mine we us our you your he him his she her they them their ' +
    'is am are was were be been being do does did done have has had having will would shall should can could may might must ' +
    'and or but so because if then than when while as at by for from in into of off on onto out over to up with without about after before ' +
    'not no yes very just also too really only even still again ever never always all some any each every more most much many few lot lots ' +
    'what which who whom whose why how where whenever whatever something anything nothing everything someone anyone everyone ' +
    'one two first like get got go going went make made let lets let\'s say said think know want see because cause ' +
    'im i\'m dont don\'t can\'t cant isn\'t wasn\'t didn\'t won\'t you\'re youre we\'re they\'re that\'s thats there\'s theres it\'ll i\'ll i\'ve i\'d ' +
    'okay ok well um uh oh hmm yeah maybe actually basically probably definitely').split(/\s+/));

  // Themes: topic words pull in related everyday words (stems).
  const THEMES = {
    campus: 'campus college hostel class lecture exam semester professor teacher student senior junior library mess canteen course attend attendance assignment project lab club fest department friend roommate',
    food: 'food eat eating taste tasty meal mess canteen cook cooking dish spicy sweet breakfast lunch dinner snack hungry chai coffee tea rice pizza delicious kitchen recipe',
    time: 'time hour hours day morning night early late minute clock schedule week weekend sleep wake routine free',
    travel: 'travel trip ticket place city country visit flight train beach mountain journey road explore holiday abroad map',
    animals: 'animal animals dog dogs cat cats pet pets bird lion tiger elephant monkey wild zoo bark mascot',
    tech: 'technology tech phone phones smartphone app apps internet computer robot robots ai artificial intelligence machine code software gadget screen online digital data future device',
    social: 'social media instagram whatsapp friends online post posts followers lonely connect connected chat message scroll',
    school: 'school homework exam exams study studying test marks grade class teacher learn learning classroom subject',
    money: 'money pay paid rich cost price buy job salary earn earning business sell spend save',
    future: 'future year years 2050 tomorrow change world next robots space mars plan dream',
    city: 'city town law rule rules government people traffic road public park mayor principal charge',
    nature: 'nature rain mountain mountains beach beaches sea river tree trees weather sun sky green',
    books: 'book books read reading paper page pages library story stories novel kindle ebook screen',
    stories: 'remember time when happened day felt feel moment first ago once story suddenly realised realized learned',
    family: 'family mother mom father dad parents brother sister grandmother grandfather home tradition festival together',
    music: 'song songs music listen sing singer band tune lyrics',
    skill: 'skill skills learn master practice practise talent overnight teach class',
    speaking: 'speak speaking speech stage audience talk people nervous confident confidence voice words',
    language: 'language languages english hindi tamil speak learn words',
    failure: 'fail failure failed mistake mistakes learn lesson teacher try again success',
    hobby: 'hobby hobbies money passion fun weekend time interest',
    cars: 'car cars drive driving driver road traffic self-driving accident safe',
    power: 'superhero power powers fly invisible strength annoying secret',
    colour: 'colour color week red blue black grey gray yellow green orange mood',
    sell: 'pen buy sell write writing ink price need',
    wake: 'wake early morning 5 sleep alarm routine day productive sunrise',
  };
  const THEME_STEMS = Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, new Set(v.split(/\s+/).map(stem))]));

  function stem(w) {
    w = String(w).toLowerCase().replace(/[^a-z0-9']/g, '').replace(/'s$/, '');
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    else if (w.length > 4 && w.endsWith('es')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    return w;
  }
  const norm = (w) => String(w || '').toLowerCase().replace(/[^a-z0-9']/g, '');
  const tokens = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
  const isFunc = (w) => FUNC.has(norm(w));

  /** Topic words and the themes they touch. */
  function topicLexicon(topic) {
    const toks = tokens(topic).filter((w) => !isFunc(w) && w.length > 2);
    const keys = new Set(toks.map(stem));
    const themes = new Set();
    for (const [k, set] of Object.entries(THEME_STEMS)) {
      for (const t of keys) if (set.has(t)) { themes.add(k); break; }
    }
    const related = new Set();
    themes.forEach((k) => THEME_STEMS[k].forEach((s) => related.add(s)));
    return { keys, related, themes: [...themes] };
  }

  /**
   * Judges a free-talk round.
   * words: [{ w, s, e }] (or strings); topic: the prompt; speakSec: seconds of voiced speech.
   */
  function free({ words, topic = '', speakSec = 0 }) {
    const ws = (words || []).map((x) => norm(typeof x === 'string' ? x : x.w)).filter((w) => w && w !== '[unk]');
    const n = ws.length;
    const out = { available: true, words: n, wpm: speakSec > 5 ? Math.round(n / (speakSec / 60)) : 0, flags: [] };
    // Did the phone hear words at all? (~2.3 words per second of voiced speech is normal.)
    const expected = Math.max(1, speakSec * 2.3);
    out.heard = Math.min(1, n / expected);
    if (speakSec < 8) { out.verdict = 'short'; out.score = null; out.note = 'Too short to judge the content.'; return out; }
    if (n < Math.max(6, expected * 0.18)) {
      out.verdict = 'unclear'; out.score = null; out.flags.push('unclear');
      out.note = 'I couldn\'t make out many words. Speak a little clearer and closer to the phone.';
      return out;
    }
    // Sense: function-word share and runs of content words (random word lists have long runs).
    let fn = 0, run = 0, maxRun = 0, inLongRuns = 0;
    const runs = [];
    ws.forEach((w) => {
      if (FUNC.has(w)) { fn++; if (run) runs.push(run); run = 0; } else { run++; maxRun = Math.max(maxRun, run); }
    });
    if (run) runs.push(run);
    runs.forEach((r) => { if (r >= 4) inLongRuns += r; });
    const funcRatio = fn / n;
    const longRunShare = inLongRuns / n;
    out.funcRatio = Math.round(funcRatio * 100) / 100;
    out.longRuns = Math.round(longRunShare * 100) / 100;
    let sense = Math.min(1, Math.max(0, (funcRatio - 0.14) / 0.22)) * (1 - Math.min(1, Math.max(0, (longRunShare - 0.2) / 0.45)));
    // Repetition: the same word over and over isn't content.
    const content = ws.filter((w) => !FUNC.has(w));
    const counts = {};
    content.forEach((w) => { const s = stem(w); counts[s] = (counts[s] || 0) + 1; });
    const uniq = Object.keys(counts).length;
    const top = Math.max(0, ...Object.values(counts));
    if (content.length >= 10 && top / content.length > 0.3) { out.flags.push('repeat'); sense *= 0.6; }
    out.sense = Math.round(sense * 100) / 100;
    // Relevance to the topic (topic words count double; themed words count once).
    const lex = topicLexicon(topic);
    let hits = 0, keyHits = 0;
    content.forEach((w) => { const s = stem(w); if (lex.keys.has(s)) { keyHits++; hits += 2; } else if (lex.related.has(s)) hits += 1; });
    const per100 = hits / Math.max(1, n) * 100;
    out.relevance = !topic || (!lex.keys.size && !lex.related.size) ? null : Math.round(Math.min(1, per100 / 6) * 100) / 100;
    out.topicHits = keyHits;
    // Substance: different ideas (distinct content words per minute of speech).
    const perMin = uniq / Math.max(0.25, speakSec / 60);
    out.substance = Math.round(Math.min(1, perMin / 30) * 100) / 100;
    // Verdict, kindest reading first.
    const rel = out.relevance == null ? 0.7 : out.relevance;
    out.score = Math.round(100 * (0.45 * out.sense + 0.3 * rel + 0.25 * out.substance));
    if (out.sense < 0.3 && n >= 12) {
      out.verdict = 'random'; out.flags.push('random');
      out.note = 'That sounded like separate words, not sentences. Say real sentences about the topic.';
    } else if (out.relevance != null && keyHits === 0 && out.relevance < 0.35 && n >= 35) {
      out.verdict = 'offtopic'; out.flags.push('offtopic');
      out.note = 'You drifted away from the topic. Bring it back to the prompt on screen.';
    } else if (out.substance < 0.35) {
      out.verdict = 'thin'; out.note = 'Clear, but there wasn\'t much in it. Add an example or a reason.';
    } else if (out.sense > 0.7 && rel >= 0.5 && out.substance >= 0.6) {
      out.verdict = 'great'; out.note = 'Clear sentences, on topic, with real ideas in them.';
    } else {
      out.verdict = 'good'; out.note = 'Made sense and stayed on topic.';
    }
    const ai = aiHints(ws.join(' '));
    if (ai >= 2) out.flags.push('ai-phrasing');
    return out;
  }

  /** How the verdict changes the round (stars cap and XP multiplier). */
  const EFFECT = {
    great: { maxStars: 3, xp: 1.1, label: 'Great content', color: '#22C55E' },
    good: { maxStars: 3, xp: 1, label: 'On topic', color: '#86EFAC' },
    thin: { maxStars: 2, xp: 0.85, label: 'A bit thin', color: '#FBBF24' },
    offtopic: { maxStars: 1, xp: 0.6, label: 'Off topic', color: '#FB923C' },
    unclear: { maxStars: 2, xp: 0.8, label: 'Hard to hear', color: '#FBBF24' },
    random: { maxStars: 0, xp: 0.2, label: 'Random words', color: '#EF4444' },
    short: { maxStars: 3, xp: 1, label: 'Too short to judge', color: '#C2B8AE' },
    // reading games
    onscript: { maxStars: 3, xp: 1, label: 'Read the script', color: '#22C55E' },
    mixed: { maxStars: 2, xp: 0.75, label: 'Some lines were off', color: '#FBBF24' },
    offscript: { maxStars: 0, xp: 0.25, label: 'Off script', color: '#EF4444' },
  };

  /** Verdict for a reading game from lines checked against the script. */
  function reading(checked, onScript) {
    if (checked < 2) return null;
    const k = onScript / checked;
    if (k >= 0.7) return { verdict: 'onscript', score: Math.round(k * 100), note: 'You read the words on screen.' };
    if (k >= 0.4) return { verdict: 'mixed', score: Math.round(k * 100), note: 'Some lines didn\'t match the script. Read each line as written.' };
    return { verdict: 'offscript', score: Math.round(k * 100), note: 'Most of what you said wasn\'t the script. Read the words on screen.', flags: ['offscript'] };
  }

  /** Is this a real sentence that uses the word (Word Forge)? */
  function sentence(text, word) {
    const ws = tokens(text);
    const fn = ws.filter((w) => FUNC.has(w)).length;
    let run = 0, maxRun = 0;
    ws.forEach((w) => { if (FUNC.has(w)) run = 0; else maxRun = Math.max(maxRun, ++run); });
    const ok = ws.length >= 4 && fn >= 1 && fn / ws.length >= 0.15 && maxRun <= Math.max(4, Math.ceil(ws.length * 0.6));
    return { ok, words: ws.length };
  }

  /* ───────── following a reader through a script ───────── */

  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 3;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  const close = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (lev(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1) || a.slice(0, 4) === b.slice(0, 4) && Math.abs(a.length - b.length) <= 3));

  /**
   * A follower for one script: feed it the words heard so far and it tells you
   * how far through the script the reader is, and how many heard words were off-script.
   */
  function follower(scriptText) {
    const script = tokens(scriptText.replace(/\|/g, ' '));
    return {
      script,
      vocab: [...new Set(script)],
      /** Aligns the heard words (in order) against the script; returns { pos, matched, extra }. */
      align(heard) {
        let pos = 0, matched = 0, extra = 0;
        for (const raw of heard) {
          const w = norm(raw);
          if (!w) continue;
          if (w === '[unk]' || w === 'unk') { extra++; continue; }
          let hit = -1;
          for (let j = pos; j < Math.min(script.length, pos + 6); j++) if (close(w, script[j])) { hit = j; break; }
          if (hit >= 0) { matched++; pos = hit + 1; } else extra++;
        }
        return { pos, matched, extra, total: script.length };
      },
    };
  }

  /* ───────── fair-play hints ───────── */
  const AI_PHRASES = ['in conclusion', 'it is important to note', 'it\'s important to note', 'delve', 'furthermore', 'moreover', 'in today\'s fast paced', 'tapestry',
    'a testament to', 'plays a crucial role', 'in summary', 'navigate the complexities', 'ever evolving', 'ever-evolving', 'multifaceted', 'foster', 'paramount', 'embark on a journey'];
  function aiHints(text) {
    const t = ' ' + String(text).toLowerCase() + ' ';
    return AI_PHRASES.reduce((n, p) => n + (t.includes(' ' + p + ' ') || t.includes(' ' + p) ? 1 : 0), 0);
  }

  /* ───────── prize weeks: does this round count for the prize league? ───────── */
  /*
   * The same rules run on the server (functions/arena.js, fairness()), which has
   * the final say. 'no': doesn't count for the league; 'rv': counts, but the club
   * sees a note in Prize check; 'ok': counts.
   */
  const FAIR_TEXT = {
    camera: 'the camera was off. Prize rounds need the front camera.',
    face: 'the camera couldn\'t see your face for most of it. Hold the phone in front of you, in good light.',
    lips: 'your lips didn\'t move with the voice. Recordings and AI voices don\'t count.',
    content: 'the words weren\'t real sentences or weren\'t the script.',
    pack: 'prize rounds need the speech pack, so Echo can check your words.',
    forge: 'Word Forge counts when you say each sentence out loud with the speech pack.',
    old: 'this version of the app can\'t run the prize checks. Update the app to play prize rounds.',
  };
  function fair(r) {
    if (!r) return { ok: 'no', why: 'old' };
    if (r.game === 'forge') return r.fv === 1 ? { ok: 'ok' } : { ok: 'no', why: 'forge' };
    if (r.cam == null) return { ok: 'no', why: 'old' };
    if (!r.cam) return { ok: 'no', why: 'camera' };
    if (r.fc < 0.4) return { ok: 'no', why: 'face' };
    if (r.lv === 'fail') return { ok: 'no', why: 'lips' };
    if (r.cv === 'random' || r.cv === 'offscript') return { ok: 'no', why: 'content' };
    if (!r.asr) return { ok: 'no', why: 'pack' };
    const notes = [];
    if (r.lv === 'weak' || r.lv === 'none' || r.lv === 'short') notes.push('lips');
    if ((r.ai || 0) >= 2) notes.push('ai');
    if (r.lk > 0.5) notes.push('looking');
    if (r.cv === 'offtopic' || r.cv === 'unclear' || r.cv === 'none') notes.push('content');
    return notes.length ? { ok: 'rv', why: notes.join(',') } : { ok: 'ok' };
  }
  fair.text = FAIR_TEXT;

  A.Judge = { free, EFFECT, reading, sentence, follower, tokens, norm, stem, isFunc, aiHints, topicLexicon, fair };
  if (typeof module !== 'undefined' && module.exports) module.exports = A.Judge;
})();
