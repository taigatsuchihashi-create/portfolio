// Sumi-ryu room: every sound is synthesized here with Web Audio. No audio files, no BGM.
// Graph:
//   voices -> dry ----------------------------\
//   voices -> roomSend -> room (short IR) ----> master (headroom) -> compressor -> lowpass (no harsh highs) -> limiter -> trim -> out (+ analyser tap)
//   voices -> hallSend -> hall (long IR) -----/
// Ambient: sho-like cluster drone + band-passed wind noise, both always on (quiet).
// Dragon: continuous wind-cut noise whose band and level follow speed, plus a "hyu" burst on sudden dashes.

const LEVEL = 0.5; // master gain ~ -6 dB of headroom

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.voices = 0;          // live one-shot voices (debug)
    this._ks = new Map();     // cached Karplus-Strong buffers
    this._susT = 0;
    this._hiddenSuspended = false;
    this._names = [];
    this.lastEvents = [];     // last 10 top-level events: { name, t (ms since page load), played }
    this._nest = 0;
    this._peakMax = -Infinity;
  }

  _ev(name) {
    if (this._nest) return;
    this.lastEvents.push({ name, t: Math.round(performance.now()), played: !!this._on });
    if (this.lastEvents.length > 10) this.lastEvents.shift();
  }
  _nested(fn) { this._nest++; try { fn(); } finally { this._nest--; } }

  // Output peak in dBFS: { now: last ~20 ms, max: highest seen since the graph was built }.
  peakDb() {
    if (!this.an) return { now: null, max: null };
    const now = this._samplePeak();
    const r = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : -120);
    return { now: r(now), max: r(this._peakMax) };
  }
  _samplePeak() {
    this.an.getFloatTimeDomainData(this._anBuf);
    let m = 0;
    for (let i = 0; i < this._anBuf.length; i++) { const v = Math.abs(this._anBuf[i]); if (v > m) m = v; }
    const db = m > 0 ? 20 * Math.log10(m) : -Infinity;
    if (db > this._peakMax) this._peakMax = db;
    return db;
  }

  get state() { return this.ctx ? this.ctx.state : 'none'; }
  nodeNames() { return this._names.slice(); }

  // Called from a user gesture (gate button or sound toggle).
  async enable() {
    this.enabled = true;
    if (!this.ctx) this._build();
    if (!this.ctx) { this.enabled = false; return false; }
    clearTimeout(this._susT);
    try { if (!document.hidden) await this.ctx.resume(); } catch (e) { /* stays silent */ }
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.setTargetAtTime(LEVEL, t, 0.3);
    return true;
  }

  disable() {
    this.enabled = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.setTargetAtTime(0, t, 0.06);
    clearTimeout(this._susT);
    this._susT = setTimeout(() => {
      if (!this.enabled && this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    }, 450);
  }

  // Tab hidden -> stop everything; visible again -> resume only if the user wants sound.
  onVisibility(hidden) {
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    } else if (this.enabled) {
      this.ctx.resume().catch(() => {});
    }
  }

  get _on() { return this.enabled && this.ctx && this.ctx.state === 'running'; }

  // ---------- graph ----------
  _build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let c;
    try { c = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    this.ctx = c;

    this.master = c.createGain();
    this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 14; comp.ratio.value = 4;
    comp.attack.value = 0.008; comp.release.value = 0.28;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass'; tone.frequency.value = 8000; tone.Q.value = 0.5;
    // limiter + trim keeps the master peak well under -6 dBFS
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
    const trim = c.createGain(); trim.gain.value = 0.66;
    this.master.connect(comp); comp.connect(tone); tone.connect(lim); lim.connect(trim); trim.connect(c.destination);
    this.an = c.createAnalyser(); this.an.fftSize = 1024; this._anBuf = new Float32Array(this.an.fftSize);
    trim.connect(this.an);

    this.dry = c.createGain(); this.dry.gain.value = 1; this.dry.connect(this.master);
    this.room = c.createConvolver(); this.room.buffer = this._impulse(0.65, 3.0, 5200);
    this.hall = c.createConvolver(); this.hall.buffer = this._impulse(3.6, 2.4, 3000);
    this.roomSend = c.createGain(); this.roomSend.gain.value = 0.55;
    this.hallSend = c.createGain(); this.hallSend.gain.value = 0.5;
    this.roomSend.connect(this.room); this.room.connect(this.master);
    this.hallSend.connect(this.hall); this.hall.connect(this.master);

    this.noise = this._pinkBuffer(4);
    this._names = ['master', 'compressor', 'lowpass', 'limiter', 'trim', 'analyser', 'dry', 'roomReverb', 'hallReverb'];
    this._drone();
    this._wind();
    this._whooshInit();
  }

  _send(node, dry = 1, room = 0, hall = 0) {
    if (dry) { const g = this.ctx.createGain(); g.gain.value = dry; node.connect(g); g.connect(this.dry); }
    if (room) { const g = this.ctx.createGain(); g.gain.value = room; node.connect(g); g.connect(this.roomSend); }
    if (hall) { const g = this.ctx.createGain(); g.gain.value = hall; node.connect(g); g.connect(this.hallSend); }
  }

  _pan(p) {
    const c = this.ctx;
    if (c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = Math.max(-1, Math.min(1, p)); return s; }
    return c.createGain();
  }

  // Generated impulse: decaying stereo noise, darker as it decays (air absorption).
  _impulse(dur, decay, startCut) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * dur);
    const buf = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const cut = startCut * (1 - 0.8 * k);
        const a = Math.min(1, (2 * Math.PI * cut) / sr);
        lp += a * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - k, decay) * (i < sr * 0.004 ? i / (sr * 0.004) : 1);
      }
    }
    return buf;
  }

  _pinkBuffer(sec) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return buf;
  }

  _loopNoise(offset = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise; s.loop = true;
    s.start(0, offset % this.noise.duration);
    return s;
  }

  // Sho-like aitake cluster. Each reed breathes on its own slow LFO so the chord shimmers.
  _drone() {
    const c = this.ctx, now = c.currentTime;
    const bus = c.createGain(); bus.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; lp.Q.value = 0.4;
    bus.connect(lp); this._send(lp, 0.8, 0, 0.6);
    const notes = [220, 246.94, 329.63, 369.99, 440, 493.88];
    notes.forEach((f, i) => {
      const g = c.createGain(); g.gain.value = 0.5;
      const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
      const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 1.0035;
      const o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.value = f * 2.001;
      const g2 = c.createGain(); g2.gain.value = 0.3;
      const g3 = c.createGain(); g3.gain.value = 0.1;
      o1.connect(g); o2.connect(g2); g2.connect(g); o3.connect(g3); g3.connect(g);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.031 + i * 0.0137;
      const lg = c.createGain(); lg.gain.value = 0.42;
      lfo.connect(lg); lg.connect(g.gain);
      const vib = c.createOscillator(); vib.frequency.value = 0.21 + i * 0.05;
      const vg = c.createGain(); vg.gain.value = f * 0.0012;
      vib.connect(vg); vg.connect(o1.frequency);
      g.connect(bus);
      [o1, o2, o3, lfo, vib].forEach(o => o.start(now));
    });
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(0.028, now + 5);
    this.droneBus = bus;
    this._names.push('sho-drone(6 reeds)');
  }

  _wind() {
    const c = this.ctx;
    const src = this._loopNoise(0);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = 0.12;
    const l1 = c.createOscillator(); l1.frequency.value = 0.067;
    const l1g = c.createGain(); l1g.gain.value = 220; l1.connect(l1g); l1g.connect(bp.frequency);
    const l2 = c.createOscillator(); l2.frequency.value = 0.113;
    const l2g = c.createGain(); l2g.gain.value = 0.07; l2.connect(l2g); l2g.connect(g.gain);
    this.windDuck = c.createGain(); this.windDuck.gain.value = 1;
    src.connect(bp); bp.connect(g); g.connect(this.windDuck); this._send(this.windDuck, 0.5, 0, 0.5);
    l1.start(); l2.start();
    this._names.push('wind');
  }

  _whooshInit() {
    const c = this.ctx;
    const src = this._loopNoise(1.7);
    this.whBp = c.createBiquadFilter(); this.whBp.type = 'bandpass'; this.whBp.frequency.value = 400; this.whBp.Q.value = 1.1;
    this.whG = c.createGain(); this.whG.gain.value = 0;
    this.whPan = this._pan(0);
    this.whDuck = c.createGain(); this.whDuck.gain.value = 1;
    src.connect(this.whBp); this.whBp.connect(this.whG); this.whG.connect(this.whDuck); this.whDuck.connect(this.whPan);
    this._send(this.whPan, 1, 0, 0.3);
    this._names.push('dragon-whoosh');
  }

  // speed in world units / s, pan in -1..1. Called every frame.
  dragon(speed, pan) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = Math.min(1, speed / 14);
    this.whG.gain.setTargetAtTime(0.2 * Math.pow(s, 1.4), t, 0.12);
    this.whBp.frequency.setTargetAtTime(320 + 2100 * s, t, 0.09);
    if (this.whPan.pan) this.whPan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, pan)), t, 0.1);
    if (this.ctx.state === 'running') this._samplePeak();
  }

  _voice(node, dur) {
    this.voices++;
    setTimeout(() => { this.voices = Math.max(0, this.voices - 1); }, dur * 1000 + 50);
    return node;
  }

  _burst(dur, offset) {
    const s = this.ctx.createBufferSource(), t = this.ctx.currentTime;
    s.buffer = this.noise; s.loop = true;
    s.start(t, offset ?? Math.random() * 3);
    s.stop(t + dur);
    return s;
  }

  // "Hyu": a fast flick of the dragon.
  flick(pan = 0) {
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime;
    const s = this._burst(0.5);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(700, t);
    bp.frequency.exponentialRampToValueAtTime(2500, t + 0.12);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.42);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    const p = this._pan(pan);
    s.connect(bp); bp.connect(g); g.connect(p); this._send(p, 1, 0, 0.35);
    this._voice(s, 0.5);
  }

  // Karplus-Strong plucked string, koto-like (bright attack, nail click, long decay).
  _ksBuffer(f) {
    const key = f.toFixed(2);
    if (this._ks.has(key)) return this._ks.get(key);
    const c = this.ctx, sr = c.sampleRate, T60 = 2.8, n = Math.floor(sr * 3.2);
    const buf = c.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const N = Math.max(2, Math.round(sr / f - 0.5));
    const line = new Float32Array(N);
    let lp = 0, mean = 0;
    for (let i = 0; i < N; i++) { lp += 0.55 * ((Math.random() * 2 - 1) - lp); line[i] = lp; mean += lp; }
    mean /= N;
    const pick = Math.floor(N * 0.14); // pluck position comb
    const tmp = Float32Array.from(line, v => v - mean);
    for (let i = 0; i < N; i++) line[i] = tmp[i] - 0.6 * tmp[(i + pick) % N];
    const rho = Math.exp(Math.log(0.001) / (f * T60));
    let idx = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      const a = line[idx], b = line[(idx + 1) % N];
      const y = rho * 0.5 * (a + b);
      line[idx] = y;
      let v = a;
      if (i < 220) v += (Math.random() * 2 - 1) * 0.25 * (1 - i / 220); // tsume (nail) click
      d[i] = v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
      idx = (idx + 1) % N;
    }
    const k = 0.85 / (peak || 1);
    for (let i = 0; i < n; i++) d[i] *= k;
    this._ks.set(key, buf);
    return buf;
  }

  pluck(f, pan = 0, vel = 1, when = 0) {
    this._ev('pluck');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this._ksBuffer(f);
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 260; body.Q.value = 1.2; body.gain.value = 4;
    const g = c.createGain(); g.gain.value = 0.42 * vel;
    const p = this._pan(pan);
    s.connect(body); body.connect(g); g.connect(p); this._send(p, 1, 0.35, 0.4);
    s.start(t);
    this._voice(s, when + 3.2);
  }

  // Furin (wind chime): a few inharmonic glassy strikes.
  chime(when = 0.15) {
    this._ev('chime');
    if (!this._on) return;
    const c = this.ctx;
    const bases = [1318.5, 1396.9, 1760];
    const hits = 2 + Math.floor(Math.random() * 2);
    for (let h = 0; h < hits; h++) {
      const t = c.currentTime + when + h * (0.18 + Math.random() * 0.25);
      const f0 = bases[Math.floor(Math.random() * bases.length)];
      const vel = h === 0 ? 1 : 0.55;
      const p = this._pan((Math.random() - 0.5) * 0.8);
      [[1, 1, 2.4], [2.76, 0.32, 1.1], [5.4, 0.07, 0.45]].forEach(([r, a, dec]) => {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r;
        const g = c.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * a * vel, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g); g.connect(p);
        o.start(t); o.stop(t + dec + 0.05);
      });
      this._send(p, 1, 0, 0.55);
      this._voice(p, when + 2.6);
    }
  }

  // Taiko: low membrane with pitch drop + skin slap.
  taiko(vel = 1, when = 0) {
    this._ev('taiko');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    const out = c.createGain(); out.gain.value = vel;
    this._send(out, 0.9, 0.5, 0.25);
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.2);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.3);
    const o2 = c.createOscillator(); o2.type = 'sine';
    o2.frequency.setValueAtTime(185, t); o2.frequency.exponentialRampToValueAtTime(92, t + 0.12);
    const g2 = c.createGain();
    g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.22, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o2.connect(g2); g2.connect(out); o2.start(t); o2.stop(t + 0.4);
    const n = c.createBufferSource(); n.buffer = this.noise; n.start(t, Math.random() * 3, 0.15);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g3 = c.createGain();
    g3.gain.setValueAtTime(0.5, t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    n.connect(lp); lp.connect(g3); g3.connect(out);
    this._voice(out, when + 1.3);
  }

  // Breath-like rise while the camera flies in.
  breath(dur = 1.3, when = 0) {
    this._ev('breath');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    const s = this._burst(dur + 0.5);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(260, t); bp.frequency.exponentialRampToValueAtTime(1150, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + dur * 0.65);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.35);
    s.connect(bp); bp.connect(g); this._send(g, 0.8, 0, 0.6);
    this._voice(s, when + dur + 0.5);
  }

  // Moving between sections: two dry wood clacks (hyoshigi).
  clack() {
    this._ev('hyoshigi');
    if (!this._on) return;
    const c = this.ctx;
    [0, 0.085].forEach((dt, k) => {
      const t = c.currentTime + dt;
      const out = c.createGain(); out.gain.value = k ? 0.7 : 1;
      this._send(out, 1, 0.6, 0.2);
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 1040 - k * 60;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.09);
      const n = c.createBufferSource(); n.buffer = this.noise; n.start(t, Math.random() * 3, 0.06);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 5;
      const g2 = c.createGain();
      g2.gain.setValueAtTime(0.5, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      n.connect(bp); bp.connect(g2); g2.connect(out);
      this._voice(out, dt + 0.2);
    });
    this._nested(() => this.breath(0.9, 0.05));
  }

  // Opening: drip, don-DON, roar swell, panned whoosh. kind 'full' | 'short'. Everything runs on one bus so a skip can cut it.
  intro(kind = 'full', ink = false) {
    ink = ink && kind === 'full';
    this._ev('intro-' + kind + (ink ? '-ink' : ''));
    if (!this._on) return;
    const c = this.ctx, t0 = c.currentTime;
    this.introStop(true);
    const bus = c.createGain(); bus.gain.value = 1;
    this._send(bus, 1, 0.35, 0.3);
    this._introBus = bus;
    const drip = (at, vel) => {
      const t = t0 + at, o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.09);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.25);
    };
    const hit = (at, vel, f0) => {
      const t = t0 + at, out = c.createGain(); out.gain.value = vel; out.connect(bus);
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.22);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.5);
      const n = c.createBufferSource(); n.buffer = this.noise; n.start(t, Math.random() * 3, 0.16);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480;
      const g3 = c.createGain();
      g3.gain.setValueAtTime(0.55, t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      n.connect(lp); lp.connect(g3); g3.connect(out);
    };
    const swell = (a, b, peak, f0, f1, q, type, panFrom, panTo) => {
      const t = t0 + a, d = b - a, s = c.createBufferSource();
      s.buffer = this.noise; s.loop = true; s.start(t, Math.random() * 3); s.stop(t + d + 0.1);
      const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d * 0.8);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + d * 0.7); g.gain.linearRampToValueAtTime(0, t + d);
      const p = this._pan(panFrom);
      if (p.pan) { p.pan.setValueAtTime(panFrom, t + d * 0.3); p.pan.linearRampToValueAtTime(panTo, t + d * 0.8); }
      s.connect(f); f.connect(g); g.connect(p); p.connect(bus);
    };
    if (kind === 'short') {
      drip(0.04, 0.8);
      hit(0.35, 0.7, 120);
      swell(0.3, 1.5, 0.22, 160, 900, 1.0, 'bandpass', -0.5, 0.5);
      this._voice(bus, 2.8);
      return;
    }
    // Pitched growl under the roar: three detuned saws dropping ~62 -> 44 Hz, slow vibrato,
    // a rough amplitude flutter, two formant bandpasses and a lowpass so there are no harsh highs.
    const growl = (a, b, peak) => {
      const t = t0 + a, d = b - a;
      const out = c.createGain();
      out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(peak, t + d * 0.35);
      out.gain.setValueAtTime(peak, t + d * 0.7); out.gain.linearRampToValueAtTime(0, t + d);
      const flut = c.createGain(); flut.gain.value = 0.75;
      const am = c.createOscillator(); am.type = 'triangle'; am.frequency.value = 19;
      const amD = c.createGain(); amD.gain.value = 0.25; am.connect(amD); amD.connect(flut.gain);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.5;
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(420, t);
      f1.frequency.linearRampToValueAtTime(330, t + d); f1.Q.value = 2.5;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.setValueAtTime(880, t);
      f2.frequency.linearRampToValueAtTime(700, t + d); f2.Q.value = 3.5;
      const g1 = c.createGain(); g1.gain.value = 1.0;
      const g2 = c.createGain(); g2.gain.value = 0.45;
      const body = c.createGain(); body.gain.value = 0.35;   // a little raw low end through the lowpass only
      const vib = c.createOscillator(); vib.type = 'sine'; vib.frequency.setValueAtTime(4.5, t);
      vib.frequency.linearRampToValueAtTime(6, t + d);
      const vibD = c.createGain(); vibD.gain.value = 35;     // cents
      vib.connect(vibD);
      [[62, -9], [62, 7], [31, 0]].forEach(([f0, det]) => {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.71, t + d);
        o.detune.value = det; vibD.connect(o.detune);
        o.connect(flut); o.start(t); o.stop(t + d + 0.05);
      });
      flut.connect(f1); flut.connect(f2); flut.connect(body);
      f1.connect(g1); f2.connect(g2); g1.connect(lp); g2.connect(lp); body.connect(lp);
      lp.connect(out); out.connect(bus);
      am.start(t); am.stop(t + d + 0.05); vib.start(t); vib.stop(t + d + 0.05);
    };
    if (ink) {
      // (sho-proto 5の7 追記, owner 2026-12-10: no thunder) the head bursts the paper at 1.0: a low DON, the paper tearing
      // wide (a few overlapping noisy rips), a short low roar; then the rush of it coming at the lens, cut off in the dark
      // of its mouth (3.0); a single drip as the room comes up out of the dark
      const rip = (at, vel, f0) => {
        const t = t0 + at, n = c.createBufferSource(); n.buffer = this.noise; n.start(t, Math.random() * 3, 0.32);
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
        bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.25);
        const g = c.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.01);
        g.gain.setValueAtTime(0.5 * vel, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        n.connect(bp); bp.connect(g); g.connect(bus);
      };
      // (w87h) no burst and no charge any more: the eye shuts (0.2), the ink bleeds out over the sheet (0.3..0.9, a low
      // swell under a soft thump), a beat of black, then the one brush stroke sweeps it off (~1.05..1.5: a dry swish
      // across, left to right, with a low DON under it) and a short low growl from the room; a drip as it settles
      void rip;
      hit(0.25, 0.35, 96);          // the eye shuts
      swell(0.3, 1.0, 0.22, 55, 150, 0.9, 'lowpass', 0, 0);           // the ink spreading
      hit(1.06, 0.9, 118);          // DON under the stroke
      swell(1.02, 1.55, 0.55, 600, 3200, 0.9, 'bandpass', -1, 1);    // the brush: a dry swish across
      swell(1.04, 1.45, 0.25, 1800, 5200, 1.4, 'bandpass', -0.8, 0.9); // its bristles
      growl(1.2, 1.9, 0.16);        // the dragon in the room, low
      drip(2.2, 0.5);
      this._voice(bus, 3.0);
      return;
    }
    drip(0.33, 1);
    hit(0.82, 0.5, 112);          // don
    hit(1.02, 1.0, 124);          // DON
    swell(0.95, 2.35, 0.5, 90, 400, 0.9, 'lowpass', 0, 0);        // roar-like swell
    swell(1.0, 2.3, 0.14, 70, 140, 6, 'bandpass', 0, 0);           // growl body
    growl(1.05, 2.45, 0.2);
    swell(1.5, 2.2, 0.3, 500, 2400, 1.2, 'bandpass', -1, 1);       // whoosh past the lens (body pass ~1.6-2.1)
    hit(1.95, 0.55, 96);          // the ink hits the lens
    this._voice(bus, 3.6);
  }

  introStop(now = false) {
    const b = this._introBus;
    if (!b || !this.ctx) return;
    this._introBus = null;
    const t = this.ctx.currentTime;
    b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t);
    b.gain.setTargetAtTime(0, t, now ? 0.01 : 0.06);
    setTimeout(() => { try { b.disconnect(); } catch (e) { /* gone */ } }, 600);
  }

  // All four lit: four-note koto arpeggio + rising dragon wind.
  ascend() {
    this._ev('ascend');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime;
    this._nested(() => {
      this.taiko(0.7);
      [440, 493.88, 523.25, 659.25].forEach((f, i) => this.pluck(f, -0.45 + i * 0.3, 0.9, 0.25 + i * 0.17));
      this.pluck(164.81, 0, 0.7, 1.15);
    });
    const s = this._burst(4.6);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(180, t); bp.frequency.exponentialRampToValueAtTime(1500, t + 3.2);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.24, t + 2.2);
    g.gain.linearRampToValueAtTime(0, t + 4.4);
    s.connect(bp); bp.connect(g); this._send(g, 0.8, 0, 0.7);
    this._voice(s, 4.6);
    this._nested(() => this.chime(2.4));
  }

  // ---------- (墨龍 12) the finale: charge, dragon fire-breath launch, held breath, the burst, shells, gold rain ----------
  // Finale sounds go to their own bus (so the rest can be ducked under them) plus the long hall reverb.
  _finBus() {
    if (this.finBus) return this.finBus;
    const c = this.ctx;
    this.finBus = c.createGain(); this.finBus.gain.value = 1; this.finBus.connect(this.master);
    this._names.push('finale-bus');
    return this.finBus;
  }
  _fx(node, dry = 1, hall = 0, pan = 0) {
    const c = this.ctx, p = this._pan(pan);
    node.connect(p);
    if (dry) { const g = c.createGain(); g.gain.value = dry; p.connect(g); g.connect(this._finBus()); }
    if (hall) { const g = c.createGain(); g.gain.value = hall; p.connect(g); g.connect(this.hallSend); }
  }
  _nz(t, dur) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.start(t, Math.random() * 3); s.stop(t + dur); return s;
  }
  _env(g, t, a, peak, d, tail = 0.0008) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(tail, t + a + d);
  }
  _shaper(k) {
    const n = 1024, cv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; cv[i] = Math.tanh(k * x) / Math.tanh(k); }
    const w = this.ctx.createWaveShaper(); w.curve = cv; w.oversample = '2x'; return w;
  }
  // (w11) Heavy firework crackle: each pop has a body (a short decaying low tone, 90..650 Hz) under a small
  // lowpassed tick, the sizes spread wide (a few big cracks among many small), and a deep rolling rumble under it all.
  // Returns a source; route it through the hall so it sounds far above and huge.
  _crackleHeavy(dur, count, dens, rumble = 1) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * dur), buf = c.createBuffer(2, n, sr);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < count; i++) {
      let k = Math.random(); if (Math.random() > dens(k)) k = Math.random() * Math.random();
      const big = Math.random() < 0.12, at = Math.floor(k * (n - sr * 0.2));
      const amp = (big ? 0.8 + Math.random() * 0.4 : 0.12 + Math.random() * 0.35) * (1 - 0.55 * k), pan = 0.15 + Math.random() * 0.7;
      const f = (big ? 90 : 160) + Math.random() * Math.random() * 490, tau = (big ? 0.05 : 0.018) + Math.random() * 0.03;
      const len = Math.min(n - at, Math.floor(sr * tau * 5)), w = 2 * Math.PI * f / sr, ph = Math.random() * 6.28;
      let lp = 0; const a = big ? 0.35 : 0.5;
      for (let j = 0; j < len; j++) {
        const e = Math.exp(-j / (sr * tau));
        lp += a * ((Math.random() * 2 - 1) - lp);   // one-pole lowpassed tick (no thin top end)
        const tick = j < sr * 0.004 ? lp * (1 - j / (sr * 0.004)) * 1.3 : 0;
        const v = (Math.sin(ph + w * j) * e * (big ? 1 : 0.8) + tick) * amp;
        L[at + j] += v * (1.15 - pan); R[at + j] += v * (0.15 + pan);
      }
    }
    if (rumble) {   // the roll: lowpassed noise whose level wanders, following the pop density
      let lp1 = 0, lp2 = 0, lv = 0;
      for (let j = 0; j < n; j++) {
        const k = j / n; if (j % 512 === 0) lv = 0.6 * lv + 0.4 * Math.random();
        lp1 += 0.012 * ((Math.random() * 2 - 1) - lp1); lp2 += 0.012 * (lp1 - lp2);
        const v = lp2 * 9 * rumble * lv * dens(k) * (1 - k);
        L[j] += v; R[j] += v * 0.9;
      }
    }
    const s = c.createBufferSource(); s.buffer = buf; return s;
  }
  // Fire crackle: a stereo buffer of tiny pops, dense at first and thinning (dens(k) in 0..1 over the length).
  _crackle(dur, count, dens, bright = 1) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * dur), buf = c.createBuffer(2, n, sr);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < count; i++) {
      let k = Math.random(); if (Math.random() > dens(k)) k = Math.random() * Math.random();
      const at = Math.floor(k * (n - 400)), len = 20 + Math.floor(Math.random() * (bright > 0.5 ? 120 : 400));
      const amp = (0.25 + Math.random() * 0.75) * (1 - 0.6 * k), pan = Math.random();
      for (let j = 0; j < len; j++) {
        const v = (Math.random() * 2 - 1) * amp * Math.pow(1 - j / len, 3);
        L[at + j] += v * (1 - pan); R[at + j] += v * pan;
      }
    }
    const s = c.createBufferSource(); s.buffer = buf; return s;
  }

  // The charge (dur seconds): the ground starts to growl, a deep tremor quickens, air is drawn in and rises.
  finCharge(dur = 2.2, when = 0) {
    this._ev('finCharge');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when, end = t + dur;
    // sub tremor: two low sines, their level beating faster and faster
    const sub = c.createGain(); sub.gain.setValueAtTime(0.0001, t); sub.gain.exponentialRampToValueAtTime(0.55, end - 0.05);
    sub.gain.setValueAtTime(0.55, end - 0.05); sub.gain.linearRampToValueAtTime(0, end + 0.08);
    const trem = c.createGain(); trem.gain.value = 0.6;
    const lfo = c.createOscillator(); lfo.frequency.setValueAtTime(3, t); lfo.frequency.exponentialRampToValueAtTime(14, end);
    const lg = c.createGain(); lg.gain.value = 0.4; lfo.connect(lg); lg.connect(trem.gain);
    [31, 39.5, 47].forEach((f, i) => {
      const o = c.createOscillator(); o.type = i === 2 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.12, end);
      const g = c.createGain(); g.gain.value = i === 2 ? 0.25 : 0.5; o.connect(g); g.connect(trem);
      o.start(t); o.stop(end + 0.1);
    });
    lfo.start(t); lfo.stop(end + 0.1);
    trem.connect(sub); this._fx(sub, 1, 0.15);
    // earth rumble: low noise, opening up
    const rn = this._nz(t, dur + 0.15), rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.Q.value = 0.7;
    rl.frequency.setValueAtTime(90, t); rl.frequency.exponentialRampToValueAtTime(320, end);
    const rg = c.createGain(); rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.9, end - 0.05); rg.gain.linearRampToValueAtTime(0, end + 0.1);
    rn.connect(rl); rl.connect(rg); this._fx(rg, 1, 0.3);
    // in-breath: airy noise climbing, the dragon drawing the air of the room into its mouth
    const bn = this._nz(t, dur + 0.1), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(250, t); bp.frequency.exponentialRampToValueAtTime(2600, end);
    const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.32, end - 0.02); bg.gain.linearRampToValueAtTime(0, end + 0.04);
    bn.connect(bp); bp.connect(bg); this._fx(bg, 0.9, 0.5);
    // a low drawn growl (dragon throat): detuned saws under a closing-then-opening filter
    const gl = c.createBiquadFilter(); gl.type = 'lowpass'; gl.Q.value = 3;
    gl.frequency.setValueAtTime(160, t); gl.frequency.exponentialRampToValueAtTime(900, end);
    const gg = c.createGain(); gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(0.16, end - 0.05); gg.gain.linearRampToValueAtTime(0, end + 0.08);
    [55, 55.7, 82.4].forEach((f) => {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.9, t); o.frequency.exponentialRampToValueAtTime(f * 1.25, end);
      o.connect(gl); o.start(t); o.stop(end + 0.1);
    });
    gl.connect(gg); this._fx(gg, 1, 0.3);
    this._voice(sub, when + dur + 0.2);
  }

  // The launch: the dragon spits the fireball — a body-blow whump and a throaty roaring jet of flame that
  // rises away into the sky (no firework whistle: this is fire breath).
  finLaunch(when = 0) {
    this._ev('finLaunch');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    // (w20) no mortar thump: it read as a firework launch
    // flame jet: distorted low noise, roaring then thinning as it climbs away
    const fn = this._nz(t, 2.6), fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 1.2;
    fl.frequency.setValueAtTime(1300, t); fl.frequency.exponentialRampToValueAtTime(300, t + 2.4);
    const pre = c.createGain(); pre.gain.value = 3;
    const sh = this._shaper(2.5);
    const fg = c.createGain(); fg.gain.setValueAtTime(0.0001, t); fg.gain.exponentialRampToValueAtTime(0.5, t + 0.05);
    fg.gain.exponentialRampToValueAtTime(0.18, t + 0.9); fg.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    fn.connect(pre); pre.connect(sh); sh.connect(fl); fl.connect(fg); this._fx(fg, 1, 0.6);
    // throat roar: a short growl that drops in pitch
    const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.Q.value = 1.5; rf.frequency.setValueAtTime(700, t); rf.frequency.exponentialRampToValueAtTime(260, t + 1.1);
    const rg = c.createGain(); this._env(rg, t, 0.03, 0.42, 1.1);
    [92, 93.4, 138].forEach((f) => {
      const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f * 0.62, t + 1.1);
      s.connect(rf); s.start(t); s.stop(t + 1.25);
    });
    rf.connect(rg); this._fx(rg, 1, 0.4);
    // fire crackle trailing the ball
    // (w20) no sparkle crackle: it read as a firework
    this._voice(fg, when + 2.6);
  }

  // (w21) the roar at the full moon: a long low growl that swells and breaks, a breathy rasp over it; no thunder
  finRoar(when = 0) {
    this._ev('finRoar');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when, d = 2.4;   // (w22) longer
    const flut = c.createGain(); flut.gain.value = 0.7;
    const am = c.createOscillator(); am.type = 'triangle'; am.frequency.value = 23;
    const amD = c.createGain(); amD.gain.value = 0.3; am.connect(amD); amD.connect(flut.gain);
    [[55, -10], [55, 11], [82, 0], [27.5, 0], [41, 5]].forEach(([f, det]) => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.12, t + 0.4); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + d);
      o.connect(flut); o.start(t); o.stop(t + d + 0.05);
    });
    const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.Q.value = 1.3;
    rf.frequency.setValueAtTime(300, t); rf.frequency.linearRampToValueAtTime(520, t + 0.5); rf.frequency.exponentialRampToValueAtTime(190, t + d);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.5;
    const rg = c.createGain();
    rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.5, t + 0.25);
    rg.gain.setValueAtTime(0.5, t + 1.6); rg.gain.exponentialRampToValueAtTime(0.001, t + d);
    // (w22) the chest: a low thump under the first breath
    const th = c.createOscillator(); th.type = 'sine'; th.frequency.setValueAtTime(70, t); th.frequency.exponentialRampToValueAtTime(34, t + 0.6);
    const thg = c.createGain(); thg.gain.setValueAtTime(0.0001, t); thg.gain.exponentialRampToValueAtTime(0.55, t + 0.04); thg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    th.connect(thg); this._fx(thg, 1, 0.2); th.start(t); th.stop(t + 1.0);
    flut.connect(rf); rf.connect(lp); lp.connect(rg); this._fx(rg, 1, 0.7);
    am.start(t); am.stop(t + d + 0.05);
    const rn = this._nz(t, d), rb = c.createBiquadFilter(); rb.type = 'bandpass'; rb.frequency.value = 1100; rb.Q.value = 0.8;
    const rgn = c.createGain(); this._env(rgn, t, 0.2, 0.12, d - 0.2);
    rn.connect(rb); rb.connect(rgn); this._fx(rgn, 1, 0.7);
    this._voice(rg, when + d + 0.2);
  }

  // The held breath before the burst: the world drains quiet and a reversed swell sucks in (cut by finBurst).
  finSuck(when = 0) {
    this._ev('finSuck');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    this.dry.gain.cancelScheduledValues(t); this.dry.gain.setValueAtTime(this.dry.gain.value, t);
    this.dry.gain.linearRampToValueAtTime(0.12, t + 0.35);
    for (const d of [this.windDuck, this.whDuck]) if (d) { const w = d.gain; w.cancelScheduledValues(t); w.setValueAtTime(w.value, t); w.linearRampToValueAtTime(0, t + 0.5); }
    const n = this._nz(t, 1.6), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(5000, t); hp.frequency.exponentialRampToValueAtTime(700, t + 0.8);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.75); g.gain.linearRampToValueAtTime(0, t + 1.4);
    n.connect(hp); hp.connect(g); this._fx(g, 1, 0.2);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.8);
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.35, t + 0.7); og.gain.linearRampToValueAtTime(0, t + 1.4);
    o.connect(og); this._fx(og, 1, 0); o.start(t); o.stop(t + 1.5);
    this._suck = [g, og];
    this._voice(g, when + 1.5);
  }

  // The burst. The picture is in slow motion for ~1.8 s: the blast is heard muffled and stretched under water-deep
  // bass, a ringing in the ears; when time snaps back the sound tears open; then thunder rolls round the sky.
  finBurst(when = 0, slow = 1.8) {
    this._ev('finBurst');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when, open = t + slow;
    if (this._suck) { for (const g of this._suck) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t); } this._suck = null; }
    // (w18) the burst plays louder: master up ~+5 dB from the hit, back to normal as the crackle settles
    if (this.enabled) { const mg = this.master.gain; mg.cancelScheduledValues(t); mg.setValueAtTime(LEVEL, t);
      mg.linearRampToValueAtTime(LEVEL * 1.8, t + 0.01); mg.setValueAtTime(LEVEL * 1.8, open + 4); mg.linearRampToValueAtTime(LEVEL, open + 6); }
    // crack: the instant of rupture
    const kn = this._nz(t, 0.4), kh = c.createBiquadFilter(); kh.type = 'highpass'; kh.frequency.value = 900;
    const kg = c.createGain(); this._env(kg, t, 0.002, 0.3, 0.18);
    const ksh = this._shaper(4);
    kn.connect(kh); kh.connect(ksh); ksh.connect(kg); this._fx(kg, 1, 0.8);
    // sub drop: the chest hit, long
    [[52, 20, 1.0, 4.2], [96, 38, 0.55, 2.2]].forEach(([f0, f1, v, d]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d * 0.8);
      const g = c.createGain(); this._env(g, t, 0.006, v, d); o.connect(g); this._fx(g, 1, 0.25); o.start(t); o.stop(t + d + 0.1);
    });
    // body: the great blast, muffled through the slow motion, tearing open when time returns
    const bn = this._nz(t, 7), bl = c.createBiquadFilter(); bl.type = 'lowpass'; bl.Q.value = 0.9;
    bl.frequency.setValueAtTime(260, t); bl.frequency.setValueAtTime(260, open - 0.25);
    bl.frequency.exponentialRampToValueAtTime(1400, open + 0.05); bl.frequency.exponentialRampToValueAtTime(180, open + 2.2);
    const bpre = c.createGain(); bpre.gain.value = 2.5; const bsh = this._shaper(1.8);
    const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.45, open - 0.4); bg.gain.exponentialRampToValueAtTime(0.06, open - 0.04);   // (w17) the dip
    bg.gain.exponentialRampToValueAtTime(0.85, open + 0.06);
    bg.gain.exponentialRampToValueAtTime(0.001, open + 3);
    bn.connect(bpre); bpre.connect(bsh); bsh.connect(bl); bl.connect(bg); this._fx(bg, 1, 0.45);
    // ear ring during the slow motion
    const r = c.createOscillator(); r.type = 'sine'; r.frequency.value = 3150;
    const rg = c.createGain(); rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.018, t + 0.25); rg.gain.exponentialRampToValueAtTime(0.0001, open + 0.4);
    r.connect(rg); this._fx(rg, 1, 0); r.start(t); r.stop(open + 0.5);
    // (w11) detonation: a distorted low punch right at the rupture, felt in the chest
    const dn = this._nz(t, 0.3), db = c.createBiquadFilter(); db.type = 'lowpass'; db.frequency.setValueAtTime(900, t); db.frequency.exponentialRampToValueAtTime(140, t + 0.25);
    const dpre = c.createGain(); dpre.gain.value = 3; const dsh = this._shaper(6);
    const dg = c.createGain(); this._env(dg, t, 0.001, 0.95, 0.3);
    dn.connect(dpre); dpre.connect(dsh); dsh.connect(db); db.connect(dg); this._fx(dg, 1, 0.9);
    // (w11) time snaps back: the blast hits again in real time, a kick, a broadband tear and the air ripping outward
    const kn2 = this._nz(open, 0.4), kh2 = c.createBiquadFilter(); kh2.type = 'highpass'; kh2.frequency.value = 700;
    const kg2 = c.createGain(); this._env(kg2, open, 0.002, 0.32, 0.22); const ksh3 = this._shaper(4);
    kn2.connect(kh2); kh2.connect(ksh3); ksh3.connect(kg2); this._fx(kg2, 1, 0.8);
    const kk = c.createOscillator(); kk.type = 'sine'; kk.frequency.setValueAtTime(64, open); kk.frequency.exponentialRampToValueAtTime(22, open + 0.9);
    const kkg = c.createGain(); this._env(kkg, open, 0.003, 1.0, 1.1); const ksh2 = this._shaper(2.2);
    kk.connect(ksh2); ksh2.connect(kkg); this._fx(kkg, 1, 0.4); kk.start(open); kk.stop(open + 1.2);
    const tn = this._nz(open, 0.6), tl = c.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.setValueAtTime(1100, open); tl.frequency.exponentialRampToValueAtTime(200, open + 0.3);
    const tpre = c.createGain(); tpre.gain.value = 2.2; const tsh = this._shaper(3.5);
    const tg = c.createGain(); this._env(tg, open, 0.002, 0.45, 0.5);
    tn.connect(tpre); tpre.connect(tsh); tsh.connect(tl); tl.connect(tg); this._fx(tg, 1, 0.4);
    [].forEach((pn, i) => {   // (w13) owner: the 'shaa' air rip right after the boom read as a rustle; removed
      const an = this._nz(open, 2.2), ab = c.createBiquadFilter(); ab.type = 'bandpass'; ab.Q.value = 0.8;
      ab.frequency.setValueAtTime(1800 - i * 300, open + 0.05); ab.frequency.exponentialRampToValueAtTime(160, open + 2);
      const ag = c.createGain(); ag.gain.setValueAtTime(0.0001, open); ag.gain.exponentialRampToValueAtTime(0.42, open + 0.12); ag.gain.exponentialRampToValueAtTime(0.001, open + 2.1);
      an.connect(ab); ab.connect(ag); this._fx(ag, 1, 0.9, pn);
    });
    // (w15) the low hum, shaped on a measured anime reference (0.1 s bands): after the hit and its rumble, one steady
    // ~53 Hz buzzing tone (harmonics at 2x/3x, no throb) holds ~2.5 s, sinking to ~35 Hz while its top closes
    const hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.Q.value = 0.9;
    hl.frequency.setValueAtTime(300, t); hl.frequency.setValueAtTime(420, open); hl.frequency.setValueAtTime(420, open + 1.4); hl.frequency.exponentialRampToValueAtTime(85, open + 4.2);
    const hsh = this._shaper(1.4), hg = c.createGain();
    hg.gain.setValueAtTime(0.0001, t); hg.gain.exponentialRampToValueAtTime(0.5, t + 0.12); hg.gain.linearRampToValueAtTime(0.6, open - 0.4);
    hg.gain.exponentialRampToValueAtTime(0.08, open - 0.04); hg.gain.exponentialRampToValueAtTime(1.2, open + 0.05);
    hg.gain.setValueAtTime(1.2, open + 4.0); hg.gain.exponentialRampToValueAtTime(0.001, open + 6.2);   // (w19) owner: louder, longer
    [[53, 'sawtooth', 1], [53, 'sine', 0.8], [26.5, 'sine', 0.7]].forEach(([f, ty, v]) => {
      const o = c.createOscillator(); o.type = ty; o.frequency.setValueAtTime(f * 0.78, t); o.frequency.setValueAtTime(f, open);
      o.frequency.setValueAtTime(f, open + 0.15); o.frequency.exponentialRampToValueAtTime(f * 0.66, open + 4.2);
      const og = c.createGain(); og.gain.value = v; o.connect(og); og.connect(hl); o.start(t); o.stop(open + 6.6);
    });
    hl.connect(hsh); hsh.connect(hg); this._fx(hg, 1, 0.5);
    this._voice(hg, when + slow + 5);
    // thunder rolling away round the sky
    [[1.0, 0.42, -0.6, 3.2], [2.3, 0.3, 0.7, 3.6], [3.9, 0.2, -0.3, 4]].forEach(([d, v, p, len]) => {
      const tt = open + d, n = this._nz(tt, len + 0.2), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(320, tt); l.frequency.exponentialRampToValueAtTime(110, tt + len);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(v, tt + 0.35); g.gain.exponentialRampToValueAtTime(0.001, tt + len);
      n.connect(l); l.connect(g); this._fx(g, 1, 0.7, p);
    });
    // the world comes back
    this.dry.gain.cancelScheduledValues(open); this.dry.gain.setValueAtTime(0.12, open); this.dry.gain.setValueAtTime(0.12, open + 2.5); this.dry.gain.linearRampToValueAtTime(1, open + 5);
    {   // (w17) crackle and debris return after the drone has closed the highs
      const tc = open + 2.5, cr = this._crackle(2.6, 220, (k) => 1 - k, 1), cb = c.createBiquadFilter(); cb.type = 'bandpass'; cb.frequency.value = 2000; cb.Q.value = 0.7;
      const cg = c.createGain(); cg.gain.setValueAtTime(0.0001, tc); cg.gain.exponentialRampToValueAtTime(0.22, tc + 0.25); cg.gain.exponentialRampToValueAtTime(0.001, tc + 2.6);
      cr.connect(cb); cb.connect(cg); this._fx(cg, 1, 0.5); cr.start(tc);
      const dh = this._crackleHeavy(2.6, 60, (k) => 1 - k, 0.5), dg = c.createGain(); dg.gain.value = 0.35;
      dh.connect(dg); this._fx(dg, 1, 0.5); dh.start(tc + 0.1);
      this._voice(cg, when + slow + 5.6); this._voice(dg, when + slow + 5.6);
    }
    if (this.windDuck) { const w = this.windDuck.gain; w.cancelScheduledValues(t); w.setValueAtTime(0, t); w.setValueAtTime(0, open + 14); w.linearRampToValueAtTime(1, open + 30); }
    if (this.whDuck) { const w = this.whDuck.gain; w.cancelScheduledValues(t); w.setValueAtTime(0, t); w.setValueAtTime(0, open + 10); w.linearRampToValueAtTime(1, open + 18); }
    this._voice(bg, when + slow + 7);
  }

  // One of the shells going off round it: a smaller boom and its crackle, placed left/right.
  finShell(pan = 0, vel = 1, when = 0) {
    this._ev('finShell');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(78, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.8);
    const og = c.createGain(); this._env(og, t, 0.004, 0.6 * vel, 1.1); o.connect(og); this._fx(og, 1, 0.3, pan * 0.5); o.start(t); o.stop(t + 1.2);
    const n = this._nz(t, 2), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(2600, t); l.frequency.exponentialRampToValueAtTime(300, t + 1.6);
    const g = c.createGain(); this._env(g, t, 0.003, 0.5 * vel, 1.7); n.connect(l); l.connect(g); this._fx(g, 1, 0.8, pan);
    const sn = this._nz(t, 0.2), sl = c.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.setValueAtTime(3000, t); sl.frequency.exponentialRampToValueAtTime(200, t + 0.18);
    const spre = c.createGain(); spre.gain.value = 2.5; const ssh = this._shaper(4);
    const sg = c.createGain(); this._env(sg, t, 0.001, 0.6 * vel, 0.22);
    sn.connect(spre); spre.connect(ssh); ssh.connect(sl); sl.connect(sg); this._fx(sg, 1, 0.9, pan);
    this._voice(g, when + 2.5);
  }

  // The gold willow: a soft deep bloom, then seconds of glittering crackle falling all around.
  finWillow(when = 0) {
    this._ev('finWillow');
    if (!this._on) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(64, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.4);
    const og = c.createGain(); this._env(og, t, 0.01, 0.55, 1.8); o.connect(og); this._fx(og, 1, 0.4); o.start(t); o.stop(t + 2);
    const wn = this._nz(t, 3), wl = c.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.setValueAtTime(1400, t); wl.frequency.exponentialRampToValueAtTime(120, t + 2.6);
    const wg = c.createGain(); this._env(wg, t, 0.004, 0.55, 2.8); wn.connect(wl); wl.connect(wg); this._fx(wg, 1, 1.0);
    this._voice(wg, when + 3.2);
  }
}
