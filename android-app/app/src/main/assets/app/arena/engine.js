// Unscripted Arena: shared engine (bridge to Android, microphone, sound,
// haptics, a light canvas loop, particles and storage).
// Everything here is built to be gentle on battery: the microphone and
// animation loops only run while a game is on screen, frame rates are capped
// and work stops the moment the screen is hidden.
(function () {
  'use strict';
  const A = (window.UXA = window.UXA || {});

  /* ───────────────────────── small helpers ───────────────────────── */

  A.$ = (s, r = document) => r.querySelector(s);
  A.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  A.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  A.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  A.lerp = (a, b, t) => a + (b - a) * t;
  A.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  A.ease = {
    out: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    elastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  };
  /** Seeded random numbers (same sequence for the same seed). */
  A.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  A.pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
  A.shuffle = (arr, r = Math.random) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  /** India time day key, e.g. "2026-11-29", and a day number for daily content. */
  A.dayKey = (ms = Date.now()) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
  A.dayNum = (ms = Date.now()) => Math.floor((ms + 5.5 * 3600e3) / 864e5);
  /** Daily Mic Drop number: #1 was 29 Nov 2026 (India time). */
  A.micdropNum = (ms = Date.now()) => A.dayNum(ms) - 20785;
  A.weekKey = (ms = Date.now()) => {
    const d = A.dayNum(ms); // days since epoch (IST); epoch day 0 was a Thursday
    const monday = d - ((d + 3) % 7);
    return 'w' + monday;
  };

  /* ───────────────────────── bridge to the Android app ───────────────────────── */

  const bridge = window.UnscriptedApp;
  const waiting = {};
  const listeners = {};
  let rpc = 0;
  if (bridge) {
    bridge.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.replyTo && waiting[m.replyTo]) { const w = waiting[m.replyTo]; delete waiting[m.replyTo]; w(m); return; }
      (listeners[m.type] || []).forEach((fn) => { try { fn(m); } catch (err) { console.warn(err); } });
    };
  }
  A.inApp = !!bridge;
  A.send = (type, payload = {}) => { try { if (bridge) bridge.postMessage(JSON.stringify({ type, ...payload })); } catch (_) { /* not in app */ } };
  A.call = (type, payload = {}, timeout = 0) => new Promise((resolve) => {
    if (!bridge) { resolve(null); return; }
    const id = ++rpc;
    waiting[id] = resolve;
    A.send(type, { id, ...payload });
    if (timeout) setTimeout(() => { if (waiting[id]) { delete waiting[id]; resolve(null); } }, timeout);
  });
  A.on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); return () => { listeners[type] = listeners[type].filter((f) => f !== fn); }; };

  /* ───────────────────────── storage ───────────────────────── */

  const KEY = 'unscripted-arena:v1';
  A.load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } };
  let saveTimer = 0;
  A.save = (state, now) => {
    clearTimeout(saveTimer);
    const write = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* full */ } };
    if (now) write(); else saveTimer = setTimeout(write, 300);
  };

  /* ───────────────────────── device profile (lite mode) ───────────────────────── */

  A.device = { lite: false, lowRam: false, powerSave: false, sdk: 0, onDeviceSpeech: false, speech: false, camera: true };
  A.loadDevice = async () => {
    const info = await A.call('arenaDevice', {}, 1500);
    if (info) Object.assign(A.device, info);
    const mem = navigator.deviceMemory || 4;
    A.device.lowRam = A.device.lowRam || mem <= 2;
    return A.device;
  };
  A.isLite = (setting) => setting === 'on' || (setting !== 'off' && (A.device.lowRam || A.device.powerSave));

  /* ───────────────────────── contest fair play (ArenaTrust.java) ─────────────────────────
   * The phone's secure hardware signs each finished round together with what the phone measured
   * itself (audio, words heard, camera frames, clocks). Only app versions that report
   * device.trust can do this; older ones skip it (their rounds don't count for the contest). */
  A.Trust = {
    info: null,
    supported: () => !!(A.inApp && A.device.trust),
    /** { ok, kid, chain[], chal, dev, sdk, model } or null. Makes the key the first time (up to a few seconds). */
    async key() {
      if (!this.supported()) return null;
      if (this.info && this.info.ok) return this.info;
      const r = await A.call('trustKey', {}, 9000);
      if (r && r.ok) this.info = r;
      return r;
    },
    /** The server didn't accept the key: make a new one next time. */
    reset() { this.info = null; if (this.supported()) A.send('trustReset'); },
    roundStart() { if (this.supported()) A.send('trustRound'); },
    /** Signs a round: { p: payload text, s: signature, k: key id } or null. */
    async sign(round) {
      if (!this.supported()) return null;
      const clean = JSON.parse(JSON.stringify(round, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? 0 : v)));
      const r = await A.call('trustSign', { round: JSON.stringify(clean) }, 6000);
      return r && r.ok ? { p: r.p, s: r.s, k: r.k } : null;
    },
  };

  /* ───────────────────────── haptics ───────────────────────── */

  A.prefs = { haptics: true, sound: true, lite: false };
  A.haptic = (kind = 'click') => { if (A.prefs.haptics) A.send('haptic', { kind }); };

  /* ───────────────────────── sound effects (generated, no files) ───────────────────────── */

  let sctx = null;
  let master = null;
  function ctx() {
    if (!A.prefs.sound) return null;
    try {
      if (!sctx) {
        sctx = new (window.AudioContext || window.webkitAudioContext)();
        master = sctx.createGain();
        master.gain.value = 0.55;
        master.connect(sctx.destination);
      }
      if (sctx.state === 'suspended') sctx.resume();
      return sctx;
    } catch (_) { return null; }
  }
  function tone(freq, start, dur, type = 'sine', vol = 0.2, slide = 0) {
    const c = ctx(); if (!c) return;
    const t = c.currentTime + start;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noiseBurst(start, dur, vol = 0.3, freq = 900, q = 0.8) {
    const c = ctx(); if (!c) return;
    const t = c.currentTime + start;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const b = c.createBuffer(1, len, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = c.createBufferSource(); src.buffer = b;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }
  A.sfx = {
    tap() { tone(660, 0, 0.06, 'triangle', 0.08); },
    pop() { tone(520, 0, 0.09, 'sine', 0.16, 1.9); },
    coin() { tone(988, 0, 0.08, 'square', 0.06); tone(1319, 0.07, 0.16, 'square', 0.06); },
    star(i = 0) { const f = [784, 988, 1175][i % 3]; tone(f, 0, 0.18, 'triangle', 0.16); tone(f * 2, 0.02, 0.12, 'sine', 0.05); },
    good() { tone(660, 0, 0.1, 'triangle', 0.12); tone(880, 0.08, 0.16, 'triangle', 0.12); },
    perfect() { [784, 988, 1319].forEach((f, i) => tone(f, i * 0.05, 0.18, 'triangle', 0.12)); },
    miss() { tone(220, 0, 0.18, 'sawtooth', 0.06, 0.6); },
    boom() { noiseBurst(0, 0.45, 0.5, 180, 0.7); tone(90, 0, 0.35, 'sine', 0.3, 0.4); },
    whoosh() { noiseBurst(0, 0.35, 0.18, 1600, 1.4); },
    beep(hi) { tone(hi ? 1046 : 784, 0, 0.12, 'sine', 0.14); },
    tick() { tone(1400, 0, 0.025, 'square', 0.03); },
    levelUp() { [523, 659, 784, 1046, 1319].forEach((f, i) => tone(f, i * 0.08, 0.26, 'triangle', 0.13)); },
    fail() { [392, 330, 262].forEach((f, i) => tone(f, i * 0.12, 0.22, 'triangle', 0.1)); },
    cheer() {
      [523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.4, 'sine', 0.1));
      for (let k = 0; k < 22; k++) noiseBurst(0.2 + Math.random() * 1.2, 0.05, 0.12 + Math.random() * 0.12, 1000 + Math.random() * 900, 0.9);
    },
    murmur() { for (let k = 0; k < 6; k++) noiseBurst(Math.random() * 0.5, 0.2, 0.04, 400 + Math.random() * 300, 1.5); },
    forge() { noiseBurst(0, 0.12, 0.35, 2600, 2.5); tone(1760, 0, 0.3, 'triangle', 0.06, 0.98); },
    // Crowd gasp: a soft swell of breath.
    ooh() { noiseBurst(0, 0.7, 0.16, 700, 1.2); tone(330, 0.05, 0.6, 'sine', 0.06, 0.9); },
    roar() { tone(110, 0, 0.9, 'sawtooth', 0.12, 0.55); noiseBurst(0, 0.9, 0.35, 420, 0.8); },
    stamp() { tone(70, 0, 0.25, 'sine', 0.35, 0.5); noiseBurst(0, 0.12, 0.3, 900, 1); },
    rumble() { tone(48, 0, 1.2, 'sine', 0.25, 0.8); noiseBurst(0, 1.1, 0.12, 160, 0.6); },
    shatter() {
      noiseBurst(0, 0.5, 0.4, 3200, 3);
      [1568, 1976, 2349, 2637, 3136].forEach((f, i) => tone(f, 0.05 + i * 0.06, 0.25, 'triangle', 0.05));
    },
    heartbeat() { tone(60, 0, 0.12, 'sine', 0.4, 0.7); tone(55, 0.22, 0.12, 'sine', 0.3, 0.7); },
    type() { tone(1800 + Math.random() * 400, 0, 0.018, 'square', 0.025); },
  };

  /* ───────────────────────── microphone + analysis ───────────────────────── */

  const Voice = (A.Voice = {
    on: false,
    analyzer: null,
    stream: null,
    ac: null,
    node: null,
    frameFns: new Set(),
    eventFns: new Set(),
    error: '',

    /** Asks for the microphone (Android permission, then the browser stream). */
    async start() {
      if (this.on) return true;
      this.error = '';
      if (A.inApp) {
        const r = await A.call('arenaMic', {}, 0);
        if (!r || !r.granted) { this.error = 'denied'; return false; }
      }
      this.detail = '';
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.error = 'unavailable'; this.detail = 'no mediaDevices'; return false;
      }
      // Ask for the tuned settings first, then plain audio (some phones refuse the extras).
      const tries = [
        { audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } },
        { audio: true },
      ];
      let lastErr = null;
      for (const c of tries) {
        try { this.stream = await navigator.mediaDevices.getUserMedia(c); break; } catch (e) {
          lastErr = e;
          if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) break;
          await A.sleep(250);
        }
      }
      if (!this.stream) {
        this.error = lastErr && lastErr.name === 'NotAllowedError' ? 'denied' : 'unavailable';
        this.detail = 'mic: ' + (lastErr ? (lastErr.name + ' ' + (lastErr.message || '')) : '?');
        return false;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        try { this.ac = new AC({ latencyHint: 'playback' }); } catch (_) { this.ac = new AC(); }
        if (this.ac.state === 'suspended') { try { await this.ac.resume(); } catch (_) { /* resumes on tap */ } }
        const src = this.ac.createMediaStreamSource(this.stream);
        const code = await (await fetch('/app/arena/voice-worklet.js')).text();
        this.analyzer = new window.VoiceAnalyzer();
        this.analyzer.onEvent = (e) => this.eventFns.forEach((fn) => fn(e));
        const onFrames = (a) => {
          for (let i = 0; i + 7 <= a.length; i += 7) {
            const live = this.analyzer.push(a.subarray(i, i + 7));
            if (!this.analyzer.cal) this.frameFns.forEach((fn) => fn(live));
          }
        };
        const mute = this.ac.createGain();
        mute.gain.value = 0;
        let worklet = false;
        if (this.ac.audioWorklet && window.AudioWorkletNode) {
          try {
            if (!Voice.workletUrl) Voice.workletUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
            await this.ac.audioWorklet.addModule(Voice.workletUrl);
            this.node = new AudioWorkletNode(this.ac, 'unscripted-voice', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
            this.node.port.onmessage = (e) => { if (e.data && e.data.pcm) { if (this.pcmFn) this.pcmFn(e.data.pcm); } else onFrames(e.data); };
            worklet = true;
          } catch (e) {
            console.warn('worklet failed, using fallback', e);
            this.detail = 'worklet: ' + (e && e.name);
          }
        }
        if (!worklet) {
          // Fallback for phones whose WebView can't run audio worklets.
          const DSP = new Function(code + '\n;return VoiceDSP;')();
          const dsp = new DSP(this.ac.sampleRate);
          this.fallbackDsp = dsp;
          this.node = this.ac.createScriptProcessor(2048, 1, 1);
          this.node.onaudioprocess = (ev) => {
            const out = [];
            dsp.push(ev.inputBuffer.getChannelData(0), (f) => { for (let k = 0; k < 7; k++) out.push(f[k]); });
            if (out.length) onFrames(Float32Array.from(out));
          };
        }
        src.connect(this.node).connect(mute).connect(this.ac.destination);
        this.on = true;
        return true;
      } catch (e) {
        console.warn('voice start failed', e);
        this.error = 'unavailable';
        this.detail = 'audio: ' + (e && (e.name + ' ' + (e.message || '')));
        this.stop();
        return false;
      }
    },

    /** Measures the room's background noise for `ms`. */
    async calibrate(ms = 1000) {
      if (!this.analyzer) return null;
      this.analyzer.calibrateStart();
      await A.sleep(ms);
      return this.analyzer.calibrateEnd();
    },

    startRound() { if (this.analyzer) this.analyzer.resetRound(); },
    /** The ~16 kHz audio stream for speech-to-text (fn gets Int16Array chunks), or off. */
    pcmTap(fn) {
      this.pcmFn = fn || null;
      this.pcmRate = this.ac ? this.ac.sampleRate / Math.max(1, Math.round(this.ac.sampleRate / 16000)) : 16000;
      if (this.fallbackDsp) this.fallbackDsp.pcm(!!fn, (b) => { if (this.pcmFn) this.pcmFn(b); });
      else if (this.node && this.node.port) this.node.port.postMessage(fn ? 'pcm:on' : 'pcm:off');
    },
    summary() { return this.analyzer ? this.analyzer.summary() : null; },
    onFrame(fn) { this.frameFns.add(fn); return () => this.frameFns.delete(fn); },
    onEvent(fn) { this.eventFns.add(fn); return () => this.eventFns.delete(fn); },

    /** Releases the microphone straight away (saves battery). */
    stop() {
      try { if (this.node) { this.node.port.postMessage('stop'); this.node.disconnect(); } } catch (_) { /* ignore */ }
      try { if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); } catch (_) { /* ignore */ }
      try { if (this.ac) this.ac.close(); } catch (_) { /* ignore */ }
      this.node = null; this.stream = null; this.ac = null; this.on = false; this.pcmFn = null; this.fallbackDsp = null;
      this.frameFns.clear(); this.eventFns.clear();
    },
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && A.onHidden) A.onHidden(); });

  /* ───────────────────────── speech-to-text (content checks, on the phone) ───────────────────────── */

  const b64 = (i16) => {
    const u8 = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(s);
  };
  A.Asr = {
    state: 'unknown', // ready | missing | downloading | unsupported | none
    on: false,
    sid: 0,
    words: [], // final words this round: { w, s, e }
    pwords: [], // the current (partial) guess
    fns: new Set(),
    async status() {
      if (!A.inApp) { this.state = 'none'; return this.state; }
      const r = await A.call('asrStatus', {}, 2500);
      this.state = r ? r.state : 'none';
      this.pack = r || null;
      return this.state;
    },
    /** Downloads the speech pack (once); onProgress({ state, got, total, error }). */
    download(onProgress) {
      if (!A.inApp) return () => {};
      const off = A.on('asrPack', (m) => {
        this.state = m.state === 'unpacking' ? 'downloading' : m.state;
        if (onProgress) onProgress(m);
        if (m.state === 'ready' || m.state === 'error' || m.state === 'unsupported') off();
      });
      this.state = 'downloading';
      A.call('asrDownload', {}, 3000);
      return off;
    },
    remove() { if (A.inApp) { A.call('asrDelete', {}, 3000); this.state = 'missing'; } },
    /** Starts listening to the round's audio. grammar: expected words (reading games) or null. */
    async start(grammar) {
      this.words = []; this.pwords = []; this.on = false; this.failed = false;
      if (!A.inApp || this.state !== 'ready' || !Voice.on) return false;
      if (this.off) this.off();
      this.off = A.on('asr', (m) => this.onMsg(m));
      Voice.pcmTap(null);
      const r = await A.call('asrStart', { rate: Math.round(Voice.ac ? Voice.ac.sampleRate / Math.max(1, Math.round(Voice.ac.sampleRate / 16000)) : 16000), grammar: grammar ? JSON.stringify(grammar) : '' }, 4000);
      if (!r || !r.ok) { this.off(); this.off = null; return false; }
      this.sid = 0; // learnt from the first message
      Voice.pcmTap((chunk) => A.send('asrFeed', { b64: b64(chunk) }));
      this.on = true;
      this.t0 = performance.now();
      return true;
    },
    onMsg(m) {
      if (!this.on && !this.stopping) return;
      if (!this.sid) this.sid = m.sid;
      if (m.sid !== this.sid) return; // from an earlier round
      if (m.error) this.failed = true;
      if (m.pw) this.pwords = m.pw.map(([w, s, e]) => ({ w, s, e }));
      if (m.final && m.words) { m.words.forEach(([w, s, e]) => this.words.push({ w, s, e })); this.pwords = []; }
      this.fns.forEach((fn) => { try { fn(this); } catch (err) { console.warn(err); } });
      if (m.done && this.doneFn) { const f = this.doneFn; this.doneFn = null; f(); }
    },
    /** Every word heard so far (final + the current guess). */
    heard() { return this.words.concat(this.pwords); },
    onUpdate(fn) { this.fns.add(fn); return () => this.fns.delete(fn); },
    /** Stops and waits (briefly) for the last words. Resolves { words, failed }. */
    stop() {
      if (!this.on) return Promise.resolve({ words: this.words, failed: this.failed, off: true });
      this.on = false; this.stopping = true;
      Voice.pcmTap(null);
      A.send('asrStop');
      return new Promise((resolve) => {
        const done = () => { this.stopping = false; if (this.off) { this.off(); this.off = null; } this.fns.clear(); resolve({ words: this.words, failed: this.failed }); };
        this.doneFn = done;
        setTimeout(() => { if (this.doneFn === done) { this.doneFn = null; done(); } }, 2500);
      });
    },
    cancel() { if (this.on || this.stopping) { this.on = false; this.stopping = false; Voice.pcmTap(null); A.send('asrStop'); if (this.off) { this.off(); this.off = null; } this.fns.clear(); this.doneFn = null; } },
  };

  /* ───────────────────────── camera (face direction, on the phone) ───────────────────────── */

  A.Face = {
    on: false,
    last: null,
    off: null,
    seen: false, // a face has been seen at least once this round
    waiting: false, // Google Play services is still fetching the face model
    failed: false, // the face model couldn't run on this phone
    /** opts.mouth: also measure how open the mouth is (prize weeks: lips must move with the voice). */
    async start(opts = {}) {
      const mouth = !!opts.mouth;
      if (this.on && (this.mouth || !mouth)) return true;
      if (this.on) this.stop(); // switch on the mouth check
      if (!A.inApp) return false;
      this.seen = false; this.failed = false; this.last = null;
      this.waiting = false;
      this.mouth = mouth;
      this.off = A.on('face', (m) => {
        if (m.error) { this.failed = true; this.last = null; return; }
        if (m.status) { this.waiting = m.status === 'downloading'; return; }
        m.at = performance.now();
        if (m.present) this.seen = true;
        this.last = m;
      });
      const r = await A.call('arenaFace', { on: true, mouth }, 15000);
      if (!r || !r.ok) { if (this.off) this.off(); this.off = null; return false; }
      this.on = true;
      return true;
    },
    /** Ask the phone to fetch the face model early (no camera is opened). */
    warm() { if (A.inApp) A.send('arenaFaceWarm'); },
    stop() {
      if (this.off) { this.off(); this.off = null; }
      if (!this.on) return;
      A.send('arenaFace', { on: false });
      this.on = false; this.last = null; this.mouth = false;
    },
  };

  /* ───────────────────────── fair play: is it really you speaking? ───────────────────────── */
  /*
   * In prize weeks the camera watches the lips while the mic listens. A real
   * speaker's mouth moves when there's voice and rests in the pauses; a recording
   * or an AI voice played from another phone or laptop doesn't move the player's
   * lips. Everything is worked out here, on the phone: only a few numbers per
   * round (how much of the time the face was seen, how well lips and voice
   * matched) are sent with the round.
   */
  const LIVE_WIN = 500; // ms per window
  const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  function pearson(xs, ys) {
    const n = xs.length;
    if (n < 6) return null;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  }
  A.Live = {
    on: false,
    /** Starts collecting for this round (voice frames + face reports). */
    start() {
      this.stop();
      this.on = true;
      this.t0 = performance.now();
      this.vb = []; // per 100 ms: [frames, speaking frames]
      this.fs = []; // face reports: [t, present, mouth, yaw, pitch]
      this.offV = Voice.onFrame((L) => {
        const k = Math.floor((performance.now() - this.t0) / 100);
        const b = this.vb[k] || (this.vb[k] = [0, 0]);
        b[0]++; if (L.speaking) b[1]++;
      });
      this.offF = A.on('face', (m) => {
        if (m.present == null || !this.on) return;
        // The camera runs a little behind the microphone.
        const t = performance.now() - this.t0 - 120;
        this.fs.push([t, m.present ? 1 : 0, typeof m.mouth === 'number' ? m.mouth : -1, m.yaw || 0, m.pitch || 0]);
      });
    },
    stop() {
      if (this.offV) { this.offV(); this.offV = null; }
      if (this.offF) { this.offF(); this.offF = null; }
      this.on = false;
    },
    /**
     * The round's numbers: cam (camera ran), fc (share of speaking time the face
     * was seen), lv (lips and voice: ok | weak | fail | none | short | na),
     * ls (0–1 lip-sync score), lk (share of speaking time looking well away).
     */
    summary(camOn) {
      const vb = this.vb || [], fs = this.fs || [];
      this.stop();
      if (!camOn) return { cam: 0, fc: -1, lv: 'na', ls: -1, lk: -1 };
      const nW = Math.floor(vb.length * 100 / LIVE_WIN);
      const per = LIVE_WIN / 100;
      const W = [];
      for (let k = 0; k < nW; k++) {
        let fr = 0, sp = 0;
        for (let j = k * per; j < (k + 1) * per; j++) if (vb[j]) { fr += vb[j][0]; sp += vb[j][1]; }
        W.push({ sp: fr ? sp / fr : 0, fr, n: 0, p: 0, m: [], away: 0 });
      }
      fs.forEach(([t, p, m, yaw, pitch]) => {
        const k = Math.floor(t / LIVE_WIN);
        if (k < 0 || k >= W.length) return;
        const w = W[k];
        w.n++;
        if (p) { w.p++; if (m >= 0) w.m.push(m); if (Math.abs(yaw) > 25 || Math.abs(pitch) > 22) w.away++; }
      });
      const speaking = W.filter((w) => w.fr >= 10 && w.sp >= 0.6);
      const silent = W.filter((w) => w.fr >= 10 && w.sp <= 0.1);
      const out = { cam: 1, fc: 0, lv: 'short', ls: -1, lk: -1 };
      if (!speaking.length) return out;
      const seen = speaking.filter((w) => w.n && w.p / w.n >= 0.5);
      out.fc = Math.round(seen.length / speaking.length * 100) / 100;
      const faceN = speaking.reduce((a, w) => a + w.p, 0);
      out.lk = faceN ? Math.round(speaking.reduce((a, w) => a + w.away, 0) / faceN * 100) / 100 : -1;
      if (speaking.length < 6) return out; // under 3 s of speech
      const act = (w) => { let d = 0; for (let i = 1; i < w.m.length; i++) d += Math.abs(w.m[i] - w.m[i - 1]); return d / (w.m.length - 1); };
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const withMouth = W.filter((w) => w.fr >= 10 && w.m.length >= 2);
      if (!fs.some((f) => f[2] >= 0)) { out.lv = seen.length ? 'none' : 'short'; return out; } // this phone's app can't measure the lips
      const sM = speaking.filter((w) => w.m.length >= 2), qM = silent.filter((w) => w.m.length >= 2);
      if (sM.length < 4) { out.lv = 'short'; return out; }
      const actS = median(sM.map(act)), openS = median(sM.map((w) => mean(w.m)));
      const actQ = qM.length >= 3 ? median(qM.map(act)) : null;
      // How well lip movement follows the voice (needs enough windows to mean anything).
      const r = withMouth.length < 12 ? 0 : Math.max(pearson(withMouth.map((w) => w.sp), withMouth.map(act)) || 0, pearson(withMouth.map((w) => w.sp), withMouth.map((w) => mean(w.m))) || 0);
      out.act = Math.round(actS * 1000) / 1000;
      out.r = Math.round(r * 100) / 100;
      // Voice while the lips stay closed and still (camera jitter level): someone, or
      // something, else is talking. A chance correlation in that jitter means nothing.
      const still = actS < 0.007 && openS < 0.02 && (actQ == null || actS < actQ * 1.3);
      const strong = actS >= 0.015 && (actQ == null || actS >= actQ * 1.5);
      out.lv = still && r < 0.4 ? 'fail' : (strong || (r >= 0.25 && actS >= 0.01)) ? 'ok' : 'weak';
      out.ls = Math.round(Math.min(1, Math.max(0, 0.5 * Math.min(1, actS / 0.03) + 0.5 * Math.max(0, r))) * 100) / 100;
      return out;
    },
  };

  /* ───────────────────────── canvas stage (capped frame rate) ───────────────────────── */

  class Stage {
    constructor(host, opts = {}) {
      this.host = host;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'ga-canvas';
      host.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d', { alpha: false });
      this.fps = opts.fps || (A.prefs.lite ? 24 : 30);
      this.dprCap = opts.dpr || (A.prefs.lite ? 1 : 1.5);
      this.running = false;
      this.draw = opts.draw || (() => {});
      this.update = opts.update || (() => {});
      this.last = 0;
      this.acc = 0;
      this.time = 0;
      this.timeScale = 1;
      this.resize();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(host);
      this.vis = () => { if (document.hidden) this.pause(); else if (this.wanted) this.resume(); };
      document.addEventListener('visibilitychange', this.vis);
    }
    resize() {
      const r = this.host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
      this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = dpr;
      this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
      this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.onResize) this.onResize(this.w, this.h);
    }
    start() { this.wanted = true; this.resume(); }
    resume() {
      if (this.running) return;
      this.running = true;
      this.last = performance.now();
      const step = 1000 / this.fps;
      const loop = (now) => {
        if (!this.running) return;
        this.raf = requestAnimationFrame(loop);
        const el = now - this.last;
        if (el < step - 2) return;
        this.last = now - (el % step);
        // timeScale < 1 gives slow motion for big moments (logic that uses voice time is unaffected).
        const dt = Math.min(0.1, el / 1000) * this.timeScale;
        this.time += dt;
        this.update(dt, this.time);
        this.draw(this.g, this.w, this.h, this.time);
      };
      this.raf = requestAnimationFrame(loop);
    }
    pause() { this.running = false; cancelAnimationFrame(this.raf); }
    stop() { this.wanted = false; this.pause(); }
    destroy() {
      this.stop();
      this.ro.disconnect();
      document.removeEventListener('visibilitychange', this.vis);
      this.canvas.remove();
    }
  }
  A.Stage = Stage;

  /* ───────────────────────── particles (pooled) ───────────────────────── */

  class Particles {
    constructor(max = 160) {
      this.max = A.prefs.lite ? Math.floor(max / 2) : max;
      this.p = [];
    }
    burst(x, y, opts = {}) {
      const n = Math.min(opts.n || 14, this.max - this.p.length);
      const colors = opts.colors || ['#FF8A4C', '#FFD54F', '#FFFFFF'];
      for (let i = 0; i < n; i++) {
        const a = opts.angle != null ? opts.angle + (Math.random() - 0.5) * (opts.spread || Math.PI * 2) : Math.random() * Math.PI * 2;
        const sp = (opts.speed || 160) * (0.4 + Math.random() * 0.8);
        this.p.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, ttl: (opts.ttl || 0.8) * (0.6 + Math.random() * 0.6),
          size: (opts.size || 4) * (0.6 + Math.random() * 0.8), color: colors[(Math.random() * colors.length) | 0],
          g: opts.gravity == null ? 260 : opts.gravity, shape: opts.shape || 'circle', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
        });
      }
    }
    update(dt) {
      for (let i = this.p.length - 1; i >= 0; i--) {
        const q = this.p[i];
        q.life += dt;
        if (q.life >= q.ttl) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue; }
        q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        q.vx *= 0.985;
      }
    }
    draw(g) {
      for (const q of this.p) {
        const a = 1 - q.life / q.ttl;
        g.globalAlpha = a;
        g.fillStyle = q.color;
        if (q.shape === 'rect') {
          g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillRect(-q.size, -q.size / 2, q.size * 2, q.size); g.restore();
        } else if (q.shape === 'star') {
          A.drawStar(g, q.x, q.y, q.size * 1.4, q.size * 0.6, q.rot);
        } else {
          g.beginPath(); g.arc(q.x, q.y, q.size * (0.5 + a * 0.5), 0, Math.PI * 2); g.fill();
        }
      }
      g.globalAlpha = 1;
    }
  }
  A.Particles = Particles;

  A.drawStar = (g, x, y, r1, r2, rot = 0) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? r2 : r1;
      const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  };
  A.roundRect = (g, x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };

  /* ───────────────────────── confetti overlay ───────────────────────── */

  A.confetti = (power = 1) => {
    const c = document.createElement('canvas');
    c.className = 'ga-confetti';
    document.body.appendChild(c);
    const g = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
    const colors = ['#FF570E', '#FFB74D', '#FFD54F', '#F3EEE8', '#7C5CFF', '#22C55E', '#38BDF8', '#F472B6'];
    const n = Math.round((A.prefs.lite ? 70 : 140) * power);
    const parts = Array.from({ length: n }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.4, y: H * 0.4, vx: (Math.random() - 0.5) * 26 * dpr, vy: (-Math.random() * 24 - 8) * dpr,
      s: (6 + Math.random() * 7) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(now) {
      const t = now - start;
      g.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.85 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.max(0, 1 - t / 2400);
        g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
      }
      if (t < 2400) requestAnimationFrame(frame); else c.remove();
    })(start);
  };

  // Falling red hearts that crack in two, over a dim vignette (rank drops).
  function heartbreakFx(lite) {
    const c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483000;pointer-events:none';
    document.body.appendChild(c);
    const g = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
    const N = lite ? 14 : 24;
    const hearts = Array.from({ length: N }, (_, i) => {
      const s = (24 + Math.random() * 22) * dpr;
      return {
        x: (0.06 + Math.random() * 0.88) * W, y: -s * 2 - Math.random() * H * 0.15,
        s, vy: (55 + Math.random() * 55) * dpr, delay: i * (2600 / N) + Math.random() * 200,
        sway: Math.random() * 6.28, rot: (Math.random() - 0.5) * 0.4,
        breakY: (0.1 + Math.random() * 0.24) * H, broken: 0, shards: [],
      };
    });
    const heart = (s) => {
      g.beginPath();
      g.moveTo(0, s * 0.38);
      g.bezierCurveTo(-s * 1.05, -s * 0.25, -s * 0.55, -s * 1.0, 0, -s * 0.42);
      g.bezierCurveTo(s * 0.55, -s * 1.0, s * 1.05, -s * 0.25, 0, s * 0.38);
      g.closePath();
    };
    // Zig-zag crack down the middle; side = -1 keeps the left half, 1 the right.
    const half = (s, side) => {
      g.beginPath();
      const pts = [[0, -s * 0.5], [s * 0.12, -s * 0.22], [-s * 0.1, -s * 0.02], [s * 0.1, s * 0.18], [0, s * 0.45]];
      g.moveTo(side * s * 1.4, -s * 1.2);
      pts.forEach(([x, y]) => g.lineTo(x, y));
      g.lineTo(side * s * 1.4, s * 1.2);
      g.closePath();
      g.clip();
    };
    const paint = (s) => {
      const gr = g.createLinearGradient(-s, -s, s, s);
      gr.addColorStop(0, '#FF5A5F'); gr.addColorStop(1, '#C1121F');
      heart(s); g.fillStyle = gr; g.fill();
      g.globalAlpha *= 0.35; g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(-s * 0.42, -s * 0.48, s * 0.16, s * 0.09, -0.6, 0, 6.29); g.fill();
    };
    const t0 = performance.now();
    const END = 7200;
    (function frame(now) {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      // Dim, slightly red vignette.
      const v = Math.min(1, t / 600) * Math.min(1, Math.max(0, (END - t) / 900));
      const vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.2, W / 2, H * 0.45, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(30,0,0,0)'); vg.addColorStop(1, `rgba(30,0,4,${0.55 * v})`);
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      for (const h of hearts) {
        if (t < h.delay) continue;
        const dt = 1 / 60;
        h.y += h.vy * dt;
        h.sway += dt * 2.2;
        if (!h.broken && h.y > h.breakY) {
          h.broken = 0.0001;
          for (let k = 0; k < 4; k++) h.shards.push({ x: 0, y: 0, vx: (Math.random() - 0.5) * 160 * dpr, vy: -(40 + Math.random() * 90) * dpr, r: Math.random() * 6 });
        }
        const x = h.x + Math.sin(h.sway) * 10 * dpr;
        const fade = Math.max(0, Math.min(1, (H - h.y) / (H * 0.18)));
        g.save();
        g.translate(x, h.y);
        g.rotate(h.rot + Math.sin(h.sway) * 0.08);
        g.globalAlpha = 0.95 * fade;
        if (!h.broken) paint(h.s);
        else {
          h.broken = Math.min(1, h.broken + dt * 1.6);
          const k = h.broken;
          for (const side of [-1, 1]) {
            g.save();
            g.translate(side * k * h.s * 0.35, k * k * h.s * 0.3);
            g.rotate(side * k * 0.45);
            half(h.s, side);
            paint(h.s);
            g.restore();
          }
          g.fillStyle = '#FF8A8A';
          for (const p of h.shards) {
            p.vy += 300 * dpr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 8;
            g.save(); g.translate(p.x, p.y); g.rotate(p.r);
            g.globalAlpha = 0.9 * fade * (1 - k * 0.6);
            g.beginPath(); g.moveTo(0, -3 * dpr); g.lineTo(3 * dpr, 3 * dpr); g.lineTo(-3 * dpr, 2 * dpr); g.fill();
            g.restore();
          }
        }
        g.restore();
      }
      if (t < END) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  // "Wah wah wah waaah": a muted trombone, four falling notes, the last one wobbling.
  function sadTrombone(ac, out, vol = 0.16) {
    const notes = [[0, 0.44, 196.0], [0.48, 0.44, 185.0], [0.96, 0.44, 174.6], [1.44, 1.7, 164.8]];
    notes.forEach(([at, dur, f], i) => {
      const t = ac.currentTime + 0.06 + at;
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass'; flt.Q.value = 7;
      flt.frequency.setValueAtTime(320, t);
      flt.frequency.linearRampToValueAtTime(1250, t + 0.13);
      flt.frequency.linearRampToValueAtTime(520, t + dur);
      const gn = ac.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(vol, t + 0.05);
      gn.gain.setValueAtTime(vol, t + dur - 0.1);
      gn.gain.linearRampToValueAtTime(0.0001, t + dur);
      flt.connect(gn).connect(out);
      [1, 1.006].forEach((d) => {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * d, t);
        if (i === 3) {
          o.frequency.linearRampToValueAtTime(f * d * 0.93, t + dur);
          const lfo = ac.createOscillator(); const lg = ac.createGain();
          lfo.frequency.value = 5.2; lg.gain.value = f * 0.03;
          lfo.connect(lg).connect(o.frequency);
          lfo.start(t + 0.3); lfo.stop(t + dur);
        }
        o.connect(flt); o.start(t); o.stop(t + dur + 0.05);
      });
    });
  }

  /** A league drop: broken red hearts and a sad trombone. */
  A.heartbreak = () => {
    A.haptic('heavy');
    heartbreakFx(A.prefs.lite);
    const c = ctx();
    if (c) sadTrombone(c, master, 0.2);
  };

  /** Counts a number up inside an element. */
  A.countUp = (el, to, ms = 900, fmt = (v) => Math.round(v).toLocaleString('en-IN')) => {
    const from = 0;
    const t0 = performance.now();
    return new Promise((resolve) => {
      (function step(now) {
        const k = Math.min(1, (now - t0) / ms);
        el.textContent = fmt(from + (to - from) * A.ease.out(k));
        if (k < 1) requestAnimationFrame(step); else resolve();
      })(t0);
    });
  };
})();
