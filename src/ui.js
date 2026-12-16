// ==================== STYLIZED HUD, LEVEL-UP & SHOP UI ====================

import {
  CHARACTERS,
  DIFFICULTIES,
  BUILD_GUIDES,
  WEAPONS,
  MUTATIONS,
  SHOP_ITEMS,
  MYTHIC_RELIC,
  TIER_NAMES,
  TIER_ROMAN,
  toChineseNum,
  getWeaponTierCost,
  scaleItemForTier,
} from './data.js';
import { paintShrine, playVow, SHRINE_PHASES, shrineStage } from './shrine.js';
import { sound } from './audio.js';
import { TRACKS } from './score.js';
import { Q_HERO_SVGS, PIXEL_SPRITE_URLS } from './q_sprites.js';

const INTRO_COMPLETE_KEY = 'ink-sanctum-precision-intro-complete';
const PREFS_KEY = 'ink-sanctum-prefs-v1';
const RECORDS_KEY = 'ink-sanctum-records-v1';

function createEmptyRecords() {
  return {
    endings: { mortal: false, keeper: false, unbound: false },
    chars: {
      wanderer: { bestWave: 0, clearedNormal: false, clearedAsura: false },
      mystic: { bestWave: 0, clearedNormal: false, clearedAsura: false },
      zealot: { bestWave: 0, clearedNormal: false, clearedAsura: false },
    },
    bestWave: 0,
    bestEndlessWave: 0,
    bestStreak: 0,
    totalPrecisionDodges: 0,
    totalRuns: 0,
  };
}
const ATTRIBUTE_FORMAT = {
  damagePct: ['伤害加成', 1, '%'],
  attackSpeedPct: ['攻速加成', 1, '%'],
  maxHp: ['生命上限', 1, ''],
  hp: ['当前生命', 1, ''],
  critChance: ['暴击率', 100, '%'],
  critMult: ['暴击伤害', 100, '%'],
  moveSpeed: ['移动速度', 1, ''],
  dodge: ['闪避率', 100, '%'],
  armor: ['护甲', 1, ''],
  shield: ['护盾', 1, ''],
  lifesteal: ['吸血', 100, '%'],
  hpRegen: ['自然回血', 1, '/秒'],
  goldBonusPct: ['魂印加成', 1, '%'],
  pickupRange: ['拾取范围', 1, ''],
  bleedChance: ['流血几率', 100, '%'],
  burnChance: ['焚烧几率', 100, '%'],
  bindChance: ['迟缓几率', 100, '%'],
};

const MR_WEAPON_CAPACITY = 6;
const MR_HP_VIEWBOX_WIDTH = 260;

export class UIController {
  constructor(engine) {
    this.engine = engine;
    this.lastHudStructHash = '';
    this.activeGuideId = null;
    this._lastStreakShown = 0;
    this._forgedWeaponUid = null;
    this._recordedThisRun = false;
    this._mrPreviousWeapons = new Map();
    this._mrWeaponSlots = [];
    this._mrSlotState = Array(MR_WEAPON_CAPACITY).fill(null);
    try {
      this.introComplete = localStorage.getItem(INTRO_COMPLETE_KEY) === '1';
    } catch {
      this.introComplete = false;
    }
    this.records = this.loadRecords();
    this.loadPrefs();
    this.bindElements();
    this.syncAudioControls();
    this.renderCharacterSelect();
    this.renderDifficultySelect();
    this.renderTitleRecords();
    this.bindEvents();
    this.bindScore();
  }

  loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.selectedCharId && CHARACTERS.some((c) => c.id === p.selectedCharId)) {
        this.engine.selectedCharId = p.selectedCharId;
      }
      if (p.difficulty && DIFFICULTIES[p.difficulty]) {
        this.engine.difficulty = p.difficulty;
      }
      if (typeof p.manualAim === 'boolean') {
        this.engine.manualAim = p.manualAim;
      }
    } catch {
      // Ignore storage errors
    }
  }

  savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        selectedCharId: this.engine.selectedCharId,
        difficulty: this.engine.difficulty,
        manualAim: this.engine.manualAim,
      }));
    } catch {
      // Ignore storage errors
    }
  }

  loadRecords() {
    const base = createEmptyRecords();
    try {
      const raw = localStorage.getItem(RECORDS_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed.endings) Object.assign(base.endings, parsed.endings);
      if (parsed.chars) {
        for (const id of Object.keys(base.chars)) {
          if (parsed.chars[id]) Object.assign(base.chars[id], parsed.chars[id]);
        }
      }
      base.bestWave = Number(parsed.bestWave) || 0;
      base.bestEndlessWave = Number(parsed.bestEndlessWave) || 0;
      base.bestStreak = Number(parsed.bestStreak) || 0;
      base.totalPrecisionDodges = Number(parsed.totalPrecisionDodges) || 0;
      base.totalRuns = Number(parsed.totalRuns) || 0;
    } catch {
      // Ignore storage errors
    }
    return base;
  }

  saveRecords() {
    try {
      localStorage.setItem(RECORDS_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage errors
    }
  }

  recordRunResult(isVictory) {
    const e = this.engine;
    const isTest = typeof window !== 'undefined' && window.location?.search?.includes('test=1');
    if (this._recordedThisRun || e.isDemoMode || e.godMode || isTest) {
      return { anyNew: false };
    }
    this._recordedThisRun = true;
    const r = this.records;
    const charId = e.charDef?.id || e.selectedCharId || 'wanderer';
    if (!r.chars[charId]) {
      r.chars[charId] = { bestWave: 0, clearedNormal: false, clearedAsura: false };
    }
    const cRec = r.chars[charId];
    let isNewBestWave = false;
    let isNewEnding = false;
    let isNewStreak = false;

    r.totalRuns += 1;
    if (e.wave > r.bestWave) {
      r.bestWave = e.wave;
      isNewBestWave = true;
    }
    if (e.wave > cRec.bestWave) cRec.bestWave = e.wave;
    if (e.endless && e.wave > r.bestEndlessWave) {
      r.bestEndlessWave = e.wave;
      isNewBestWave = true;
    }
    if ((e.bestKillStreak || 0) > r.bestStreak) {
      r.bestStreak = e.bestKillStreak || 0;
      isNewStreak = r.bestStreak >= 6;
    }
    r.totalPrecisionDodges += e.precisionDodgeCount || 0;

    if (isVictory) {
      if (e.difficulty === 'asura') cRec.clearedAsura = true;
      else cRec.clearedNormal = true;
      if (e.shrineEnding && r.endings[e.shrineEnding] === false) {
        r.endings[e.shrineEnding] = true;
        isNewEnding = true;
      }
    }
    this.saveRecords();
    return { isNewBestWave, isNewEnding, isNewStreak, anyNew: isNewBestWave || isNewEnding || isNewStreak };
  }

  syncAudioControls() {
    if (this.el.btnAimMode) {
      this.el.btnAimMode.textContent = this.engine.manualAim ? '鼠标瞄准' : '自动索敌';
    }
    const bgmPct = Math.round((sound.bgmMuted ? 0 : sound.bgmVolume) * 100);
    const sfxPct = Math.round((sound.sfxMuted ? 0 : sound.sfxVolume) * 100);
    if (this.el.sliderBgm) {
      this.el.sliderBgm.value = String(bgmPct);
      this.paintPauseSlider(this.el.sliderBgm);
    }
    if (this.el.valBgm) this.el.valBgm.textContent = `${bgmPct}%`;
    if (this.el.sliderSfx) {
      this.el.sliderSfx.value = String(sfxPct);
      this.paintPauseSlider(this.el.sliderSfx);
    }
    if (this.el.valSfx) this.el.valSfx.textContent = `${sfxPct}%`;
  }

  paintPauseSlider(slider) {
    if (!slider) return;
    const min = Number(slider.min);
    const max = Number(slider.max);
    const val = Number(slider.value);
    const pct = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) * 100 : 0;
    slider.style.setProperty('--mr-range-pct', `${pct}%`);
  }

  bindElements() {
    this.el = {
      hud: document.getElementById('hud'),
      loadingScreen: document.getElementById('loading-screen'),
      loadingSeal: document.getElementById('loading-seal'),
      loadingLabel: document.getElementById('loading-label'),
      mingSeal: document.getElementById('ming-seal'),
      hpFill: document.getElementById('hp-fill-rect'),
      hpTrail: document.getElementById('hp-trail-rect'),
      shieldFill: document.getElementById('shield-fill-rect'),
      hpText: document.getElementById('hp-text'),
      shieldText: document.getElementById('shield-text'),
      lvlText: document.getElementById('lvl-text'),
      xpFill: document.getElementById('xp-fill'),
      dashInd: document.getElementById('dash-indicator'),
      dashSkillGlyph: document.getElementById('dash-skill-glyph'),
      dashCdFill: document.getElementById('dash-cd-fill'),
      dashCdText: document.getElementById('dash-cd-text'),
      hudSkillHint: document.getElementById('hud-skill-hint'),
      titleControlsNote: document.getElementById('title-controls-note'),
      touchDashBtn: document.getElementById('btn-touch-dash'),
      touchDashRing: document.getElementById('touch-dash-ring'),
      touchDashLabel: document.getElementById('touch-dash-label'),
      hudMutations: document.getElementById('hud-mutations'),
      ensoRing: document.getElementById('enso-ring'),
      waveLabel: document.getElementById('wave-label'),
      waveTime: document.getElementById('wave-time'),
      bossBanner: document.getElementById('boss-banner'),
      bossName: document.getElementById('boss-name'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      bellActiveBadge: document.getElementById('bell-active-badge'),
      surgeBanner: document.getElementById('surge-banner'),
      streakIndicator: document.getElementById('streak-indicator'),
      streakCount: document.getElementById('streak-count'),
      lowHpVignette: document.getElementById('low-hp-vignette'),
      goldText: document.getElementById('gold-text'),
      hudSynergies: document.getElementById('hud-synergies'),
      hudWeapons: document.getElementById('hud-weapons'),
      hudWeaponCount: document.getElementById('hud-weapon-count'),
      mrWave: document.querySelector('#hud .mr-wave'),
      mrDashArc: document.querySelector('#dash-indicator .mr-dash-arc'),

      btnAimMode: document.getElementById('btn-aim-mode'),
      btnSettings: document.getElementById('btn-settings'),
      btnPause: document.getElementById('btn-pause'),

      screenTitle: document.getElementById('screen-title'),
      charGrid: document.getElementById('char-grid'),
      diffGrid: document.getElementById('diff-grid'),
      titleRecords: document.getElementById('title-records'),
      btnStartGame: document.getElementById('btn-start-game'),
      btnOpenGuidesTitle: document.getElementById('btn-open-guides-title'),
      titleActiveGuide: document.getElementById('title-active-guide'),

      screenGuides: document.getElementById('screen-guides'),
      guidesGrid: document.getElementById('guides-grid'),
      btnCloseGuides: document.getElementById('btn-close-guides'),
      btnClearGuide: document.getElementById('btn-clear-guide'),
      btnOpenGuidesShop: document.getElementById('btn-open-guides-shop'),

      screenLevelup: document.getElementById('screen-levelup'),
      levelupPanel: document.getElementById('levelup-panel'),
      levelupSeal: document.getElementById('levelup-seal'),
      levelupTitle: document.getElementById('levelup-title'),
      levelupDespBadge: document.getElementById('levelup-desp-badge'),
      levelupSub: document.getElementById('levelup-sub'),
      levelupCards: document.getElementById('levelup-cards'),

      screenShop: document.getElementById('screen-shop'),
      shopWaveTitle: document.getElementById('shop-wave-title'),
      shopGold: document.getElementById('shop-gold'),
      btnReroll: document.getElementById('btn-reroll'),
      rerollCost: document.getElementById('reroll-cost'),
      btnNextWave: document.getElementById('btn-next-wave'),
      nextWaveNum: document.getElementById('next-wave-num'),
      shopCards: document.getElementById('shop-cards'),
      shelfDiscountBadge: document.getElementById('shelf-discount-badge'),
      bellChallengeBox: document.getElementById('bell-challenge-box'),
      bellChallengeDesc: document.getElementById('bell-challenge-desc'),
      btnBellChallenge: document.getElementById('btn-bell-challenge'),
      shrine: document.querySelector('.shrine'),
      shrinePhase: document.getElementById('shrine-phase'),
      shrineHint: document.getElementById('shrine-hint'),
      altarHpNote: document.getElementById('altar-hp-note'),
      altarCards: document.getElementById('altar-cards'),
      weaponCount: document.getElementById('weapon-count'),
      shopWeapons: document.getElementById('shop-weapons'),
      shopSynergies: document.getElementById('shop-synergies'),
      shopMutations: document.getElementById('shop-mutations'),
      shopStats: document.getElementById('shop-stats'),

      screenPause: document.getElementById('screen-pause'),
      sliderBgm: document.getElementById('slider-bgm'),
      valBgm: document.getElementById('val-bgm'),
      sliderSfx: document.getElementById('slider-sfx'),
      valSfx: document.getElementById('val-sfx'),
      sliderFov: document.getElementById('slider-fov'),
      pauseBuildSummary: document.getElementById('pause-build-summary'),
      btnResume: document.getElementById('btn-resume'),
      btnRestartPause: document.getElementById('btn-restart-pause'),

      screenEnd: document.getElementById('screen-end'),
      endSeal: document.getElementById('end-seal'),
      endNewRecord: document.getElementById('end-new-record'),
      endTitle: document.getElementById('end-title'),
      endSub: document.getElementById('end-sub'),
      endSummary: document.getElementById('end-summary'),
      btnEndless: document.getElementById('btn-endless'),
      btnPlayAgain: document.getElementById('btn-play-again'),
    };
  }

  bindScore() {
    const book = document.getElementById('score-book');
    const list = document.getElementById('score-list');
    const mute = document.getElementById('score-mute');
    const sync = () => {
      const key = sound.bgmMuted ? null : sound.score?.active?.key;
      for (const row of list.children) {
        row.setAttribute('aria-pressed', String(row.dataset.track === key));
      }
      mute.textContent = sound.bgmMuted ? '开启配乐' : '关闭配乐';
      this.syncAudioControls();
    };
    const toggle = () => {
      sound.toggleBgm();
      sync();
    };
    mute.addEventListener('click', toggle);
    for (const [key, track] of Object.entries(TRACKS)) {
      const row = document.createElement('button');
      row.dataset.track = key;
      const seconds = Math.round(track.seconds);
      const duration = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      row.innerHTML = '<span>' + track.scene + '</span><strong>' + track.name + '</strong><span>' + duration + '</span>';
      row.addEventListener('click', () => {
        if (sound.bgmMuted) toggle();
        sound.score?.play(key, 0, true);
      });
      list.appendChild(row);
    }
    document.getElementById('btn-score').addEventListener('click', () => {
      sound.ensure();
      if (sound.score) sound.score.onChange = sync;
      sync();
      book.showModal();
    });
    book.addEventListener('close', () => {
      if (sound.score) sound.score.onChange = null;
      if (this.engine.state === 'title') sound.score?.play('title');
    });
    // Wait for a gesture; a direct start skips the title cue entirely.
    this.el.screenTitle.addEventListener('click', () => {
      if (this.engine.state !== 'title' || this.el.btnStartGame.disabled) return;
      sound.ensure();
      sound.score?.play('title');
    }, { once: true });
  }

  bindEvents() {
    this.el.btnStartGame.addEventListener('click', () => this.startFromTitle());

    this.el.btnAimMode.addEventListener('click', () => {
      this.engine.manualAim = !this.engine.manualAim;
      this.el.btnAimMode.textContent = this.engine.manualAim ? '鼠标瞄准' : '自动索敌';
      this.savePrefs();
      sound.stamp();
    });

    this.el.sliderBgm?.addEventListener('input', (ev) => {
      const pct = Number(ev.target.value) || 0;
      sound.ensure();
      sound.setBgmVolume(pct / 100);
      if (pct === 0 && !sound.bgmMuted) sound.toggleBgm();
      this.syncAudioControls();
    });

    this.el.sliderSfx?.addEventListener('input', (ev) => {
      const pct = Number(ev.target.value) || 0;
      sound.ensure();
      sound.setSfxVolume(pct / 100);
      if (pct === 0 && !sound.sfxMuted) sound.toggleSfx();
      this.syncAudioControls();
    });
    this.el.sliderSfx?.addEventListener('change', () => {
      if (!sound.sfxMuted && sound.sfxVolume > 0) sound.stamp();
    });

    this.el.btnPause.addEventListener('click', () => this.togglePause());
    this.el.btnSettings?.addEventListener('click', () => this.togglePause());
    this.el.sliderFov?.addEventListener('input', () => this.paintPauseSlider(this.el.sliderFov));
    this.el.hudWeapons?.addEventListener('animationend', (ev) => {
      if (ev.animationName !== 'talismanStamp') return;
      ev.target.closest('.hud-weapon-slot')?.classList.remove('just-stamped');
    });
    this.createTalismanSlots();
    this.el.btnResume.addEventListener('click', () => this.togglePause());
    this.el.btnRestartPause.addEventListener('click', () => {
      sound.stamp();
      this.showPhase('title');
    });

    this.el.btnReroll.addEventListener('click', () => {
      if (this.engine.rerollShop()) {
        this.renderShop();
      }
    });

    this.el.btnNextWave.addEventListener('click', () => {
      this.engine.startWave(this.engine.wave + 1);
    });

    this.el.btnBellChallenge?.addEventListener('click', () => {
      this.engine.toggleBellChallenge();
      this.renderShop();
    });

    this.el.btnEndless.addEventListener('click', () => {
      this.engine.endless = true;
      this.engine.rerollCount = 0;
      this.engine.rollShop(true);
      this.engine.rollBloodAltar();
      this.engine.state = 'shop';
      this.showPhase('shop');
    });

    this.el.btnPlayAgain.addEventListener('click', () => {
      sound.stamp();
      this.showPhase('title');
    });

    this.el.btnOpenGuidesTitle?.addEventListener('click', () => this.openGuides());
    this.el.btnOpenGuidesShop?.addEventListener('click', () => this.openGuides());
    this.el.btnCloseGuides?.addEventListener('click', () => this.closeGuides());
    this.el.btnClearGuide?.addEventListener('click', () => {
      this.activeGuideId = null;
      sound.stamp();
      this.syncGuideIndicators();
      this.renderGuides();
      if (this.engine.state === 'shop') this.renderShop();
    });
  }

  getActiveGuide() {
    return BUILD_GUIDES.find((g) => g.id === this.activeGuideId) || null;
  }

  openGuides() {
    sound.stamp();
    this.renderGuides();
    this.el.screenGuides.classList.remove('hidden');
  }

  closeGuides() {
    sound.stamp();
    this.el.screenGuides.classList.add('hidden');
  }

  syncGuideIndicators() {
    const g = this.getActiveGuide();
    if (this.el.titleActiveGuide) {
      if (g) {
        this.el.titleActiveGuide.textContent = `当前追踪配器：${g.name}（商店与佛龛出现对应器物时会标星提示）`;
        this.el.titleActiveGuide.classList.remove('hidden');
      } else {
        this.el.titleActiveGuide.classList.add('hidden');
      }
    }
    if (this.el.btnOpenGuidesShop) {
      this.el.btnOpenGuidesShop.textContent = g ? `参考 · ${g.name}` : '配器参考';
      this.el.btnOpenGuidesShop.classList.toggle('tracking', Boolean(g));
    }
  }

  renderGuides() {
    const e = this.engine;
    const inRun = e.state !== 'title';
    const ownedWeapons = new Set((e.weapons || []).map((w) => w.id));
    const ownedMuts = e.mutations || new Set();
    const ownedItems = new Set(e.ownedItems || []);

    this.el.guidesGrid.innerHTML = '';
    for (const g of BUILD_GUIDES) {
      const isTracked = this.activeGuideId === g.id;
      const card = document.createElement('div');
      card.className = `guide-card ${isTracked ? 'tracked' : ''}`;

      const weaponChips = g.weaponIds.map((id) => {
        const has = inRun && ownedWeapons.has(id);
        return `<span class="guide-chip ${has ? 'owned' : ''}">${has ? '✓ ' : ''}${WEAPONS[id].name}</span>`;
      }).join('');

      const mutChips = g.mutationIds.map((id) => {
        const has = inRun && ownedMuts.has(id);
        return `<span class="guide-chip ${has ? 'owned' : ''}">${has ? '✓ ' : ''}${MUTATIONS[id].name}</span>`;
      }).join('');

      const itemChips = g.itemIds.map((id) => {
        const it = SHOP_ITEMS.find((x) => x.id === id);
        if (!it) return '';
        const has = inRun && ownedItems.has(id);
        return `<span class="guide-chip ${has ? 'owned' : ''}">${has ? '✓ ' : ''}${it.name}</span>`;
      }).join('');

      card.innerHTML = `
        <div class="guide-card-top">
          <div class="guide-title-left">
            <div class="guide-seal">${g.seal}</div>
            <div>
              <div class="guide-name">${g.name}</div>
              <div class="guide-badge">${g.badge}</div>
            </div>
          </div>
          <span class="guide-chip">推荐人物：${g.charName}</span>
        </div>
        <div class="guide-row"><span class="guide-row-label">核心兵器：</span>${weaponChips}</div>
        <div class="guide-row"><span class="guide-row-label">目标羁绊：</span><span class="trait-gold" style="font-weight:800;">${g.synergyNote}</span></div>
        <div class="guide-row"><span class="guide-row-label">核心禁术：</span>${mutChips}</div>
        <div class="guide-row"><span class="guide-row-label">推荐器物：</span>${itemChips}</div>
        <div class="guide-tip">${g.tip}</div>
        <div class="guide-actions">
          <button class="ink-btn btn-track-guide">${isTracked ? '✓ 已追踪' : (inRun ? '在商店中标星追踪' : '追踪并选用推荐人物')}</button>
        </div>
      `;

      card.querySelector('.btn-track-guide').addEventListener('click', () => {
        this.activeGuideId = g.id;
        sound.fanfare();
        if (!inRun) {
          this.engine.selectedCharId = g.charId;
          this.renderCharacterSelect();
        }
        this.syncGuideIndicators();
        this.renderGuides();
        if (this.engine.state === 'shop') this.renderShop();
        this.closeGuides();
      });

      this.el.guidesGrid.appendChild(card);
    }
  }

  togglePause() {
    if (this.engine.state === 'playing') {
      this.engine.state = 'paused';
      sound.stamp();
      this.showPhase('paused');
    } else if (this.engine.state === 'paused') {
      this.engine.state = 'playing';
      sound.stamp();
      this.showPhase('playing');
    }
  }

  flashMingSeal() {
    this.el.mingSeal.classList.add('hit');
    clearTimeout(this._sealTimer);
    this._sealTimer = setTimeout(() => this.el.mingSeal.classList.remove('hit'), 160);
  }

  showBanner(text) {
    if (!this.el.surgeBanner) return;
    this.el.surgeBanner.textContent = text;
    this.el.surgeBanner.classList.remove('hidden');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.el.surgeBanner.classList.add('hidden'), 2600);
  }

  renderDifficultySelect() {
    if (!this.el.diffGrid) return;
    this.el.diffGrid.innerHTML = '';
    for (const d of Object.values(DIFFICULTIES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-pill ${this.engine.difficulty === d.id ? 'selected' : ''}`;
      btn.innerHTML = `
        <div class="diff-pill-name">${d.name}</div>
        <div class="diff-pill-desc">${d.desc}</div>
      `;
      btn.addEventListener('click', () => {
        this.engine.difficulty = d.id;
        this.savePrefs();
        sound.stamp();
        this.renderDifficultySelect();
      });
      this.el.diffGrid.appendChild(btn);
    }
  }

  finishLoading() {
    this.el.loadingScreen.classList.add('is-ready');
    this.el.loadingScreen.setAttribute('aria-hidden', 'true');
  }

  async startFromTitle() {
    const { btnStartGame, loadingScreen, loadingSeal, loadingLabel } = this.el;
    if (btnStartGame.disabled) return;
    btnStartGame.disabled = true;
    const char = CHARACTERS.find((entry) => entry.id === this.engine.selectedCharId) || CHARACTERS[0];
    sound.stamp();
    loadingSeal.textContent = char.emblem;
    loadingLabel.textContent = `${char.name} · 正在入刹`;
    loadingScreen.classList.remove('is-ready');
    loadingScreen.removeAttribute('aria-hidden');
    try {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduceMotion && loadingSeal.animate) {
        const stamp = loadingSeal.animate([
          { transform: 'translateY(-14px) rotate(-9deg) scale(1.25)', opacity: 0 },
          { transform: 'translateY(1px) rotate(-3deg) scale(1)', opacity: 1, offset: 0.66 },
          { transform: 'translateY(0) rotate(-4deg) scale(1)', opacity: 1 },
        ], { duration: 410, easing: 'cubic-bezier(.18,.72,.31,1)' });
        await stamp.finished.catch(() => {});
      }
      this.engine.startNewRun(char.id, { intro: !this.introComplete });
    } finally {
      this.finishLoading();
      btnStartGame.disabled = false;
    }
  }

  renderTitleRecords() {
    if (!this.el.titleRecords) return;
    const r = this.records;
    const hasAny = r.totalRuns > 0 || r.endings.mortal || r.endings.keeper || r.endings.unbound;
    if (!hasAny) {
      this.el.titleRecords.classList.add('hidden');
      return;
    }
    const sealMeta = [
      ['mortal', '凡', '凡躯出刹（未求佛通关）'],
      ['keeper', '守', '山门留守（借佛力通关）'],
      ['unbound', '破', '画卷初开（破古佛通关）'],
    ];
    const sealsHtml = sealMeta.map(([k, ch, tip]) => (
      `<span class="record-seal ${r.endings[k] ? 'unlocked' : ''}" title="${tip}${r.endings[k] ? ' · 已刻' : ' · 未启'}">${ch}</span>`
    )).join('');
    const statsParts = [
      `最高第 ${r.bestWave} 波`,
      r.bestEndlessWave > 10 ? `无尽第 ${r.bestEndlessWave} 波` : null,
      r.bestStreak >= 6 ? `连斩 ${r.bestStreak}` : null,
      r.totalPrecisionDodges > 0 ? `精准闪避 ${r.totalPrecisionDodges}` : null,
    ].filter(Boolean).join(' · ');

    this.el.titleRecords.innerHTML = `
      <span class="records-title">行卷录</span>
      <span class="records-seals">${sealsHtml}</span>
      <span class="records-stats">${statsParts}</span>
    `;
    this.el.titleRecords.classList.remove('hidden');
  }

  renderCharacterSelect() {
    this.el.charGrid.innerHTML = '';
    for (const c of CHARACTERS) {
      const card = document.createElement('button');
      const selected = this.engine.selectedCharId === c.id;
      const cRec = this.records?.chars?.[c.id];
      const badgeText = cRec?.clearedAsura
        ? '险局已破'
        : cRec?.clearedNormal
          ? '常局已破'
          : (cRec?.bestWave > 0 ? `第${cRec.bestWave}波` : '');
      card.type = 'button';
      card.className = `char-card ${selected ? 'selected' : ''}`;
      card.dataset.character = c.id;
      card.title = c.desc;
      card.setAttribute('aria-pressed', String(selected));
      const pixelUrl = PIXEL_SPRITE_URLS[`hero_${c.id}`];
      const avatarHtml = pixelUrl
        ? `<img src="${pixelUrl}" alt="${c.name}" style="width:100%;height:100%;object-fit:contain;image-rendering:pixelated;" />`
        : (Q_HERO_SVGS[c.id] || c.emblem);
      card.innerHTML = `
        ${badgeText ? `<span class="char-clear-tag ${cRec?.clearedAsura ? 'asura' : cRec?.clearedNormal ? 'cleared' : ''}">${badgeText}</span>` : ''}
        <span class="char-top">
          <span class="char-avatar">${avatarHtml}</span>
          <span>
            <strong class="char-name">${c.name}</strong>
            <span class="char-role">${c.role}</span>
            <span class="char-basics">生命 ${c.stats.maxHp}${c.stats.shield ? ` · 护盾 ${c.stats.shield}` : ''}</span>
          </span>
        </span>
        <span class="char-ability">
          <span class="char-desc">${c.desc}</span>
        </span>
      `;
      card.addEventListener('click', () => {
        if (selected) return;
        this.engine.selectedCharId = c.id;
        this.savePrefs();
        sound.stamp();
        this.renderCharacterSelect();
        this.el.charGrid.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      this.el.charGrid.appendChild(card);
    }
    const selChar = CHARACTERS.find((c) => c.id === this.engine.selectedCharId) || CHARACTERS[0];
    if (this.el.titleControlsNote && selChar?.activeSkill) {
      const sk = selChar.activeSkill;
      this.el.titleControlsNote.innerHTML = `<code>WASD</code> 走位 · <code>空格</code> ${sk.name}（${sk.glyph}） · 按住左键集火`;
    }
  }

  showPhase(phase) {
    sound.score?.phase(phase, this.engine);
    this.el.screenTitle.classList.add('hidden');
    this.el.screenLevelup.classList.add('hidden');
    this.el.screenShop.classList.add('hidden');
    this.el.screenPause.classList.add('hidden');
    this.el.screenEnd.classList.add('hidden');

    if (phase !== 'playing' && this.el.lowHpVignette) {
      this.el.lowHpVignette.classList.remove('is-low-hp');
      this.el.lowHpVignette.style.setProperty('--low-hp-tension', '0');
    }

    if (phase === 'title') {
      this.engine.state = 'title';
      this._recordedThisRun = false;
      this.resetHudLoadoutTracking();
      this.el.hud.classList.add('hidden');
      this.el.screenTitle.classList.remove('hidden');
      this.renderCharacterSelect();
      this.renderTitleRecords();
    } else if (phase === 'playing') {
      if (this.engine.wave === 1) this._recordedThisRun = false;
      this.el.hud.classList.remove('hidden');
      if (!this.introComplete && this.engine.intro && this.engine.wave === 2) {
        this.introComplete = true;
        try {
          localStorage.setItem(INTRO_COMPLETE_KEY, '1');
        } catch {
          // Keep the completion for this tab when storage is unavailable.
        }
      }
      this.updateHud(true);
    } else if (phase === 'levelup') {
      this.el.hud.classList.remove('hidden');
      this.el.screenLevelup.classList.remove('hidden');
      this.renderLevelUp();
    } else if (phase === 'shop') {
      this.el.hud.classList.remove('hidden');
      this.el.screenShop.classList.remove('hidden');
      this.el.screenShop.querySelector('.shop-panel').scrollTop = 0;
      this.renderShop();
    } else if (phase === 'paused') {
      this.el.screenPause.classList.remove('hidden');
      this.renderPauseSummary();
    } else if (phase === 'gameover' || phase === 'victory') {
      this.el.screenEnd.classList.remove('hidden');
      this.renderEndScreen(phase === 'victory');
    }
  }

  // ==================== STYLIZED HUD UPDATE ====================
  updateHud(forceStruct = false) {
    const e = this.engine;
    const p = e.player;
    if (!p) return;
    if (!forceStruct) {
      const now = performance.now();
      if (now - (this._lastHudTickMs || 0) < 66) return;
      this._lastHudTickMs = now;
    }

    // 1. Stylized Vermilion Dry-Brush HP Bar + Gold Shield Extension
    const totalCap = Math.max(p.maxHp, p.hp + p.shield);
    const barMaxW = MR_HP_VIEWBOX_WIDTH;
    const hpW = Math.max(0, Math.min(barMaxW, (p.hp / totalCap) * barMaxW));
    const trailW = Math.max(hpW, Math.min(barMaxW, (p.hpTrail / totalCap) * barMaxW));
    const shieldW = Math.max(0, Math.min(barMaxW - hpW, (p.shield / totalCap) * barMaxW));

    this.el.hpFill.setAttribute('width', hpW.toFixed(1));
    this.el.hpTrail.setAttribute('width', trailW.toFixed(1));
    this.el.shieldFill.setAttribute('x', hpW.toFixed(1));
    this.el.shieldFill.setAttribute('width', shieldW.toFixed(1));

    this.el.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    if (p.shield > 0) {
      this.el.shieldText.textContent = `+${Math.ceil(p.shield)} 鎏盾`;
      this.el.shieldText.classList.remove('hidden');
    } else {
      this.el.shieldText.textContent = '';
      this.el.shieldText.classList.add('hidden');
    }

    this.el.mingSeal.classList.toggle('low-hp', p.hp / p.maxHp < 0.3);

    // Feature 6: Low-HP Pulsing Sumi-Ink & Crimson Blood Vignette
    if (this.el.lowHpVignette) {
      const hpRatio = p.maxHp > 0 ? p.hp / p.maxHp : 1;
      const isLow = e.state === 'playing' && p.hp > 0 && hpRatio < 0.30;
      const tension = isLow ? Math.max(0.28, Math.min(1, (0.30 - hpRatio) / 0.30)) : 0;
      this.el.lowHpVignette.classList.toggle('is-low-hp', isLow);
      this.el.lowHpVignette.style.setProperty('--low-hp-tension', tension.toFixed(3));
    }

    // 2. XP & Feather Dash Cooldown Progress (Desktop HUD + Mobile Radial Seal)
    this.el.lvlText.textContent = `境·${toChineseNum(e.level)}`;
    this.el.xpFill.style.width = `${Math.min(100, (e.xp / e.xpNext) * 100).toFixed(1)}%`;

    const skill = e.charDef?.activeSkill || { id: 'dash', name: '瞬步残影', glyph: '闪' };
    const activeBuffLeft = skill.id === 'blood_fury'
      ? (p.bloodFuryTimer || 0)
      : skill.id === 'dash'
        ? (p.dashBuffTimer || 0)
        : (p.wardPulseTimer || 0);
    const dashReadyRatio = p.dashMaxCd > 0 ? Math.max(0, Math.min(1, 1 - p.dashCd / p.dashMaxCd)) : 1;
    const isCooling = p.dashCd > 0.02;
    this.el.dashInd.classList.toggle('cooling', isCooling);
    this.el.dashInd.classList.toggle('is-ready', !isCooling);
    this.el.dashInd.classList.toggle('is-buff-active', activeBuffLeft > 0.05);
    this.el.dashInd.classList.toggle('skill-ward', skill.id === 'ward');
    this.el.dashInd.classList.toggle('skill-fury', skill.id === 'blood_fury');
    this.el.dashInd.title = `空格 ${skill.name}（${skill.glyph}）`;
    if (this.el.dashSkillGlyph) this.el.dashSkillGlyph.textContent = skill.glyph;
    if (this.el.hudSkillHint) this.el.hudSkillHint.textContent = `SPACE ${skill.name}（${skill.glyph}）`;
    if (this.el.mrDashArc) {
      this.el.mrDashArc.setAttribute('stroke-dashoffset', (100 * (1 - dashReadyRatio)).toFixed(1));
    }
    if (this.el.dashCdFill) {
      this.el.dashCdFill.style.width = `${(dashReadyRatio * 100).toFixed(1)}%`;
    }
    if (this.el.dashCdText) {
      this.el.dashCdText.textContent = isCooling ? `${p.dashCd.toFixed(1)}s` : '';
    }
    if (this.el.touchDashBtn && this.el.touchDashRing && this.el.touchDashLabel) {
      this.el.touchDashBtn.classList.toggle('cooling', isCooling);
      this.el.touchDashBtn.classList.toggle('is-buff-active', activeBuffLeft > 0.05);
      this.el.touchDashBtn.classList.toggle('skill-ward', skill.id === 'ward');
      this.el.touchDashBtn.classList.toggle('skill-fury', skill.id === 'blood_fury');
      this.el.touchDashBtn.setAttribute('aria-label', `${skill.name}（${skill.glyph}）`);
      const circumDash = 245.0;
      this.el.touchDashRing.setAttribute('stroke-dashoffset', (circumDash * (1 - dashReadyRatio)).toFixed(1));
      this.el.touchDashLabel.textContent = activeBuffLeft > 0.1 && skill.id === 'blood_fury'
        ? `${activeBuffLeft.toFixed(1)}`
        : (isCooling ? `${p.dashCd.toFixed(1)}` : skill.glyph);
    }

    // 3. Floating Ancient-Gold Enso Brush Ring Wave Timer (pathLength = 100)
    const ratio = e.waveDuration > 0 ? Math.max(0, Math.min(1, e.waveTimeLeft / e.waveDuration)) : 0;
    const isUrgent = e.waveTimeLeft <= 5 && e.waveTimeLeft > 0;
    this.el.ensoRing.setAttribute('stroke-dashoffset', (100 * (1 - ratio)).toFixed(1));
    this.el.ensoRing.classList.toggle('urgent', isUrgent);
    this.el.mrWave?.classList.toggle('is-urgent', isUrgent);
    this.el.waveLabel.textContent = `第 ${toChineseNum(e.wave)} 波`;
    this.el.waveTime.textContent = e.shrineTrial === 'active' && e.waveTimeLeft <= 0
      ? '决' : `${Math.ceil(e.waveTimeLeft)}`;

    // 4. Active Bell Challenge Badge + Boss Banner + Kill Streak Indicator
    if (this.el.bellActiveBadge) {
      this.el.bellActiveBadge.classList.toggle('hidden', !e.bellChallengeActive);
    }
    if (this.el.streakIndicator && this.el.streakCount) {
      const showStreak = e.state === 'playing' && (e.killStreak || 0) >= 6;
      this.el.streakIndicator.classList.toggle('hidden', !showStreak);
      if (showStreak) {
        if (this._lastStreakShown !== e.killStreak) {
          this._lastStreakShown = e.killStreak;
          this.el.streakCount.textContent = String(e.killStreak);
          this.el.streakIndicator.classList.remove('streak-pop');
          requestAnimationFrame(() => this.el.streakIndicator?.classList.add('streak-pop'));
        }
      } else {
        this._lastStreakShown = 0;
      }
    }
    if (e.bossRef && e.bossRef.hp > 0) {
      this.el.bossBanner.classList.remove('hidden');
      this.el.bossName.textContent = e.bossRef.name;
      this.el.bossHpFill.style.width = `${Math.max(0, (e.bossRef.hp / e.bossRef.maxHp) * 100).toFixed(1)}%`;
    } else {
      this.el.bossBanner.classList.add('hidden');
    }

    // 5. Gold Seals
    this.el.goldText.textContent = `${e.gold}`;

    // 6. Structural HUD elements (weapons, synergies, mutations) — rebuild only on change
    const hash = `${e.weapons.map((w) => `${w.uid}:${w.id}:${w.tier}`).join(',')}|${[...e.mutations].join(',')}`;
    if (forceStruct || hash !== this.lastHudStructHash) {
      this.lastHudStructHash = hash;
      this.renderHudLoadout();
    }
  }

  createTalismanSlots() {
    if (!this.el.hudWeapons) return;
    const frag = document.createDocumentFragment();
    this._mrWeaponSlots = [];
    for (let i = 0; i < MR_WEAPON_CAPACITY; i++) {
      const slot = document.createElement('div');
      slot.className = 'hud-weapon-slot is-empty';
      slot.dataset.slot = String(i);
      slot.setAttribute('role', 'listitem');
      slot.setAttribute('aria-label', `佩器位 ${i + 1}，空`);
      frag.appendChild(slot);
      this._mrWeaponSlots.push(slot);
    }
    this.el.hudWeapons.replaceChildren(frag);
    this._mrSlotState = Array(MR_WEAPON_CAPACITY).fill(null);
  }

  resetHudLoadoutTracking() {
    this._mrPreviousWeapons.clear();
    this.lastHudStructHash = '';
    this.createTalismanSlots();
    if (this.el.hudWeaponCount) this.el.hudWeaponCount.textContent = `0/${MR_WEAPON_CAPACITY}`;
  }

  paintTalismanSlot(slot, def, tier, shouldStamp) {
    const tierText = TIER_ROMAN[tier] || 'I';
    const evoTip = tier >= 4 && def.tier4Evo ? ` · 四阶成器「${def.tier4Evo.name}」${def.tier4Evo.desc}` : '';
    slot.className = `hud-weapon-slot is-equipped tier-${tier}`;
    slot.dataset.tier = String(tier);
    slot.title = `${def.name} (${TIER_NAMES[tier]})${evoTip}`;
    slot.setAttribute('aria-label', `${def.name}，${tierText} 阶`);

    const glyphNode = document.createElement('span');
    glyphNode.className = 'mr-talisman-glyph';
    glyphNode.textContent = def.glyph;
    glyphNode.setAttribute('aria-hidden', 'true');

    const tierNode = document.createElement('span');
    tierNode.className = 'mr-talisman-tier';
    tierNode.textContent = tierText;
    tierNode.setAttribute('aria-hidden', 'true');

    const frag = document.createDocumentFragment();
    frag.append(glyphNode, tierNode);
    if (tier >= 4) {
      const mark = document.createElement('span');
      mark.className = 'mr-talisman-mark';
      mark.setAttribute('aria-hidden', 'true');
      frag.appendChild(mark);
    }
    slot.replaceChildren(frag);
    if (shouldStamp && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      slot.classList.add('just-stamped');
    }
  }

  renderHudLoadout() {
    const e = this.engine;
    // Active mutations chips
    this.el.hudMutations.innerHTML = [...e.mutations]
      .map((id) => `<span class="mut-chip">禁·${MUTATIONS[id].name}</span>`)
      .join('');

    // Active synergies
    this.el.hudSynergies.innerHTML = Object.entries(e.synergyState)
      .filter(([, s]) => s.count > 0)
      .map(([tag, s]) => `<span class="syn-badge ${s.activeTier >= 0 ? 'active' : ''}">${tag} ${s.count}/${s.thresholds[Math.min(2, Math.max(0, s.activeTier + 1))]}</span>`)
      .join('');

    // 6 Persistent Vertical Talisman Weapon Slots (with UID/tier vermilion seal stamp animation!)
    if (!this._mrWeaponSlots.length) this.createTalismanSlots();
    const prev = this._mrPreviousWeapons;
    const curr = new Map();
    let count = 0;

    for (let i = 0; i < MR_WEAPON_CAPACITY; i++) {
      let slot = this._mrWeaponSlots[i];
      if (!slot) continue;
      const w = e.weapons[i] ?? null;
      const oldSlot = this._mrSlotState[i];

      if (!w) {
        if (oldSlot !== null) {
          slot.className = 'hud-weapon-slot is-empty';
          slot.removeAttribute('data-tier');
          slot.removeAttribute('data-uid');
          slot.removeAttribute('title');
          slot.setAttribute('aria-label', `佩器位 ${i + 1}，空`);
          slot.replaceChildren();
          this._mrSlotState[i] = null;
        }
        continue;
      }

      count++;
      const def = WEAPONS[w.id];
      const uid = `uid:${w.uid}`;
      const tier = Math.min(4, Math.max(1, Math.floor(Number(w.tier) || 1)));
      const prevTier = prev.get(uid);
      const shouldStamp = prevTier === undefined || tier > prevTier;
      curr.set(uid, tier);

      if (oldSlot && oldSlot.uid === uid && oldSlot.tier === tier && oldSlot.id === w.id) {
        continue;
      }
      if (shouldStamp && slot.classList.contains('just-stamped')) {
        const replacement = document.createElement('div');
        replacement.dataset.slot = String(i);
        replacement.setAttribute('role', 'listitem');
        slot.replaceWith(replacement);
        this._mrWeaponSlots[i] = replacement;
        slot = replacement;
      }
      slot.dataset.uid = uid;
      this.paintTalismanSlot(slot, def, tier, shouldStamp);
      this._mrSlotState[i] = { uid, tier, id: w.id };
    }

    if (this.el.hudWeaponCount) {
      this.el.hudWeaponCount.textContent = `${count}/${MR_WEAPON_CAPACITY}`;
    }
    this._mrPreviousWeapons = curr;
  }

  // ==================== LEVEL-UP SCREEN (DYNAMIC 4-TIER BUILD-AWARE RARITY!) ====================
  renderLevelUp() {
    const e = this.engine;
    const isDesp = Boolean(e.desperateModalActive);
    this.el.levelupPanel?.classList.toggle('is-desperate', isDesp);
    this.el.levelupDespBadge?.classList.toggle('hidden', !isDesp);
    if (this.el.levelupSeal) this.el.levelupSeal.textContent = isDesp ? '莲' : '悟';
    if (this.el.levelupTitle) this.el.levelupTitle.textContent = isDesp ? '墨莲护主' : '择一墨印';
    this.el.levelupSub.textContent = isDesp
      ? '已抵住致命一击。选择一项双倍赐福。'
      : `${e.charDef.name} · 境界 ${e.level} · 可选 ${e.pendingLevelUps} 次`;
    const choices = e.getLevelUpChoices();
    this.el.levelupCards.innerHTML = '';

    const before = { ...e.computedStats, hp: e.player.hp, shield: e.player.shield };
    for (const ch of choices) {
      const dyn = ch.dynamic;
      const after = e.previewBlessing(ch);
      const attributes = [...Object.keys(ch.effects), ...(ch.healNow ? ['hp'] : [])];
      const rows = attributes.map((key) => {
        const [label, multiplier, unit] = ATTRIBUTE_FORMAT[key];
        const display = (value) => `${Math.round(value * multiplier * 10) / 10}${unit}`;
        return `<span class="lvl-change"><span>${label}</span><span>${display(before[key])} <span aria-hidden="true">→</span> <strong>${display(after[key])}</strong></span></span>`;
      }).join('');
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `lvl-card tier-${dyn.tier}`;
      card.innerHTML = `
        <span class="lvl-card-top-row">
          <span class="lvl-card-rarity">${dyn.tierLabel}</span>
          <span class="lvl-card-gain" title="根据当前构筑估算">收益约 +${dyn.gainPct}%</span>
        </span>
        <strong class="lvl-card-name">${ch.name.replace('【绝境双倍】', '')}</strong>
        <span class="lvl-changes">${rows}</span>
        <span class="lvl-card-choice">选择此印 <span aria-hidden="true">↗</span></span>
      `;
      card.addEventListener('click', () => e.chooseLevelUp(ch));
      this.el.levelupCards.appendChild(card);
    }
  }

  // ==================== SHOP & SHRINE ====================
  renderShrine(guide) {
    const e = this.engine;
    const { shrine, shrinePhase, shrineHint, altarCards, altarHpNote } = this.el;
    const stage = shrineStage(e);
    const hp = e.player.maxHp;
    altarHpNote.textContent = `生命上限 ${hp} · 至少保留 25`;
    shrinePhase.textContent = `${SHRINE_PHASES[stage]} · ${e.altarSacrifices} 次`;
    shrineHint.textContent = e.endless
      ? '无尽模式 · 仍可折寿求法，不再触发终局。'
      : stage === 5 ? '封印已破 · 第十波须击败「古佛·无相」。'
      : stage === 4 ? '再求一次，古佛苏醒 · 第十波将改为讨伐古佛。'
      : '折寿会永久降低本局生命上限。求法五次，古佛苏醒。';
    shrine.classList.toggle('awakened', stage >= 4);
    paintShrine(shrine.querySelector('canvas'), stage);
    altarCards.replaceChildren();
    e.altarSlots.forEach((offer, idx) => {
      const card = document.createElement('article');
      const known = offer.kind === 'mutation' && e.mutations.has(offer.mutationId);
      const match = guide && !known && guide.mutationIds.includes(offer.mutationId);
      const after = hp - offer.hpCost;
      const reason = offer.claimed ? '已求得' : known ? '已掌握' : after < 25 ? '寿元不足' : '';
      const cost = offer.claimed ? `已折寿 ${offer.hpCost}` : known ? '无需重复求法'
        : after < 25 ? `需折寿 ${offer.hpCost} · 至少保留 25` : `生命上限 ${hp} → ${after}`;
      card.className = 'altar-card' + (offer.claimed || known ? ' claimed' : match ? ' guide-match' : '');
      card.innerHTML = `
        <div class="shrine-copy">
          <strong>${offer.name}</strong>
          ${match ? '<span class="guide-star-badge">★ 配器推荐</span>' : ''}
          <p>${offer.desc}</p>
        </div>
        <div class="shrine-deal">
          <span class="shrine-cost">${cost}</span>
          <button class="btn-sacrifice" ${reason ? 'disabled' : ''}
            aria-label="${offer.name}，${cost}，${reason || '舍身求法'}">${reason || '舍身求法'}</button>
        </div>`;
      card.querySelector('button').addEventListener('click', () => {
        if (e.state !== 'shop' || e.altarSlots[idx] !== offer || !e.claimBloodAltar(idx).ok) return;
        this.renderShop();
        this.updateHud(true);
        const seal = this.el.shopMutations.querySelector(`[data-mutation="${offer.mutationId}"]`);
        playVow(shrine, altarCards.children[idx], seal);
      });
      altarCards.append(card);
    });
  }

  renderShop() {
    const e = this.engine;
    const guide = this.getActiveGuide();
    this.syncGuideIndicators();
    this.el.shopWaveTitle.textContent = e.goldBag > 0
      ? `第 ${toChineseNum(e.wave)} 波告捷 · 墨肆休整（待拾魂印袋 +${e.goldBag}）`
      : `第 ${toChineseNum(e.wave)} 波告捷 · 墨肆休整`;
    this.el.shopGold.textContent = `${e.gold}`;
    const rrCost = e.getRerollCost();
    this.el.rerollCost.textContent = `${rrCost}`;
    this.el.btnReroll.disabled = e.gold < rrCost;
    this.el.nextWaveNum.textContent = `${e.wave + 1}`;

    // Feature 5: East Bell Tower Greed Challenge UI & Active 25% Discount Badge
    if (this.el.shelfDiscountBadge) {
      this.el.shelfDiscountBadge.classList.toggle('hidden', !(e.bellShopDiscount > 0));
    }
    if (this.el.bellChallengeBox && this.el.btnBellChallenge) {
      const armed = Boolean(e.bellChallengeArmed);
      const nextCount = e.wave + 1 >= 6 ? 2 : 1;
      this.el.bellChallengeBox.classList.toggle('is-armed', armed);
      if (this.el.bellChallengeDesc) {
        this.el.bellChallengeDesc.textContent = armed
          ? `已敲钟。第 ${e.wave + 1} 波东院将现身 ${nextCount} 名金甲鬼将，击破得赏金且下一货架全品七五折`
          : `下波东院额外现身 ${nextCount} 名金甲鬼将 · 击破可获额外魂印，下一次货架全品七五折`;
      }
      this.el.btnBellChallenge.textContent = armed ? '已敲钟（取消）' : '敲钟加试';
    }

    // 4 Shop Shelf Cards
    this.el.shopCards.innerHTML = '';
    e.shopSlots.forEach((slot, idx) => {
      if (!slot) return;
      const card = document.createElement('div');
      let cls = 'shop-card';
      if (slot.sold) cls += ' sold';
      if (slot.kind === 'mutation') cls += ' card-mutation';
      if (slot.mythic) cls += ' card-mythic';
      if ((slot.kind === 'weapon' || slot.kind === 'item') && (slot.tier || 1) >= 2 && !slot.mythic) {
        cls += ` card-weapon-t${slot.tier}`;
      }

      const isGuideMatch = Boolean(guide && !slot.sold && (
        (slot.kind === 'weapon' && guide.weaponIds.includes(slot.weaponId)) ||
        (slot.kind === 'mutation' && guide.mutationIds.includes(slot.mutationId)) ||
        (slot.kind === 'item' && guide.itemIds.includes(slot.itemId))
      ));
      if (isGuideMatch) cls += ' guide-match';
      card.className = cls;

      let headerHtml = '';
      let nameHtml = '';
      let bodyHtml = '';
      let buyLabel = `${slot.cost} 印购入`;
      let canAfford = e.gold >= slot.cost;

      if (slot.kind === 'weapon') {
        const def = WEAPONS[slot.weaponId];
        const mergeTarget = e.getShopMergeTarget(slot);
        const replaceTarget = !mergeTarget ? e.getShopReplaceTarget(slot) : null;
        const canAdd = e.weapons.length < 6;
        const synergyChanges = canAdd && !mergeTarget ? def.tags.flatMap((tag) => {
          const synergy = e.synergyState[tag];
          if (!synergy) return [];
          const nextTier = synergy.thresholds.indexOf(synergy.count + 1);
          if (nextTier < 0) return [];
          const action = synergy.activeTier < 0 ? '激活' : '提升';
          return [`购入后${action}${tag}羁绊 · ${synergy.count + 1} 件`];
        }) : [];
        const evoPreview = (slot.tier >= 4 || (mergeTarget && slot.tier === 3)) && def.tier4Evo
          ? `<div class="evo-line">四阶成器 · ${def.tier4Evo.name}：${def.tier4Evo.desc}</div>`
          : '';
        headerHtml = `<span>兵器 · ${TIER_NAMES[slot.tier]}</span> ${def.tags.map((t) => `<span class="tag-pill">${t}</span>`).join('')}`;
        nameHtml = `${def.name} ${TIER_ROMAN[slot.tier]}`;
        const replaceHint = replaceTarget
          ? `<div class="trait-gold">换装升级：替换 ${WEAPONS[replaceTarget.weapon.id]?.name || ''} ${TIER_ROMAN[replaceTarget.weapon.tier]}（折抵 ${replaceTarget.refund} 印）</div>`
          : '';
        bodyHtml = `
          <div>${def.desc}</div>
          <div class="trait-gold">基础伤害：${Math.round(def.baseDamage * [0, 1, 1.55, 2.35, 3.55][slot.tier])} · 冷却 ${def.cooldown}s</div>
          ${evoPreview}
          ${slot.sold ? '' : mergeTarget
            ? `<div class="trait-gold">购入即合成 ${def.name} ${TIER_ROMAN[slot.tier + 1]}</div>`
            : replaceHint || synergyChanges.map((line) => `<div class="trait-gold">${line}</div>`).join('')}
        `;
        if (mergeTarget) buyLabel = `${slot.cost} 印合阶`;
        else if (replaceTarget) {
          const oldDef = WEAPONS[replaceTarget.weapon.id];
          buyLabel = `${replaceTarget.netCost} 印换装（替${oldDef?.glyph || ''}${TIER_ROMAN[replaceTarget.weapon.tier]}）`;
          canAfford = e.gold >= replaceTarget.netCost;
        } else if (!canAdd) {
          buyLabel = '兵器栏已满';
          canAfford = false;
        }
      } else if (slot.kind === 'mutation') {
        const mut = MUTATIONS[slot.mutationId];
        headerHtml = `<span class="trait-gold">稀有 · 禁术</span>`;
        if (e.mutations.has(slot.mutationId)) {
          canAfford = false;
          buyLabel = '已掌握';
        }
        nameHtml = mut.name;
        bodyHtml = `<div class="trait-gold">${mut.desc}</div>`;
      } else {
        const item = slot.itemId === MYTHIC_RELIC.id
          ? MYTHIC_RELIC
          : SHOP_ITEMS.find((it) => it.id === slot.itemId);
        const tier = slot.tier || 1;
        const scaled = scaleItemForTier(item, tier);
        headerHtml = item.mythic
          ? `<span class="trait-gold">罕见奇物</span>`
          : `<span>器物 · ${TIER_NAMES[tier]}</span>`;
        nameHtml = item.mythic || tier <= 1 ? item.name : `${item.name} ${TIER_ROMAN[tier]}`;
        bodyHtml = scaled.lines.map((l) => `<div class="trait-${l.type}">${l.text}</div>`).join('');
      }

      card.innerHTML = `
        ${slot.locked && !slot.sold ? '<div class="lock-stamp">锁</div>' : ''}
        <div>
          ${isGuideMatch ? `<div class="guide-star-badge">★ ${guide.name}推荐</div>` : ''}
          <div class="card-type-pill">${headerHtml}</div>
          <div class="card-name">${nameHtml}</div>
          <div class="card-effects">${bodyHtml}</div>
        </div>
        <div class="card-actions">
          <button class="btn-buy" ${slot.sold || !canAfford ? 'disabled' : ''}>${slot.sold ? '已售罄' : buyLabel}</button>
          ${slot.starterLesson ? '' :
            `<button class="btn-lock ${slot.locked ? 'locked' : ''}" ${slot.sold ? 'disabled' : ''} title="锁定留至下波">锁</button>`}
        </div>
      `;

      card.querySelector('.btn-buy').addEventListener('click', () => {
        const res = e.buyShopSlot(idx);
        if (res.ok) {
          if (res.forgedTier4 && res.weaponId) {
            this._forgedWeaponUid = res.weaponUid || null;
            const def = WEAPONS[res.weaponId];
            if (def?.tier4Evo) {
              this.showBanner(`四阶成器 · ${def.name} · ${def.tier4Evo.name}`);
            }
          }
          this.renderShop();
          this.updateHud(true);
        }
      });

      card.querySelector('.btn-lock')?.addEventListener('click', () => {
        e.toggleLockSlot(idx);
        this.renderShop();
      });

      this.el.shopCards.appendChild(card);
    });

    this.renderShrine(guide);

    // Sidebar: 6 Owned Weapons (Merge & Sell)
    this.el.weaponCount.textContent = `${e.weapons.length}`;
    this.el.shopWeapons.innerHTML = '';
    for (let i = 0; i < 6; i++) {
      const w = e.weapons[i];
      const slotEl = document.createElement('div');
      if (!w) {
        slotEl.className = 'shop-wslot empty';
        slotEl.textContent = '空槽';
      } else {
        const def = WEAPONS[w.id];
        const canMerge = e.canMergeWeapon(w);
        const refund = Math.max(4, Math.round(getWeaponTierCost(def, w.tier) * 0.5));
        const justForged = this._forgedWeaponUid && w.uid === this._forgedWeaponUid;
        slotEl.className = `shop-wslot tier-${w.tier} ${canMerge ? 'can-merge' : ''} ${justForged ? 'just-forged' : ''}`;
        if (w.tier >= 4 && def.tier4Evo) {
          slotEl.title = `四阶成器「${def.tier4Evo.name}」：${def.tier4Evo.desc}`;
        }
        slotEl.innerHTML = `
          <div class="wslot-name">${def.name}</div>
          <div class="wslot-tier">${TIER_NAMES[w.tier]} ${TIER_ROMAN[w.tier]}${w.tier >= 4 && def.tier4Evo ? ` · ${def.tier4Evo.name}` : ''}</div>
          <div class="wslot-btns">
            ${canMerge ? '<button class="wslot-mini-btn merge-btn" title="合并两把同阶兵器">合阶</button>' : ''}
            ${e.weapons.length > 1 ? `<button class="wslot-mini-btn sell-btn" title="售出换取 ${refund} 印">售+${refund}</button>` : ''}
          </div>
        `;
        const mBtn = slotEl.querySelector('.merge-btn');
        if (mBtn) {
          mBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const res = e.mergeWeapon(w.uid);
            if (res) {
              if (res.forgedTier4 && res.weaponId) {
                this._forgedWeaponUid = res.weaponUid || null;
                const d2 = WEAPONS[res.weaponId];
                if (d2?.tier4Evo) {
                  this.showBanner(`四阶成器 · ${d2.name} · ${d2.tier4Evo.name}`);
                }
              }
              this.renderShop();
              this.updateHud(true);
            }
          });
        }
        const sBtn = slotEl.querySelector('.sell-btn');
        if (sBtn) {
          sBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (e.sellWeapon(w.uid)) {
              this.renderShop();
              this.updateHud(true);
            }
          });
        }
      }
      this.el.shopWeapons.appendChild(slotEl);
    }
    this._forgedWeaponUid = null;

    // Sidebar: Synergies
    this.el.shopSynergies.innerHTML = Object.entries(e.synergyState)
      .filter(([, s]) => s.count > 0)
      .map(([tag, s]) => `<span class="syn-badge ${s.activeTier >= 0 ? 'active' : ''}" title="${s.bonus ? s.bonus.label : '凑齐2件激活羁绊'}">${tag} (${s.count})</span>`)
      .join('');

    // Sidebar: Owned Mutations
    this.el.shopMutations.innerHTML = e.mutations.size === 0
      ? '<span>尚无禁术 · 可在商店或佛龛获取</span>'
      : [...e.mutations].map((id) => `<span class="mut-chip" data-mutation="${id}" title="${MUTATIONS[id].desc}">${MUTATIONS[id].name}</span>`).join('');

    // Sidebar: Stats Summary
    const s = e.computedStats;
    const rows = [
      ['最大生命', `${e.player.maxHp}`],
      ['鎏金护盾', `${Math.ceil(e.player.shield)}`],
      ['全局伤害', `${s.damagePct >= 0 ? '+' : ''}${Math.round(s.damagePct)}%`],
      ['攻击速度', `${s.attackSpeedPct >= 0 ? '+' : ''}${Math.round(s.attackSpeedPct)}%`],
      ['暴击率', `${Math.round(s.critChance * 100)}%`],
      ['护甲', `${s.armor}`],
      ['闪避', `${Math.round(s.dodge * 100)}%`],
      ['吸血', `${Math.round(s.lifesteal * 100)}%`],
      ['移速', `${Math.round(s.moveSpeed)}`],
      ['射程', `${s.rangePct >= 0 ? '+' : ''}${Math.round(s.rangePct)}%`],
    ];
    this.el.shopStats.innerHTML = rows
      .map(([k, v]) => `<div class="stat-row"><span>${k}</span><span class="stat-val">${v}</span></div>`)
      .join('');
  }

  // ==================== PAUSE SUMMARY ====================
  renderPauseSummary() {
    this.syncAudioControls();
    this.paintPauseSlider(this.el.sliderFov);
    if (!this.el.pauseBuildSummary) return;
    const e = this.engine;
    const s = e.computedStats;
    const diffName = DIFFICULTIES[e.difficulty]?.name || '常局';
    const weaponChips = (e.weapons || []).map((w) => {
      const def = WEAPONS[w.id];
      return `<span class="pause-chip tier-${w.tier}">${def.name} ${TIER_ROMAN[w.tier]}</span>`;
    }).join('');
    const mutChips = [...(e.mutations || [])].map((id) => `<span class="pause-chip mut">${MUTATIONS[id].name}</span>`).join('');
    const synChips = Object.entries(e.synergyState || {})
      .filter(([, st]) => st.activeTier >= 0)
      .map(([tag, st]) => `<span class="pause-chip syn">${tag} ${st.count}</span>`)
      .join('');

    this.el.pauseBuildSummary.innerHTML = `
      <div class="pause-meta">${e.charDef?.name || '墨客'} · ${diffName} · 第 ${e.wave} 波 · Lv.${e.level}</div>
      <div class="pause-chips">${weaponChips || '<span class="pause-empty">无佩器</span>'}</div>
      ${(synChips || mutChips) ? `<div class="pause-chips">${synChips}${mutChips}</div>` : ''}
      ${s ? `
        <div class="pause-stats-line">
          <span>伤害 ${s.damagePct >= 0 ? '+' : ''}${Math.round(s.damagePct)}%</span>
          <span>攻速 ${s.attackSpeedPct >= 0 ? '+' : ''}${Math.round(s.attackSpeedPct)}%</span>
          <span>暴击 ${Math.round(s.critChance * 100)}%</span>
          <span>护甲 ${Math.round(s.armor)}</span>
          <span>闪避 ${Math.round(s.dodge * 100)}%</span>
        </div>
      ` : ''}
    `;
  }

  // ==================== END SCREEN ====================
  renderEndScreen(isVictory) {
    const e = this.engine;
    const recFlags = this.recordRunResult(isVictory);
    if (this.el.endNewRecord) {
      this.el.endNewRecord.classList.toggle('hidden', !recFlags.anyNew);
    }

    const endings = {
      mortal: ['凡', '凡躯出刹', '山门已静。你未借佛力，凭自身刀兵走出了古刹。'],
      keeper: ['守', '山门留守', '墨尊已退。你留在山门前，守着那尊尚未苏醒的古佛。'],
      unbound: ['破', '画卷初开', '金泪落尽，古佛归寂。最后一缕香火熄灭，山门之外风声渐起。'],
    };
    const defeat = e.shrineTrial === 'failed'
      ? ['陨', '困于画中', '香火未尽，古佛收回了最后一缕阳寿。']
      : ['陨', '力竭而止', `止步于第 ${e.wave} 波`];
    const [seal, title, story] = isVictory ? endings[e.shrineEnding] : defeat;
    this.el.endSeal.textContent = seal;
    this.el.endTitle.textContent = title;
    this.el.endSub.textContent = story;

    this.el.btnEndless.classList.toggle('hidden', !isVictory);
    const weaponEntries = [...e.weaponDamage].filter(([, dmg]) => dmg > 0).sort((a, b) => b[1] - a[1]);
    const totalWeaponDmg = weaponEntries.reduce((sum, [, dmg]) => sum + dmg, 0);
    const maxWeaponDmg = weaponEntries[0]?.[1] || 1;
    const damageSources = [...e.waveDamageTaken].sort((a, b) => b[1] - a[1]);
    const [topSource, topDamage] = damageSources[0] || [];
    const totalTaken = damageSources.reduce((sum, [, damage]) => sum + damage, 0);
    const diffName = DIFFICULTIES[e.difficulty]?.name || '常局';

    const barsHtml = weaponEntries.length > 0 ? `
      <div class="end-bars-section">
        <div class="end-bars-title">兵器伤害占比</div>
        <div class="end-bars-list">
          ${weaponEntries.map(([id, dmg]) => {
            const label = WEAPONS[id]?.name || (id === 'iaido' ? '居合反斩' : id);
            const pct = totalWeaponDmg > 0 ? Math.round((dmg / totalWeaponDmg) * 100) : 0;
            const widthPct = Math.max(4, Math.round((dmg / maxWeaponDmg) * 100));
            return `
              <div class="end-bar-row">
                <span class="end-bar-name">${label}</span>
                <div class="end-bar-track"><div class="end-bar-fill" style="width:${widthPct}%"></div></div>
                <span class="end-bar-val">${Math.round(dmg).toLocaleString()} <small>${pct}%</small></span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';

    this.el.endSummary.innerHTML = `
      <div class="end-stats-grid">
        <div>所用人物：<strong>${e.charDef.name} · ${diffName}</strong></div>
        <div>到达波次：<strong>第 ${e.wave} 波</strong></div>
        <div>击破敌数：<strong>${e.totalKills}</strong></div>
        <div>累计伤害：<strong>${Math.round(e.totalDamage).toLocaleString()}</strong></div>
        <div>最高连斩：<strong>${e.bestKillStreak || 0}</strong></div>
        <div>精准闪避：<strong>${e.precisionDodgeCount || 0} 次</strong></div>
        <div>佛龛求法：<strong>${e.altarSacrifices} 次 · ${SHRINE_PHASES[shrineStage(e)]}</strong></div>
        <div>已习禁术：<strong>${e.mutations.size} 种 · Lv.${e.level}</strong></div>
        ${e.reactionDamageTotal > 0 ? `<div>元素反应：<strong>${Math.round(e.reactionDamageTotal).toLocaleString()}</strong></div>` : ''}
        ${!isVictory && e.defeatSource ? `<div>最后一击：<strong>${e.defeatSource}</strong></div>` : ''}
        ${!isVictory && topSource ? `<div>主要掉血：<strong>${topSource} · ${Math.round(100 * topDamage / totalTaken)}%</strong></div>` : ''}
      </div>
      ${barsHtml}
    `;
  }
}
