import { Score } from './score.js';

const AUDIO_PREFS_KEY = 'ink-sanctum-audio-prefs-v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxMuted = false;
    this.bgmMuted = false;
    this.sfxVolume = 1.0;
    this.bgmVolume = 1.0;
    this.loadAudioPrefs();

    this.lastHitTime = 0;
    this.lastCoinTime = 0;
    this.lastShootTime = 0;
    this.hitCombo = 0;
    this.killCombo = 0;
    this.lastKillTime = 0;

    this.score = null;
    this.noiseBuffer = null;
    this.masterSfx = null;
    this.masterBgm = null;
  }

  loadAudioPrefs() {
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(AUDIO_PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, p.sfxVolume));
      if (typeof p.bgmVolume === 'number') this.bgmVolume = Math.max(0, Math.min(1, p.bgmVolume));
      if (typeof p.sfxMuted === 'boolean') this.sfxMuted = p.sfxMuted;
      if (typeof p.bgmMuted === 'boolean') this.bgmMuted = p.bgmMuted;
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  saveAudioPrefs() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify({
        sfxVolume: this.sfxVolume,
        bgmVolume: this.bgmVolume,
        sfxMuted: this.sfxMuted,
        bgmMuted: this.bgmMuted,
      }));
    } catch {
      // Ignore storage errors
    }
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // Catch stacked hit transients on the shared output, after the mute buses.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 4;
      limiter.ratio.value = 12;
      limiter.attack.value = .002;
      limiter.release.value = .13;
      limiter.connect(this.ctx.destination);
      this.masterSfx = this.ctx.createGain();
      this.masterSfx.gain.value = this.sfxMuted ? 0 : 0.74 * this.sfxVolume;
      this.masterSfx.connect(limiter);

      this.masterBgm = this.ctx.createGain();
      this.masterBgm.gain.value = this.bgmMuted ? 0 : this.bgmVolume;
      this.masterBgm.connect(limiter);
      this.score = new Score(this.ctx, this.masterBgm);
      this.score.mix(this.bgmMuted);

      // Shared white noise for combat transients + hard-clip WaveShaper curve for forged-steel parry clangs.
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

      const curveLen = 2048;
      this.hardClipCurve = new Float32Array(curveLen);
      for (let i = 0; i < curveLen; i++) {
        const x = (i * 2) / curveLen - 1;
        this.hardClipCurve[i] = Math.tanh(x * 7.5);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setSfxVolume(v) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.sfxVolume > 0 && this.sfxMuted) this.sfxMuted = false;
    if (this.masterSfx && this.ctx) {
      this.masterSfx.gain.setTargetAtTime(this.sfxMuted ? 0 : 0.74 * this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    this.saveAudioPrefs();
    return this.sfxVolume;
  }

  applyBgmGain() {
    this.score?.mix(this.bgmMuted);
    if (!this.masterBgm || !this.ctx) return;
    const now = this.ctx.currentTime;
    const gain = this.masterBgm.gain;
    const target = this.bgmMuted ? 0 : this.bgmVolume;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(target, now, 0.008);
    gain.setValueAtTime(target, now + 0.08);
  }

  setBgmVolume(v) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.bgmVolume > 0 && this.bgmMuted) {
      this.bgmMuted = false;
    }
    this.applyBgmGain();
    this.saveAudioPrefs();
    return this.bgmVolume;
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    if (this.masterSfx && this.ctx) {
      this.masterSfx.gain.setTargetAtTime(this.sfxMuted ? 0 : 0.74 * this.sfxVolume, this.ctx.currentTime, 0.03);
    }
    this.saveAudioPrefs();
    return this.sfxMuted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    this.applyBgmGain();
    this.saveAudioPrefs();
    return this.bgmMuted;
  }

  // ==================== PUNCHY LAYERED COMBAT SFX ====================
  slash(streak = 0) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pitchMult = 1 + Math.min(12, Math.max(0, streak)) * 0.022;

    // Sharp steel-brush air slice
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400 * pitchMult, now);
    filter.frequency.exponentialRampToValueAtTime(380 * pitchMult, now + 0.12);
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(filter).connect(gain).connect(this.masterSfx);
    src.start(now);
    src.stop(now + 0.14);

    // Metallic ring undertone
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(240 * pitchMult, now + 0.08);
    og.gain.setValueAtTime(0.09, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(og).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  shoot(pitch = 1, heavy = false) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    if (now - this.lastShootTime < 0.03) return;
    this.lastShootTime = now;

    // Punchy body snap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((heavy ? 240 : 420) * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + (heavy ? 0.11 : 0.075));
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.12 : 0.08));
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.13);

    // Gunpowder transient crack
    if (heavy && this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      n.connect(hp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.06);
    }
  }

  laser() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.28);
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
    osc.connect(filter).connect(gain).connect(this.masterSfx);
    sub.connect(gain);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.3);
    sub.stop(now + 0.3);
  }

  // Crisp tactile hit impact (Brotato/Isaac style): tight high-mid snap + clean punch + combo pitch rise!
  hit(isCrit = false) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    if (now - this.lastHitTime < 0.026) return;

    // Combo pitch escalation within 0.48s window
    if (now - this.lastHitTime < 0.48) {
      this.hitCombo = Math.min(10, this.hitCombo + 1);
    } else {
      this.hitCombo = 0;
    }
    this.lastHitTime = now;
    const pitchMult = 1 + this.hitCombo * 0.038;

    // 1. Meaty, crisp low-mid thwack that cuts right through the BGM!
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime((isCrit ? 290 : 230) * pitchMult, now);
    sub.frequency.exponentialRampToValueAtTime(58, now + (isCrit ? 0.085 : 0.062));
    subG.gain.setValueAtTime(isCrit ? 0.42 : 0.28, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + (isCrit ? 0.09 : 0.068));
    sub.connect(subG).connect(this.masterSfx);
    sub.start(now);
    sub.stop(now + 0.095);

    // 2. Razor-crisp 30ms tactile "slap / snap" crack (unmistakable physical contact!)
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isCrit ? 2800 : 1950) * pitchMult, now);
      bp.Q.value = 1.9;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isCrit ? 0.36 : 0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
      n.connect(bp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.038);
    }

    // 3. Sharp metallic crit ring
    if (isCrit) {
      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(1174 * pitchMult, now);
      chime.frequency.exponentialRampToValueAtTime(1760 * pitchMult, now + 0.075);
      cg.gain.setValueAtTime(0.22, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      chime.connect(cg).connect(this.masterSfx);
      chime.start(now);
      chime.stop(now + 0.13);
    }
  }

  // Crisp sever/shatter kill sound with pentatonic combo pitch climb!
  kill(isHeavy = false) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    if (!isHeavy && now - this.lastKillTime < 0.035) return;

    if (now - this.lastKillTime < 0.65) {
      this.killCombo = Math.min(7, this.killCombo + 1);
    } else {
      this.killCombo = 0;
    }
    this.lastKillTime = now;

    // Ascending pentatonic ratio for ultra-satisfying multikill rhythm
    const scale = [1.0, 1.122, 1.26, 1.335, 1.498, 1.682, 1.888, 2.0];
    const mult = scale[this.killCombo];

    // 1. Crisp sever snap (high-passed silk/bamboo tear)
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 * mult, now);
      bp.frequency.exponentialRampToValueAtTime(4200, now + 0.05);
      bp.Q.value = 1.8;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isHeavy ? 0.36 : 0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.12 : 0.065));
      n.connect(bp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.13);
    }

    // 2. Ascending crisp pop/bell confirmation + weight thump
    const pop = ctx.createOscillator();
    const pg = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime((isHeavy ? 293.66 : 440) * mult, now);
    pop.frequency.exponentialRampToValueAtTime((isHeavy ? 146.83 : 660) * mult, now + 0.08);
    pg.gain.setValueAtTime(isHeavy ? 0.3 : 0.18, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.2 : 0.1));
    pop.connect(pg).connect(this.masterSfx);
    pop.start(now);
    pop.stop(now + 0.21);

    if (isHeavy) {
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(125, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.24);
      sg.gain.setValueAtTime(0.32, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      sub.connect(sg).connect(this.masterSfx);
      sub.start(now);
      sub.stop(now + 0.27);
    }
  }

  explode() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.26);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.29);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, now);
      lp.frequency.exponentialRampToValueAtTime(180, now + 0.22);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      n.connect(lp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.24);
    }
  }

  hurt() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.linearRampToValueAtTime(55, now + 0.22);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  precisionDodge() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1046, now);
    osc.frequency.exponentialRampToValueAtTime(523, now + 0.22);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  // Scheme D Forged-Steel Parry Deflect:
  // - heavy = false (bullet cleave): razor-crisp ice-steel slice (2.3–11.4 kHz '叮—铮!')
  // - heavy = true  (blade clash):   heavy forged-steel katana clang (double-strike hard-clip + anvil modes '咔—锵!!')
  parryDeflect(heavy = false) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const p = 0.985 + Math.random() * 0.03;

    // Brief 150ms BGM spotlight duck so the steel clash cuts cleanly through combat drums
    if (this.masterBgm && !this.bgmMuted && this.bgmVolume > 0.02) {
      const g = this.masterBgm.gain;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(this.bgmVolume * 0.42, now, 0.008);
      g.setTargetAtTime(this.bgmVolume, now + 0.14, 0.06);
    }

    const fireSteelCrack = (t, hpFreq, bpFreq, q, amp, dur) => {
      if (!this.noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(hpFreq, t);
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking';
      bp.frequency.setValueAtTime(bpFreq, t);
      bp.Q.value = q;
      bp.gain.value = 10;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.hardClipCurve;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(amp, t + 0.0008);
      ng.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      src.connect(hp).connect(bp).connect(shaper).connect(ng).connect(this.masterSfx);
      src.start(t);
      src.stop(t + dur + 0.015);
    };

    const fireFmSteel = (t, carFreq, modRatio, modDepth, amp, dur) => {
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modG = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.hardClipCurve;
      const outG = ctx.createGain();

      car.type = 'sine';
      mod.type = 'triangle';
      car.frequency.setValueAtTime(carFreq * 1.03, t);
      car.frequency.exponentialRampToValueAtTime(carFreq, t + 0.035);
      mod.frequency.setValueAtTime(carFreq * modRatio, t);

      modG.gain.setValueAtTime(modDepth, t);
      modG.gain.exponentialRampToValueAtTime(Math.max(12, modDepth * 0.04), t + Math.min(0.085, dur * 0.45));

      outG.gain.setValueAtTime(0.001, t);
      outG.gain.linearRampToValueAtTime(amp, t + 0.0012);
      outG.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      mod.connect(modG).connect(car.frequency);
      car.connect(shaper).connect(outG).connect(this.masterSfx);
      car.start(t);
      mod.start(t);
      car.stop(t + dur + 0.02);
      mod.stop(t + dur + 0.02);
    };

    const fireSteelModes = (t, modes) => {
      for (const [freq, amp, dur, detuneHz] of modes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq + (detuneHz || 0), t);
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(amp, t + 0.0012);
        g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
        osc.connect(g).connect(this.masterSfx);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
    };

    if (heavy) {
      // Blade-vs-Blade Heavy Katana Clash (Scheme A+B: crisp edge bite + forged iron anvil ring!)
      fireSteelCrack(now, 2200, 5600, 2.2, 0.58, 0.036);
      fireSteelCrack(now + 0.011, 1800, 4400, 1.9, 0.45, 0.048);
      fireFmSteel(now, 1060 * p, 1.414, 3400, 0.32, 0.26);
      fireFmSteel(now + 0.011, 2190 * p, 2.756, 2800, 0.24, 0.38);
      fireSteelModes(now + 0.003, [
        [1060 * p, 0.19, 0.50, 0], [1060 * p, 0.14, 0.47, 11],
        [2190 * p, 0.20, 0.48, 0], [2190 * p, 0.15, 0.45, -15],
        [3540 * p, 0.16, 0.36, 0], [3540 * p, 0.11, 0.33, 19],
        [5490 * p, 0.12, 0.24, 0],
        [8180 * p, 0.09, 0.16, 0],
        [10800 * p, 0.06, 0.10, 0],
      ]);
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(280 * p, now);
      thump.frequency.exponentialRampToValueAtTime(92, now + 0.05);
      tg.gain.setValueAtTime(0.24, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      thump.connect(tg).connect(this.masterSfx);
      thump.start(now);
      thump.stop(now + 0.065);
    } else {
      // Bullet Cleave Deflect (Scheme C: hyper-crisp high-register ice-steel ring!)
      fireSteelCrack(now, 4200, 8200, 2.5, 0.54, 0.026);
      fireFmSteel(now, 2340 * p, 1.732, 3800, 0.26, 0.18);
      fireSteelModes(now + 0.002, [
        [2340 * p, 0.18, 0.38, 0], [2340 * p, 0.13, 0.36, 17],
        [3680 * p, 0.18, 0.34, 0], [3680 * p, 0.13, 0.31, -22],
        [5820 * p, 0.15, 0.24, 0],
        [8460 * p, 0.11, 0.16, 0],
        [11400 * p, 0.08, 0.10, 0],
      ]);
    }
  }

  dash() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  pickup() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    if (now - this.lastCoinTime < 0.038) return;
    this.lastCoinTime = now;

    const pentatonic = [587.33, 698.46, 783.99, 880, 1046.5, 1174.66];
    const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // Razor-sharp Katana ZERO / Sekiro metallic draw zing for Precision-Dodge Iaido Counter-Slash
  iaidoFlash(delaySec = 0) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime + Math.max(0, Number(delaySec) || 0);
    // 1. High crystalline steel draw ring
    const ampScale = delaySec > 0 ? 0.72 : 1.0;
    for (const [f0, f1, amp, dur] of [[2480, 1620, 0.16 * ampScale, 0.22], [3720, 2940, 0.10 * ampScale, 0.16]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
      gain.gain.setValueAtTime(amp, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(this.masterSfx);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    // 2. Whip-crack air cleave burst
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400, now);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.11);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.30 * ampScale, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      n.connect(bp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.13);
    }
  }

  // 3-Layer Cinematic Boss Finisher Audio: Steel Sever + Deep Taiko & Temple Bell Swell + Heavy Vermilion Stamp Thud
  bossExecute() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;

    // Layer 1 (0.00s): Blinding steel sever & crisp ink-air rip
    for (const [f0, f1, amp] of [[2860, 1480, 0.18], [4120, 2680, 0.11]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.24);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(this.masterSfx);
      osc.start(now);
      osc.stop(now + 0.28);
    }
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.18);
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.36, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
      n.connect(bp).connect(ng).connect(this.masterSfx);
      n.start(now);
      n.stop(now + 0.22);
    }

    // Layer 2 (0.04s): Sub-bass Taiko Boom + Resonant Ancient Temple Bronze Bell Partials
    const boomT = now + 0.04;
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, boomT);
    sub.frequency.exponentialRampToValueAtTime(30, boomT + 0.68);
    subG.gain.setValueAtTime(0.46, boomT);
    subG.gain.exponentialRampToValueAtTime(0.001, boomT + 0.72);
    sub.connect(subG).connect(this.masterSfx);
    sub.start(boomT);
    sub.stop(boomT + 0.75);

    // Temple bronze bell/gong inharmonic overtones ringing through the slow-motion freeze
    for (const [freq, amp, dur] of [[146.8, 0.16, 1.35], [293.6, 0.10, 1.15], [402.0, 0.07, 0.95], [618.0, 0.045, 0.75]]) {
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, boomT);
      bg.gain.setValueAtTime(0.001, boomT);
      bg.gain.linearRampToValueAtTime(amp, boomT + 0.03);
      bg.gain.exponentialRampToValueAtTime(0.0008, boomT + dur);
      bell.connect(bg).connect(this.masterSfx);
      bell.start(boomT);
      bell.stop(boomT + dur + 0.04);
    }

    // Layer 3 (0.20s): Heavy Vermilion Seal Stamp Thud timed to the '斩 / 破' seal punch
    const stampT = now + 0.20;
    const st = ctx.createOscillator();
    const stG = ctx.createGain();
    st.type = 'triangle';
    st.frequency.setValueAtTime(240, stampT);
    st.frequency.exponentialRampToValueAtTime(64, stampT + 0.14);
    stG.gain.setValueAtTime(0.30, stampT);
    stG.gain.exponentialRampToValueAtTime(0.001, stampT + 0.16);
    st.connect(stG).connect(this.masterSfx);
    st.start(stampT);
    st.stop(stampT + 0.18);
  }

  // Ancient East Asian temple bronze bell (古刹铜钟长鸣) for poetic mood transitions & Bell Tower challenge
  templeBell() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;

    // Wooden striker soft low-pass thump
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(92, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    tg.gain.setValueAtTime(0.24, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(tg).connect(this.masterSfx);
    thump.start(now);
    thump.stop(now + 0.18);

    // Resonant bronze bell fundamental + warm inharmonic overtones with slow beating shimmer
    const partials = [
      [138.6, 0.22, 2.55],
      [139.4, 0.10, 2.35],
      [276.4, 0.12, 1.95],
      [381.2, 0.075, 1.50],
      [548.0, 0.045, 1.15],
      [742.5, 0.025, 0.80],
    ];
    for (const [freq, amp, dur] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      osc.connect(g).connect(this.masterSfx);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
  }

  // Visceral muffled dual-pulse heartbeat (残血心跳) — audible across laptop, phone & headphone speakers
  heartbeat(intensity = 1) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const strength = Math.max(0.55, Math.min(1.15, 0.55 + intensity * 0.6));

    // Shared warm lowpass chest-cavity filter so harmonics stay deep & organic yet clearly audible
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(260, now);
    lpf.Q.value = 1.3;
    lpf.connect(this.masterSfx);

    const beats = [
      // [delay, startHz, endHz, gainScale]
      [0.00, 128, 52, 1.00], // LUB (stronger systolic thump)
      [0.20, 108, 44, 0.78], // DUB (warmer diastolic echo)
    ];

    for (const [delay, f0, f1, scale] of beats) {
      const t = now + delay;

      // 1. Chest resonance body (triangle gives warm audible 2nd/3rd harmonics on laptop/mobile speakers)
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.13);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.46 * strength * scale, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(lpf);
      osc.start(t);
      osc.stop(t + 0.20);

      // 2. Deep sub-bass reinforcement for headphones/subwoofers
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(f0 * 0.62, t);
      sub.frequency.exponentialRampToValueAtTime(f1 * 0.65, t + 0.14);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(0.36 * strength * scale, t + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      sub.connect(sg).connect(lpf);
      sub.start(t);
      sub.stop(t + 0.21);

      // 3. Soft muffled valve-thump transient (distinctive tactile 'thump' pulse)
      if (this.noiseBuffer) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.001, t);
        ng.gain.linearRampToValueAtTime(0.34 * strength * scale, t + 0.012);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        n.connect(ng).connect(lpf);
        n.start(t);
        n.stop(t + 0.10);
      }
    }
  }

  // Gentle D-minor Zen closing cue (古刹轻钟 + 收势沉鼓) bridging wave-end breath into skill/shop
  waveClose() {
    const ctx = this.ensure();
    const out = this.masterSfx;
    if (!ctx || !out || this.sfxMuted) return;

    const now = ctx.currentTime;
    const t = now + 0.008;

    const bell = ctx.createGain();
    bell.gain.value = 0.72;
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.Q.value = 0.7;
    warmth.frequency.setValueAtTime(2400, t);
    warmth.frequency.exponentialRampToValueAtTime(1050, t + 1.35);
    bell.connect(warmth);
    warmth.connect(out);

    // [hz, peak, attack, duration, onset] tuned to D minor (D3/D4/F4/A4/D5 + bronze overtones)
    const partials = [
      [146.83, 0.038, 0.026, 1.85, 0.000],
      [147.24, 0.015, 0.034, 1.65, 0.003],
      [293.66, 0.074, 0.014, 2.45, 0.000],
      [294.19, 0.028, 0.021, 2.15, 0.002],
      [349.23, 0.011, 0.032, 1.40, 0.008],
      [440.00, 0.031, 0.019, 1.95, 0.004],
      [587.33, 0.019, 0.013, 1.55, 0.002],
      [802.40, 0.008, 0.009, 0.86, 0.001],
      [1216.7, 0.004, 0.008, 0.48, 0.002],
    ];

    let remaining = partials.length;
    for (const [hz, peak, attack, duration, delay] of partials) {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      const start = t + delay;
      const end = start + duration;
      osc.type = 'sine';
      osc.frequency.value = hz;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(peak, start + attack);
      envelope.gain.exponentialRampToValueAtTime(peak * 0.42, start + attack + 0.19);
      envelope.gain.exponentialRampToValueAtTime(0.00001, end - 0.015);
      envelope.gain.linearRampToValueAtTime(0, end);
      osc.connect(envelope);
      envelope.connect(bell);
      osc.onended = () => {
        osc.disconnect();
        envelope.disconnect();
        remaining -= 1;
        if (remaining === 0) {
          bell.disconnect();
          warmth.disconnect();
        }
      };
      osc.start(start);
      osc.stop(end + 0.005);
    }

    // Muted low closing drum
    const drum = ctx.createOscillator();
    const drumGain = ctx.createGain();
    const drumStart = t + 0.018;
    const drumEnd = drumStart + 0.32;
    drum.type = 'sine';
    drum.frequency.setValueAtTime(103, drumStart);
    drum.frequency.exponentialRampToValueAtTime(65, drumStart + 0.075);
    drum.frequency.exponentialRampToValueAtTime(53, drumEnd);
    drumGain.gain.setValueAtTime(0, drumStart);
    drumGain.gain.linearRampToValueAtTime(0.115, drumStart + 0.009);
    drumGain.gain.exponentialRampToValueAtTime(0.035, drumStart + 0.095);
    drumGain.gain.exponentialRampToValueAtTime(0.00001, drumEnd - 0.01);
    drumGain.gain.linearRampToValueAtTime(0, drumEnd);
    drum.connect(drumGain);
    drumGain.connect(out);
    drum.onended = () => {
      drum.disconnect();
      drumGain.disconnect();
    };
    drum.start(drumStart);
    drum.stop(drumEnd + 0.005);
  }

  taiko(deep = false) {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(deep ? 98 : 138, now);
    osc.frequency.exponentialRampToValueAtTime(deep ? 34 : 46, now + 0.42);
    gain.gain.setValueAtTime(deep ? 0.38 : 0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  stamp() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.065);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.masterSfx);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  fanfare() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    [587.33, 698.46, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain).connect(this.masterSfx);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }
}

export const sound = new SoundEngine();
