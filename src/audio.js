// ==================== PROCEDURAL EASTERN INK BGM & PUNCHY SFX ====================
// Real-time Web Audio synthesizer: Guzheng plucks + Taiko drums + Dark Sub-Bass + Shakuhachi
// Plus layered sub-bass + transient combat impact SFX for visceral game feel.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxMuted = false;
    this.bgmMuted = false;

    this.lastHitTime = 0;
    this.lastCoinTime = 0;
    this.lastShootTime = 0;
    this.hitCombo = 0;
    this.killCombo = 0;
    this.lastKillTime = 0;

    // BGM sequencer state
    this.bgmMode = 'idle'; // idle | calm | combat | boss
    this.bgmTimer = null;
    this.step = 0;
    this.nextNoteTime = 0;
    this.noiseBuffer = null;
    this.masterSfx = null;
    this.masterBgm = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // Master buses: keep SFX punchy in front, BGM warm underneath so hits always cut through!
      this.masterSfx = this.ctx.createGain();
      this.masterSfx.gain.value = this.sfxMuted ? 0 : 1.0;
      this.masterSfx.connect(this.ctx.destination);

      this.masterBgm = this.ctx.createGain();
      this.masterBgm.gain.value = this.bgmMuted ? 0 : 0.26;
      this.masterBgm.connect(this.ctx.destination);

      // Shared white noise buffer for snare/brush/whoosh/shaku breath
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    if (this.masterSfx && this.ctx) {
      this.masterSfx.gain.setTargetAtTime(this.sfxMuted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    }
    return this.sfxMuted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    if (this.masterBgm && this.ctx) {
      this.masterBgm.gain.setTargetAtTime(this.bgmMuted ? 0 : 0.26, this.ctx.currentTime, 0.08);
    }
    return this.bgmMuted;
  }

  // ==================== DYNAMIC PROCEDURAL BGM ====================
  setBgmMode(mode) {
    this.bgmMode = mode;
    const ctx = this.ensure();
    if (!ctx) return;

    if (!this.bgmTimer) {
      this.step = 0;
      this.nextNoteTime = ctx.currentTime + 0.06;
      this.bgmTimer = setInterval(() => this.scheduler(), 40);
    }
  }

  scheduler() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const bpm = this.bgmMode === 'boss' ? 138 : this.bgmMode === 'combat' ? 124 : 92;
    const secPer16th = 60 / bpm / 4;

    while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
      this.scheduleStep(this.step, this.nextNoteTime, secPer16th);
      this.nextNoteTime += secPer16th;
      this.step = (this.step + 1) % 64;
    }
  }

  scheduleStep(step, t, stepDur) {
    if (this.bgmMuted || this.bgmMode === 'idle') return;
    const barStep = step % 16;
    const bar = Math.floor(step / 16); // 0..3

    // D Minor / Chinese Yu Pentatonic (D, F, G, A, C) + dramatic Bb tension
    // Bass root progression across 4 bars: D2 -> Bb1 -> C2 -> A1
    const bassRoots = [73.42, 58.27, 65.41, 55.0];
    const rootFreq = bassRoots[bar];

    if (this.bgmMode === 'calm') {
      // Serene ink-shop guzheng arpeggio + gentle ambient drone
      const calmMel = [
        293.66, 0, 349.23, 0, 440.0, 0, 523.25, 0,
        440.0, 0, 392.0, 0, 349.23, 0, 293.66, 0,
      ];
      if (barStep === 0) this.playBassPulse(rootFreq, t, stepDur * 10, 0.14);
      const note = calmMel[barStep];
      if (note) {
        const transpose = bar === 1 ? 0.89 : bar === 3 ? 1.0 : 1.0;
        this.playGuzheng(note * transpose, t, 0.16);
      }
      if (barStep === 0 && bar % 2 === 0) {
        this.playTaikoDrum(t, 92, 0.18, 0.35);
      }
      return;
    }

    // COMBAT & BOSS MODE: Driving Taiko + Dark Pulse + Fierce Guzheng Riff
    const isBoss = this.bgmMode === 'boss';

    // 1. Taiko Drum Pattern (punchy martial rhythm)
    if (barStep === 0 || barStep === 6 || barStep === 10 || (isBoss && barStep === 14)) {
      this.playTaikoDrum(t, barStep === 0 ? 112 : 95, barStep === 0 ? 0.42 : 0.28, 0.28);
    }
    // Crisp wooden clapper / rim click (拍板 / bachi)
    if (barStep === 4 || barStep === 12 || (isBoss && (barStep === 2 || barStep === 8))) {
      this.playRimClick(t, barStep === 4 || barStep === 12 ? 0.16 : 0.09);
    }
    // Rapid taiko fill on end of 4th bar
    if (bar === 3 && (barStep === 13 || barStep === 14 || barStep === 15)) {
      this.playTaikoDrum(t, 125 + (barStep - 13) * 18, 0.26, 0.14);
    }

    // 2. Driving Dark Sub-Bass Ostinato (8th notes)
    if (barStep % 2 === 0) {
      const accent = barStep === 0 || barStep === 6 || barStep === 10 ? 0.26 : 0.15;
      this.playBassPulse(rootFreq * (barStep === 14 ? 1.5 : 1), t, stepDur * 1.8, accent);
    }

    // 3. Fierce Guzheng / Shamisen Lead Riff (16th-note pentatonic phrase)
    const riffs = [
      [587.33, 0, 523.25, 440.0, 0, 392.0, 440.0, 0, 587.33, 0, 698.46, 587.33, 523.25, 0, 440.0, 0],
      [466.16, 0, 440.0, 349.23, 0, 392.0, 440.0, 0, 523.25, 0, 587.33, 523.25, 440.0, 0, 349.23, 0],
      [523.25, 0, 587.33, 698.46, 0, 659.25, 587.33, 0, 523.25, 440.0, 392.0, 0, 440.0, 523.25, 587.33, 0],
      [659.25, 0, 587.33, 523.25, 440.0, 0, 523.25, 587.33, 659.25, 0, 880.0, 783.99, 698.46, 587.33, 440.0, 0],
    ];
    const melNote = riffs[bar][barStep];
    if (melNote) {
      this.playGuzheng(melNote, t, isBoss ? 0.24 : 0.19);
    }

    // 4. Haunting Shakuhachi / Flute sustained breath on Boss or bar starts
    if ((isBoss && barStep === 0) || (!isBoss && bar % 2 === 0 && barStep === 0)) {
      const fluteNotes = [587.33, 523.25, 698.46, 659.25];
      this.playShakuhachi(fluteNotes[bar], t, stepDur * (isBoss ? 12 : 8), isBoss ? 0.14 : 0.08);
    }
  }

  playTaikoDrum(t, startFreq, vol, dur) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);
    osc.connect(gain).connect(this.masterBgm);
    osc.start(t);
    osc.stop(t + dur + 0.05);

    // Drum skin slap transient
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.28, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      n.connect(bp).connect(ng).connect(this.masterBgm);
      n.start(t);
      n.stop(t + 0.05);
    }
  }

  playRimClick(t, vol) {
    const ctx = this.ctx;
    if (!this.noiseBuffer) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 4.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    n.connect(bp).connect(g).connect(this.masterBgm);
    n.start(t);
    n.stop(t + 0.04);
  }

  playBassPulse(freq, t, dur, vol) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(380, t);
    filt.frequency.exponentialRampToValueAtTime(110, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filt).connect(g).connect(this.masterBgm);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playGuzheng(freq, t, vol) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc2.type = 'sawtooth';
    // Subtle Eastern string pitch bend right on pluck
    osc.frequency.setValueAtTime(freq * 0.992, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
    osc2.frequency.setValueAtTime(freq * 2, t);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(3400, t);
    filt.frequency.exponentialRampToValueAtTime(620, t + 0.42);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);

    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    osc.connect(filt);
    osc2.connect(g2).connect(filt);
    filt.connect(g).connect(this.masterBgm);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.5);
    osc2.stop(t + 0.5);
  }

  playShakuhachi(freq, t, dur, vol) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.97, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.14);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.masterBgm);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  // ==================== PUNCHY LAYERED COMBAT SFX ====================
  slash() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Sharp steel-brush air slice
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.12);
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
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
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

  courtyardBell() {
    const ctx = this.ensure();
    if (!ctx || this.sfxMuted) return;
    const now = ctx.currentTime;
    for (const [freq, volume, decay] of [[196, 0.24, 1.1], [420, 0.12, 0.76], [694, 0.06, 0.42]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(gain).connect(this.masterSfx);
      osc.start(now);
      osc.stop(now + decay);
    }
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
