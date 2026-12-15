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
const MAX_CACHE = 3;
const OPEN_HZ = 20000;
const FLOOR = 0.0001;

const BATTLE_KEYS = new Set(['combat', 'elite', 'boss']);

const TRANSITIONS = {
  // Battle -> Levelup / Shop: Zen curtain-drop (fade + lowpass sweep -> breath -> soft entrance)
  curtain: {
    out: 0.48,
    breath: 0.30,
    in: 0.85,
    sweep: true,
  },
  // Shop -> Next Wave: crisp wrap-up + brief breath paired with startWave taiko
  nextWave: {
    out: 0.40,
    breath: 0.12,
    in: 0.45,
    sweep: false,
  },
  // Score-book manual clicks & ending cues: immediate responsive crossfade
  quick: {
    out: 0.32,
    breath: 0,
    in: 0.32,
    sweep: false,
  },
  normal: {
    out: 0.70,
    breath: 0,
    in: 0.70,
    sweep: false,
  },
  initial: {
    out: 0,
    breath: 0,
    in: 0.08,
    sweep: false,
  },
};

function transitionFor(oldKey, key, restart) {
  if (restart || TRACKS[key].ending || TRACKS[oldKey]?.ending) {
    return TRANSITIONS.quick;
  }
  if (!oldKey) {
    return TRANSITIONS.initial;
  }
  if (BATTLE_KEYS.has(oldKey) && key === 'shop') {
    return TRANSITIONS.curtain;
  }
  if (oldKey === 'shop' && BATTLE_KEYS.has(key)) {
    return TRANSITIONS.nextWave;
  }
  return TRANSITIONS.normal;
}

export class Score {
  constructor(ctx, output) {
    this.ctx = ctx;
    this.output = output;

    this.muted = false;
    this.focus = 1;
    this.volume = 0.52;

    // Shared tonal veil for pause, revival, and skill-selection (levelup).
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 0.7;
    this.filter.frequency.value = OPEN_HZ;

    // Score-owned gain stage so phase mixing never clobbers user's masterBgm slider.
    this.mixGain = ctx.createGain();
    this.mixGain.gain.value = this.volume;

    this.filter.connect(this.mixGain);
    this.mixGain.connect(output);

    // Only fully decoded AudioBuffers live in cache; concurrent requests share pending.
    this.cache = new Map();
    this.pending = new Map();

    this.active = null;
    this.request = 0;
  }

  mix(muted, focus = this.focus, opening = false) {
    const changed = focus !== this.focus;
    this.muted = muted;
    this.focus = focus;

    // Mute-only toggles are owned by masterBgm in audio.js.
    if (!changed) return;

    const now = this.ctx.currentTime;
    const frequency =
      focus === 0.72 ? 1480 :
      focus < 1 ? 980 :
      OPEN_HZ;

    this.filter.frequency.setTargetAtTime(
      frequency,
      now,
      opening ? 0.22 : 0.13,
    );
    this.mixGain.gain.setTargetAtTime(
      this.volume * focus,
      now,
      opening ? 0.22 : 0.045,
    );
  }

