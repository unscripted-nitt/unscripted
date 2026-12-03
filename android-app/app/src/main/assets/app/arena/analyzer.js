// Unscripted Arena: turns the microphone numbers into speaking skills.
//
// Input: one frame every 20 ms from voice-worklet.js
//   [loudness dB, pitch Hz, voicing 0..1, zero-crossing rate, band1 dB, band2 dB, band3 dB]
// Output: live metrics for the games, plus events (syllables, pauses,
// fillers like "umm") and a round summary for Speech Review.
//
// No speech-to-text is used, so this works offline:
//  - pace: syllables found as loudness peaks with dips on both sides
//    (the de Jong & Wempe method), converted to words per minute;
//  - fillers: "uhh"/"umm" keep an unusually steady pitch and vowel colour
//    for a third of a second or more, unlike normal syllables;
//  - pauses: silence between bits of speech;
//  - vocal variety: how much the pitch moves (in semitones).
(function (root) { 
  'use strict';

  const FRAME = 20; // ms
  const C = {
    onDb: 11, offDb: 7, minAbs: -58, hang: 9,
    voiced: 0.62,
    sylHyst: 2.0, sylGap: 5,
    fillMin: 17, fillLong: 30, fillStStd: 0.75, fillDrift: 1.3, fillBand: 2.4, fillDbRange: 8, fillZcr: 0.16,
    pause: { short: 250, power: 600, long: 1600, dead: 3000 },
    wpmWindow: 10000, wordsPerSyl: 1 / 1.5,
  };

  function std(arr, from, to) {
    const n = to - from;
    if (n < 2) return 0;
    let m = 0;
    for (let i = from; i < to; i++) m += arr[i];
    m /= n;
    let v = 0;
    for (let i = from; i < to; i++) v += (arr[i] - m) * (arr[i] - m);
    return Math.sqrt(v / n);
  }

  class VoiceAnalyzer {
    constructor(opts = {}) {
      this.c = Object.assign({}, C, opts);
      this.floor = -62;
      this.noisy = false;
      this.onEvent = null;
      this.live = {};
      this.resetRound();
    }

    /* ── calibration: a second of quiet to learn the room's noise level ── */
    calibrateStart() { this.cal = []; }
    calibrateEnd() {
      const v = (this.cal || []).slice().sort((a, b) => a - b);
      if (v.length) {
        const med = v[Math.floor(v.length * 0.5)];
        this.floor = Math.max(-80, Math.min(-28, med));
      }
      this.noisy = this.floor > -38;
      this.cal = null;
      return { floor: this.floor, noisy: this.noisy };
    }

    resetRound() {
      this.t = 0;
      this.frames = 0;
      this.speaking = false;
      this.above = 0;
      this.below = 0;
      this.speechStartT = -1;
      this.lastSpeechEndT = -1;
      this.firstSpeechT = -1;
      this.speakMs = 0;
      this.events = [];
      this.fillers = [];
      this.pauses = [];
      this.syllables = [];
      this.deadAirLive = false;
      this.talkRing = new Uint8Array(this.c.wpmWindow / FRAME);
      this.shortPauses = [];
      this.shortPauseMs = 0;
      // syllable peak picking
      this.sm = [-99, -99, -99];
      this.peak = -999; this.peakT = 0; this.peakVoiced = false;
      this.dip = 999; this.rising = true; this.lastSylT = -9999;
      this.recentVoiced = 0;
      // voiced run (for fillers)
      this.run = { st: [], d1: [], d2: [], db: [], zcr: [], t0: 0, gap: 0, emitted: false };
      // pitch history
      this.stHist = [];
      this.stMedian = 0;
      this.varWin = []; // {t, st}
      this.variety = 0;
      this.monoMs = 0;
      this.monoStart = -1;
      this.monotone = [];
      this.moveWin = [];
      // timeline buckets (250 ms) for Speech Review
      this.buckets = [];
      this.bk = null;
      this.levelSum = 0; this.levelSq = 0; this.levelN = 0;
      this.env = this.floor;
      this.spDb = [];
      this.spMed = -30;
      this.varSum = 0; this.varN = 0;
      Object.assign(this.live, {
        t: 0, speaking: false, rel: 0, level: 0, dyn: 0, db: -90, voiced: false, f0: 0, st: 0, move: 0,
        variety: 0, monotone: false, wpm: 0, silenceMs: 0, fillers: 0, speakMs: 0, syllables: 0,
      });
    }

    emit(e) {
      this.events.push(e);
      if (this.onEvent) this.onEvent(e);
    }

    /** One 20 ms frame. Returns the live metrics object (reused). */
    push(f) {
      const c = this.c;
      const db = f[0], f0 = f[1], conf = f[2], zcr = f[3];
      if (this.cal) { this.cal.push(db); return this.live; }
      const t = this.t;
      this.t += FRAME;
      this.frames++;
      const rel = db - this.floor;
      const loudEnough = db > c.minAbs;
      const voiced = conf >= c.voiced && f0 >= 70 && f0 <= 420 && rel > c.offDb && loudEnough;

      /* speech / silence with hysteresis */
      if (!this.speaking) {
        if ((rel > c.onDb && loudEnough) || (voiced && rel > c.onDb - 3)) this.above++; else this.above = 0;
        if (this.above >= 2) {
          this.speaking = true;
          this.below = 0;
          const start = t - FRAME;
          if (this.firstSpeechT < 0) this.firstSpeechT = start;
          if (this.lastSpeechEndT >= 0) this.closePause(this.lastSpeechEndT, start);
          this.speechStartT = start;
          this.deadAirLive = false;
          this.emit({ type: 'speechStart', t: start });
        }
      } else {
        if (rel < c.offDb || !loudEnough) this.below++; else this.below = 0;
        if (this.below >= c.hang) {
          this.speaking = false;
          const end = t - (c.hang - 1) * FRAME;
          this.lastSpeechEndT = end;
          this.emit({ type: 'speechEnd', t: end });
        }
      }
      this.talkRing[this.frames % this.talkRing.length] = this.speaking ? 1 : 0;
      if (this.speaking) this.speakMs += FRAME;
      else if (rel < c.offDb && this.frames > 5) {
        // Learn a slowly changing room noise level during silence.
        this.floor = Math.min(this.floor + 0.04, this.floor * 0.99 + db * 0.01);
      }
      const silenceMs = this.speaking || this.lastSpeechEndT < 0 ? 0 : t - this.lastSpeechEndT;
      if (!this.speaking && this.lastSpeechEndT >= 0 && silenceMs >= c.pause.dead && !this.deadAirLive) {
        this.deadAirLive = true;
        this.emit({ type: 'deadAir', t: this.lastSpeechEndT });
      }

      /* syllables: loudness peaks with >= 2 dB dips on both sides */
      this.sm.shift();
      this.sm.push(db);
      const s = (this.sm[0] + this.sm[1] + this.sm[2]) / 3;
      this.recentVoiced = voiced ? 3 : Math.max(0, this.recentVoiced - 1);
      if (this.rising) {
        if (s > this.peak) { this.peak = s; this.peakT = t - FRAME; this.peakVoiced = this.recentVoiced > 0; }
        if (this.recentVoiced > 0) this.peakVoiced = true;
        if (s < this.peak - c.sylHyst) {
          const ok = this.peakVoiced && this.peak - this.floor > c.onDb && this.peak > c.minAbs && (this.peakT - this.lastSylT) >= c.sylGap * FRAME;
          if (ok) {
            this.lastSylT = this.peakT;
            this.syllables.push(this.peakT);
            this.emit({ type: 'syllable', t: this.peakT });
          }
          this.rising = false;
          this.dip = s;
        }
      } else {
        if (s < this.dip) this.dip = s;
        if (s > this.dip + c.sylHyst) { this.rising = true; this.peak = s; this.peakT = t; this.peakVoiced = voiced; }
      }

      /* pitch: semitones, variety, monotone stretches */
      let st = 0;
      if (voiced) {
        const abs = 12 * Math.log2(f0 / 100);
        this.stHist.push(abs);
        if (this.stHist.length > 1500) this.stHist.shift();
        if (this.frames % 25 === 0 || this.stHist.length < 30) {
          const sorted = this.stHist.slice().sort((a, b) => a - b);
          this.stMedian = sorted[Math.floor(sorted.length / 2)];
        }
        st = abs - this.stMedian;
        this.varWin.push(t, abs);
        this.moveWin.push(t, abs);
      }
      while (this.varWin.length && this.varWin[0] < t - 4000) this.varWin.splice(0, 2);
      while (this.moveWin.length && this.moveWin[0] < t - 400) this.moveWin.splice(0, 2);
      if (this.frames % 5 === 0) {
        const vals = [];
        for (let i = 1; i < this.varWin.length; i += 2) vals.push(this.varWin[i]);
        this.variety = vals.length >= 25 ? std(vals, 0, vals.length) : this.variety * 0.98;
        if (vals.length >= 25) { this.varSum += this.variety; this.varN++; }
      }
      let move = 0;
      if (this.moveWin.length >= 4) move = Math.abs(this.moveWin[this.moveWin.length - 1] - this.moveWin[1]);
      const voicedRecent = this.varWin.length / 2;
      // Monotone: little pitch movement while talking (short pauses don't break a stretch).
      const talkingish = this.speaking || (this.lastSpeechEndT >= 0 && silenceMs < 1200);
      const mono = talkingish && voicedRecent >= 60 && this.variety < 1.15;
      if (mono) {
        if (this.monoStart < 0) this.monoStart = t;
        this.monoMs += FRAME;
      } else if (this.monoStart >= 0) {
        if (t - this.monoStart >= 3000) this.monotone.push({ t0: this.monoStart, t1: t });
        this.monoStart = -1;
      }

      /* fillers: steady pitch + steady vowel colour for >= ~340 ms */
      this.fillerStep(f, voiced, t);

      /* loudness: smoothed envelope, absolute (level) and relative to your usual voice (dyn) */
      const target = this.speaking ? db : Math.max(this.floor, db);
      this.env += (target - this.env) * (target > this.env ? 0.35 : 0.1);
      if (this.speaking && voiced) {
        this.spDb.push(db);
        if (this.spDb.length > 500) this.spDb.shift();
        if (this.frames % 25 === 0 || this.spDb.length < 40) {
          const sorted = this.spDb.slice().sort((a, b) => a - b);
          this.spMed = sorted[Math.floor(sorted.length / 2)];
        }
      }
      const level = Math.max(0, Math.min(1, (this.env + 50) / 38));
      const dyn = this.spDb.length < 20 ? 0 : Math.max(-1, Math.min(1, (this.env - this.spMed) / 9));
      if (this.speaking) { this.levelSum += level; this.levelSq += level * level; this.levelN++; }
      const L = this.live;
      L.t = t; L.speaking = this.speaking; L.rel = rel; L.level = level; L.dyn = dyn; L.db = this.env; L.voiced = voiced; L.f0 = voiced ? f0 : 0;
      L.st = st; L.move = move; L.variety = this.variety; L.monotone = mono; L.silenceMs = silenceMs;
      L.fillers = this.fillers.length; L.speakMs = this.speakMs; L.syllables = this.syllables.length;
      if (this.frames % 10 === 0) L.wpm = this.wpmAt(t);

      /* 250 ms timeline buckets */
      if (!this.bk || t - this.bk.t >= 250) {
        if (this.bk) this.buckets.push(this.finishBucket(this.bk));
        this.bk = { t, n: 0, sp: 0, lv: 0, st: 0, stn: 0 };
      }
      const b = this.bk;
      b.n++; if (this.speaking) b.sp++; b.lv += level; if (voiced) { b.st += st; b.stn++; }
      return L;
    }

    finishBucket(b) {
      return { t: b.t, speak: b.n ? b.sp / b.n : 0, level: b.n ? b.lv / b.n : 0, st: b.stn ? b.st / b.stn : null };
    }

    fillerStep(f, voiced, t) {
      const c = this.c;
      const r = this.run;
      const lowZ = f[3] < c.fillZcr;
      if (voiced && lowZ) {
        if (r.st.length === 0) { r.t0 = t; r.emitted = false; }
        r.gap = 0;
        r.st.push(12 * Math.log2(f[1] / 100));
        r.d1.push(f[4] - f[5]);
        r.d2.push(f[5] - f[6]);
        r.db.push(f[0]);
        if (r.st.length > 60) { r.st.shift(); r.d1.shift(); r.d2.shift(); r.db.shift(); r.t0 += FRAME; }
        if (!r.emitted && r.st.length >= c.fillMin) {
          const stable = this.isSteady(r, r.st.length - c.fillMin, r.st.length);
          if (stable) {
            r.stableFrom = r.stableFrom == null ? t - (c.fillMin - 1) * FRAME : r.stableFrom;
            r.stableTo = t;
            if (t - r.stableFrom >= (c.fillLong - 1) * FRAME) this.emitFiller(r.stableFrom, t, true);
          } else if (r.stableFrom != null) {
            this.emitFiller(r.stableFrom, r.stableTo, false);
          }
        }
      } else {
        // Tolerate a single odd frame inside a run (pitch trackers glitch).
        if (r.st.length && r.gap < 1) { r.gap++; return; }
        if (!r.emitted && r.stableFrom != null) this.emitFiller(r.stableFrom, r.stableTo, false);
        r.st.length = 0; r.d1.length = 0; r.d2.length = 0; r.db.length = 0;
        r.stableFrom = null; r.stableTo = null; r.emitted = false; r.gap = 0;
      }
    }

    isSteady(r, a, b) {
      const c = this.c;
      if (std(r.st, a, b) > c.fillStStd) return false;
      if (Math.abs(r.st[b - 1] - r.st[a]) > c.fillDrift) return false;
      if (std(r.d1, a, b) > c.fillBand || std(r.d2, a, b) > c.fillBand) return false;
      let lo = 999, hi = -999;
      for (let i = a; i < b; i++) { if (r.db[i] < lo) lo = r.db[i]; if (r.db[i] > hi) hi = r.db[i]; }
      return hi - lo <= c.fillDbRange;
    }

    emitFiller(t0, t1, long) {
      const r = this.run;
      r.emitted = true;
      const nearPause = (this.lastSpeechEndT >= 0 && t0 - this.speechStartT < 260) || long;
      const e = { type: 'filler', t0, t1: t1 + FRAME, conf: nearPause ? 0.9 : 0.7 };
      // A filler isn't a syllable of real words: don't count it towards pace.
      while (this.syllables.length && this.syllables[this.syllables.length - 1] >= t0 - FRAME) this.syllables.pop();
      this.fillers.push(e);
      this.emit(e);
    }

    closePause(t0, t1) {
      const c = this.c.pause;
      const dur = t1 - t0;
      if (dur < c.short) return;
      const kind = dur >= c.dead ? 'dead' : dur >= c.long ? 'long' : dur >= c.power ? 'power' : 'short';
      const p = { type: 'pause', t0, t1, dur, kind };
      if (dur < 1000) { this.shortPauses.push(p); this.shortPauseMs += dur; }
      this.pauses.push(p);
      this.emit(p);
    }

    wpmAt(t) {
      // Syllables per minute of talking (speech plus short pauses), as words.
      const from = t - this.c.wpmWindow;
      let syl = 0;
      for (let i = this.syllables.length - 1; i >= 0 && this.syllables[i] >= from; i--) syl++;
      let speechFrames = 0;
      const ring = this.talkRing;
      const n = Math.min(ring.length, this.frames);
      for (let i = 0; i < n; i++) speechFrames += ring[i];
      let shortMs = 0;
      for (let i = this.shortPauses.length - 1; i >= 0 && this.shortPauses[i].t1 > from; i--) {
        const p = this.shortPauses[i];
        shortMs += p.t1 - Math.max(p.t0, from);
      }
      const talkMs = speechFrames * FRAME + shortMs;
      if (talkMs < 1500 || syl < 3) return 0;
      return Math.round(syl / (talkMs / 60000) * this.c.wordsPerSyl);
    }

    /** Ends the round and returns everything Speech Review needs. */
    summary() {
      const t = this.t;
      if (this.speaking) { this.lastSpeechEndT = t; }
      if (this.monoStart >= 0 && t - this.monoStart >= 3000) this.monotone.push({ t0: this.monoStart, t1: t });
      if (this.bk) { this.buckets.push(this.finishBucket(this.bk)); this.bk = null; }
      const talkEnd = this.lastSpeechEndT < 0 ? t : this.lastSpeechEndT;
      const talkMs = Math.max(1, this.speakMs + this.shortPauseMs);
      const syl = this.syllables.length;
      const wpm = syl >= 5 ? Math.round(syl / (talkMs / 60000) * this.c.wordsPerSyl) : 0;
      const levelAvg = this.levelN ? this.levelSum / this.levelN : 0;
      const levelStd = this.levelN ? Math.sqrt(Math.max(0, this.levelSq / this.levelN - levelAvg * levelAvg)) : 0;
      return {
        durMs: t,
        speakMs: this.speakMs,
        firstSpeechMs: this.firstSpeechT,
        endMs: talkEnd,
        syllables: syl,
        wpm,
        fillers: this.fillers.slice(),
        pauses: this.pauses.slice(),
        monotone: this.monotone.slice(),
        variety: this.varN ? this.varSum / this.varN : this.variety,
        levelAvg,
        levelStd,
        buckets: this.buckets.slice(),
        floor: this.floor,
        noisy: this.noisy,
      };
    }
  }

  VoiceAnalyzer.FRAME = FRAME;
  VoiceAnalyzer.defaults = C;
  if (typeof module !== 'undefined' && module.exports) module.exports = { VoiceAnalyzer };
  else root.VoiceAnalyzer = VoiceAnalyzer;
})(typeof window !== 'undefined' ? window : this);
