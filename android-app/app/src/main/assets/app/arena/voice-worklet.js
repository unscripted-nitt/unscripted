// Unscripted Arena: microphone analysis, run on the audio thread.
//
// Turns raw microphone audio into a few numbers every 20 ms (loudness, pitch,
// how "voiced" the sound is, and three band energies). Only these numbers
// leave the audio thread; the audio itself is never stored or sent anywhere.
// Kept small and allocation-free so it is light on battery.
/* global registerProcessor, AudioWorkletProcessor, sampleRate */

class VoiceDSP {
  constructor(inRate) {
    this.ratio = Math.max(1, Math.round(inRate / 16000));
    this.fs = inRate / this.ratio; // ~16 kHz
    this.hop = Math.round(this.fs * 0.02); // 20 ms
    this.win = this.hop * 2; // 40 ms
    this.ring = new Float32Array(this.win);
    this.pos = 0;
    this.filled = 0;
    this.n = 0; // samples since last frame
    // Decimation (simple averaging) state.
    this.decAcc = 0;
    this.decN = 0;
    // Energy of the previous and current hop (for a 40 ms window).
    this.ePrev = 0;
    this.eCur = 0;
    this.zc = 0;
    this.last = 0;
    // Band filters (RBJ band-pass, 0 dB peak) around speech formant regions.
    this.bands = [this.bp(500, 1.1), this.bp(1300, 1.2), this.bp(2700, 1.3)];
    this.bandE = new Float64Array(3);
    // Pitch (YIN) on an 8 kHz copy of the window.
    this.pw = this.win >> 1;
    this.px = new Float32Array(this.pw);
    this.tauMin = Math.max(2, Math.floor(this.fs / 2 / 420));
    this.tauMax = Math.min(this.pw - 40, Math.ceil(this.fs / 2 / 70));
    this.d = new Float32Array(this.tauMax + 2);
    this.out = new Float32Array(7);
  }

  bp(f, q) {
    const w = 2 * Math.PI * f / this.fs;
    const a = Math.sin(w) / (2 * q);
    const a0 = 1 + a;
    return { b0: a / a0, b2: -a / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }

  /** Feeds input samples; calls onFrame(Float32Array[7]) every 20 ms. */
  push(input, onFrame) {
    const r = this.ratio;
    const tap = this.onSample;
    for (let i = 0; i < input.length; i++) {
      this.decAcc += input[i];
      if (++this.decN < r) continue;
      const s = this.decAcc / r;
      this.decAcc = 0;
      this.decN = 0;
      if (tap) tap(s);
      this.sample(s, onFrame);
    }
  }

  /**
   * Content checks: while on, collects the ~16 kHz audio as 16-bit chunks of
   * about 200 ms and hands each to onChunk (it goes to the phone's offline
   * speech-to-text, never off the phone).
   */
  pcm(on, onChunk) {
    if (!on) { this.onSample = null; return; }
    const size = Math.round(this.fs * 0.2);
    let buf = new Int16Array(size), n = 0;
    this.onSample = (s) => {
      const v = s * 32767;
      buf[n++] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
      if (n === size) { onChunk(buf); buf = new Int16Array(size); n = 0; }
    };
  }

  sample(s, onFrame) {
    this.ring[this.pos] = s;
    this.pos = (this.pos + 1) % this.win;
    if (this.filled < this.win) this.filled++;
    this.eCur += s * s;
    if ((s >= 0) !== (this.last >= 0)) this.zc++;
    this.last = s;
    for (let k = 0; k < 3; k++) {
      const f = this.bands[k];
      const y = f.b0 * s + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
      f.x2 = f.x1; f.x1 = s; f.y2 = f.y1; f.y1 = y;
      this.bandE[k] += y * y;
    }
    if (++this.n >= this.hop) this.frame(onFrame);
  }

  frame(onFrame) {
    const hop = this.hop;
    const energy = (this.ePrev + this.eCur) / (this.win);
    const db = 10 * Math.log10(energy + 1e-10);
    const zcr = this.zc / hop;
    const o = this.out;
    o[0] = db;
    o[1] = 0;
    o[2] = 0;
    o[3] = zcr;
    for (let k = 0; k < 3; k++) {
      o[4 + k] = 10 * Math.log10(this.bandE[k] / hop + 1e-10);
      this.bandE[k] = 0;
    }
    if (db > -62 && this.filled >= this.win) this.pitch(o);
    this.ePrev = this.eCur;
    this.eCur = 0;
    this.zc = 0;
    this.n = 0;
    onFrame(o);
  }

  // YIN pitch detection (de Cheveigné & Kawahara) on the last 40 ms at 8 kHz.
  pitch(o) {
    const x = this.px;
    const w = this.win;
    for (let j = 0; j < this.pw; j++) {
      const a = this.ring[(this.pos + 2 * j) % w];
      const b = this.ring[(this.pos + 2 * j + 1) % w];
      x[j] = (a + b) * 0.5;
    }
    const tMax = this.tauMax;
    const W = this.pw - tMax;
    const d = this.d;
    let sum = 0;
    d[0] = 1;
    let best = -1;
    let bestVal = 1;
    for (let tau = 1; tau <= tMax; tau++) {
      let acc = 0;
      for (let j = 0; j < W; j++) {
        const diff = x[j] - x[j + tau];
        acc += diff * diff;
      }
      sum += acc;
      const v = sum > 0 ? acc * tau / sum : 1;
      d[tau] = v;
    }
    // First dip under the threshold (then its local minimum), else the global minimum.
    for (let tau = this.tauMin; tau <= tMax; tau++) {
      if (d[tau] < 0.18) {
        while (tau + 1 <= tMax && d[tau + 1] < d[tau]) tau++;
        best = tau;
        bestVal = d[tau];
        break;
      }
    }
    if (best < 0) {
      for (let tau = this.tauMin; tau <= tMax; tau++) if (d[tau] < bestVal) { bestVal = d[tau]; best = tau; }
    }
    if (best < 0) return;
    let t = best;
    if (best > 1 && best < tMax) {
      const a = d[best - 1];
      const b = d[best];
      const c = d[best + 1];
      const den = a - 2 * b + c;
      if (den > 0) t = best + 0.5 * (a - c) / den;
    }
    o[1] = (this.fs / 2) / t;
    o[2] = Math.max(0, Math.min(1, 1 - bestVal));
  }
}

if (typeof registerProcessor === 'function') {
  class VoiceProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.dsp = new VoiceDSP(sampleRate);
      this.batch = new Float32Array(7 * 2);
      this.count = 0;
      this.alive = true;
      this.port.onmessage = (e) => {
        if (e.data === 'stop') this.alive = false;
        else if (e.data === 'pcm:on') this.dsp.pcm(true, (b) => this.port.postMessage({ pcm: b, rate: this.dsp.fs }, [b.buffer]));
        else if (e.data === 'pcm:off') this.dsp.pcm(false);
      };
      this.onFrame = (f) => {
        this.batch.set(f, this.count * 7);
        if (++this.count === 2) {
          this.port.postMessage(this.batch);
          this.batch = new Float32Array(7 * 2);
          this.count = 0;
        }
      };
    }

    process(inputs) {
      const ch = inputs[0] && inputs[0][0];
      if (ch) this.dsp.push(ch, this.onFrame);
      return this.alive;
    }
  }
  registerProcessor('unscripted-voice', VoiceProcessor);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { VoiceDSP };