  async load(key) {
    const track = TRACKS[key];
    const url = new URL('../assets/music/' + key + '.mp3', import.meta.url).href;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Music ' + key + ': ' + response.status);
    const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
    if (!track.ending) {
      // Match the two independently encoded copies of the seam. Fade towards
      // the pre-roll, leaving the downbeat and the length of the bar untouched.
      const rate = buffer.sampleRate;
      const start = Math.round(GUARD * rate);
      const end = Math.round((GUARD + track.seconds) * rate);
      const n = Math.round(0.035 * rate);
      if (end > buffer.length || start < n) {
        throw new Error('Music ' + key + ': invalid loop bounds');
      }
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

  remember(key, buffer) {
    this.cache.delete(key);
    this.cache.set(key, buffer);
    while (this.cache.size > MAX_CACHE) {
      this.cache.delete(this.cache.keys().next().value);
    }
    return buffer;
  }

  buffer(key) {
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(this.remember(key, cached));

    const existing = this.pending.get(key);
    if (existing) return existing;

    const task = this.load(key)
      .then((buffer) => {
        if (this.pending.get(key) === task) {
          this.remember(key, buffer);
        }
        return buffer;
      })
      .finally(() => {
        if (this.pending.get(key) === task) {
          this.pending.delete(key);
        }
      });

    this.pending.set(key, task);
    return task;
  }

  evict(key) {
    this.cache.delete(key);
    this.pending.delete(key);
  }

  prewarm(key) {
    return this.buffer(key).catch((err) => {
      console.warn('[InkArena] Music preload failed:', key, err);
      return null;
    });
  }

  createVoice(key) {
    const track = TRACKS[key];
    const source = this.ctx.createBufferSource();
    source.loop = !track.ending;
    if (source.loop) {
      source.loopStart = GUARD;
      source.loopEnd = GUARD + track.seconds;
    }

    const bus = this.ctx.createGain();
    bus.gain.value = 0;

    const tone = this.ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.7;
    tone.frequency.value = OPEN_HZ;

    source.connect(bus);
    bus.connect(tone);
    tone.connect(this.filter);

    const voice = {
      key,
      source,
      bus,
      tone,
      startAt: null,
      attack: 0,
      disposed: false,
      ready: null,
    };

    source.onended = () => {
      const wasActive = this.active === voice;
      if (wasActive) this.active = null;
      this.disposeVoice(voice);
      if (wasActive) this.onChange?.();
    };

    return voice;
  }

  disposeVoice(voice) {
    if (voice.disposed) return;
    voice.disposed = true;
    voice.source.onended = null;
    voice.source.disconnect();
    voice.bus.disconnect();
    voice.tone.disconnect();
  }

  retireVoice(voice, now, transition) {
    if (!voice || voice.disposed) return;
    const { source, bus, tone, startAt, attack } = voice;

    // Decode still pending, or scheduled in the future (during breath) -> cancel silently.
    if (startAt === null || now <= startAt) {
      if (startAt !== null) {
        source.stop(now);
      }
      this.disposeVoice(voice);
      return;
    }

    const gain = bus.gain;
    const held = attack > 0
      ? Math.min(1, Math.max(0, (now - startAt) / attack))
      : 1;

    if (typeof gain.cancelAndHoldAtTime === 'function') {
      gain.cancelAndHoldAtTime(now);
    } else {
      gain.cancelScheduledValues(now);
      if (held < 1) {
        gain.linearRampToValueAtTime(held, now);
      } else {
        gain.setValueAtTime(held, now);
      }
    }

    const end = now + transition.out;
    if (transition.sweep) {
      const frequency = tone.frequency;
      frequency.cancelScheduledValues(now);
      frequency.setValueAtTime(frequency.value, now);
      frequency.exponentialRampToValueAtTime(700, end);
    }

    gain.linearRampToValueAtTime(Math.min(FLOOR, held), end - 0.005);
    gain.linearRampToValueAtTime(0, end);
    source.stop(end + 0.005);
  }

  async startVoice(voice, entry, enterAt, attack, id) {
    const { key, source, bus } = voice;
    try {
      const cached = this.cache.get(key);
      const buffer = cached
        ? this.remember(key, cached)
        : await this.buffer(key);

      if (id !== this.request || this.active !== voice || voice.disposed) {
        return;
      }

      const track = TRACKS[key];
      source.buffer = buffer;

      const when = Math.max(enterAt, this.ctx.currentTime);
      const safeEntry = Number.isFinite(entry) ? Math.max(0, entry) : 0;
      const offset = source.loop
        ? GUARD + (safeEntry % track.seconds)
        : Math.min(safeEntry, Math.max(0, buffer.duration - 0.001));

      voice.attack = attack;
      bus.gain.setValueAtTime(0, when);
      bus.gain.linearRampToValueAtTime(1, when + attack);
      source.start(when, offset);
      voice.startAt = when;
    } catch (err) {
      if (id !== this.request || this.active !== voice) {
        this.disposeVoice(voice);
        return;
      }
      console.warn('[InkArena] Music unavailable:', err);
      this.evict(key);
      this.active = null;
      this.disposeVoice(voice);
      this.onChange?.();
    }
  }

  play(key, entry = 0, restart = false) {
    if (!Object.prototype.hasOwnProperty.call(TRACKS, key)) {
      return Promise.resolve();
    }

    const old = this.active;
    if (!restart && old?.key === key) {
      return old.ready ?? Promise.resolve();
    }

    const id = ++this.request;
    const now = this.ctx.currentTime;
    const transition = transitionFor(old?.key, key, restart);
    const enterAt = transition.breath > 0
      ? now + transition.out + transition.breath
      : now;

    const voice = this.createVoice(key);
    this.active = voice;

    if (old) {
      this.retireVoice(old, now, transition);
    }

    voice.ready = this.startVoice(voice, entry, enterAt, transition.in, id);
    this.onChange?.();
    return voice.ready;
  }

  phase(phase, engine) {
    const revival = phase === 'levelup' && !!engine?.desperateModalActive;
    const choosing = phase === 'levelup' && !revival;
    const opening = phase === 'shop' && this.focus === 0.72;

    const focus =
      phase === 'paused' ? 0.31 :
      revival ? 0.48 :
      choosing ? 0.72 :
      1;

    this.mix(this.muted, focus, opening);

    // Keep the transport running behind pause / last-chance revival.
    if (phase === 'paused' || revival) return;

    if (choosing || phase === 'shop') {
      const fromBattle = BATTLE_KEYS.has(this.active?.key);
      const section = fromBattle
        ? (Math.max(1, engine?.wave || 1) - 1) % 4
        : 0;
      const entry = TRACKS.shop.seconds * section / 4;
      return this.play('shop', entry);
    }

    if (phase !== 'playing') {
      return this.play(phase);
    }

    // Evict title synchronously so mobile memory stays light while combat warms shop.
    this.evict('title');

    const { wave, waveCfg } = engine;
    let key;
    let entry;
    if (waveCfg.isBoss) {
      const bar = wave === 5 ? 4 : wave === 8 ? 12 : 0;
      key = 'boss';
      entry = TRACKS.boss.seconds * bar / 36;
    } else if (waveCfg.isElite) {
      const section = (wave - 3 - Math.floor(wave / 5)) % 3;
      key = 'elite';
      entry = TRACKS.elite.seconds * section / 3;
    } else {
      const section = wave === 1 ? 0 : Math.floor(wave / 2) % 4;
      key = 'combat';
      entry = TRACKS.combat.seconds * section / 4;
    }

    const playback = this.play(key, entry);
    void this.prewarm('shop');
    return playback;
  }
}
