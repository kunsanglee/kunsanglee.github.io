// 소리. 파일을 받지 않고 그 자리에서 만든다. 기본은 꺼져 있고, 단추를 눌러야 켜진다
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class Sound {
  constructor() { this.ctx = null; this.on = false; this.acc = 0; this.last = {}; this.note = 0; }

  async toggle() {
    if (!this.ctx) { try { this.build(); } catch (err) { console.warn(err); this.ctx = null; return false; } }
    this.on = !this.on;
    const c = this.ctx, now = c.currentTime;
    if (this.on) { try { await c.resume(); } catch (err) { /* 사용자가 다시 누르면 된다 */ } }
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.on ? 0.85 : 0, now, this.on ? 0.5 : 0.12);
    if (!this.on) setTimeout(() => { if (!this.on && c.state === 'running') c.suspend(); }, 600);
    return this.on;
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.on && this.ctx.state !== 'running') this.ctx.resume(); }

  build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const c = (this.ctx = new AC());
    const master = (this.master = c.createGain()); master.gain.value = 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    master.connect(comp); comp.connect(c.destination);

    // 울림: 잦아드는 잡음으로 만든 방
    const len = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const t = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.5 - 0.35 * t); d[i] = lp * Math.pow(1 - t, 2.6); }
    }
    const verb = c.createConvolver(); verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.55; verb.connect(wet); wet.connect(master);
    this.send = c.createGain(); this.send.gain.value = 1; this.send.connect(verb);
    this.dry = c.createGain(); this.dry.gain.value = 1; this.dry.connect(master);

    // 잡음 한 줄을 돌려 쓴다
    const nlen = c.sampleRate * 2, nb = c.createBuffer(1, nlen, c.sampleRate), nd = nb.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < nlen; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; nd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    this.noiseBuf = nb;
    const noise = () => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };

    // 밤: 낮게 깔리는 두 음과 먹물 위의 물결
    const night = (this.night = c.createGain()); night.gain.value = 0; night.connect(this.dry); night.connect(this.send);
    [[55, 0.5], [82.41, 0.3], [110.3, 0.16], [164.8, 0.07]].forEach(([f, g], i) => {
      const o = c.createOscillator(); o.type = i < 2 ? 'sine' : 'triangle'; o.frequency.value = f;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.05 + i * 0.023; const lg = c.createGain(); lg.gain.value = f * 0.004; lfo.connect(lg); lg.connect(o.frequency); lfo.start();
      const og = c.createGain(); og.gain.value = g * 0.2; o.connect(og); og.connect(night); o.start();
    });
    const water = (this.water = c.createGain()); water.gain.value = 0;
    const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420; wf.Q.value = 0.4;
    const wl = c.createOscillator(); wl.frequency.value = 0.11; const wlg = c.createGain(); wlg.gain.value = 160; wl.connect(wlg); wlg.connect(wf.frequency); wl.start();
    noise().connect(wf); wf.connect(water); water.connect(this.dry);

    // 낮: 종이 위의 바람과 높고 옅은 음
    const day = (this.day = c.createGain()); day.gain.value = 0; day.connect(this.dry); day.connect(this.send);
    [[220, 0.5], [329.63, 0.34], [493.88, 0.16]].forEach(([f, g], i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const og = c.createGain(); og.gain.value = g * 0.045; o.connect(og); og.connect(day); o.start();
      const lfo = c.createOscillator(); lfo.frequency.value = 0.07 + i * 0.031; const lg = c.createGain(); lg.gain.value = g * 0.02; lfo.connect(lg); lg.connect(og.gain); lfo.start();
    });
    const air = (this.air = c.createGain()); air.gain.value = 0;
    const af = (this.airF = c.createBiquadFilter()); af.type = 'bandpass'; af.frequency.value = 1500; af.Q.value = 0.35;
    noise().connect(af); af.connect(air); air.connect(this.dry);
  }

  /** 하늘빛과 스크롤 빠르기를 따라간다 */
  update(director, world, dt) {
    if (!this.ctx || !this.on) return;
    this.acc += dt; if (this.acc < 0.08) return; this.acc = 0;
    const now = this.ctx.currentTime, env = world.env || {};
    const dark = clamp01(env.dark ?? 1), wat = clamp01(env.water ?? 0), v = Math.min(1, Math.abs(director.vel || 0) * 1.6);
    this.night.gain.setTargetAtTime(0.9 * dark, now, 0.8);
    this.water.gain.setTargetAtTime(0.16 * wat + 0.05 * v * dark, now, 0.6);
    this.day.gain.setTargetAtTime(0.9 * (1 - dark), now, 0.8);
    this.air.gain.setTargetAtTime((0.035 + 0.12 * v) * (1 - dark * 0.7), now, 0.25);
    this.airF.frequency.setTargetAtTime(1200 + 2600 * v, now, 0.3);
  }

  tone(f, t0, { a = 0.005, d = 1, g = 0.2, type = 'sine', to = 0, wet = 0.5, dry = 1 } = {}) {
    const c = this.ctx, o = c.createOscillator(), og = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + d * 0.6);
    og.gain.setValueAtTime(0.0001, t0); og.gain.linearRampToValueAtTime(g, t0 + a); og.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    o.connect(og);
    if (dry) { const x = c.createGain(); x.gain.value = dry; og.connect(x); x.connect(this.dry); }
    if (wet) { const x = c.createGain(); x.gain.value = wet; og.connect(x); x.connect(this.send); }
    o.start(t0); o.stop(t0 + a + d + 0.05);
  }
  puff(t0, { f = 2000, q = 0.8, d = 0.08, g = 0.2, type = 'bandpass', wet = 0.3 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), bf = c.createBiquadFilter(), og = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; bf.type = type; bf.frequency.value = f; bf.Q.value = q;
    og.gain.setValueAtTime(0.0001, t0); og.gain.linearRampToValueAtTime(g, t0 + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    s.connect(bf); bf.connect(og); og.connect(this.dry);
    if (wet) { const x = c.createGain(); x.gain.value = wet; og.connect(x); x.connect(this.send); }
    s.start(t0, Math.random() * 1.5); s.stop(t0 + d + 0.05);
  }

  /** 장면이 부르는 짧은 소리 */
  hit(name) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] || -1) < 0.05) return;
    this.last[name] = now;
    const t = now + 0.01;
    switch (name) {
      case 'seal':            // 도장이 내려앉는다
        this.tone(112, t, { d: 0.6, g: 0.75, to: 36, wet: 0.5 });
        this.puff(t, { f: 260, q: 0.5, d: 0.16, g: 0.5, type: 'lowpass', wet: 0.4 });
        break;
      case 'slip':            // 종이 한 장
        this.puff(t, { f: 3200, q: 0.7, d: 0.07, g: 0.11, wet: 0.2 });
        this.puff(t + 0.03, { f: 1800, q: 0.6, d: 0.09, g: 0.06, wet: 0.2 });
        break;
      case 'deny':            // 나무를 두 번 두드린다
        for (const dt of [0, 0.13]) { this.tone(540, t + dt, { d: 0.09, g: 0.22, wet: 0.35 }); this.tone(812, t + dt, { d: 0.05, g: 0.1, wet: 0.2 }); this.puff(t + dt, { f: 900, q: 2, d: 0.03, g: 0.12, wet: 0.2 }); }
        break;
      case 'tick':
        this.tone(1480, t, { d: 0.05, g: 0.05, wet: 0.3 });
        break;
      case 'allow':           // 문이 올라간다
        this.tone(523.25, t, { d: 1.8, g: 0.14, wet: 0.8 }); this.tone(783.99, t + 0.02, { d: 1.4, g: 0.08, wet: 0.8 }); this.tone(1046.5, t + 0.04, { d: 0.9, g: 0.04, wet: 0.8 });
        break;
      case 'lantern': {       // 불이 켜진다
        const f = [587.33, 440, 493.88, 659.25][this.note++ % 4];
        this.tone(f, t, { a: 0.03, d: 3.2, g: 0.13, wet: 0.9 }); this.tone(f * 0.5, t, { a: 0.06, d: 2.6, g: 0.1, wet: 0.7 });
        this.tone(f * 2.003, t + 0.02, { a: 0.02, d: 1.6, g: 0.035, wet: 0.9 }); this.tone(f * 1.5, t + 0.06, { a: 0.05, d: 2.2, g: 0.03, wet: 0.9 });
        break;
      }
      default:
    }
  }
}
