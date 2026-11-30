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
            this.node.port.onmessage = (e) => onFrames(e.data);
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
    summary() { return this.analyzer ? this.analyzer.summary() : null; },
    onFrame(fn) { this.frameFns.add(fn); return () => this.frameFns.delete(fn); },
    onEvent(fn) { this.eventFns.add(fn); return () => this.eventFns.delete(fn); },

    /** Releases the microphone straight away (saves battery). */
    stop() {
      try { if (this.node) { this.node.port.postMessage('stop'); this.node.disconnect(); } } catch (_) { /* ignore */ }
      try { if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); } catch (_) { /* ignore */ }
      try { if (this.ac) this.ac.close(); } catch (_) { /* ignore */ }
      this.node = null; this.stream = null; this.ac = null; this.on = false;
      this.frameFns.clear(); this.eventFns.clear();
    },
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && A.onHidden) A.onHidden(); });

  /* ───────────────────────── camera (face direction, on the phone) ───────────────────────── */

  A.Face = {
    on: false,
    last: null,
    off: null,
    seen: false, // a face has been seen at least once this round
    waiting: false, // Google Play services is still fetching the face model
    failed: false, // the face model couldn't run on this phone
    async start() {
      if (this.on) return true;
      if (!A.inApp) return false;
      this.seen = false; this.failed = false; this.last = null;
      this.waiting = false;
      this.off = A.on('face', (m) => {
        if (m.error) { this.failed = true; this.last = null; return; }
        if (m.status) { this.waiting = m.status === 'downloading'; return; }
        m.at = performance.now();
        if (m.present) this.seen = true;
        this.last = m;
      });
      const r = await A.call('arenaFace', { on: true }, 15000);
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
      this.on = false; this.last = null;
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
