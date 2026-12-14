// 墨刹 | Web Audio transport. The rendered loops have 100 ms of cyclic
// material on either side, so codec delay and padding never enter the loop.

export const TRACKS = {
  title:    { name: '山门听枫', scene: '山门', seconds: 16 * 240 / 72 },
  combat:   { name: '一笔横江', scene: '迎战', seconds: 64 },
  elite:    { name: '血契',     scene: '精英', seconds: 24 * 240 / 132 },
  shop:     { name: '檐下小集', scene: '墨肆', seconds: 16 * 240 / 90 },
  boss:     { name: '千墨开眼', scene: '首领', seconds: 60 },
  gameover: { name: '余墨',     scene: '败北', seconds: 24, ending: true },
  victory:  { name: '朱印破晓', scene: '通关', seconds: 24, ending: true },
};

const GUARD = 0.1;

export class Score {
  constructor(ctx, output) {
    this.ctx = ctx;
    this.output = output;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = -3;
    this.filter.frequency.value = 20000;
    this.filter.connect(output);
    this.cache = new Map();
    this.active = null;
    this.request = 0;
    this.muted = false;
    this.focus = 1;
    this.volume = .52;
  }

  mix(muted, focus = this.focus) {
    this.muted = muted;
    this.focus = focus;
    const now = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(focus < 1 ? 980 : 20000, now, .13);
    this.output.gain.setTargetAtTime(muted ? 0 : this.volume * focus, now, .045);
  }

  async load(key) {
    const url = new URL('../assets/music/' + key + '.mp3', import.meta.url).href;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Music ' + key + ': ' + response.status);
    const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
    if (!TRACKS[key].ending) {
      // Match the two independently encoded copies of the seam. Fade towards
      // the pre-roll, leaving the downbeat and the length of the bar untouched.
      const start = Math.round(GUARD * buffer.sampleRate);
      const end = Math.round((GUARD + TRACKS[key].seconds) * buffer.sampleRate);
      const n = Math.round(.035 * buffer.sampleRate);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const samples = buffer.getChannelData(c);
        for (let i = 1; i < n; i++) {
          const a = (i - 1) / n;
          samples[end - i] = samples[end - i] * a + samples[start - i] * (1 - a);
        }
      }
    }
    return buffer;
  }

  // Hold the current and previous cue, not the whole decoded album on mobile.
  buffer(key) {
    const pending = this.cache.get(key) ?? this.load(key);
    this.cache.delete(key);
    this.cache.set(key, pending);
    if (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value);
    return pending;
  }

  async play(key, entry = 0, restart = false) {
    const id = ++this.request;
    if (!restart && this.active?.key === key) return;
    try {
      const buffer = await this.buffer(key);
      if (id !== this.request) return;
      const track = TRACKS[key];
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = !track.ending;
      if (source.loop) {
        source.loopStart = GUARD;
        source.loopEnd = GUARD + track.seconds;
      }

      const bus = this.ctx.createGain();
      source.connect(bus).connect(this.filter);
      const now = this.ctx.currentTime;
      const old = this.active;
      // End cues cut through quickly, the shop lets the last drum ring out.
      const fade = track.ending ? .32 : key === 'shop' ? 1.15 : .7;
      if (old) {
        old.bus.gain.setTargetAtTime(0, now, fade / 5);
        old.source.stop(now + fade);
      }
      bus.gain.setValueAtTime(0, now);
      bus.gain.setTargetAtTime(1, now, old ? fade / 6 : .016);
      source.onended = () => {
        if (this.active?.source === source) {
          this.active = null;
          this.onChange?.();
        }
        source.disconnect();
        bus.disconnect();
      };
      source.start(now, source.loopStart + entry);
      this.active = { key, source, bus };
      this.onChange?.();
    } catch (err) {
      this.cache.delete(key);
      if (id === this.request) {
        console.warn('[InkArena] Music unavailable:', err);
        this.active?.bus.gain.setTargetAtTime(0, this.ctx.currentTime, .15);
        this.active?.source.stop(this.ctx.currentTime + .8);
        this.active = null;
        this.onChange?.();
      }
    }
  }

  phase(phase, engine) {
    // Keep the transport running behind the pause / last-chance overlay.
    const revival = phase === 'levelup' && engine.desperateModalActive;
    this.mix(this.muted, phase === 'paused' ? .31 : revival ? .48 : 1);
    if (phase === 'paused' || revival) return;
    if (phase !== 'playing') {
      this.play(phase === 'levelup' ? 'shop' : phase);
      return;
    }
    const { wave, waveCfg } = engine;
    // Drop in at an eight-bar phrase boundary, not the same opening every wave.
    // Save the four-bar processional for the final encounter.
    if (waveCfg.isBoss) {
      const bar = wave === 5 ? 4 : wave === 8 ? 12 : 0;
      this.play('boss', TRACKS.boss.seconds * bar / 36);
    } else if (waveCfg.isElite) {
      const section = (wave - 3 - Math.floor(wave / 5)) % 3;
      this.play('elite', TRACKS.elite.seconds * section / 3);
    } else {
      const section = wave === 1 ? 0 : Math.floor(wave / 2) % 4;
      this.play('combat', TRACKS.combat.seconds * section / 4);
    }
  }
}
