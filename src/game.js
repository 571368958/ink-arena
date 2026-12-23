// ==================== CORE COMBAT & ROGUELIKE ENGINE ====================

import {
  CHARACTERS,
  WEAPONS,
  WEAPON_LIST,
  SYNERGIES,
  MUTATIONS,
  MUTATION_LIST,
  SHOP_ITEMS,
  MYTHIC_RELIC,
  LEVELUP_BLESSINGS,
  applyDiminishingStats,
  getWeaponTierMult,
  getWeaponTierCost,
  ITEM_TIER_COST_MULT,
  rollBrotatoTier,
  scaleItemForTier,
  getWaveConfig,
} from './data.js';
import { FlowDirector, evaluateCardDynamicRarity, getExtraProjDamageShare } from './director.js';
import { sound } from './audio.js';

export const ARENA_W = 2160;
export const ARENA_H = 920;

// Exact 3D stone podium blockers of 1.5x widened Byōdō-in Phoenix Hall (game px, 1:1 synced with renderer_hd2d.js at z=-11.4, s=0.985).
// Together with outer courtyard walls, these form the embracing U/T-shaped playable courtyard (可行走区域 / 复合碰撞边界).
export const COURTYARD_BLOCKERS = [
  { id: 'gallery',   x0: 0,        y0: 0, x1: 2160,     y1: 21.689  }, // North wing gallery stepped podium apron
  { id: 'chudo',     x0: 744.706,  y0: 0, x1: 1415.294, y1: 175.743 }, // Central Hall (Chūdō) stone podium
  { id: 'stairs',    x0: 969.4436, y0: 0, x1: 1190.5564, y1: 257.301 }, // Front stone staircase apron + side rails
  { id: 'west_wing', x0: 0,        y0: 0, x1: 101.304,  y1: 279.956 }, // West forward-turning wing arm
  { id: 'east_wing', x0: 2058.696, y0: 0, x1: 2160,     y1: 279.956 }, // East forward-turning wing arm
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function clampToCourtyard(x, y, margin = 44) {
  let cx = clamp(x, margin, ARENA_W - margin);
  let cy = clamp(y, margin, ARENA_H - margin);
  const pad = Math.min(margin, 26);
  for (let pass = 0; pass < 2; pass++) {
    for (const b of COURTYARD_BLOCKERS) {
      const lx = b.x0 > 0 ? b.x0 - pad : -1e9;
      const rx = b.x1 < ARENA_W ? b.x1 + pad : 1e9;
      const by = b.y1 + pad;
      if (cx > lx && cx < rx && cy < by) {
        const dLeft = b.x0 > 0 ? (cx - lx) : 1e9;
        const dRight = b.x1 < ARENA_W ? (rx - cx) : 1e9;
        const dSouth = by - cy;
        if (dSouth <= dLeft && dSouth <= dRight) cy = by;
        else if (dLeft <= dRight) cx = lx;
        else cx = rx;
      }
    }
    cx = clamp(cx, margin, ARENA_W - margin);
    cy = clamp(cy, margin, ARENA_H - margin);
  }
  return { x: cx, y: cy };
}

export function isInsideCourtyard(x, y, margin = 18) {
  if (x < margin || x > ARENA_W - margin || y < margin || y > ARENA_H - margin) return false;
  const pad = Math.min(margin, 20);
  for (const b of COURTYARD_BLOCKERS) {
    const lx = b.x0 > 0 ? b.x0 - pad : -1e9;
    const rx = b.x1 < ARENA_W ? b.x1 + pad : 1e9;
    if (x > lx && x < rx && y < b.y1 + pad) return false;
  }
  return true;
}

const PRECISION_DODGE_WINDOW = 0.22;
const PRECISION_SLOW_DURATION = 0.85;
const DODGE_PRACTICE_DURATION = 14;
export const SHRINE_AWAKENING_COUNT = 5;
const ENEMY_WINDUP = {
  normal: { dasher: 0.46, elite: 0.55, boss: 0.50, curse: 0.98 },
  asura: { dasher: 0.39, elite: 0.52, boss: 0.47, curse: 0.94 },
};

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

function sweepTouchesPoint(x, y, nextX, nextY, px, py, radius) {
  const dx = nextX - x;
  const dy = nextY - y;
  const length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? clamp(((px - x) * dx + (py - y) * dy) / length2, 0, 1) : 0;
  const ox = px - (x + dx * t);
  const oy = py - (y + dy * t);
  return ox * ox + oy * oy <= radius * radius;
}
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class GameEngine {
  constructor(callbacks = {}) {
    this.cb = callbacks; // onDecal, onClearDecals, onHudDirty, onPhaseChange, onPlayerHit
    this.state = 'title'; // title | playing | levelup | shop | paused | gameover | victory
    this.selectedCharId = 'wanderer';
    this.difficulty = 'normal'; // normal | asura
    this.manualAim = false; // toggleable; also holding LMB aims toward cursor
    this.endless = false;

    this.keys = new Set();
    this.touchMove = { active: false, x: 0, y: 0 };
    this.mouse = { x: ARENA_W / 2, y: ARENA_H / 2, down: false, screenX: 0, screenY: 0 };

    this.resetWorld();
  }

  resetWorld() {
    this.wave = 1;
    this.waveTimeLeft = 24;
    this.waveDuration = 24;
    this.spawnTimer = 0.6;
    this.elapsed = 0;

    this.camera = { x: ARENA_W / 2, y: ARENA_H / 2, shake: 0, zoom: 1, punchX: 0, punchY: 0 };
    this.hitstop = 0;
    this.shakeCd = 0;
    this.hitstopCd = 0;
    this.attackCounter = 0;
    this.altarSacrifices = 0;
    this.shrineTrial = 'inactive';
    this.shrineEnding = null;
    this.midWaveSurgeDone = false;

    this.player = null;
    this.weapons = []; // [{ uid, id, tier, cd, maxCd, angle, kick, swingT }]
    this.mutations = new Set();
    this.ownedItems = [];
    this.synergyState = {};
    this.computedStats = null;

    this.enemies = [];
    this.spawnMarkers = [];
    this.hazards = []; // Anti-AFK telegraphed crimson ink-strike zones
    this.enemyShockwaves = []; // Elite & Buddha seismic expanding rings
    this.enemySlashLines = []; // Boss Multi-Flash Iaido (连闪·无间居合) & Ink Sword Ring (墨狱剑阵) blade lines
    this.enemyRotBeams = []; // Hidden Shrine Boss rotating Buddha solar beams (大日转轮)
    this.enemySwordNodes = []; // Boss Ink Sword Ring (墨狱剑阵) orbiting/aiming spectral blades around player
    this.hazardTimer = 3.5;
    this.orbitalBlockCd = 0;
    this.projectiles = [];
    this.enemyBullets = [];
    this.slashes = [];
    this.beams = [];
    this.particles = [];
    this.corpses = [];
    this.shards = [];
    this.kanjiBursts = [];
    this.afterimages = [];
    this.enemyAfterimages = [];
    this.pickups = [];
    this.popups = [];
    this.orbitalAngle = 0;

    this.gold = 0;
    this.goldBag = 0; // Brotato-style uncollected gold bag: cashes out +1 bonus per pickup next wave!
    this.totalKills = 0;
    this.totalDamage = 0;
    this.weaponDamage = new Map();
    this.waveDamageTaken = new Map();
    this.defeatSource = null;
    this.pendingLevelUps = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNext = 180;

    this.shopSlots = [null, null, null, null];
    this.altarSlots = [];
    this.rerollCount = 0;
    this.nextUid = 1;
    this.bossRef = null;

    // AI Flow Director & Addiction Systems
    this.director = new FlowDirector();
    this.dropDroughtTimer = 0;       // Skinner-box variable-ratio surprise drop timer (6s ramp -> 14s pity)
    this.desperateCount = 0;         // 绝境逢生：一整局最多触发 1 次
    this.desperateModalActive = false;
    this.desperatePendingDelay = 0;
    this.bulletTime = 0;
    this.precisionSlowTime = 0;
    this.precisionDash = null;
    this.dodgePracticeTime = 0;
    this.mythicRun = Math.random() < 0.02; // ~1/50 runs hidden mythic easter egg!
    this.mythicWave = 3 + Math.floor(Math.random() * 5);
    this.mythicOffered = false;
    this.reactionDamageTotal = 0;

    // Feature 5: East Bell Tower Greed Challenge
    this.bellChallengeArmed = false;
    this.bellChallengeActive = false;
    this.bellShopDiscount = 0;

    // Feature 6: Combat Flow Kill-Streak & Low-HP Heartbeat
    this.killStreak = 0;
    this.bestKillStreak = 0;
    this.killStreakTimer = 0;
    this.precisionDodgeCount = 0;
    this.parryCount = 0;
    this.heartbeatTimer = 0;
  }

  startNewRun(charId = this.selectedCharId, { intro = false } = {}) {
    this.selectedCharId = charId;
    this.endless = false;
    this.resetWorld();

    const charDef = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    this.charDef = charDef;

    this.player = {
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      vx: 0,
      vy: 0,
      radius: 17,
      facing: 0,
      faceDir: 1,
      hp: charDef.stats.maxHp,
      maxHp: charDef.stats.maxHp,
      hpTrail: charDef.stats.maxHp,
      shield: charDef.stats.shield || 0,
      invuln: 0,
      hitFlash: 0,
      dashTime: 0,
      dashCd: 0,
      dashMaxCd: charDef.activeSkill?.cd || 2.35,
      dashDirX: 1,
      dashDirY: 0,
      dashBuffTimer: 0,
      bloodFuryTimer: 0,
      wardPulseTimer: 0,
      walkPhase: 0,
      squash: 1,
      baseStats: { ...charDef.stats },
    };

    const search = typeof window !== 'undefined' ? (window.location?.search || '') : '';
    const isDemo = search.includes('demo=1') || search.includes('preview=weapons');
    this.isDemoMode = isDemo;
    this.intro = intro && this.difficulty === 'normal' && !isDemo;
    if (isDemo) {
      // Curated Full-Showcase Demo: all 6 redesigned Wuxia weapons (Tiers 1~4) + 2 flashy mutations + shop gold!
      this.addWeapon('katana', 1);
      this.addWeapon('flintlock', 2);
      this.addWeapon('talisman', 2);
      this.addWeapon('spear', 3);
      this.addWeapon('staff', 4);
      this.addWeapon('chakram', 4);
      this.mutations.add('double_shot');
      this.mutations.add('piercing');
      this.player.baseStats.maxHp += 40;
      this.gold = 160;
    } else {
      charDef.startWeapons.forEach((wId) => this.addWeapon(wId, 1));
    }
    charDef.startMutations.forEach((mId) => this.mutations.add(mId));

    this.recalcStats(true);
    this.startWave(1);
  }

  getAllowedWeaponList() {
    const allowed = this.charDef?.allowedWeapons;
    if (!Array.isArray(allowed) || allowed.length === 0) return WEAPON_LIST;
    return WEAPON_LIST.filter((w) => allowed.includes(w.id));
  }

  isWeaponAllowed(weaponId) {
    const allowed = this.charDef?.allowedWeapons;
    if (!Array.isArray(allowed) || allowed.length === 0) return true;
    return allowed.includes(weaponId);
  }

  addWeapon(weaponId, tier = 1) {
    if (this.weapons.length >= 6) return false;
    this.weapons.push({
      uid: this.nextUid++,
      id: weaponId,
      tier,
      cd: rand(0.1, 0.35),
      maxCd: WEAPONS[weaponId].cooldown,
      angle: 0,
      kick: 0,
      flash: 0,
      swingDir: 1,
    });
    this.recalcStats();
    return true;
  }

  calculateBuildStats(baseStats) {
    const base = { ...baseStats };

    // Apply synergy tag bonuses
    const tagCounts = { '利刃': 0, '火器': 0, '玄术': 0, '近战': 0 };
    for (const w of this.weapons) {
      const def = WEAPONS[w.id];
      for (const tag of def.tags) {
        if (tagCounts[tag] !== undefined) tagCounts[tag]++;
      }
    }

    const synState = {};
    let extraProj = 0;

    for (const [tag, cfg] of Object.entries(SYNERGIES)) {
      const count = tagCounts[tag] || 0;
      let activeTier = -1;
      for (let i = 0; i < cfg.thresholds.length; i++) {
        if (count >= cfg.thresholds[i]) activeTier = i;
      }
      synState[tag] = { count, activeTier, thresholds: cfg.thresholds, bonus: activeTier >= 0 ? cfg.bonuses[activeTier] : null };
      if (activeTier >= 0) {
        const b = cfg.bonuses[activeTier];
        if (b.attackSpeedPct) base.attackSpeedPct += b.attackSpeedPct;
        if (b.critMult) base.critMult += b.critMult;
        if (b.rangePct) base.rangePct += b.rangePct;
        if (b.damagePct) base.damagePct += b.damagePct;
        if (b.pickupRange) base.pickupRange += b.pickupRange;
        if (b.armor) base.armor += b.armor;
        if (b.lifesteal) base.lifesteal += b.lifesteal;
        if (b.extraProj) extraProj += b.extraProj;
      }
    }

    base.extraProj = extraProj;
    base.maxHp = Math.max(25, Math.round(base.maxHp));
    base.moveSpeed = clamp(base.moveSpeed, 130, 440);
    base.lifesteal = clamp(base.lifesteal, 0, 0.55);
    base.damagePct = Math.max(-60, base.damagePct || 0);
    base.attackSpeedPct = Math.max(-60, base.attackSpeedPct || 0);
    base.rangePct = Math.max(-50, base.rangePct || 0);
    base.armor = Math.max(-10, base.armor || 0);

    // Apply diminishing returns past soft-cap (~4 upgrades) so endless scaling never breaks!
    return { stats: applyDiminishingStats(base), synergies: synState };
  }

  recalcStats(syncHp = false) {
    if (!this.player) return;
    const { stats: eff, synergies: synState } = this.calculateBuildStats(this.player.baseStats);
    this.synergyState = synState;
    this.computedStats = eff;
    this.player.maxHp = eff.maxHp;
    if (syncHp) {
      this.player.hp = eff.maxHp;
      this.player.hpTrail = eff.maxHp;
    } else {
      this.player.hp = Math.min(this.player.hp, this.player.maxHp);
    }
  }

  statsWithEffects(effects) {
    const base = { ...this.player.baseStats };
    for (const [key, value] of Object.entries(effects || {})) {
      if (key !== 'shield' && base[key] !== undefined) base[key] += value;
    }
    return base;
  }

  previewBlessing(blessing) {
    const p = this.player;
    const { stats } = this.calculateBuildStats(this.statsWithEffects(blessing.effects));
    return {
      ...stats,
      shield: p.shield + (blessing.effects?.shield || 0),
      hp: clamp(Math.min(p.hp, stats.maxHp) + Math.max(0, stats.maxHp - p.maxHp) + (blessing.healNow || 0), 1, stats.maxHp),
    };
  }

  applyStatDelta(effects, healNow = 0) {
    const prevMax = this.player.maxHp;
    Object.assign(this.player.baseStats, this.statsWithEffects(effects));
    this.player.shield += effects?.shield || 0;
    this.recalcStats(false);
    const maxDiff = this.player.maxHp - prevMax;
    if (maxDiff > 0) this.player.hp = Math.min(this.player.maxHp, this.player.hp + maxDiff);
    if (healNow > 0) this.player.hp = Math.min(this.player.maxHp, this.player.hp + healNow);
    this.player.hp = clamp(this.player.hp, 1, this.player.maxHp);
  }

  startWave(waveNum) {
    this.wave = waveNum;
    if (this.endless) this.shrineTrial = 'inactive';
    const shrineFight = waveNum === 10 && !this.endless && this.altarSacrifices >= SHRINE_AWAKENING_COUNT;
    if (shrineFight) this.shrineTrial = 'active';
    const cfg = getWaveConfig(waveNum, this.difficulty);
    if (shrineFight) {
      // Give the new attack room to read: no elite escorts and fewer incidental mobs.
      cfg.startElites = 0;
      cfg.midElites = 0;
      cfg.isElite = false;
      cfg.spawnInterval = Math.max(1.05, cfg.spawnInterval);
    }
    this.waveCfg = cfg;
    this.enemyWindup = ENEMY_WINDUP[this.difficulty] ?? ENEMY_WINDUP.normal;
    this.waveDuration = cfg.duration;
    this.waveTimeLeft = cfg.duration;
    this.spawnTimer = 0.35;
    this.midWaveSurgeDone = false;

    // Clear arena entities & roll fresh calligraphy paper
    this.enemies = [];
    this.spawnMarkers = [];
    this.hazards = [];
    this.enemyShockwaves = [];
    this.enemySlashLines = [];
    this.enemyRotBeams = [];
    this.enemySwordNodes = [];
    this.hazardTimer = Math.min(3.0, cfg.hazardInterval * 0.85);
    this.orbitalBlockCd = 0;
    this.projectiles = [];
    this.enemyBullets = [];
    this.slashes = [];
    this.beams = [];
    this.particles = [];
    this.corpses = [];
    this.shards = [];
    this.kanjiBursts = [];
    this.afterimages = [];
    this.enemyAfterimages = [];
    this.pickups = [];
    this.popups = [];
    this.bossRef = null;

    this.player.x = ARENA_W / 2;
    this.player.y = ARENA_H / 2;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.invuln = 0.8;
    this.player.dashCd = 0;
    this.player.dashTime = 0;
    this.player.dashBuffTimer = 0;
    this.player.bloodFuryTimer = 0;
    this.player.wardPulseTimer = 0;

    // Wanderer passive wave heal (other characters must build Regen/Lifesteal like Brotato!)
    if (waveNum > 1 && this.charDef.id === 'wanderer') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.15));
    }
    this.player.hpTrail = this.player.hp;

    if (this.cb.onClearDecals) this.cb.onClearDecals();

    // Notify AI Flow Director of new wave
    this.director.onWaveStart(this);
    this.dropDroughtTimer = 0;
    this.bulletTime = 0;
    this.precisionSlowTime = 0;
    this.precisionDash = null;
    this.dodgePracticeTime = 0;
    this.desperatePendingDelay = 0;
    this.waveKills = 0;
    this.waveDamageTaken.clear();

    this.lifestealCd = 0;
    this.globalReactionCd = 0;
    this.blossomCd = 0;
    this.killStreak = 0;
    this.killStreakTimer = 0;
    this.heartbeatTimer = 0.25;

    // Feature 5: Activate armed East Bell Tower Greed Challenge for this wave!
    const bellActive = Boolean(this.bellChallengeArmed && !shrineFight);
    this.bellChallengeActive = bellActive;
    this.bellChallengeArmed = false;

    // Immediate opening encirclement wave (intense right from second 1!)
    // Precision-dodge practice bull is exclusive to Wanderer (only Wanderer has '闪')
    const openingLesson = this.intro && waveNum === 1 && this.charDef?.id === 'wanderer';
    if (openingLesson) {
      this.dodgePracticeTime = DODGE_PRACTICE_DURATION;
      this.queueEnemySpawn('dasher', this.player.x + 175, this.player.y, true);
    } else {
      const initCount = shrineFight ? 4 : Math.min(11, 5 + waveNum);
      for (let i = 0; i < initCount; i++) {
        this.queueEnemySpawn(pick(cfg.pool));
      }
    }

    // Spawn opening Elite vanguard(s) & Boss(es) spread cleanly across the north temple court!
    const startElites = cfg.startElites || 0;
    for (let i = 0; i < startElites; i++) {
      const ex = startElites === 1
        ? ARENA_W * (cfg.bossCount ? 0.32 : 0.5)
        : ARENA_W * (0.26 + (i / (startElites - 1)) * 0.48);
      const ePos = clampToCourtyard(ex, 225, 48);
      this.queueEnemySpawn('elite', ePos.x, ePos.y);
    }
    const bossCount = cfg.bossCount || 0;
    for (let i = 0; i < bossCount; i++) {
      const bx = bossCount === 1 ? ARENA_W * 0.5 : ARENA_W * (0.35 + i * 0.30);
      const bPos = clampToCourtyard(shrineFight ? ARENA_W * .33 : bx, shrineFight ? 245 : 292, 48);
      this.queueEnemySpawn('boss', bPos.x, bPos.y);
    }

    // Feature 5: Spawn gilded Bounty Elite(s) near East Bell Tower when bell challenge is active!
    if (bellActive) {
      const bountyCount = waveNum >= 6 ? 2 : 1;
      for (let i = 0; i < bountyCount; i++) {
        const bPos = clampToCourtyard(ARENA_W - 180, bountyCount === 1 ? ARENA_H * 0.46 : 330 + i * 260, 48);
        this.queueEnemySpawn('elite', bPos.x, bPos.y, false, { bounty: true });
      }
      sound.templeBell();
    }

    this.state = 'playing';
    sound.taiko(cfg.isBoss || cfg.isElite);
    this.cb.onPhaseChange?.('playing');
    this.cb.onHudDirty?.(true);
    if (openingLesson) this.cb.onBanner?.('精准闪避练习 · 等牛妖冲近，再向侧面闪');
    else if (shrineFight) this.cb.onBanner?.('无相睁眼 · 击破古佛，方能归来');
    else if (bellActive) this.cb.onBanner?.('东楼钟鸣 · 金甲鬼将现身（击破得赏金，下波货架七五折）');
    else if (waveNum === 1 && this.charDef?.id === 'mystic') this.cb.onBanner?.('符师专属 · 按空格或点「护」展开镇灵结界，弹开贴脸怪并清敌弹');
    else if (waveNum === 1 && this.charDef?.id === 'zealot') this.cb.onBanner?.('血修专属 · 按空格或点「狂」开启燃血霸体，减伤提速贴脸吸血');
  }

  triggerDash() {
    if (this.state !== 'playing') return;
    const p = this.player;
    if (!p || p.dashCd > 0 || p.dashTime > 0) return;

    const skillId = this.charDef?.activeSkill?.id || 'dash';

    // ==================== 符师专属 · 镇灵结界（护） ====================
    if (skillId === 'ward') {
      p.dashCd = p.dashMaxCd;
      p.invuln = Math.max(p.invuln, 0.45);
      p.wardPulseTimer = 0.55;
      p.squash = 1.28;

      const wardR = 235;
      // 1. Grant temporary gilded ward shield (capped so shields cannot stack infinitely)
      const shieldGain = Math.round(16 + p.maxHp * 0.22);
      const shieldCap = Math.round(p.maxHp * 0.85);
      p.shield = Math.min(shieldCap, (p.shield || 0) + shieldGain);

      // 2. Clear all enemy bullets inside the ward
      let clearedBullets = 0;
      for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
        const eb = this.enemyBullets[i];
        if (dist(p.x, p.y, eb.x, eb.y) <= wardR + (eb.radius || 8)) {
          this.spawnParticles(eb.x, eb.y, 4, '#F2CB72', 130);
          this.enemyBullets.splice(i, 1);
          clearedBullets++;
        }
      }

      // 3. Knock back & bind all nearby enemies + deal light shock damage
      const shockBase = Math.round((14 + this.wave * 5) * (1 + (this.computedStats?.damagePct || 0) / 100));
      for (const e of [...this.enemies]) {
        const d = dist(p.x, p.y, e.x, e.y);
        if (d <= wardR + e.radius) {
          const pushAng = Math.atan2(e.y - p.y, e.x - p.x);
          const kbMag = e.kind === 'boss' ? 210 : 420;
          e.bindTimer = Math.max(e.bindTimer || 0, 1.25);
          this.damageEnemy(e, shockBase, false, Math.cos(pushAng) * kbMag, Math.sin(pushAng) * kbMag, true, 'ward');
        }
      }

      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: wardR, fromCenter: true, alpha: 1, color: '#4AC7B2' });
      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: Math.round(wardR * 0.72), fromCenter: true, alpha: 1, color: '#F2CB72' });
      this.spawnParticles(p.x, p.y, 20, '#F2CB72', 260);
      this.popups.push({
        x: p.x,
        y: p.y - 34,
        text: clearedBullets > 0 ? `镇灵结界 · 消弹×${clearedBullets}` : `镇灵结界 +${shieldGain}盾`,
        color: '#F2CB72',
        scale: 1.32,
        life: 0.65,
        vy: -78,
      });
      this.addCameraImpact(4.0, 1.018, 0.02, false);
      sound.templeBell();
      this.cb.onHudDirty?.(true);
      return;
    }

    // ==================== 血修专属 · 燃血霸体（狂） ====================
    if (skillId === 'blood_fury') {
      p.dashCd = p.dashMaxCd;
      const furyDur = this.charDef?.activeSkill?.duration || 3.5;
      p.bloodFuryTimer = furyDur;
      p.squash = 1.32;

      // Sacrifice 15% current HP (always keep >= 1 HP) to fuel super-armor, speed, attack speed & massive lifesteal!
      const hpCost = p.hp > 1 ? Math.min(p.hp - 1, Math.max(1, Math.floor(p.hp * 0.15))) : 0;
      if (hpCost > 0) {
        p.hp = Math.max(1, p.hp - hpCost);
      }

      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: 165, fromCenter: true, alpha: 1, color: '#E23728' });
      this.spawnParticles(p.x, p.y, 24, '#D63324', 280);
      this.popups.push({
        x: p.x,
        y: p.y - 34,
        text: hpCost > 0 ? `燃血霸体 -${hpCost}命` : '燃血霸体!',
        color: '#E23728',
        scale: 1.38,
        life: 0.72,
        vy: -82,
      });
      this.addCameraImpact(5.5, 1.024, 0.024, true);
      sound.taiko(true);
      this.cb.onHudDirty?.(true);
      return;
    }

    // ==================== 墨客专属 · 瞬步残影（闪 · 强化版） ====================
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (dx === 0 && dy === 0 && this.touchMove.active && Math.hypot(this.touchMove.x, this.touchMove.y) > 0.12) {
      dx = this.touchMove.x;
      dy = this.touchMove.y;
    }

    if (dx === 0 && dy === 0) {
      dx = Math.cos(p.facing);
      dy = Math.sin(p.facing);
    } else {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    }

    p.dashDirX = dx;
    p.dashDirY = dy;
    p.dashTime = 0.17;
    p.dashCd = p.dashMaxCd;
    p.invuln = Math.max(p.invuln, 0.28);
    p.dashBuffTimer = Math.max(p.dashBuffTimer || 0, 1.5);
    p.squash = 1.38;
    this.precisionDash = { x: p.x, y: p.y, remaining: PRECISION_DODGE_WINDOW };

    // Thunder Breathing "Thunderclap & Flash" (雷之呼吸·霹雳一闪) golden lightning trail + path墨斩!
    const dashLen = this.computedStats.moveSpeed * 3.5 * 0.17;
    const dashEnd = clampToCourtyard(p.x + dx * dashLen, p.y + dy * dashLen, 44);
    this.slashes.push({
      type: 'thunder_dash',
      x1: p.x,
      y1: p.y,
      x2: dashEnd.x,
      y2: dashEnd.y,
      alpha: 1,
      seed: Math.random() * 100,
    });

    // Wanderer buffed dash: slice foes along the dash path (skip lesson bull while dodge practice is active)
    const { dmg: dashDmg, isCrit: dashCrit } = this.calcDamage(16 + this.wave * 6, 1, 0.12);
    for (const e of [...this.enemies]) {
      if (this.dodgePracticeTime > 0 && e.lesson) continue;
      if (sweepTouchesPoint(p.x, p.y, dashEnd.x, dashEnd.y, e.x, e.y, e.radius + 26)) {
        if (!this.enemies.includes(e)) continue;
        this.damageEnemy(e, dashDmg, dashCrit, dx * 180, dy * 180, false, 'dash');
      }
    }

    sound.dash();
    this.spawnParticles(p.x, p.y, 14, '#141210', 220, Math.atan2(dy, dx), true);
  }

  getBuildStyle() {
    const s = this.computedStats;
    if (!s) return 'ink';
    const bleed = s.bleedChance || 0;
    const burn = s.burnChance || 0;
    const bind = s.bindChance || 0;
    const topStatus = Math.max(bleed, burn, bind);
    if (topStatus >= 0.15) {
      if (bleed >= burn && bleed >= bind) return 'bleed';
      if (burn >= bleed && burn >= bind) return 'burn';
      return 'bind';
    }
    if ((s.critChance || 0) >= 0.34) return 'crit';
    return 'ink';
  }

  performIaidoCounter(sourceEnemy = null, fromParry = false) {
    const p = this.player;
    if (!p || !this.enemies.length) return;
    // Choose the dodged attacker (if alive & within reach), otherwise nearest living foe within 340px
    let target = (sourceEnemy && this.enemies.includes(sourceEnemy) && dist(p.x, p.y, sourceEnemy.x, sourceEnemy.y) <= 360)
      ? sourceEnemy
      : null;
    if (!target) {
      let bestD = 340;
      for (const e of this.enemies) {
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < bestD) { bestD = d; target = e; }
      }
    }
    if (!target) return;

    const ang = Math.atan2(target.y - p.y, target.x - p.x);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const slashLen = Math.min(340, Math.max(200, dist(p.x, p.y, target.x, target.y) + 115));
    const x1 = p.x - cosA * 26;
    const y1 = p.y - sinA * 26;
    const x2 = p.x + cosA * slashLen;
    const y2 = p.y + sinA * slashLen;

    // Razor-thin blinding pure-white straight-line Iaido cut (Katana ZERO / Ghost of Tsushima white flash!)
    this.slashes.push({
      type: 'iaido_flash',
      x1,
      y1,
      x2,
      y2,
      alpha: 1,
      seed: Math.random() * 100,
    });
    sound.iaidoFlash(fromParry ? 0.075 : 0);
    this.addCameraImpact(4.5, 1.02, 0.032, false);

    // Slice through every enemy along the piercing line with guaranteed critical counter damage!
    const baseCounter = Math.round((34 + this.wave * 11) * (1 + (this.computedStats?.damagePct || 0) / 100));
    const critMult = Math.max(1.75, this.computedStats?.critMult || 1.85);
    const counterDmg = Math.max(12, Math.round(baseCounter * critMult));
    const hits = [];
    for (const e of [...this.enemies]) {
      if (sweepTouchesPoint(x1, y1, x2, y2, e.x, e.y, e.radius + 26)) {
        hits.push(e);
      }
    }
    for (const e of hits) {
      if (!this.enemies.includes(e)) continue;
      this.damageEnemy(e, counterDmg, true, cosA * 260, sinA * 260, false, 'iaido');
      this.spawnParticles(e.x, e.y, 8, '#FFFDF5', 260, ang, true);
    }
    if (hits.length > 0) {
      this.popups.push({ x: target.x + cosA * 18, y: target.y - 68, text: '居合反斩!', color: '#FFFDF5', scale: 1.32, life: 0.56, vy: -78 });
    }
  }

  tryPrecisionDodge(x, y, nextX, nextY, radius, enteringOnly = false, practiceCharge = false, sourceEnemy = null, parryType = null) {
    const dash = this.precisionDash;
    if (!dash) return false;
    const p = this.player;
    const touchedStart = sweepTouchesPoint(x, y, nextX, nextY, dash.x, dash.y, radius);
    // Also detect grazing right past an enemy/bullet along the active dash sweep trajectory!
    const touchedSweep = !enteringOnly && p && p.dashTime > 0
      && sweepTouchesPoint(dash.x, dash.y, p.x, p.y, nextX, nextY, radius);
    if (enteringOnly && dist(x, y, dash.x, dash.y) <= radius && !touchedSweep) return false;
    if (!touchedStart && !touchedSweep) return false;

    // Spend this dash's precision reward once -> Ink-Wash Slow-Mo + CD Refund + Extended 拔刀势 (no free shield!)
    const isParry = parryType === 'bullet' || parryType === 'blade';
    this.precisionDash = null;
    this.precisionSlowTime = PRECISION_SLOW_DURATION;
    this.precisionDodgeCount = (this.precisionDodgeCount || 0) + 1;
    if (isParry) this.parryCount = (this.parryCount || 0) + 1;
    if (p) {
      p.dashCd = Math.max(0, p.dashCd - Math.max(0.95, p.dashMaxCd * 0.55));
      p.dashBuffTimer = Math.max(p.dashBuffTimer || 0, 2.2);
    }

    if (isParry) {
      const heavyBlade = parryType === 'blade';
      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: heavyBlade ? 108 : 92, fromCenter: true, alpha: 1, color: '#FFF4CE' });
      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: heavyBlade ? 76 : 64, fromCenter: true, alpha: 1, color: '#F2CB72' });
      this.spawnParticles(p.x, p.y, heavyBlade ? 16 : 12, '#F7C12D', 310);
      this.popups.push({ x: p.x, y: p.y - 36, text: '弹反!', color: '#FFF4CE', scale: 1.56, life: 0.56, vy: -92 });
      this.addCameraImpact(heavyBlade ? 5.2 : 3.8, 1.022, heavyBlade ? 0.032 : 0, true);
      sound.parryDeflect(heavyBlade);
      if (heavyBlade && sourceEnemy && this.enemies.includes(sourceEnemy)) {
        const pushAng = Math.atan2(sourceEnemy.y - p.y, sourceEnemy.x - p.x);
        const kb = sourceEnemy.kind === 'boss' ? 140 : 280;
        sourceEnemy.hitStun = Math.max(sourceEnemy.hitStun || 0, sourceEnemy.kind === 'boss' ? 0.18 : 0.45);
        sourceEnemy.pendingKbx = (sourceEnemy.pendingKbx || 0) + Math.cos(pushAng) * kb;
        sourceEnemy.pendingKby = (sourceEnemy.pendingKby || 0) + Math.sin(pushAng) * kb;
      }
    } else {
      this.slashes.push({ type: 'ring', x: p.x, y: p.y, maxRadius: 84, fromCenter: true, alpha: 1, color: '#F2CB72' });
      this.popups.push({ x: p.x, y: p.y - 32, text: '精准闪避', color: '#F2CB72', scale: 1.45, life: 0.48, vy: -85 });
      sound.precisionDodge();
    }

    if (practiceCharge && this.dodgePracticeTime > 0) {
      this.dodgePracticeTime = 0;
      this.cb.onBanner?.('精准闪避成功 · 子弹时间，趁现在反击');
    } else if (!practiceCharge) {
      this.performIaidoCounter(sourceEnemy, isParry);
    }
    return true;
  }

  // ==================== MAIN UPDATE TICK ====================
  update(dt) {
    if (this.state !== 'playing') return;

    // A skill can land between ticks. Resolve a final blow before any new attack or pending level-up.
    if (this.shrineWonThisWave()) {
      this.finishWave();
      return;
    }
    // Hitstop freeze frames for crisp impact feel
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.camera.shake = Math.max(0, this.camera.shake - dt * 25);
      return;
    }

    // The comeback slows everything. Precision dodges preserve player movement and attacks.
    const comebackSlow = this.bulletTime > 0;
    const precisionSlow = this.precisionSlowTime > 0;
    this.bulletTime = Math.max(0, this.bulletTime - dt);
    this.precisionSlowTime = Math.max(0, this.precisionSlowTime - dt);
    const simDt = dt * (comebackSlow ? 0.28 : precisionSlow ? 0.32 : 1);
    const playerDt = precisionSlow && !comebackSlow ? dt : simDt;
    if (this.desperatePendingDelay > 0) {
      this.desperatePendingDelay -= dt;
      if (this.desperatePendingDelay <= 0) {
        this.desperateModalActive = true;
        this.state = 'levelup';
        this.cb.onPhaseChange?.('levelup');
        return;
      }
    }

    this.elapsed += simDt;
    this.dropDroughtTimer += simDt;
    this.shakeCd = Math.max(0, this.shakeCd - dt);
    this.hitstopCd = Math.max(0, this.hitstopCd - dt);
    if (this.lifestealCd > 0) this.lifestealCd = Math.max(0, this.lifestealCd - simDt);
    if (this.dodgePracticeTime <= 0) this.waveTimeLeft = Math.max(0, this.waveTimeLeft - simDt);

    // Update AI Flow Director (dynamic effective-DPS & breathing rhythm)
    this.director.update(simDt, this);

    // Smooth HP trail interpolation
    if (this.player.hpTrail > this.player.hp) {
      this.player.hpTrail = Math.max(this.player.hp, this.player.hpTrail - dt * Math.max(24, (this.player.hpTrail - this.player.hp) * 3.5));
    } else {
      this.player.hpTrail = this.player.hp;
    }

    // Natural HP regen
    if (this.computedStats.hpRegen > 0 && this.player.hp < this.player.maxHp) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.computedStats.hpRegen * simDt);
    }

    this.updatePlayer(playerDt);
    this.updateWeapons(playerDt);
    this.updateOrbitals(simDt);
    if (this.shrineWonThisWave()) {
      this.finishWave();
      return;
    }
    this.updateSpawning(simDt);
    this.updateHazards(simDt);
    if (this.state === 'gameover') return;
    this.updateEnemies(simDt);
    if (this.state === 'gameover') return;
    if (!this.shrineWonThisWave()) this.updateProjectiles(simDt);
    if (this.shrineWonThisWave()) {
      this.finishWave();
      return;
    }
    this.updateEnemyBullets(simDt);
    if (this.state === 'gameover') return;
    this.updateBossSkills(simDt);
    if (this.state === 'gameover') return;

    if (this.precisionDash) {
      this.precisionDash.remaining -= dt;
      if (this.precisionDash.remaining <= 0) this.precisionDash = null;
    }
    if (this.dodgePracticeTime > 0) {
      this.dodgePracticeTime = Math.max(0, this.dodgePracticeTime - dt);
      if (this.dodgePracticeTime === 0) this.cb.onBanner?.('练习结束 · 接下来的冲锋仍可精准闪避');
    }
    this.updateEffects(simDt);
    this.updatePickups(simDt);

    // Smooth camera tracking + zoom punch recovery + directional kick decay
    this.camera.x += (this.player.x - this.camera.x) * Math.min(1, dt * 8);
    this.camera.y += (this.player.y - this.camera.y) * Math.min(1, dt * 8);
    this.camera.shake = Math.max(0, this.camera.shake - dt * 34);
    this.camera.zoom += (1 - this.camera.zoom) * Math.min(1, dt * 14);
    this.camera.punchX *= Math.pow(0.0008, dt);
    this.camera.punchY *= Math.pow(0.0008, dt);

    // Tick internal proc cooldowns
    this.globalReactionCd = Math.max(0, (this.globalReactionCd || 0) - simDt);
    this.blossomCd = Math.max(0, (this.blossomCd || 0) - simDt);

    // Feature 6: Decay kill-streak window & pulse low-HP heartbeat when < 30% HP
    if (this.killStreakTimer > 0) {
      this.killStreakTimer = Math.max(0, this.killStreakTimer - dt);
      if (this.killStreakTimer <= 0) this.killStreak = 0;
    }
    if (this.player && this.player.hp > 0 && this.player.hp / this.player.maxHp < 0.30) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        const ratio = this.player.hp / this.player.maxHp;
        const intensity = clamp((0.30 - ratio) / 0.30, 0.35, 1);
        sound.heartbeat(intensity);
        this.heartbeatTimer = 0.72 + (ratio / 0.30) * 0.32;
      }
    } else {
      this.heartbeatTimer = 0.15;
    }

    // Mid-wave Ink Beast Surge at 50% wave time (Wave 2+)
    if (this.shrineTrial !== 'active' && !this.midWaveSurgeDone && this.wave >= 2 && this.waveTimeLeft <= this.waveDuration * 0.5) {
      this.midWaveSurgeDone = true;
      this.triggerMidWaveSurge();
    }

    // Keep bossRef pointing to the highest-priority living Boss or Elite so multi-boss waves & HUD bar work seamlessly!
    let topBoss = null;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.kind === 'boss') {
        if (!topBoss || topBoss.kind !== 'boss' || e.hp > topBoss.hp) topBoss = e;
      } else if (e.kind === 'elite') {
        if (!topBoss || (topBoss.kind !== 'boss' && e.hp > topBoss.hp)) topBoss = e;
      }
    }
    this.bossRef = topBoss;

    // Check wave completion (wait for ALL living or spawning Bosses & Elites!)
    const majorPending = this.spawnMarkers.some((m) => m.kind === 'boss' || m.kind === 'elite');
    if (this.shrineTrial !== 'active' && this.waveTimeLeft <= 0 && !this.bossRef && !majorPending) {
      this.finishWave();
    }

    this.cb.onHudDirty?.(false);
  }

  updatePlayer(dt) {
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.dashCd = this.noCooldown ? 0 : Math.max(0, p.dashCd - dt);
    p.dashBuffTimer = Math.max(0, (p.dashBuffTimer || 0) - dt);
    p.bloodFuryTimer = Math.max(0, (p.bloodFuryTimer || 0) - dt);
    p.wardPulseTimer = Math.max(0, (p.wardPulseTimer || 0) - dt);
    p.squash += (1 - p.squash) * Math.min(1, dt * 12);

    if (p.bloodFuryTimer > 0 && Math.random() < 0.32) {
      this.spawnParticles(p.x + rand(-14, 14), p.y + rand(-10, 10), 1, '#D63324', 95);
    }

    if (p.dashTime > 0) {
      p.dashTime -= dt;
      const dashSpeed = this.computedStats.moveSpeed * 3.5;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      this.afterimages.push({ x: p.x, y: p.y, alpha: 0.55, r: p.radius });
    } else {
      let ix = 0;
      let iy = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

      if (ix === 0 && iy === 0 && this.touchMove.active) {
        const mag = Math.hypot(this.touchMove.x, this.touchMove.y);
        if (mag > 0.08) {
          const clampMag = Math.min(1, mag);
          ix = (this.touchMove.x / mag) * clampMag;
          iy = (this.touchMove.y / mag) * clampMag;
        }
      } else if (ix !== 0 || iy !== 0) {
        const len = Math.hypot(ix, iy);
        ix /= len;
        iy /= len;
      }

      if (ix !== 0 || iy !== 0) {
        p.facing = Math.atan2(iy, ix);
        if (ix > 0.05) p.faceDir = 1;
        else if (ix < -0.05) p.faceDir = -1;
        p.walkPhase += dt * 13 * Math.min(1, Math.hypot(ix, iy));
      }

      const speedMult = p.bloodFuryTimer > 0 ? 1.32 : 1.0;
      const targetVx = ix * this.computedStats.moveSpeed * speedMult;
      const targetVy = iy * this.computedStats.moveSpeed * speedMult;
      const accel = Math.min(1, dt * 16);
      p.vx += (targetVx - p.vx) * accel;
      p.vy += (targetVy - p.vy) * accel;
    }

    const nextP = clampToCourtyard(p.x + p.vx * dt, p.y + p.vy * dt, 44);
    p.x = nextP.x;
    p.y = nextP.y;
  }

  // Throttled camera jolt helper: prevents continuous screen vibration during fast combat
  addCameraImpact(shake = 0, zoom = 1, hitstop = 0, force = false) {
    if (force || this.shakeCd <= 0) {
      if (shake > 0) this.camera.shake = Math.max(this.camera.shake, shake);
      if (zoom > 1) this.camera.zoom = Math.max(this.camera.zoom, zoom);
      if (!force) this.shakeCd = 0.45;
    }
    if (hitstop > 0 && (force || this.hitstopCd <= 0)) {
      this.hitstop = Math.max(this.hitstop, hitstop);
      if (!force) this.hitstopCd = 0.65;
    }
  }

  // ==================== 6 ORBITING WEAPONS ====================
  updateWeapons(dt) {
    const p = this.player;
    const count = this.weapons.length;
    if (count === 0) return;

    const activeAsBonus = (p.dashBuffTimer > 0 ? 30 : 0) + (p.bloodFuryTimer > 0 ? 35 : 0);
    const asMult = Math.max(0.25, 1 + (this.computedStats.attackSpeedPct + activeAsBonus) / 100);
    const rangeMult = Math.max(0.5, 1 + this.computedStats.rangePct / 100);
    const orbitRadius = 66;

    for (let i = 0; i < count; i++) {
      const w = this.weapons[i];
      const def = WEAPONS[w.id];
      const slotAngle = (i / count) * Math.PI * 2 + this.elapsed * 0.55;
      w.wx = p.x + Math.cos(slotAngle) * orbitRadius;
      w.wy = p.y + Math.sin(slotAngle) * orbitRadius;
      w.kick = Math.max(0, w.kick - dt * 90);
      w.flash = Math.max(0, (w.flash || 0) - dt * 9);
      w.cd -= dt;

      const effRange = def.range * rangeMult;
      const target = this.findWeaponTarget(w.wx, w.wy, effRange);

      if (this.manualAim || this.mouse.down) {
        w.angle = Math.atan2(this.mouse.y - w.wy, this.mouse.x - w.wx);
      } else if (target) {
        w.angle = Math.atan2(target.y - w.wy, target.x - w.wx);
      } else {
        w.angle = slotAngle;
      }

      const shouldFire = (this.manualAim || this.mouse.down) ? (this.enemies.length > 0 || this.mouse.down) : Boolean(target);

      if (w.cd <= 0 && shouldFire) {
        const cdTime = Math.max(0.14, def.cooldown / asMult);
        w.cd = cdTime;
        w.maxCd = cdTime;
        this.fireWeapon(w, def, effRange);
      }
    }
  }

  findWeaponTarget(x, y, maxRange) {
    let best = null;
    let bestDist = maxRange;
    const enemies = this.enemies;
    for (let i = 0, len = enemies.length; i < len; i++) {
      const e = enemies[i];
      if (e.untargetable) continue;
      const limit = bestDist + e.radius;
      const dx = e.x - x;
      const dy = e.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= limit * limit) continue;
      const d = Math.sqrt(d2) - e.radius;
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  calcDamage(baseDmg, tier, critBonus = 0) {
    const s = this.computedStats;
    const tierMult = getWeaponTierMult(tier);
    let dmgMult = Math.max(0.3, 1 + s.damagePct / 100);

    // Blood Zealot low-HP rage scaling
    if (s.lowHpDmgBonus > 0) {
      const missingRatio = 1 - this.player.hp / this.player.maxHp;
      dmgMult += missingRatio * s.lowHpDmgBonus;
    }

    const dashCritBonus = this.player?.dashBuffTimer > 0 ? 0.22 : 0;
    const isCrit = Math.random() < (s.critChance + critBonus + dashCritBonus);
    let dmg = baseDmg * tierMult * dmgMult;
    if (isCrit) dmg *= s.critMult;
    return { dmg: Math.max(1, Math.round(dmg)), isCrit };
  }

  fireWeapon(w, def, effRange) {
    this.attackCounter++;
    w.attackCount = (w.attackCount || 0) + 1;
    const isEvo = w.tier >= 4;
    const hasDouble = this.mutations.has('double_shot');
    const extraProj = (this.computedStats.extraProj || 0) + (hasDouble ? 1 : 0);

    // Isaac Brimstone Mutation (硫磺朱线): every 6th attack fires a screen-spanning vermilion laser!
    if (this.mutations.has('brimstone') && this.attackCounter % 6 === 0) {
      this.fireBrimstoneBeam(w.wx, w.wy, w.angle, def.baseDamage * 1.4, w.tier, w.id);
    }

    if (def.type === 'melee_arc') {
      w.kick = 22;
      w.flash = 1;
      w.swingDir *= -1;
      sound.slash(this.killStreak);
      this.performMeleeArc(w, def, effRange);
      // Tier-4 Evolution 【断水破空】: every 3rd swing unleashes a giant piercing moon-crescent wave!
      if (isEvo && w.attackCount % 3 === 0) {
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle, {
          speed: 560,
          radius: 22,
          damage: def.baseDamage * 1.15,
          tier: w.tier,
          critBonus: def.critBonus + 0.08,
          knockback: 180,
          weaponId: w.id,
          color: '#EAB844',
          life: 0.95,
          pierce: 6,
          shape: 'crescent',
          evoScale: 1.55,
        });
        this.spawnParticles(w.wx, w.wy, 8, '#EAB844', 240, w.angle, true);
      }
      // Double-shot synergy for melee: launch a flying vermilion ink crescent!
      if (hasDouble) {
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle, {
          speed: 520,
          radius: 9,
          damage: def.baseDamage * 0.72,
          tier: w.tier,
          critBonus: def.critBonus,
          knockback: 120,
          weaponId: w.id,
          color: '#D63324',
          life: 0.65,
          pierce: 2,
          shape: 'crescent',
        });
      }
    } else if (def.type === 'melee_thrust') {
      w.kick = 28;
      w.flash = 1;
      sound.slash(this.killStreak);
      this.performMeleeThrust(w, def, effRange);
      // Tier-4 Evolution 【破军穿云】: every thrust launches a piercing golden gale lance!
      if (isEvo) {
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle, {
          speed: 740,
          radius: 8,
          damage: def.baseDamage * 0.85,
          tier: w.tier,
          critBonus: def.critBonus + 0.06,
          knockback: 150,
          weaponId: w.id,
          color: '#EAB844',
          life: 0.72,
          pierce: 5,
          shape: 'needle',
          evoScale: 1.35,
        });
      }
      if (hasDouble) {
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle, {
          speed: 660,
          radius: 6,
          damage: def.baseDamage * 0.75,
          tier: w.tier,
          critBonus: def.critBonus,
          knockback: 140,
          weaponId: w.id,
          color: '#161412',
          life: 0.55,
          pierce: 3,
          shape: 'needle',
        });
      }
    } else if (def.type === 'boomerang') {
      w.kick = 14;
      w.flash = 0.85;
      sound.slash(this.killStreak);
      const total = 1 + extraProj;
      const share = getExtraProjDamageShare(extraProj);
      for (let i = 0; i < total; i++) {
        const spread = total === 1 ? 0 : (i - (total - 1) / 2) * 0.16;
        // Tier-4 Evolution 【乾坤悬绞】: hovers & shreds at apex for ~1.2s before boomeranging back!
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle + spread, {
          speed: def.projSpeed,
          radius: isEvo ? def.projRadius + 3 : def.projRadius,
          damage: def.baseDamage * share,
          tier: w.tier,
          critBonus: def.critBonus,
          knockback: def.knockback,
          weaponId: w.id,
          color: def.color,
          life: isEvo ? 2.45 : 1.35,
          pierce: 99,
          boomerang: true,
          hoverSpin: isEvo,
          evoScale: isEvo ? 1.28 : 1,
          shape: 'chakram',
        });
      }
    } else {
      // Projectile or Explosive Orb
      w.kick = def.id === 'flintlock' ? -12 : -7;
      w.flash = 1;
      sound.shoot(def.id === 'talisman' ? 1.35 : def.id === 'staff' ? 0.75 : 1.0, def.id === 'flintlock' || def.id === 'staff');
      // Tier-4 Evolutions: Flintlock 【三连赤炎箭】(3-bolt fan, pierce 2) & Talisman 【连环镇魂符】(every 3rd cast fires 3)
      const isFlintEvo = def.id === 'flintlock' && isEvo;
      const isTalismanEvo = def.id === 'talisman' && isEvo && w.attackCount % 3 === 0;
      const isStaffEvo = def.id === 'staff' && isEvo;
      const evoBonusProj = (isFlintEvo || isTalismanEvo) ? 2 : 0;
      const total = 1 + extraProj + evoBonusProj;
      const share = getExtraProjDamageShare(extraProj);
      const spreadStep = isTalismanEvo ? 0.22 : 0.14;
      for (let i = 0; i < total; i++) {
        const spread = total === 1 ? 0 : (i - (total - 1) / 2) * spreadStep;
        this.spawnPlayerProjectile(w.wx, w.wy, w.angle + spread, {
          speed: def.projSpeed,
          radius: def.projRadius,
          damage: def.baseDamage * share * (isFlintEvo ? 0.72 : 1),
          tier: w.tier,
          critBonus: def.critBonus,
          knockback: def.knockback,
          weaponId: w.id,
          color: def.color,
          life: effRange / def.projSpeed + 0.15,
          pierce: isFlintEvo ? 2 : 0,
          homing: def.homing || 0,
          splashRadius: def.splashRadius || 0,
          clusterSplit: isStaffEvo,
          evoScale: isEvo ? 1.18 : 1,
          shape: def.id === 'talisman' ? 'talisman' : def.id === 'staff' ? 'orb' : 'slug',
        });
      }
    }
  }

  performMeleeArc(w, def, effRange) {
    // Slightly grander visual follow-through arc (+16%) for wild martial-arts sweep!
    const visHalf = def.arc * 0.58;
    const startAngle = w.angle - visHalf;
    const endAngle = w.angle + visHalf;
    const isFlame = w.tier >= 3 || this.mutations.has('crimson_blossom');
    const swingDir = w.swingDir || 1;
    const drops = [];
    for (let k = 0; k < 12; k++) {
      drops.push({
        u: 0.14 + (k / 12) * 0.84 + rand(-0.04, 0.04),
        rOff: rand(6, 36),
        rx: rand(4.5, 11.5),
        ry: rand(1.6, 3.6),
        vermilion: k % 4 === 2 || (isFlame && k % 2 === 0),
        gold: w.tier >= 3 && k % 3 === 0,
      });
    }
    this.slashes.push({
      type: 'arc',
      x: this.player.x,
      y: this.player.y,
      radius: effRange,
      startAngle,
      endAngle,
      swingDir,
      seed: Math.random() * 100,
      drops,
      alpha: 1,
      tier: w.tier,
      isFlame,
    });

    // Paint lingering sumi-ink dry-brush mark on Xuan paper
    this.cb.onDecal?.({
      type: 'slash',
      x: this.player.x + Math.cos(w.angle) * (effRange * 0.62),
      y: this.player.y + Math.sin(w.angle) * (effRange * 0.62),
      angle: w.angle + Math.PI / 2,
      len: effRange * 1.05,
      width: 6.4,
      color: isFlame ? 'rgba(214, 51, 36, 0.18)' : 'rgba(20, 18, 16, 0.17)',
    });
    // Spray wild Sumi-Ink & Vermilion/Gold droplets along the brush sweep
    const tipX = this.player.x + Math.cos(w.angle) * (effRange * 0.90);
    const tipY = this.player.y + Math.sin(w.angle) * (effRange * 0.90);
    this.spawnParticles(tipX, tipY, 8, '#141210', 220, w.angle + swingDir * 0.45, true);
    this.spawnParticles(tipX, tipY, 5, isFlame ? '#EAB844' : '#D63324', 235, w.angle + swingDir * 0.3, true);

    for (const e of [...this.enemies]) {
      if (e.hp <= 0) continue;
      const d = dist(this.player.x, this.player.y, e.x, e.y);
      if (d <= effRange + e.radius) {
        const ang = Math.atan2(e.y - this.player.y, e.x - this.player.x);
        const diff = Math.abs(Math.atan2(Math.sin(ang - w.angle), Math.cos(ang - w.angle)));
        if (diff <= def.arc * 0.58) {
          const { dmg, isCrit } = this.calcDamage(def.baseDamage, w.tier, def.critBonus);
          this.damageEnemy(e, dmg, isCrit, Math.cos(ang) * def.knockback, Math.sin(ang) * def.knockback, false, w.id);
        }
      }
    }
  }

  performMeleeThrust(w, def, effRange) {
    const ex = w.wx + Math.cos(w.angle) * effRange;
    const ey = w.wy + Math.sin(w.angle) * effRange;
    this.slashes.push({
      type: 'thrust',
      x1: w.wx,
      y1: w.wy,
      x2: ex,
      y2: ey,
      alpha: 1,
      tier: w.visualTier || w.tier,
      seed: Math.random() * 100,
    });
    this.spawnParticles(ex, ey, 6, '#F7C12D', 180, w.angle, true);

    const dx = Math.cos(w.angle);
    const dy = Math.sin(w.angle);
    for (const e of [...this.enemies]) {
      if (e.hp <= 0) continue;
      const px = e.x - w.wx;
      const py = e.y - w.wy;
      const proj = px * dx + py * dy;
      if (proj >= -10 && proj <= effRange + e.radius) {
        const perp = Math.abs(px * -dy + py * dx);
        if (perp <= e.radius + 22) {
          const { dmg, isCrit } = this.calcDamage(def.baseDamage, w.tier, def.critBonus);
          this.damageEnemy(e, dmg, isCrit, dx * def.knockback, dy * def.knockback, false, w.id);
        }
      }
    }
  }

  fireBrimstoneBeam(x, y, angle, baseDmg, tier, weaponId) {
    const len = 1100;
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    this.beams.push({ x1: x, y1: y, x2, y2, alpha: 1, width: 22 });
    this.addCameraImpact(3.2, 1.01, 0, false);
    sound.laser();

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (const e of [...this.enemies]) {
      if (e.hp <= 0) continue;
      const px = e.x - x;
      const py = e.y - y;
      const proj = px * dx + py * dy;
      if (proj >= 0 && proj <= len) {
        const perp = Math.abs(px * -dy + py * dx);
        if (perp <= e.radius + 18) {
          const { dmg, isCrit } = this.calcDamage(baseDmg, tier, 0.15);
          this.damageEnemy(e, dmg, isCrit, dx * 160, dy * 160, false, weaponId);
        }
      }
    }
  }

  spawnPlayerProjectile(x, y, angle, opts) {
    const hasPierce = this.mutations.has('piercing');
    const hasRicochet = this.mutations.has('ricochet');
    const hasHoming = this.mutations.has('homing');

    const { dmg, isCrit } = this.calcDamage(opts.damage, opts.tier || 1, opts.critBonus || 0);

    this.projectiles.push({
      x,
      y,
      vx: Math.cos(angle) * opts.speed,
      vy: Math.sin(angle) * opts.speed,
      speed: opts.speed,
      radius: opts.radius || 6,
      dmg,
      isCrit,
      knockback: opts.knockback || 100,
      weaponId: opts.weaponId,
      color: hasHoming ? '#6D3B8E' : (opts.color || '#D63324'),
      life: opts.life || 1.2,
      maxLife: opts.life || 1.2,
      pierce: (opts.pierce || 0) + (hasPierce ? 2 : 0),
      bounces: hasRicochet ? 2 : 0,
      homing: (opts.homing || 0) + (hasHoming ? 5.8 : 0),
      splashRadius: opts.splashRadius || 0,
      boomerang: Boolean(opts.boomerang),
      hoverSpin: Boolean(opts.hoverSpin),
      spinTick: 0,
      clusterSplit: Boolean(opts.clusterSplit),
      evoScale: opts.evoScale || 1,
      isSplit: Boolean(opts.isSplit),
      shape: opts.shape || 'slug',
      hitIds: new Set(),
      trail: [],
      age: 0,
    });
  }

  // Isaac Orbital Shields (护身金珠: 2 beads, brief block CD so you still need to dodge dense barrages!)
  updateOrbitals(dt) {
    if (!this.mutations.has('orbitals')) return;
    this.orbitalAngle += dt * 3.8;
    this.orbitalBlockCd = Math.max(0, (this.orbitalBlockCd || 0) - dt);
    const p = this.player;
    const count = 2;
    const radius = 74;

    for (let i = 0; i < count; i++) {
      const ang = this.orbitalAngle + (i / count) * Math.PI * 2;
      const ox = p.x + Math.cos(ang) * radius;
      const oy = p.y + Math.sin(ang) * radius;

      // Destroy incoming enemy bullets with brief internal CD
      if (this.orbitalBlockCd <= 0) {
        for (let b = this.enemyBullets.length - 1; b >= 0; b--) {
          const eb = this.enemyBullets[b];
          if (dist(ox, oy, eb.x, eb.y) < 16 + eb.radius) {
            this.spawnParticles(eb.x, eb.y, 5, '#C9963B', 110);
            this.enemyBullets.splice(b, 1);
            this.orbitalBlockCd = 0.24;
            break;
          }
        }
      }

      // Damage touching enemies
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        if (!e.orbHitCd || e.orbHitCd <= 0) {
          if (dist(ox, oy, e.x, e.y) < 14 + e.radius) {
            e.orbHitCd = 0.35;
            const { dmg, isCrit } = this.calcDamage(14 + this.wave * 2, 1, 0.05);
            this.damageEnemy(e, dmg, isCrit, (e.x - p.x) * 2.5, (e.y - p.y) * 2.5);
          }
        }
      }
    }
  }

  // ==================== PROJECTILES & MUTATION SYNERGIES ====================
  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      pr.life -= dt;

      // Keep crisp motion trail
      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 7) pr.trail.shift();

      // Boomerang return curve (with Tier-4 【乾坤悬绞】 hover-shred apex!)
      if (pr.boomerang) {
        if (pr.hoverSpin && pr.age >= 0.42 && pr.age < 1.62) {
          pr.vx *= Math.pow(0.03, dt);
          pr.vy *= Math.pow(0.03, dt);
          pr.spinTick = (pr.spinTick || 0) + dt;
          if (pr.spinTick >= 0.18) {
            pr.spinTick -= 0.18;
            pr.hitIds.clear();
            this.spawnParticles(pr.x, pr.y, 4, '#EAB844', 150);
          }
        } else if (pr.age > (pr.hoverSpin ? 1.62 : 0.45)) {
          const angToP = Math.atan2(this.player.y - pr.y, this.player.x - pr.x);
          pr.vx += Math.cos(angToP) * 1450 * dt;
          pr.vy += Math.sin(angToP) * 1450 * dt;
          const spd = Math.hypot(pr.vx, pr.vy);
          if (spd > pr.speed * 1.15) {
            pr.vx = (pr.vx / spd) * pr.speed * 1.15;
            pr.vy = (pr.vy / spd) * pr.speed * 1.15;
          }
          if (pr.age > (pr.hoverSpin ? 1.85 : 0.7) && dist(pr.x, pr.y, this.player.x, this.player.y) < 28) {
            pr.life = 0;
          }
        }
      }

      // Homing steering (紫冥索敌 / 追魂符) — squared-distance fast rejection (zero sqrt in inner loop)
      if (pr.homing > 0 && !pr.boomerang && this.enemies.length > 0) {
        let best = null;
        let bestD2 = 320 * 320;
        const enemies = this.enemies;
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          if (!e || e.hp <= 0 || pr.hitIds.has(e.uid)) continue;
          const dx = e.x - pr.x;
          const dy = e.y - pr.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = e;
          }
        }
        if (best) {
          const curAng = Math.atan2(pr.vy, pr.vx);
          const targetAng = Math.atan2(best.y - pr.y, best.x - pr.x);
          const delta = Math.atan2(Math.sin(targetAng - curAng), Math.cos(targetAng - curAng));
          const newAng = curAng + clamp(delta, -pr.homing * dt, pr.homing * dt);
          const spd = Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(newAng) * spd;
          pr.vy = Math.sin(newAng) * spd;
        }
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Arena wall & Phoenix Hall podium collision / Ricochet (金石弹墙)
      let hitWall = false;
      if (pr.x < 28 || pr.x > ARENA_W - 28) {
        if (pr.bounces > 0) {
          pr.vx = -pr.vx;
          pr.x = clamp(pr.x, 30, ARENA_W - 30);
          pr.bounces--;
          pr.dmg = Math.round(pr.dmg * 1.28);
          pr.hitIds.clear();
          this.spawnParticles(pr.x, pr.y, 5, '#C9963B', 130);
        } else {
          hitWall = true;
        }
      }
      if (pr.y < 28 || pr.y > ARENA_H - 28) {
        if (pr.bounces > 0) {
          pr.vy = -pr.vy;
          pr.y = clamp(pr.y, 30, ARENA_H - 30);
          pr.bounces--;
          pr.dmg = Math.round(pr.dmg * 1.28);
          pr.hitIds.clear();
          this.spawnParticles(pr.x, pr.y, 5, '#C9963B', 130);
        } else {
          hitWall = true;
        }
      }
      if (!hitWall && !pr.boomerang && !isInsideCourtyard(pr.x, pr.y, 14)) {
        if (pr.bounces > 0) {
          const pushed = clampToCourtyard(pr.x, pr.y, 18);
          if (Math.abs(pushed.x - pr.x) > Math.abs(pushed.y - pr.y)) pr.vx = -pr.vx;
          else pr.vy = -pr.vy;
          pr.x = pushed.x;
          pr.y = pushed.y;
          pr.bounces--;
          pr.dmg = Math.round(pr.dmg * 1.28);
          pr.hitIds.clear();
          this.spawnParticles(pr.x, pr.y, 5, '#C9963B', 130);
        } else {
          hitWall = true;
        }
      }

      if (hitWall || pr.life <= 0) {
        if (pr.splashRadius > 0) {
          this.triggerExplosion(pr.x, pr.y, pr.splashRadius, pr.dmg * 0.7, '#D63324', pr.weaponId);
          if (pr.clusterSplit && !pr.isSplit) this.spawnClusterEmbers(pr);
        }
        if (this.mutations.has('split_ink') && !pr.isSplit && !pr.boomerang) {
          this.spawnSplitInk(pr);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Enemy hit check (zero-allocation reverse scan + squared-distance fast rejection, safe under kills & mitosis pushes)
      let consumed = false;
      const enemies = this.enemies;
      for (let ei = enemies.length - 1; ei >= 0; ei--) {
        if (ei >= enemies.length) ei = enemies.length - 1;
        if (ei < 0) break;
        const e = enemies[ei];
        if (!e || e.hp <= 0) continue;
        if (pr.hitIds.has(e.uid)) continue;
        const dx = e.x - pr.x;
        const dy = e.y - pr.y;
        const rr = pr.radius + e.radius;
        if (dx * dx + dy * dy <= rr * rr) {
          pr.hitIds.add(e.uid);
          const spd = Math.hypot(pr.vx, pr.vy) || 1;
          // Ranged projectiles deal moderate knockback so enemies can still pressure stationary players!
          const rangedKb = pr.knockback * 0.45;
          this.damageEnemy(e, pr.dmg, pr.isCrit, (pr.vx / spd) * rangedKb, (pr.vy / spd) * rangedKb, false, pr.weaponId);

          if (pr.splashRadius > 0) {
            this.triggerExplosion(pr.x, pr.y, pr.splashRadius, pr.dmg * 0.65, '#D63324', pr.weaponId);
            if (pr.clusterSplit && !pr.isSplit) {
              pr.clusterSplit = false; // Trigger cluster burst once per parent orb
              this.spawnClusterEmbers(pr, e.uid);
            }
          }

          if (this.mutations.has('split_ink') && !pr.isSplit && !pr.boomerang) {
            this.spawnSplitInk(pr, e.uid);
          }

          if (pr.pierce > 0) {
            pr.pierce--;
          } else {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  spawnSplitInk(parentProj, ignoreEnemyUid = null) {
    if (this.projectiles.length > 260) return;
    const baseAng = Math.atan2(parentProj.vy, parentProj.vx);
    const angles = [baseAng + 2.2, baseAng - 2.2];
    for (const ang of angles) {
      const child = {
        x: parentProj.x,
        y: parentProj.y,
        vx: Math.cos(ang) * 430,
        vy: Math.sin(ang) * 430,
        speed: 430,
        radius: 4.5,
        dmg: Math.max(3, Math.round(parentProj.dmg * 0.4)),
        isCrit: false,
        knockback: 35,
        weaponId: parentProj.weaponId,
        color: this.mutations.has('homing') ? '#6D3B8E' : '#161412',
        life: 0.55,
        maxLife: 0.55,
        pierce: this.mutations.has('piercing') ? 1 : 0,
        bounces: this.mutations.has('ricochet') ? 1 : 0,
        homing: this.mutations.has('homing') ? 5.2 : 0,
        splashRadius: 0,
        boomerang: false,
        isSplit: true,
        shape: 'droplet',
        hitIds: new Set(ignoreEnemyUid ? [ignoreEnemyUid] : []),
        trail: [],
        age: 0,
      };
      this.projectiles.push(child);
    }
  }

  // Tier-4 Staff Evolution 【丹火九环爆】: spawns 4 radial mini explosive embers around blast
  spawnClusterEmbers(parentProj, ignoreEnemyUid = null) {
    if (this.projectiles.length > 260) return;
    const baseAng = Math.random() * Math.PI * 0.5;
    for (let k = 0; k < 4; k++) {
      const ang = baseAng + (k / 4) * Math.PI * 2;
      this.projectiles.push({
        x: parentProj.x,
        y: parentProj.y,
        vx: Math.cos(ang) * 290,
        vy: Math.sin(ang) * 290,
        speed: 290,
        radius: 6,
        dmg: Math.max(6, Math.round(parentProj.dmg * 0.42)),
        isCrit: false,
        knockback: 75,
        weaponId: parentProj.weaponId,
        color: '#FF7B29',
        life: 0.42,
        maxLife: 0.42,
        pierce: 0,
        bounces: 0,
        homing: 0,
        splashRadius: 42,
        boomerang: false,
        hoverSpin: false,
        spinTick: 0,
        clusterSplit: false,
        evoScale: 0.78,
        isSplit: true,
        shape: 'orb',
        hitIds: new Set(ignoreEnemyUid ? [ignoreEnemyUid] : []),
        trail: [],
        age: 0,
      });
    }
  }

  triggerExplosion(x, y, radius, dmg, color = '#D63324', weaponId) {
    sound.explode();
    this.slashes.push({ type: 'ring', x, y, radius, maxRadius: radius, alpha: 1, color });
    this.spawnParticles(x, y, 14, color, 200);
    this.cb.onDecal?.({ type: 'splatter', x, y, r: radius * 0.55, color: 'rgba(214, 51, 36, 0.16)' });

    for (const e of [...this.enemies]) {
      if (!e || e.hp <= 0) continue;
      const d = dist(x, y, e.x, e.y);
      if (d <= radius + e.radius) {
        const ang = Math.atan2(e.y - y, e.x - x);
        this.damageEnemy(e, Math.max(2, Math.round(dmg)), false, Math.cos(ang) * 180, Math.sin(ang) * 180, true, weaponId);
      }
    }
  }

  // Mid-wave dramatic beast encirclement surge!
  triggerMidWaveSurge() {
    sound.taiko(true);
    const midElites = this.waveCfg?.midElites || 0;
    this.cb.onBanner?.(midElites > 0 ? '鬼将入阵 · 妖众合围' : '妖众增援');
    const count = Math.min(6, 3 + Math.floor(this.wave * 0.4));
    const maxSpitters = Math.min(5, 2 + Math.floor(this.wave * 0.5));
    let curSpitters = this.enemies.filter((e) => e.kind === 'spitter').length +
      this.spawnMarkers.filter((m) => m.kind === 'spitter').length;
    const ringR = 370;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.2, 0.2);
      const pos = clampToCourtyard(this.player.x + Math.cos(a) * ringR, this.player.y + Math.sin(a) * ringR, 64);
      let kind = (i % 3 === 0 && curSpitters < maxSpitters) ? 'spitter' : (i % 3 === 1 ? 'dasher' : pick(this.waveCfg.pool));
      if (kind === 'spitter' && curSpitters >= maxSpitters) kind = 'dasher';
      if (kind === 'spitter') curSpitters++;
      this.queueEnemySpawn(kind, pos.x, pos.y);
    }
    for (let i = 0; i < midElites; i++) {
      const a = rand(0, Math.PI * 2);
      const pos = clampToCourtyard(this.player.x + Math.cos(a) * 410, this.player.y + Math.sin(a) * 320, 84);
      this.queueEnemySpawn('elite', pos.x, pos.y);
    }
  }

  // Anti-AFK Telegraphed Crimson Ink-Strike Zones (Wave 2+: forces continuous movement!)
  updateHazards(dt) {
    const cfg = this.waveCfg;
    if (!cfg) return;

    if (this.wave >= 2 && !this.freezeSpawns) {
      this.hazardTimer -= dt;
      if (this.shrineTrial !== 'active' && this.hazardTimer <= 0 && this.waveTimeLeft > 1.5) {
        this.hazardTimer = cfg.hazardInterval;
        const p = this.player;
        const count = this.wave >= 7 ? 3 : this.wave >= 4 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const ox = i === 0 ? 0 : rand(-140, 140);
          const oy = i === 0 ? 0 : rand(-140, 140);
          const hPos = clampToCourtyard(p.x + ox, p.y + oy, 64);
          this.hazards.push({
            x: hPos.x,
            y: hPos.y,
            r: 58,
            timer: this.enemyWindup.curse,
            maxTimer: this.enemyWindup.curse,
            dmg: Math.round(16 * cfg.dmgMult),
          });
        }
      }
    }

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.timer -= dt;
      if (h.timer <= 0) {
        sound.explode();
        this.slashes.push({ type: 'ring', x: h.x, y: h.y, radius: h.r, maxRadius: h.r, alpha: 1, color: '#D63324' });
        this.spawnParticles(h.x, h.y, 12, '#D63324', 210);
        this.cb.onDecal?.({ type: 'splatter', x: h.x, y: h.y, r: h.r * 0.55, vermilion: true, color: 'rgba(214, 51, 36, 0.22)' });
        const radius = h.r + this.player.radius - 6;
        this.tryPrecisionDodge(h.x, h.y, h.x, h.y, radius);
        if (dist(h.x, h.y, this.player.x, this.player.y) <= radius) {
          this.damagePlayer(h.dmg, h.source || '朱砂咒阵');
          if (this.state === 'gameover') return;
        }
        this.hazards.splice(i, 1);
      }
    }
  }

  // ==================== ENEMIES & AI-DIRECTOR WAVE SPAWNING ====================
  updateSpawning(dt) {
    const cfg = this.waveCfg;
    const dm = this.director?.lastMetrics || { spawnRateMult: 1, targetMaxEnemies: 42, rhythm: 'push' };
    if (!this.freezeSpawns && this.dodgePracticeTime <= 0) this.spawnTimer -= dt * Math.max(0.55, dm.spawnRateMult);
    const maxCap = Math.min(40, Math.max(12, dm.targetMaxEnemies || 32));
    // Include pending spawnMarkers in cap so AoE screen-clears never cause runaway 500-mob queues & 9000-gold snowballs!
    const totalActive = this.enemies.length + this.spawnMarkers.length;
    if (!this.freezeSpawns && this.dodgePracticeTime <= 0 && this.spawnTimer <= 0 && this.waveTimeLeft > 1.5 && totalActive < maxCap) {
      this.spawnTimer = Math.max(0.36, cfg.spawnInterval);
      const rawBatch = this.shrineTrial === 'active' || dm.rhythm === 'breather'
        ? 1
        : (this.wave >= 8 ? 3 : this.wave >= 3 ? 2 : 1);
      const batch = Math.min(rawBatch, Math.max(1, maxCap - totalActive));
      // Keep a lively squad of ranged spitters on screen without letting them snowball into an undodgeable sniper wall!
      const maxSpitters = Math.min(5, 2 + Math.floor(this.wave * 0.5));
      let curSpitters = this.enemies.filter((e) => e.kind === 'spitter').length +
        this.spawnMarkers.filter((m) => m.kind === 'spitter').length;
      for (let i = 0; i < batch; i++) {
        // During breather windows, keep meaningful ranged pressure alongside fodder mobs!
        let kind = dm.rhythm === 'breather' && Math.random() < 0.45
          ? (Math.random() < 0.45 ? 'spitter' : 'imp')
          : pick(cfg.pool);
        if (kind === 'spitter' && curSpitters >= maxSpitters) {
          kind = this.wave >= 4 && Math.random() < 0.38 ? 'brute' : (Math.random() < 0.5 ? 'dasher' : 'imp');
        }
        if (kind === 'spitter') curSpitters++;
        this.queueEnemySpawn(kind);
      }
    }

    for (let i = this.spawnMarkers.length - 1; i >= 0; i--) {
      const m = this.spawnMarkers[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        this.spawnEnemy(m.kind, m.x, m.y, m.lesson, m.opts);
        this.spawnMarkers.splice(i, 1);
      }
    }
  }

  queueEnemySpawn(kind, forceX = null, forceY = null, lesson = false, opts = null) {
    let x = forceX;
    let y = forceY;
    if (x === null || y === null) {
      for (let tries = 0; tries < 16; tries++) {
        const candX = rand(80, ARENA_W - 80);
        const candY = rand(60, ARENA_H - 80);
        if (isInsideCourtyard(candX, candY, 54) && dist(candX, candY, this.player.x, this.player.y) > 220) {
          x = candX;
          y = candY;
          break;
        }
      }
      if (x === null || y === null) {
        const safe = clampToCourtyard(rand(120, ARENA_W - 120), rand(300, ARENA_H - 80), 56);
        x = safe.x;
        y = safe.y;
      }
    }
    const delay = kind === 'boss' ? 1.1 : 0.72;
    this.spawnMarkers.push({ kind, x, y, timer: delay, maxTimer: delay, lesson, opts });
  }

  spawnEnemy(kind, x, y, lesson = false, opts = null) {
    const cfg = this.waveCfg;
    const templates = {
      imp:     { name: '噬墨妖猫', hp: 30,   speed: 142, radius: 17, dmg: 9,  gold: 2, xp: 5,   shape: 'diamond' },
      spitter: { name: '鬼面赤灯笼', hp: 34,  speed: 100, radius: 17, dmg: 9,  gold: 3, xp: 8,   shape: 'eye', shootCd: rand(1.75, 2.55) },
      dasher:  { name: '冲阵牛妖', hp: 44,   speed: 118, radius: 19, dmg: 12, gold: 3, xp: 8,   shape: 'arrow', dashCd: rand(1.75, 2.60) },
      mitosis: { name: '墨眼史莱姆', hp: 58,  speed: 102, radius: 21, dmg: 11, gold: 4, xp: 10,  shape: 'hex' },
      mini:    { name: '小墨猫仔', hp: 18,   speed: 175, radius: 10, dmg: 8,  gold: 1, xp: 3,   shape: 'circle' },
      brute:   { name: '赤鬼力士', hp: 150,  speed: 82,  radius: 28, dmg: 17, gold: 7, xp: 16,  shape: 'square' },
      elite:   { name: '赤甲大鬼将', hp: 820,  speed: 116, radius: 34, dmg: 25, gold: 28, xp: 50, shape: 'elite', shootCd: 1.85, dashCd: 5.8 },
      boss:    { name: this.wave < 10 ? '无面墨尊·分身' : '无面墨尊', hp: 3300, speed: 110, radius: 46, dmg: 32, gold: 80, xp: 120, shape: 'boss', shootCd: 1.35, dashCd: 4.8, phase: 0 },
    };

    const shrineBoss = kind === 'boss' && this.wave === 10 && this.shrineTrial === 'active';
    const t = shrineBoss
      ? { ...templates.boss, name: '古佛·无相', hp: 3700, speed: 101, shootCd: 1.8 }
      : templates[kind] || templates.imp;
    const dm = this.director?.lastMetrics || { hpScale: 1, speedMult: 1 };
    // Boss & Elite normalize cleanly to 1.0x at baseline hpScale=1.0, scaling up against snowballed builds!
    const dirHpMult = (kind === 'boss' || kind === 'elite')
      ? Math.max(0.95, 0.45 + (dm.hpScale || 1) * 0.55)
      : (dm.hpScale || 1);
    const isBounty = Boolean(opts?.bounty && kind === 'elite');
    const bossScale = kind === 'boss' ? (cfg.bossHpScale || 1.0) : 1.0;
    const scaledHp = Math.max(8, Math.round(t.hp * bossScale * cfg.hpMult * dirHpMult * (isBounty ? 1.18 : 1.0)));
    const e = {
      uid: this.nextUid++,
      kind,
      name: isBounty ? '金甲鬼将' : t.name,
      bountyElite: isBounty,
      shrineBoss,
      phase2Triggered: false,
      shrineCastCount: 0,
      x,
      y,
      vx: 0,
      vy: 0,
      kbx: 0,
      kby: 0,
      radius: t.radius,
      hp: scaledHp,
      maxHp: scaledHp,
      speed: (t.speed + Math.min(55, this.wave * 4.5)) * (cfg.speedMult || 1) * (dm.speedMult || 1),
      dmg: Math.round(t.dmg * cfg.dmgMult * (isBounty ? 1.12 : 1.0)),
      gold: Math.max(1, Math.round(t.gold * (cfg.goldMult || 1))),
      xp: t.xp,
      shape: t.shape,
      hitFlash: 0,
      hitStun: 0,
      hitJitter: 0,
      pendingKbx: 0,
      pendingKby: 0,
      squash: 1,
      orbHitCd: 0,
      shootCd: t.shootCd || 0,
      dashCd: lesson ? 0.15 : t.dashCd || 0,
      skillCd: kind === 'elite' ? 2.4 : kind === 'boss' ? 2.2 : 0,
      skillCycle: 0,
      skillState: null,
      skillTimer: 0,
      skillMaxTimer: 0,
      whirlHitCd: 0,
      afterimageCd: 0,
      inkTrailTimer: 0,
      dashChainLeft: 0,
      iaidoComboLeft: 0,
      iaidoStepTimer: 0,
      buddhaWaveLeft: 0,
      buddhaWaveTimer: 0,
      stealthAlpha: 1,
      untargetable: false,
      lesson,
      telegraph: 0,
      dashVx: 0,
      dashVy: 0,
      dashActive: 0,
      dashDuration: kind === 'boss' ? 0.50 : 0.40,
      spin: rand(0, Math.PI * 2),
      faceDir: this.player.x < x ? -1 : 1,
      walkFrame: 0,
      spiralAngle: 0,
      // Sumi-Ink Elemental Statuses (断墨流血 / 灼朱焚烧 / 缚魂迟缓)
      bleedStacks: 0,
      bleedTimer: 0,
      burnStacks: 0,
      burnTimer: 0,
      bindTimer: 0,
      statusTick: 0.45,
      reactionCd: 0,
    };

    this.enemies.push(e);
    if (kind === 'boss' || (kind === 'elite' && this.bossRef?.kind !== 'boss')) {
      this.bossRef = e;
    }
  }

  updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.hitJitter = Math.max(0, (e.hitJitter || 0) - dt);
      e.squash = (e.squash || 1) + (1 - (e.squash || 1)) * Math.min(1, dt * 16);
      e.orbHitCd = Math.max(0, e.orbHitCd - dt);

      // Local entity hit-stun freeze (Hades/Brotato secret: freezes ONLY the struck enemy for 45~65ms, then snaps knockback!)
      if (e.hitStun > 0) {
        e.hitStun -= dt;
        if (e.hitStun <= 0) {
          e.kbx += e.pendingKbx || 0;
          e.kby += e.pendingKby || 0;
          e.pendingKbx = 0;
          e.pendingKby = 0;
        }
        continue;
      }

      e.spin += dt * 2.4;

      const charging = e.dashActive > 0;
      const practiceBull = e.lesson && this.dodgePracticeTime > 0;
      const ang = Math.atan2(p.y - e.y, p.x - e.x);
      const d = dist(e.x, e.y, p.x, p.y);
      const bSpdMult = this.waveCfg?.bulletSpeedMult || 1;

      if (e.kind === 'spitter') {
        // Agile skirmishing ranged lantern: engages within playable range (175..285px) and strafes laterally so hunting them feels great!
        const moveFactor = d > 285 ? 1.0 : d < 175 ? -0.52 : 0.12;
        const strafeDir = (e.uid % 2 === 0 ? 1 : -1) * (d <= 320 ? 0.44 : 0.14);
        e.vx = (Math.cos(ang) * moveFactor + Math.cos(ang + Math.PI * 0.5) * strafeDir) * e.speed;
        e.vy = (Math.sin(ang) * moveFactor + Math.sin(ang + Math.PI * 0.5) * strafeDir) * e.speed;
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 590) {
          const cdBase = Math.max(1.62, 2.30 - this.wave * 0.05);
          e.shootCd = rand(cdBase, cdBase + 0.65);
          if (this.wave >= 7) {
            for (const s of [-0.24, 0, 0.24]) this.spawnEnemyBullet(e, ang + s, 250 * bSpdMult, e.dmg, 7.5);
          } else if (this.wave >= 4) {
            for (const s of [-0.15, 0.15]) this.spawnEnemyBullet(e, ang + s, 240 * bSpdMult, e.dmg, 7.5);
          } else {
            this.spawnEnemyBullet(e, ang, 232 * bSpdMult, e.dmg, 7.5);
          }
        }
      } else if (e.kind === 'dasher') {
        if (e.dashActive > 0) {
          e.dashActive -= dt;
          e.vx = e.dashVx;
          e.vy = e.dashVy;
        } else if (e.telegraph > 0) {
          e.telegraph -= dt;
          e.vx *= 0.82;
          e.vy *= 0.82;
          if (e.telegraph <= 0) {
            e.dashActive = e.dashDuration;
          }
        } else {
          // Give each practice charge a visible run-up, including after a missed attempt.
          const move = !practiceBull || d > 155 ? 1 : d < 132 ? -0.85 : 0;
          e.vx = Math.cos(ang) * e.speed * move;
          e.vy = Math.sin(ang) * e.speed * move;
          e.dashCd -= dt;
          const inChargeRange = practiceBull ? d >= 122 && d < 220 : d < 420;
          if (e.dashCd <= 0 && inChargeRange) {
            e.dashCd = practiceBull ? 3.2 : rand(1.9, 2.8);
            e.telegraph = practiceBull ? 0.86 : this.enemyWindup.dasher;
            e.chargeResolved = false;
            if (practiceBull) this.cb.onBanner?.('等牛妖冲到身前，再横移按空格或点「闪」');
            const bullSpd = (practiceBull ? 590 : 665) * (this.waveCfg?.speedMult || 1);
            e.dashVx = Math.cos(ang) * bullSpd;
            e.dashVy = Math.sin(ang) * bullSpd;
          }
        }
      } else if (e.kind === 'elite' || e.kind === 'boss') {
        const rage = e.hp < e.maxHp * 0.5;
        // 1. Active Signature Skill States (Slam / Whirlwind / Iaido Cross-Slash)
        if (e.skillState) {
          e.skillTimer -= dt;
          if (e.skillState === 'slam_windup') {
            e.vx *= 0.78;
            e.vy *= 0.78;
            e.squash = 1.0 + (1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer))) * 0.24;
            if (e.skillTimer <= 0) {
              // Heavy seismic slam impact -> expanding dodgeable shockwave ring!
              e.skillState = 'slam_recover';
              e.skillMaxTimer = 0.42;
              e.skillTimer = 0.42;
              e.squash = 0.68;
              this.addCameraImpact(6.5, 1.022, 0.02, true);
              sound.explode();
              this.spawnParticles(e.x, e.y, 18, e.bountyElite ? '#F7C12D' : '#D63324', 280);
              this.cb.onDecal?.({ type: 'splatter', x: e.x, y: e.y, r: 58, vermilion: true, color: 'rgba(214, 51, 36, 0.24)' });
              this.enemyShockwaves.push({
                x: e.x,
                y: e.y,
                r: 28,
                maxR: rage ? 355 : 315,
                speed: rage ? 305 : 265,
                band: 24,
                dmg: Math.round(e.dmg * 0.88),
                color: e.bountyElite ? '#F7C12D' : '#E23728',
                source: `${e.name} · 震地`,
                sourceEnemy: e,
                hitPlayer: false,
                precisionDodged: false,
              });
              // Bounty Elite signature greed twist: scatters tempting gold coins + delayed golden mine ring!
              if (e.bountyElite) {
                for (let g = 0; g < 3; g++) {
                  const ga = (g / 3) * Math.PI * 2 + rand(-0.3, 0.3);
                  const gPos = clampToCourtyard(e.x + Math.cos(ga) * 96, e.y + Math.sin(ga) * 96, 60);
                  this.pickups.push({ type: 'gold', x: gPos.x, y: gPos.y, value: 3, xp: 0, magnet: false });
                }
                this.hazards.push({
                  x: e.x,
                  y: e.y,
                  r: 96,
                  timer: 1.05,
                  maxTimer: 1.05,
                  dmg: Math.round(e.dmg * 1.1),
                  source: '金甲鬼将 · 金雷',
                });
              }
            }
          } else if (e.skillState === 'slam_recover') {
            e.vx *= 0.8;
            e.vy *= 0.8;
            if (e.skillTimer <= 0) e.skillState = null;
          } else if (e.skillState === 'whirl_windup') {
            e.vx *= 0.78;
            e.vy *= 0.78;
            if (e.skillTimer <= 0) {
              e.skillState = 'whirl_active';
              e.skillMaxTimer = rage ? 2.35 : 2.05;
              e.skillTimer = e.skillMaxTimer;
              e.whirlHitCd = 0;
              sound.slash(6);
            }
          } else if (e.skillState === 'whirl_active') {
            // Spinning whirlwind: advances steadily, pulls player gently inward, deals periodic spin hits (precision-dodgeable!)
            e.vx = Math.cos(ang) * e.speed * 0.84;
            e.vy = Math.sin(ang) * e.speed * 0.84;
            e.spin += dt * 16;
            if (d > 48 && d < 225 && p.dashTime <= 0) {
              const pull = 58 * dt;
              const pulled = clampToCourtyard(p.x - Math.cos(ang) * pull, p.y - Math.sin(ang) * pull, 44);
              p.x = pulled.x;
              p.y = pulled.y;
            }
            e.whirlHitCd = Math.max(0, (e.whirlHitCd || 0) - dt);
            const whirlR = 114 + p.radius;
            if (this.precisionDash && !e.whirlPrecisionDodged) {
              if (this.tryPrecisionDodge(e.x, e.y, e.x, e.y, whirlR + 18, false, false, e, 'blade')) {
                e.whirlPrecisionDodged = true;
              }
            }
            if (e.whirlHitCd <= 0 && d <= whirlR) {
              e.whirlHitCd = 0.52;
              this.damagePlayer(Math.round(e.dmg * 0.72), `${e.name} · 旋风`);
              if (this.state === 'gameover') return;
            }
            // Spawn rapid spinning crimson afterimages & swirling sumi-ink wind droplets!
            e.afterimageCd = (e.afterimageCd || 0) - dt;
            if (e.afterimageCd <= 0) {
              e.afterimageCd = 0.065;
              if (this.enemyAfterimages.length > 24) this.enemyAfterimages.shift();
              this.enemyAfterimages.push({
                x: e.x,
                y: e.y,
                kind: e.kind,
                faceDir: (Math.floor(e.spin * 1.4) % 2 === 0) ? 1 : -1,
                alpha: 0.62,
                color: '#C92418',
              });
            }
            if (Math.random() < 0.45) {
              const pa = e.spin * 1.2 + rand(-0.4, 0.4);
              this.spawnParticles(e.x + Math.cos(pa) * 95, e.y + Math.sin(pa) * 95, 1, Math.random() < 0.5 ? '#141210' : '#D63324', 185, pa + Math.PI * 0.5, true);
            }
            if (e.skillTimer <= 0) {
              e.skillState = null;
              e.whirlPrecisionDodged = false;
            }
          } else if (e.skillState === 'iaido_windup') {
            // Beat 1: Crouching hand-on-hilt stance -> burst into ink shadows and start rapid multi-flash iaido!
            e.vx *= 0.72;
            e.vy *= 0.72;
            e.stealthAlpha = 1;
            e.untargetable = false;
            if (e.skillTimer <= 0) {
              e.skillState = 'iaido_vanish';
              const stepGap = e.iaidoStepGap || 0.34;
              const comboSteps = Math.max(1, e.iaidoComboLeft || 1);
              e.skillMaxTimer = stepGap * comboSteps + 0.16;
              e.skillTimer = e.skillMaxTimer;
              e.iaidoStepTimer = 0.04; // Fire first follow-up rapid flash almost immediately on vanish!
              e.stealthAlpha = 0;
              e.untargetable = true;
              this.spawnParticles(e.x, e.y, 20, '#141210', 260, null, true);
              this.spawnParticles(e.x, e.y, 12, '#E8261C', 240, null, true);
              this.enemyAfterimages.push({ x: e.x, y: e.y, kind: e.kind, faceDir: e.faceDir, alpha: 0.76, color: '#161312' });
            }
          } else if (e.skillState === 'iaido_vanish') {
            // Beat 2: Rapid multi-flash iaido slashes darting around the player while invisible in ink shadow!
            e.vx = 0;
            e.vy = 0;
            e.stealthAlpha = 0;
            e.untargetable = true;
            if ((e.iaidoComboLeft || 0) > 0) {
              e.iaidoStepTimer -= dt;
              if (e.iaidoStepTimer <= 0) {
                e.iaidoComboLeft--;
                e.iaidoStepTimer = e.iaidoStepGap || 0.34;
                this.spawnBossIaidoFlashBurst(e);
              }
            }
            if (e.skillTimer <= 0) {
              // Beat 3: Teleport behind/beside player in dramatic sheathing follow-through pose!
              const oldX = e.x;
              const oldY = e.y;
              const blinkAng = Math.atan2(p.y - oldY, p.x - oldX);
              const bPos = clampToCourtyard(p.x + Math.cos(blinkAng) * 168, p.y + Math.sin(blinkAng) * 168, 76);
              const targetX = bPos.x;
              const targetY = bPos.y;
              for (let k = 1; k <= 4; k++) {
                const u = k / 5;
                if (this.enemyAfterimages.length > 24) this.enemyAfterimages.shift();
                this.enemyAfterimages.push({
                  x: oldX + (targetX - oldX) * u,
                  y: oldY + (targetY - oldY) * u,
                  kind: e.kind,
                  faceDir: targetX >= p.x ? -1 : 1,
                  alpha: 0.28 + u * 0.48,
                  color: '#1A1414',
                });
              }
              e.x = targetX;
              e.y = targetY;
              e.faceDir = p.x >= e.x ? 1 : -1;
              e.stealthAlpha = 1;
              e.untargetable = false;
              e.skillState = 'iaido_recover';
              e.skillMaxTimer = 0.58;
              e.skillTimer = 0.58;
              e.squash = 1.28;
              this.spawnParticles(e.x, e.y, 16, '#141210', 220, null, true);
              this.spawnParticles(e.x, e.y, 12, '#E8261C', 240, null, true);
            }
          } else if (e.skillState === 'iaido_recover') {
            e.vx *= 0.8;
            e.vy *= 0.8;
            e.stealthAlpha = 1;
            e.untargetable = false;
            if (e.skillTimer <= 0) e.skillState = null;
          } else if (e.skillState === 'buddha_pulse') {
            // Hidden Shrine Boss Signature Skill ③: 如来万佛震环 (3 staggered golden lotus shockwaves!)
            e.vx *= 0.78;
            e.vy *= 0.78;
            e.buddhaWaveTimer -= dt;
            if (e.buddhaWaveLeft > 0 && e.buddhaWaveTimer <= 0) {
              e.buddhaWaveLeft--;
              e.buddhaWaveTimer = rage ? 0.44 : 0.54;
              const waveIdx = 3 - e.buddhaWaveLeft;
              sound.templeBell();
              this.addCameraImpact(5.5, 1.018, 0.015, false);
              this.spawnParticles(e.x, e.y, 16, '#F7C12D', 260);
              this.enemyShockwaves.push({
                x: e.x,
                y: e.y,
                r: 34,
                maxR: 460,
                speed: 255 + waveIdx * 36,
                band: 24,
                dmg: Math.round(e.dmg * 0.84),
                color: waveIdx % 2 === 0 ? '#E85334' : '#F7C12D',
                source: '古佛·无相 · 佛震',
                sourceEnemy: e,
                hitPlayer: false,
                precisionDodged: false,
              });
            }
            if (e.skillTimer <= 0 && e.buddhaWaveLeft <= 0) {
              e.skillState = null;
            }
          }
        } else if (e.dashActive > 0) {
          e.dashActive -= dt;
          e.vx = e.dashVx;
          e.vy = e.dashVy;
          // Boss Signature Skill ③: 疾风墨痕 · 滞燃连冲 (leaves delayed-detonation dark ink spots + 2nd chain lunge!)
          if (e.kind === 'boss' && !e.shrineBoss) {
            e.inkTrailTimer = (e.inkTrailTimer || 0) - dt;
            if (e.inkTrailTimer <= 0) {
              e.inkTrailTimer = 0.16;
              this.hazards.push({
                x: clamp(e.x, 64, ARENA_W - 64),
                y: clamp(e.y, 64, ARENA_H - 64),
                r: 38,
                timer: 1.12,
                maxTimer: 1.12,
                dmg: Math.round(e.dmg * 0.74),
                source: `${e.name} · 墨痕`,
                inkTrail: true,
              });
            }
            if (e.dashActive <= 0 && (e.dashChainLeft || 0) > 0) {
              // Chain immediately into a snappy reverse-angle 2nd dash!
              e.dashChainLeft--;
              e.telegraph = 0.32;
              e.chargeResolved = false;
              const reAng = Math.atan2(p.y - e.y, p.x - e.x);
              const dashSpd = rage ? 575 : 530;
              e.dashVx = Math.cos(reAng) * dashSpd;
              e.dashVy = Math.sin(reAng) * dashSpd;
              sound.slash(4);
            }
          }
        } else if (e.telegraph > 0) {
          e.telegraph -= dt;
          e.vx *= 0.8;
          e.vy *= 0.8;
          if (e.telegraph <= 0) {
            e.dashActive = e.dashDuration;
            e.inkTrailTimer = 0;
          }
        } else {
          e.vx = Math.cos(ang) * e.speed;
          e.vy = Math.sin(ang) * e.speed;
        }

        // Bosses always lunge (full Boss / rage chains a 2nd dash!); Elites unlock heavy charge from Wave 5 onward
        if (!e.skillState && (e.kind === 'boss' || this.wave >= 5)) {
          e.dashCd -= dt;
          if (e.dashCd <= 0 && e.telegraph <= 0 && e.dashActive <= 0 && d < 540) {
            e.dashCd = e.kind === 'boss' ? (rage ? 3.8 : 4.8) : (rage ? 5.2 : 6.4);
            e.telegraph = this.enemyWindup[e.kind];
            e.chargeResolved = false;
            const dashSpd = e.kind === 'boss' ? 520 : 440;
            e.dashVx = Math.cos(ang) * dashSpd;
            e.dashVy = Math.sin(ang) * dashSpd;
            if (e.kind === 'boss' && !e.shrineBoss) {
              e.dashChainLeft = (this.wave >= 10 || rage) ? 1 : 0;
            }
          }
        }

        // Signature Melee / Spatial Skill Scheduler for Elites & Regular Bosses!
        if (!e.skillState && e.telegraph <= 0 && e.dashActive <= 0 && !e.shrineBoss) {
          e.skillCd = (e.skillCd ?? 2.5) - dt;
          if (e.skillCd <= 0 && d < 660) {
            if (e.kind === 'elite') {
              const pickSlam = (e.skillCycle++ % 2 === 0);
              if (pickSlam) this.triggerEliteSlam(e);
              else this.triggerEliteWhirlwind(e);
              e.skillCd = rage ? 5.0 : 6.2;
            } else if (e.kind === 'boss') {
              // Ink Lord rotates between 3 epic signature skills:
              // 0 -> 连闪·无间居合斩, 1 -> 墨狱剑阵·四方封杀, 2 -> 疾风墨痕·二连瞬冲!
              const bossStep = e.skillCycle++ % 3;
              if (bossStep === 0) {
                this.triggerBossCrossSlash(e);
                e.skillCd = rage ? 4.4 : 5.4;
              } else if (bossStep === 1) {
                this.triggerBossSwordRing(e);
                e.skillCd = rage ? 4.2 : 5.0;
              } else {
                this.triggerBossChainDash(e);
                e.skillCd = rage ? 3.6 : 4.4;
              }
            }
          }
        }

        if (!e.skillState) {
          e.shootCd -= dt;
          if (e.shootCd <= 0) {
            if (e.kind === 'elite') {
              // Restrained fan volley (signature melee Slam & Whirlwind now carry the main combat identity!)
              e.shootCd = rage ? 2.65 : 3.25;
              const span = (rage && this.wave >= 7) ? 2 : 1;
              for (let k = -span; k <= span; k++) {
                this.spawnEnemyBullet(e, ang + k * 0.28, (rage ? 258 : 242) * bSpdMult, e.dmg, 8.5);
              }
            } else if (e.shrineBoss) {
              // Hidden Shrine Boss rotates cleanly across 3 iconic divine skills + light breathing volley:
              // 0 -> breathing volley, 1 -> 无相佛眼 3-mark (5-mark in rage), 2 -> 大日转轮 rotating beams, 3 -> 万佛震环 triple golden shockwaves!
              const step = e.shrineCastCount++ % 4;
              if (step === 0) {
                const spokes = rage ? 10 : 8;
                e.spiralAngle += 0.54;
                for (let k = 0; k < spokes; k++) {
                  this.spawnEnemyBullet(e, e.spiralAngle + k / spokes * Math.PI * 2, 222 * bSpdMult, e.dmg, 8.5);
                }
                e.shootCd = 1.55;
              } else if (step === 1) {
                const strikeAxis = ang + Math.PI / 2;
                const timer = 1.1;
                for (const offset of [-182, 0, 182]) {
                  const x = p.x + Math.cos(strikeAxis) * offset;
                  const y = p.y + Math.sin(strikeAxis) * offset;
                  if (x < 0 || x > ARENA_W || y < 0 || y > ARENA_H) continue;
                  this.hazards.push({ x, y, r: offset === 0 ? 74 : 61, timer,
                    maxTimer: timer, dmg: Math.round(e.dmg * 0.88), source: '无相佛眼' });
                }
                if (rage) {
                  // Cross-pattern 2 extra marks along forward/back axis in rage phase!
                  for (const offset of [-170, 170]) {
                    const x = p.x + Math.cos(ang) * offset;
                    const y = p.y + Math.sin(ang) * offset;
                    if (x < 40 || x > ARENA_W - 40 || y < 40 || y > ARENA_H - 40) continue;
                    this.hazards.push({ x, y, r: 58, timer: 1.25, maxTimer: 1.25, dmg: Math.round(e.dmg * 0.84), source: '无相佛眼' });
                  }
                }
                this.spawnKanjiBurst(e.x + (e.x > ARENA_W / 2 ? -94 : 94), e.y - 58, '照', '#AE701C', 24);
                sound.taiko(false);
                e.shootCd = rage ? 1.85 : 2.15;
              } else if (step === 2) {
                this.triggerShrineSolarBeams(e);
                e.shootCd = rage ? 4.2 : 4.8;
              } else {
                this.triggerShrineBuddhaWaves(e);
                e.shootCd = rage ? 3.0 : 3.6;
              }
            } else {
              // Boss breathing spiral (kept secondary to the 3 signature sword-saint skills!)
              e.shootCd = rage ? 2.45 : 3.05;
              e.spiralAngle += 0.52;
              const spokes = rage ? 9 : 7;
              for (let k = 0; k < spokes; k++) {
                const a = e.spiralAngle + (k / spokes) * Math.PI * 2;
                this.spawnEnemyBullet(e, a, (rage ? 250 : 225) * bSpdMult, e.dmg, 8.5);
              }
            }
          }
        }
      } else {
        e.vx = Math.cos(ang) * e.speed;
        e.vy = Math.sin(ang) * e.speed;
      }

      // Face the locked charge first, then self-propelled motion. Ignore knockback and tiny horizontal drift.
      const lockedCharge = charging || e.telegraph > 0 || e.dashActive > 0;
      const faceX = lockedCharge ? e.dashVx : e.vx;
      if (Math.abs(faceX) > 8) e.faceDir = Math.sign(faceX);

      // Soft separation between enemies (squared-distance fast reject; sqrt only on actual overlap)
      for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
        const o = this.enemies[j];
        if (!o) continue;
        const dx = e.x - o.x;
        const dy = e.y - o.y;
        const minD = e.radius + o.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < minD * minD) {
          const dd = Math.sqrt(d2);
          const push = (minD - dd) * 2.4;
          e.x += (dx / dd) * push * dt;
          e.y += (dy / dd) * push * dt;
        }
      }

      // Tick Sumi-Ink Elemental Statuses (断墨 / 灼朱 / 缚魂)
      e.reactionCd = Math.max(0, (e.reactionCd || 0) - dt);
      if (e.bleedTimer > 0) {
        e.bleedTimer -= dt;
        if (e.bleedTimer <= 0) e.bleedStacks = 0;
      }
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        if (e.burnTimer <= 0) e.burnStacks = 0;
      }
      if (e.bindTimer > 0) e.bindTimer = Math.max(0, e.bindTimer - dt);

      if (e.bleedStacks > 0 || e.burnStacks > 0) {
        e.statusTick -= dt;
        if (e.statusTick <= 0) {
          e.statusTick = 0.45;
          const dotDmg = Math.max(2, Math.round((e.bleedStacks * 5 + e.burnStacks * 6) * (1 + this.wave * 0.16)));
          e.hp -= dotDmg;
          this.totalDamage += dotDmg;
          this.director.recordDamage(dotDmg);
          if (e.hp <= 0) {
            this.killEnemy(e, true, Math.atan2(e.y - p.y, e.x - p.x));
            if (e.shrineBoss) return;
            continue;
          }
        }
      }

      // Apply bind slow (缚魂迟缓 -32% move speed) + punchy knockback glide
      const slowMult = e.bindTimer > 0 ? 0.68 : 1.0;
      const nextE = clampToCourtyard(e.x + (e.vx * slowMult + e.kbx) * dt, e.y + (e.vy * slowMult + e.kby) * dt, 36);
      const nextX = nextE.x;
      const nextY = nextE.y;
      const contactRadius = e.radius + p.radius - 3;
      const contactCanHit = !practiceBull || charging;
      if (this.precisionDash && contactCanHit && charging && !e.chargeResolved) {
        // Precision Dodge triggers on active attacks (charges, bullets, curse rings), NOT passive walking contact!
        const grazeRadius = practiceBull ? contactRadius : contactRadius + 14;
        const precise = this.tryPrecisionDodge(
          e.x, e.y, nextX, nextY, grazeRadius,
          false,
          practiceBull,
          e,
          practiceBull ? null : 'blade'
        );
        if (precise) e.chargeResolved = true;
      }
      e.x = nextX;
      e.y = nextY;
      if (!lockedCharge) e.walkFrame += Math.hypot(e.vx, e.vy) * slowMult * dt / 13;
      else if (charging) e.walkFrame += 17 * dt;
      e.kbx *= Math.pow(0.045, dt);
      e.kby *= Math.pow(0.045, dt);

      // Contact damage to player (skip while Boss is vanished in ink shadow!)
      if (!e.untargetable && contactCanHit && dist(e.x, e.y, p.x, p.y) < contactRadius) {
        if (charging && p.invuln <= 0) e.chargeResolved = true;
        this.damagePlayer(practiceBull ? 5 : e.dmg, charging ? `${e.name} · 冲锋` : e.name);
        if (this.state === 'gameover') return;
      }
    }
  }

  spawnEnemyBullet(enemy, angle, speed, dmg, radius) {
    this.enemyBullets.push({
      x: enemy.x,
      y: enemy.y,
      owner: enemy,
      source: `${enemy.name} · 弹幕`,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg,
      radius,
      life: 3.4,
    });
  }

  updateEnemyBullets(dt) {
    const p = this.player;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      if (!b) continue;
      const x = b.x;
      const y = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || !isInsideCourtyard(b.x, b.y, 16)) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      const radius = b.radius + p.radius - 3;
      if (this.precisionDash && !b.precisionDodged) {
        const parried = this.tryPrecisionDodge(x, y, b.x, b.y, radius + 16, false, false, b.owner || null, 'bullet');
        b.precisionDodged = parried;
        if (parried) {
          // Deflect the enemy bullet right back at the shooter (or nearest foe / reverse vector) as a piercing crit counter-shot!
          const target = (b.owner && this.enemies.includes(b.owner))
            ? b.owner
            : this.findWeaponTarget(b.x, b.y, 680);
          const refAng = target
            ? Math.atan2(target.y - b.y, target.x - b.x)
            : Math.atan2(-b.vy, -b.vx);
          const refSpd = Math.max(720, Math.hypot(b.vx, b.vy) * 2.2);
          this.spawnPlayerProjectile(b.x, b.y, refAng, {
            damage: 28 + this.wave * 10,
            tier: 1,
            critBonus: 1.0,
            speed: refSpd,
            radius: Math.max(8, (b.radius || 7) + 1.5),
            pierce: 2,
            knockback: 220,
            color: '#F2CB72',
            shape: 'orb',
            weaponId: 'parry',
            life: 1.4,
            homing: 3.2,
          });
          this.enemyBullets.splice(i, 1);
          continue;
        }
      }
      if (dist(b.x, b.y, p.x, p.y) < radius) {
        this.enemyBullets.splice(i, 1);
        this.damagePlayer(b.dmg, b.source);
        if (this.state === 'gameover') return;
        if (i >= this.enemyBullets.length) i = this.enemyBullets.length;
      }
    }
  }

  // ==================== BOSS & ELITE SIGNATURE SKILLS ====================
  triggerEliteSlam(e) {
    if (!e || e.hp <= 0) return;
    e.skillState = 'slam_windup';
    e.skillMaxTimer = 0.92;
    e.skillTimer = 0.92;
    e.telegraph = 0;
    e.dashActive = 0;
    this.spawnKanjiBurst(e.x, e.y - 42, '震', e.bountyElite ? '#F7C12D' : '#E23728', 32);
    sound.taiko(false);
  }

  triggerEliteWhirlwind(e) {
    if (!e || e.hp <= 0) return;
    e.skillState = 'whirl_windup';
    e.skillMaxTimer = 0.62;
    e.skillTimer = 0.62;
    e.whirlPrecisionDodged = false;
    e.telegraph = 0;
    e.dashActive = 0;
    this.spawnKanjiBurst(e.x, e.y - 42, '旋', '#D63324', 32);
    sound.taiko(false);
  }

  // Boss Signature Skill ①: 连闪 · 无间居合斩 (rapid multi-blink consecutive iaido slashes across the courtyard!)
  triggerBossCrossSlash(e) {
    if (!e || e.hp <= 0 || !this.player) return;
    const p = this.player;
    const rage = e.hp < e.maxHp * 0.5;
    const isTrueBoss = this.wave >= 10 || e.name === '无面墨尊';
    const crouchDur = rage ? 0.36 : 0.44;
    e.skillState = 'iaido_windup';
    e.skillMaxTimer = crouchDur;
    e.skillTimer = crouchDur;
    // Rapid follow-up blink slashes while vanished: 2 (clone) / 3 (true boss) / +1 in rage!
    e.iaidoComboLeft = (isTrueBoss ? 3 : 2) + (rage ? 1 : 0);
    e.iaidoStepGap = rage ? 0.30 : 0.36;
    e.stealthAlpha = 1;
    e.untargetable = false;
    e.telegraph = 0;
    e.dashActive = 0;
    this.spawnKanjiBurst(e.x, e.y - 54, '连闪', '#E8261C', 42);
    sound.iaidoFlash();

    // Opening slash cluster locked immediately during crouch telegraph
    const baseAngle = Math.atan2(p.y - e.y, p.x - e.x);
    const offsets = rage ? [0, Math.PI / 3, -Math.PI / 3] : [0, Math.PI / 2];
    const halfLen = 960;
    const openWindup = crouchDur + 0.36;
    for (const off of offsets) {
      const a = baseAngle + off;
      this.enemySlashLines.push({
        x1: p.x - Math.cos(a) * halfLen,
        y1: p.y - Math.sin(a) * halfLen,
        x2: p.x + Math.cos(a) * halfLen,
        y2: p.y + Math.sin(a) * halfLen,
        timer: openWindup,
        maxTimer: openWindup,
        flashTimer: 0,
        width: 24,
        dmg: Math.round(e.dmg * 0.90),
        source: `${e.name} · 连闪`,
        sourceEnemy: e,
        triggered: false,
        precisionDodged: false,
      });
    }
  }

  // Fires one rapid shadow-blink follow-up slash burst during Boss iaido_vanish!
  spawnBossIaidoFlashBurst(e) {
    if (!e || e.hp <= 0 || !this.player) return;
    const p = this.player;
    const rage = e.hp < e.maxHp * 0.5;
    // Flash a spectral ink-boss silhouette darting around the player's flank!
    const ghostAng = rand(0, Math.PI * 2);
    const gx = clamp(p.x + Math.cos(ghostAng) * 185, 76, ARENA_W - 76);
    const gy = clamp(p.y + Math.sin(ghostAng) * 185, 96, ARENA_H - 76);
    if (this.enemyAfterimages.length > 24) this.enemyAfterimages.shift();
    this.enemyAfterimages.push({
      x: gx,
      y: gy,
      kind: e.kind,
      faceDir: p.x >= gx ? 1 : -1,
      alpha: 0.78,
      color: '#B81C14',
    });
    this.spawnParticles(gx, gy, 8, '#E8261C', 220, ghostAng + Math.PI, true);
    sound.iaidoFlash();

    // Snappy diagonal / X-cross blade line slicing right across the player's current trajectory
    const aim = Math.atan2(p.y - gy, p.x - gx) + rand(-0.22, 0.22);
    const offsets = rage ? [-0.36, 0.36] : [0, Math.PI * 0.52];
    const halfLen = 960;
    const lineWindup = rage ? 0.54 : 0.62;
    for (const off of offsets) {
      const a = aim + off;
      this.enemySlashLines.push({
        x1: p.x - Math.cos(a) * halfLen,
        y1: p.y - Math.sin(a) * halfLen,
        x2: p.x + Math.cos(a) * halfLen,
        y2: p.y + Math.sin(a) * halfLen,
        timer: lineWindup,
        maxTimer: lineWindup,
        flashTimer: 0,
        width: 22,
        dmg: Math.round(e.dmg * 0.85),
        source: `${e.name} · 连闪`,
        sourceEnemy: e,
        triggered: false,
        precisionDodged: false,
      });
    }
  }

  // Boss Signature Skill ②: 墨狱剑阵 · 四方封杀 (summons 4~6 spectral ink blades encircling player, then fires piercing lance lines!)
  triggerBossSwordRing(e) {
    if (!e || e.hp <= 0 || !this.player) return;
    const p = this.player;
    const rage = e.hp < e.maxHp * 0.5;
    const isTrueBoss = this.wave >= 10 || e.name === '无面墨尊';
    const count = (isTrueBoss || rage) ? 6 : 4;
    const ringR = 235;
    const windup = rage ? 0.88 : 1.02;
    const baseAng = rand(0, Math.PI * 2);
    this.spawnKanjiBurst(e.x, e.y - 54, '剑阵', '#D6281A', 40);
    sound.taiko(true);

    for (let k = 0; k < count; k++) {
      const a = baseAng + (k / count) * Math.PI * 2;
      const sx = clamp(p.x + Math.cos(a) * ringR, 64, ARENA_W - 64);
      const sy = clamp(p.y + Math.sin(a) * ringR, 82, ARENA_H - 64);
      const toCenter = Math.atan2(p.y - sy, p.x - sx);
      const len = 560;
      const ex = sx + Math.cos(toCenter) * len;
      const ey = sy + Math.sin(toCenter) * len;
      this.enemySwordNodes.push({
        x: sx,
        y: sy,
        angle: toCenter,
        timer: windup,
        maxTimer: windup,
        life: windup + 0.28,
      });
      this.enemySlashLines.push({
        x1: sx,
        y1: sy,
        x2: ex,
        y2: ey,
        timer: windup,
        maxTimer: windup,
        flashTimer: 0,
        width: 20,
        dmg: Math.round(e.dmg * 0.86),
        source: `${e.name} · 剑阵`,
        sourceEnemy: e,
        triggered: false,
        precisionDodged: false,
      });
    }
  }

  // Boss Signature Skill ③: 疾风墨痕 · 二连瞬冲 (rapid double-lunge painting delayed burning ink trail!)
  triggerBossChainDash(e) {
    if (!e || e.hp <= 0 || !this.player) return;
    const p = this.player;
    const rage = e.hp < e.maxHp * 0.5;
    e.skillState = null;
    e.telegraph = 0.44;
    e.dashActive = 0;
    e.dashChainLeft = 1; // Always chains into a 2nd reverse lunge!
    e.chargeResolved = false;
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    const dashSpd = rage ? 565 : 520;
    e.dashVx = Math.cos(ang) * dashSpd;
    e.dashVy = Math.sin(ang) * dashSpd;
    this.spawnKanjiBurst(e.x, e.y - 54, '墨驰', '#141210', 38);
    sound.taiko(false);
  }

  // Hidden Shrine Boss Signature Skill ①: 大日转轮 · 圣光扫庭 (3~4 sweeping golden Buddhist solar beams!)
  triggerShrineSolarBeams(e) {
    if (!e || e.hp <= 0) return;
    const rage = e.hp < e.maxHp * 0.5;
    // Prevent stacking duplicate beam arrays on the same boss
    this.enemyRotBeams = this.enemyRotBeams.filter((rb) => rb.owner !== e);
    this.enemyRotBeams.push({
      owner: e,
      angle: Math.atan2((this.player?.y || ARENA_H / 2) - e.y, (this.player?.x || ARENA_W / 2) - e.x) + 0.52,
      count: rage ? 4 : 3,
      angularSpeed: rage ? 0.86 : 0.68,
      length: 580,
      width: 24,
      windup: 1.0,
      maxWindup: 1.0,
      duration: 3.8,
      dmg: Math.round(e.dmg * 0.88),
      source: '古佛·无相 · 转轮',
      hitCd: 0,
      precisionDodged: false,
    });
    this.spawnKanjiBurst(e.x, e.y - 58, '转轮', '#F2B844', 38);
    sound.templeBell();
  }

  // Hidden Shrine Boss Signature Skill ③: 如来神掌 · 万佛震环 (3 staggered golden lotus shockwaves!)
  triggerShrineBuddhaWaves(e) {
    if (!e || e.hp <= 0) return;
    e.skillState = 'buddha_pulse';
    e.buddhaWaveLeft = 3;
    e.buddhaWaveTimer = 0.28;
    e.skillMaxTimer = 1.9;
    e.skillTimer = 1.9;
    e.telegraph = 0;
    e.dashActive = 0;
    this.spawnKanjiBurst(e.x, e.y - 58, '佛震', '#F7C12D', 42);
    sound.templeBell();
  }

  updateBossSkills(dt) {
    const p = this.player;
    if (!p) return;

    // 1. Expanding Seismic Shockwave Rings (赤甲大鬼将 · 震地环波)
    for (let i = this.enemyShockwaves.length - 1; i >= 0; i--) {
      const sw = this.enemyShockwaves[i];
      const prevR = sw.r;
      sw.r += sw.speed * dt;
      const d = dist(sw.x, sw.y, p.x, p.y);
      const halfBand = sw.band * 0.5 + p.radius * 0.72;

      // Precision dodge when dashing straight through the expanding shockwave band!
      if (this.precisionDash && !sw.precisionDodged) {
        const dashD = dist(sw.x, sw.y, this.precisionDash.x, this.precisionDash.y);
        const crossedStart = dashD >= prevR - halfBand - 16 && dashD <= sw.r + halfBand + 16;
        const crossedNow = d >= prevR - halfBand - 12 && d <= sw.r + halfBand + 12;
        if (crossedStart || crossedNow) {
          sw.precisionDodged = this.tryPrecisionDodge(this.precisionDash.x, this.precisionDash.y, this.precisionDash.x, this.precisionDash.y, 40, false, false, sw.sourceEnemy);
          if (sw.precisionDodged) sw.hitPlayer = true;
        }
      }

      if (!sw.hitPlayer && Math.abs(d - sw.r) <= halfBand) {
        sw.hitPlayer = true;
        this.damagePlayer(sw.dmg, sw.source);
        if (this.state === 'gameover') return;
      }

      if (sw.r >= sw.maxR) {
        this.enemyShockwaves.splice(i, 1);
      }
    }

    // 2. Boss Full-Arena Cross-Slash Lines (无面墨尊 · 一闪十字斩界)
    for (let i = this.enemySlashLines.length - 1; i >= 0; i--) {
      const sl = this.enemySlashLines[i];
      if (!sl.triggered) {
        sl.timer -= dt;
        if (sl.timer <= 0) {
          sl.triggered = true;
          sl.flashTimer = 0.28;
          const hitRad = sl.width * 0.5 + p.radius - 2;
          sound.iaidoFlash();
          this.addCameraImpact(5.5, 1.018, 0.018, false);
          if (this.precisionDash && !sl.precisionDodged) {
            if (sweepTouchesPoint(sl.x1, sl.y1, sl.x2, sl.y2, this.precisionDash.x, this.precisionDash.y, hitRad + 16)) {
              sl.precisionDodged = this.tryPrecisionDodge(
                this.precisionDash.x, this.precisionDash.y, this.precisionDash.x, this.precisionDash.y,
                32, false, false, sl.sourceEnemy, 'blade'
              );
            }
          }
          if (!sl.precisionDodged && sweepTouchesPoint(sl.x1, sl.y1, sl.x2, sl.y2, p.x, p.y, hitRad)) {
            this.damagePlayer(sl.dmg, sl.source);
            if (this.state === 'gameover') return;
          }
        }
      } else {
        sl.flashTimer -= dt;
        if (sl.flashTimer <= 0) this.enemySlashLines.splice(i, 1);
      }
    }

    // 3. Hidden Shrine Boss Rotating Solar Beams (古佛·无相 · 大日转轮)
    for (let i = this.enemyRotBeams.length - 1; i >= 0; i--) {
      const rb = this.enemyRotBeams[i];
      if (!rb.owner || rb.owner.hp <= 0 || !this.enemies.includes(rb.owner)) {
        this.enemyRotBeams.splice(i, 1);
        continue;
      }
      if (rb.windup > 0) {
        rb.windup -= dt;
        if (rb.windup <= 0) sound.laser();
        continue;
      }
      rb.duration -= dt;
      rb.angle += rb.angularSpeed * dt;
      rb.hitCd = Math.max(0, rb.hitCd - dt);

      const ox = rb.owner.x;
      const oy = rb.owner.y;
      const hitRad = rb.width * 0.5 + p.radius - 3;
      for (let k = 0; k < rb.count; k++) {
        const a = rb.angle + (k / rb.count) * Math.PI * 2;
        const bx = ox + Math.cos(a) * rb.length;
        const by = oy + Math.sin(a) * rb.length;
        if (this.precisionDash && !rb.precisionDodged) {
          if (sweepTouchesPoint(ox, oy, bx, by, this.precisionDash.x, this.precisionDash.y, hitRad + 16)) {
            rb.precisionDodged = this.tryPrecisionDodge(
              this.precisionDash.x, this.precisionDash.y, this.precisionDash.x, this.precisionDash.y,
              32, false, false, rb.owner
            );
            if (rb.precisionDodged) rb.hitCd = 0.55;
          }
        }
        if (rb.hitCd <= 0 && sweepTouchesPoint(ox, oy, bx, by, p.x, p.y, hitRad)) {
          rb.hitCd = 0.52;
          this.damagePlayer(rb.dmg, rb.source);
          if (this.state === 'gameover') return;
        }
      }

      if (rb.duration <= 0) {
        this.enemyRotBeams.splice(i, 1);
      }
    }

    // 4. Tick Boss Spectral Ink Sword Ring Nodes (墨狱剑阵)
    for (let i = this.enemySwordNodes.length - 1; i >= 0; i--) {
      const sn = this.enemySwordNodes[i];
      sn.timer = Math.max(0, sn.timer - dt);
      sn.life -= dt;
      if (sn.life <= 0) this.enemySwordNodes.splice(i, 1);
    }
  }

  damageEnemy(e, dmg, isCrit, kbx = 0, kby = 0, fromExplosion = false, weaponId) {
    if (!e || !Number.isFinite(dmg) || dmg <= 0) return;
    if (e.hp <= 0 || e.untargetable || (e.lesson && this.dodgePracticeTime > 0)) return;
    if (weaponId) {
      this.weaponDamage.set(weaponId, (this.weaponDamage.get(weaponId) || 0) + Math.min(e.hp, dmg));
    }
    e.hp -= dmg;
    e.hitFlash = isCrit ? 0.2 : 0.15;
    e.hitJitter = isCrit ? 0.16 : 0.11;
    e.squash = isCrit ? 1.68 : 1.48;
    const waveKbScale = Math.max(0.45, 1 - (this.wave - 1) * 0.06);
    const kbResist = (e.kind === 'boss' ? 0.1 : e.kind === 'elite' || e.kind === 'brute' ? 0.35 : e.kind === 'dasher' ? 0.65 : 1.35) * waveKbScale;

    // Clearly perceptible local entity freeze-shudder before snapping backward (zero screen shake!)
    if (e.kind !== 'boss' && e.kind !== 'elite' && !e.dashActive) {
      e.hitStun = Math.max(e.hitStun || 0, isCrit ? 0.095 : 0.065);
      e.pendingKbx = (e.pendingKbx || 0) + kbx * kbResist;
      e.pendingKby = (e.pendingKby || 0) + kby * kbResist;
    } else {
      e.kbx += kbx * kbResist;
      e.kby += kby * kbResist;
    }
    this.totalDamage += dmg;
    this.director.recordDamage(dmg);

    const hitAngle = Math.atan2(kby || (e.y - this.player.y), kbx || (e.x - this.player.x));
    sound.hit(isCrit);

    // Apply Sumi-Ink Elemental Statuses & Trigger Pairwise Chain Reactions (5~7x combo burst!)
    if (!fromExplosion && e.hp > 0) {
      const s = this.computedStats;
      if ((s.bleedChance || 0) > 0 && Math.random() < s.bleedChance) {
        e.bleedStacks = Math.min(5, (e.bleedStacks || 0) + 1);
        e.bleedTimer = 3.5;
      }
      if ((s.burnChance || 0) > 0 && Math.random() < s.burnChance) {
        e.burnStacks = Math.min(5, (e.burnStacks || 0) + 1);
        e.burnTimer = 3.5;
      }
      if ((s.bindChance || 0) > 0 && Math.random() < s.bindChance) {
        e.bindTimer = 3.0;
      }
      if (e.reactionCd <= 0 && (this.globalReactionCd || 0) <= 0) {
        this.tryTriggerStatusReaction(e, dmg, hitAngle);
      }
    }

    // High-contrast anime/woodblock slash-cut line + shock ring slicing cleanly through the monster!
    if (this.slashes.length < 56) {
      this.slashes.push({
        type: 'impact_cut',
        x: e.x,
        y: e.y,
        len: isCrit ? e.radius * 5.2 + 34 : e.radius * 3.4 + 22,
        ringR: isCrit ? e.radius * 2.1 + 14 : e.radius * 1.45 + 8,
        angle: hitAngle + rand(-0.35, 0.35),
        isCrit,
        alpha: 1,
      });
    }

    // Lifesteal check (Blood Zealot's 燃血霸体 surges lifesteal chance & heals +2 HP per proc!)
    const inFury = this.player?.bloodFuryTimer > 0;
    const effLifesteal = (this.computedStats.lifesteal || 0) + (inFury ? 0.25 : 0);
    if (effLifesteal > 0 && this.lifestealCd <= 0 && Math.random() < effLifesteal) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + (inFury ? 2 : 1));
      this.lifestealCd = inFury ? 0.08 : 0.15;
    }

    // Elastic damage popups with aged gold and an exclamation mark for critical hits.
    if (this.popups.length > 75) this.popups.shift();
    const popAng = hitAngle + rand(-0.6, 0.6);
    this.popups.push({
      x: e.x + rand(-8, 8),
      y: e.y - e.radius - 10,
      vx: Math.cos(popAng) * (isCrit ? 95 : 55),
      vy: isCrit ? -185 : -135,
      gravity: 420,
      text: isCrit ? `${dmg}!` : `${dmg}`,
      color: isCrit ? '#825715' : '#141210',
      scale: isCrit ? 1.52 : 1.04,
      age: 0,
      life: isCrit ? 0.68 : 0.46,
    });

    if (isCrit) {
      this.cb.onDecal?.({ type: 'crit_x', x: e.x, y: e.y, r: e.radius * 0.95 });
      if (!fromExplosion && this.mutations.has('crimson_blossom') && (this.blossomCd || 0) <= 0 && Math.random() < 0.26) {
        this.blossomCd = 0.38;
        this.triggerExplosion(e.x, e.y, 72, dmg * 0.58, '#D63324');
      }
    }

    // Directional calligraphic ink droplets flying along hit vector!
    this.spawnParticles(e.x, e.y, isCrit ? 9 : 4, isCrit ? '#B78947' : '#141210', isCrit ? 260 : 180, hitAngle, true);

    // Boss 50% HP Phase-2 Transition: crisp slow-mo pulse + ground ring + restrained banner
    if (e.kind === 'boss' && !e.phase2Triggered && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.phase2Triggered = true;
      this.bulletTime = Math.max(this.bulletTime, 0.24);
      this.addCameraImpact(8.5, 1.035, 0.03, true);
      const ringColor = e.shrineBoss ? '#F2B844' : '#E23728';
      this.slashes.push({ type: 'ring', x: e.x, y: e.y, maxRadius: 195, fromCenter: true, alpha: 1, color: ringColor });
      this.spawnParticles(e.x, e.y, 18, ringColor, 260);
      this.spawnKanjiBurst(e.x, e.y - 56, e.shrineBoss ? '明' : '急', ringColor, 42);
      if (e.shrineBoss) sound.templeBell();
      else sound.taiko(true);
      this.cb.onBanner?.(e.shrineBoss ? '古佛半血 · 佛影渐明' : '墨尊半血 · 剑势转急');
    }

    if (e.hp <= 0) {
      this.killEnemy(e, fromExplosion, hitAngle);
    }
  }

  killEnemy(e, fromExplosion = false, hitAngle = 0) {
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);
    this.totalKills++;
    // Feature 6: Combat flow kill-streak tracking + extra golden sparks on rapid streaks
    this.killStreak = (this.killStreak || 0) + 1;
    if (this.killStreak > (this.bestKillStreak || 0)) {
      this.bestKillStreak = this.killStreak;
    }
    this.killStreakTimer = 2.4;
    if (this.killStreak >= 6) {
      this.spawnParticles(e.x, e.y, Math.min(10, 4 + Math.floor(this.killStreak / 3)), '#F7C12D', 260, hitAngle, true);
    }
    if (e.shrineBoss && idx !== -1 && this.shrineTrial === 'active') {
      this.shrineTrial = 'cleared';
      this.hazards = [];
      this.enemyBullets = [];
    }

    const isBossOrElite = e.kind === 'boss' || e.kind === 'elite';
    const isHeavy = isBossOrElite || e.kind === 'brute';
    sound.kill(isHeavy);

    // Dramatic starburst sumi-ink splash at impact point
    this.cb.onDecal?.({
      type: 'splatter',
      x: e.x,
      y: e.y,
      r: e.radius * (isHeavy ? 1.65 : 1.15),
      angle: hitAngle,
      heavy: isHeavy,
      vermilion: isBossOrElite,
      color: isBossOrElite ? 'rgba(214, 51, 36, 0.38)' : 'rgba(18, 16, 15, 0.28)',
    });

    // Blasted-back corpse slide + shattering bouncing origami ink shards (Isaac / Gungeon kill feel!)
    const blastSpeed = isHeavy ? 340 : rand(460, 620);
    if (this.corpses.length > 26) this.corpses.shift();
    this.corpses.push({
      x: e.x,
      y: e.y,
      vx: Math.cos(hitAngle) * blastSpeed,
      vy: Math.sin(hitAngle) * blastSpeed,
      radius: e.radius,
      kind: e.kind,
      shape: e.shape,
      rot: 0,
      vrot: (Math.random() < 0.5 ? -1 : 1) * rand(8, 15),
      life: isHeavy ? 0.36 : 0.24,
      maxLife: isHeavy ? 0.36 : 0.24,
      isBossOrElite,
      hitAngle,
    });

    const shardCount = isHeavy ? 8 : 4;
    for (let s = 0; s < shardCount; s++) {
      if (this.shards.length > 72) this.shards.shift();
      const sa = hitAngle + rand(-1.05, 1.05);
      const spd = rand(180, 440);
      this.shards.push({
        x: e.x + rand(-6, 6),
        y: e.y + rand(-6, 6),
        vx: Math.cos(sa) * spd,
        vy: Math.sin(sa) * spd,
        z: rand(4, 14),
        vz: rand(120, 240),
        size: rand(5, isHeavy ? 13 : 9.5),
        rot: rand(0, Math.PI * 2),
        vrot: rand(-14, 14),
        color: s === 0 ? '#D63324' : '#141210',
        life: rand(0.45, 0.72),
        maxLife: 0.72,
      });
    }

    this.spawnParticles(e.x, e.y, isHeavy ? 22 : 10, '#141210', isHeavy ? 300 : 220, hitAngle, true);
    // Dramatic Hades-style Boss Execution Slow-Mo Freeze + Monumental Vermilion Stamp ('斩' / '破') + Cinema Audio!
    if (e.kind === 'boss') {
      this.bulletTime = Math.max(this.bulletTime, 0.58);
      this.addCameraImpact(13.5, 1.09, 0.085, true);
      const sealKanji = e.shrineBoss ? '破' : '斩';
      this.spawnKanjiBurst(e.x, e.y - 26, sealKanji, '#E41D14', 66);
      this.slashes.push({ type: 'ring', x: e.x, y: e.y, maxRadius: 210, fromCenter: true, alpha: 1, color: '#E41D14' });
      this.spawnParticles(e.x, e.y, 26, '#E41D14', 360, hitAngle, true);
      sound.bossExecute();
      this.cb.onBossExecuted?.({
        name: e.name || '无面墨尊',
        isShrineBoss: Boolean(e.shrineBoss),
        kanji: sealKanji,
      });
      if (this.player) {
        this.pickups.push({
          type: 'heal',
          x: e.x + rand(-12, 12),
          y: e.y + rand(-12, 12),
          value: Math.round(14 + this.player.maxHp * 0.24),
          magnet: false,
        });
      }
    } else if (e.kind === 'elite') {
      this.addCameraImpact(7.5, 1.024, 0.04, true);
      if (e.bountyElite) {
        // Feature 5: Gilded Bounty Elite kill reward — massive gold burst + healing gourd + '赏' gold stamp!
        const bountyGold = 55 + this.wave * 12;
        const perCoin = Math.max(6, Math.round(bountyGold / 6));
        for (let g = 0; g < 6; g++) {
          this.pickups.push({
            type: 'gold',
            x: e.x + rand(-28, 28),
            y: e.y + rand(-28, 28),
            value: perCoin,
            xp: 0,
            magnet: false,
          });
        }
        this.slashes.push({ type: 'ring', x: e.x, y: e.y, maxRadius: 155, fromCenter: true, alpha: 1, color: '#F7C12D' });
        this.spawnParticles(e.x, e.y, 24, '#F7C12D', 310, hitAngle, true);
        this.spawnKanjiBurst(e.x, e.y - 26, '赏', '#F7C12D', 54);
        sound.fanfare();
        if (this.player) {
          this.pickups.push({
            type: 'heal',
            x: e.x + rand(-12, 12),
            y: e.y + rand(-12, 12),
            value: Math.round(18 + this.player.maxHp * 0.16),
            magnet: false,
          });
        }
      } else {
        this.spawnKanjiBurst(e.x, e.y - 24, '诛', '#D6281A', 46);
        sound.taiko(true);
        if (this.player) {
          this.pickups.push({
            type: 'heal',
            x: e.x + rand(-12, 12),
            y: e.y + rand(-12, 12),
            value: Math.round(14 + this.player.maxHp * 0.14),
            magnet: false,
          });
        }
      }
    } else if (e.kind === 'brute') {
      this.addCameraImpact(2.6, 1.008, 0, false);
    }

    // Crimson Blossom mutation on kill (40% proc + ICD so explosions feel punchy, not constant spam!)
    if (!fromExplosion && this.mutations.has('crimson_blossom') && (this.blossomCd || 0) <= 0 && Math.random() < 0.40) {
      this.blossomCd = 0.35;
      this.triggerExplosion(e.x, e.y, 64, 14 + this.wave * 4, '#D63324');
    }

    // Mitosis split
    if (e.kind === 'mitosis') {
      for (let k = 0; k < 2; k++) {
        this.spawnEnemy('mini', e.x + rand(-18, 18), e.y + rand(-18, 18));
      }
    }

    // Calibrated Brotato-style economy: active pickup yields 100%, soft diminishing drop past wave kill budget so Wave 5+ never snowballs to 9000 gold!
    this.waveKills = (this.waveKills || 0) + 1;
    const killBudget = 38 + this.wave * 11;
    const ecoDamp = this.waveKills > killBudget * 1.5 ? 0.18 : this.waveKills > killBudget ? 0.42 : 1.0;
    const dropTable = {
      mini:    { chance: 0.28, count: 1, val: 1 },
      imp:     { chance: 0.46, count: 1, val: 1 },
      spitter: { chance: 0.62, count: 1, val: 1 },
      dasher:  { chance: 0.65, count: 1, val: 1 },
      mitosis: { chance: 0.85, count: 1, val: 2 },
      brute:   { chance: 1.0,  count: 2, val: 2 },
      elite:   { chance: 1.0,  count: 5, val: 2 },
      boss:    { chance: 1.0,  count: 10, val: 2 },
    };
    const drop = dropTable[e.kind] || dropTable.imp;
    const effChance = (e.kind === 'elite' || e.kind === 'boss') ? drop.chance : drop.chance * ecoDamp;
    if (Math.random() < effChance) {
      for (let g = 0; g < drop.count; g++) {
        this.pickups.push({
          type: 'gold',
          x: e.x + rand(-14, 14),
          y: e.y + rand(-14, 14),
          value: drop.val,
          xp: g === 0 ? e.xp : 0,
          magnet: false,
        });
      }
    } else {
      // Still grant scaled XP even when no gold seal dropped
      this.gainXp(Math.max(1, Math.round(e.xp * (0.45 + 0.55 * ecoDamp))));
    }

    // Skinner-Box Variable-Ratio Surprise Drop (6s ramp -> 14s guaranteed pity drop!)
    let surpriseProb = 0.025;
    if (this.dropDroughtTimer >= 14) {
      surpriseProb = 1.0;
    } else if (this.dropDroughtTimer >= 6) {
      surpriseProb = 0.06 + ((this.dropDroughtTimer - 6) / 8) * 0.55;
    }
    if (Math.random() < surpriseProb) {
      this.dropDroughtTimer = 0;
      const needHeal = this.player && this.player.hp < this.player.maxHp * 0.72;
      if (needHeal) {
        this.pickups.push({ type: 'heal', x: e.x, y: e.y, value: Math.round(14 + this.player.maxHp * 0.1), magnet: false });
      } else {
        // Surprise Gold Pouch burst (3 extra coins!)
        for (let k = 0; k < 3; k++) {
          this.pickups.push({
            type: 'gold',
            x: e.x + rand(-22, 22),
            y: e.y + rand(-22, 22),
            value: 2,
            xp: 0,
            magnet: false,
          });
        }
        this.spawnParticles(e.x, e.y, 10, '#EAB844', 200);
      }
    }
  }

  // Pairwise Sumi-Ink Elemental Chain Reactions (restrained proc chance + ICD + Boss/Elite burst resistance!)
  tryTriggerStatusReaction(e, baseDmg, hitAngle) {
    const hasBleed = (e.bleedStacks || 0) > 0;
    const hasBurn = (e.burnStacks || 0) > 0;
    const hasBind = (e.bindTimer || 0) > 0;
    if (!((hasBleed && hasBurn) || (hasBurn && hasBind) || (hasBleed && hasBind))) return;

    // Probabilistic proc gate (35% base, 55% when stacked >= 3) so special reactions feel earned & crisp!
    const totalStacks = (e.bleedStacks || 0) + (e.burnStacks || 0) + (hasBind ? 1 : 0);
    const procChance = totalStacks >= 3 ? 0.55 : 0.35;
    if (Math.random() >= procChance) return;

    const scale = 1 + (this.wave - 1) * 0.16;
    const bossResist = e.kind === 'boss' ? 0.62 : e.kind === 'elite' ? 0.78 : 1.0;

    if (hasBleed && hasBurn) {
      // 【血墨爆燃】Detonates bleed + burn into AoE crimson ink explosion
      const stacks = e.bleedStacks + e.burnStacks;
      e.bleedStacks = 0; e.bleedTimer = 0;
      e.burnStacks = 0; e.burnTimer = 0;
      e.reactionCd = 1.55;
      this.globalReactionCd = 0.42;
      const burst = Math.round((26 + stacks * 12 + baseDmg * 1.65) * scale * bossResist);
      this.reactionDamageTotal += burst;
      this.triggerExplosion(e.x, e.y, 96, burst, '#D63324');
      this.popups.push({ x: e.x, y: e.y - e.radius - 26, text: `爆燃 ${burst}`, color: '#E02416', scale: 1.30, life: 0.75, vy: -115 });
    } else if (hasBurn && hasBind) {
      // 【雷链】Crackling gold-vermilion chain lightning arcing across up to 3 nearby mobs
      e.burnStacks = 0; e.burnTimer = 0;
      e.bindTimer = 0;
      e.reactionCd = 1.55;
      this.globalReactionCd = 0.42;
      const arcDmg = Math.round((24 + baseDmg * 1.45) * scale * bossResist);
      this.reactionDamageTotal += arcDmg;
      const nearby = this.enemies
        .filter((o) => o && o.hp > 0 && o.uid !== e.uid && dist(e.x, e.y, o.x, o.y) < 240)
        .slice(0, 3);
      let prev = e;
      this.damageEnemy(e, arcDmg, true, 0, 0, true);
      for (const nxt of nearby) {
        this.slashes.push({ type: 'thunder_dash', x1: prev.x, y1: prev.y, x2: nxt.x, y2: nxt.y, alpha: 1, seed: Math.random() * 100 });
        this.damageEnemy(nxt, Math.round(arcDmg * 0.78), false, 0, 0, true);
        prev = nxt;
      }
      this.popups.push({ x: e.x, y: e.y - e.radius - 26, text: '雷链', color: '#C9963B', scale: 1.24, life: 0.70, vy: -110 });
    } else if (hasBleed && hasBind) {
      // 【碎墨】Armor-rending single-target burst + executes normal mobs < 20% HP
      e.bleedStacks = 0; e.bleedTimer = 0;
      e.bindTimer = 0;
      e.reactionCd = 1.55;
      this.globalReactionCd = 0.42;
      const isNormalExec = e.kind !== 'boss' && e.kind !== 'elite' && e.hp <= e.maxHp * 0.20;
      const rendDmg = isNormalExec ? e.hp + 10 : Math.round((30 + baseDmg * 1.85) * scale * bossResist);
      this.reactionDamageTotal += rendDmg;
      this.damageEnemy(e, rendDmg, true, Math.cos(hitAngle) * 160, Math.sin(hitAngle) * 160, true);
      this.popups.push({ x: e.x, y: e.y - e.radius - 26, text: isNormalExec ? '碎墨' : `碎墨 ${rendDmg}`, color: '#6D3B8E', scale: 1.28, life: 0.72, vy: -115 });
    }
  }

  damagePlayer(rawDmg, source = '未知伤害') {
    if (this.godMode) return;
    const p = this.player;
    if (p.invuln > 0) return;

    // Dodge roll
    if (Math.random() < this.computedStats.dodge) {
      p.invuln = 0.35;
      this.popups.push({ x: p.x, y: p.y - 26, text: '闪!', color: '#C9963B', scale: 1.2, life: 0.55, vy: -50 });
      sound.dash();
      return;
    }

    // Brotato-style armor mitigation formula + Blood Fury super-armor (-45% dmg) + Anti-One-Shot cap
    const armor = this.computedStats.armor;
    const mult = armor >= 0 ? 15 / (15 + armor) : 1 + Math.abs(armor) * 0.07;
    let dmg = Math.max(1, Math.round(rawDmg * mult));
    if (p.bloodFuryTimer > 0) {
      dmg = Math.max(1, Math.round(dmg * 0.55));
    }
    if (p.hp >= p.maxHp * 0.45) {
      dmg = Math.min(dmg, Math.max(18, Math.round(p.maxHp * 0.42)));
    }
    const displayDmg = dmg;

    // Absorb with Leaf Gold Shield first!
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, dmg);
      p.shield -= absorbed;
      dmg -= absorbed;
    }

    const hpLost = Math.min(p.hp, dmg);
    if (hpLost > 0) this.waveDamageTaken.set(source, (this.waveDamageTaken.get(source) || 0) + hpLost);
    p.hp = Math.max(0, p.hp - dmg);
    p.invuln = 0.62;
    p.hitFlash = 0.25;
    p.squash = 0.78;
    this.director.recordPlayerStress(0.35);
    this.addCameraImpact(6.5, 1.018, 0.022, true);

    sound.hurt();
    this.spawnParticles(p.x, p.y, 12, '#D63324', 180);
    this.cb.onPlayerHit?.();

    this.popups.push({
      x: p.x,
      y: p.y - 28,
      text: `-${displayDmg}`,
      color: '#D63324',
      scale: 1.15,
      life: 0.65,
      vy: -60,
    });

    // 【绝境逢生 · 墨莲护主】: Near-death/fatal comeback, strictly capped at ONCE per entire run!
    const nearMobs = this.enemies.filter((e) => dist(p.x, p.y, e.x, e.y) < 250).length;
    const isCriticalDanger = p.hp <= 0 || (p.hp <= p.maxHp * 0.22 && nearMobs >= 3);
    if (isCriticalDanger && this.desperateCount < 1) {
      this.triggerDesperateRevival();
      return;
    }

    if (p.hp <= 0) {
      this.defeatSource = source;
      if (this.shrineTrial === 'active') this.shrineTrial = 'failed';
      this.state = 'gameover';
      sound.taiko(true);
      this.cb.onPhaseChange?.('gameover');
    }
  }

  triggerDesperateRevival() {
    const p = this.player;
    this.desperateCount++;
    p.hp = Math.max(Math.round(p.maxHp * 0.42), p.hp + Math.round(p.maxHp * 0.35));
    p.hp = Math.min(p.maxHp, p.hp);
    p.invuln = 2.0;
    this.bulletTime = 0.55;
    this.desperatePendingDelay = 0.55;

    // Dramatic crimson-gold lotus shockwave blasting away all surrounding mobs & clearing nearby bullets!
    this.slashes.push({ type: 'ring', x: p.x, y: p.y, radius: 340, maxRadius: 340, alpha: 1, color: '#EAB844' });
    this.slashes.push({ type: 'ring', x: p.x, y: p.y, radius: 240, maxRadius: 240, alpha: 1, color: '#D63324' });
    this.spawnParticles(p.x, p.y, 28, '#EAB844', 320);
    for (const e of this.enemies) {
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < 360) {
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        const push = e.kind === 'boss' ? 180 : 620;
        e.kbx += Math.cos(ang) * push;
        e.kby += Math.sin(ang) * push;
        e.hitFlash = 0.2;
      }
    }
    this.enemyBullets = this.enemyBullets.filter((b) => dist(p.x, p.y, b.x, b.y) > 320);
    this.director.onPowerSpike(1.8);
    this.cb.onBanner?.('绝处逢生 · 获双倍择印');
    sound.fanfare();
  }

  updatePickups(dt) {
    const p = this.player;
    const range = this.computedStats.pickupRange;

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const d = dist(pk.x, pk.y, p.x, p.y);
      // Include coin visual radius (+14px) so pickups magnetize the exact instant they touch the Enso ink ring!
      if (d <= range + 14) pk.magnet = true;
      if (pk.magnet) {
        const ang = Math.atan2(p.y - pk.y, p.x - pk.x);
        const spd = 480;
        pk.x += Math.cos(ang) * spd * dt;
        pk.y += Math.sin(ang) * spd * dt;
      }

      if (d < p.radius + 14) {
        if (pk.type === 'heal') {
          p.hp = Math.min(p.maxHp, p.hp + pk.value);
          this.popups.push({ x: p.x, y: p.y - 24, text: `+${pk.value} 命`, color: '#266A3E', scale: 1.05, life: 0.6, vy: -45 });
        } else {
          const bonus = 1 + this.computedStats.goldBonusPct / 100;
          let gain = Math.max(1, Math.round(pk.value * bonus));
          // Brotato Salvage Bag: every coin actively picked up cashes out +1 bonus coin from last wave's bag!
          if (this.goldBag > 0) {
            const draw = Math.min(this.goldBag, gain);
            this.goldBag -= draw;
            gain += draw;
          }
          this.gold += gain;
          if (pk.xp > 0) this.gainXp(pk.xp);
        }
        sound.pickup();
        this.pickups.splice(i, 1);
      }
    }
  }

  gainXp(amount) {
    this.xp += amount;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      // Brotato-paced curve: ~1 level-up per wave (never 5 popups in a row!)
      this.xpNext = Math.round(150 + this.level * 105 + this.level * this.level * 38);
      this.pendingLevelUps = Math.min(2, this.pendingLevelUps + 1);
      this.player.maxHp += 3;
      this.player.baseStats.maxHp += 3;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 5);
      this.popups.push({ x: this.player.x, y: this.player.y - 40, text: '修为精进', color: '#C9963B', scale: 1.28, life: 0.95, vy: -40 });
      sound.fanfare();
    }
  }

  spawnKanjiBurst(x, y, text, color = '#10141A', size = 34) {
    if (this.kanjiBursts.length > 14) this.kanjiBursts.shift();
    this.kanjiBursts.push({
      x,
      y,
      text,
      color,
      size,
      rot: rand(-0.2, 0.2),
      life: 0.55,
      maxLife: 0.55,
    });
  }

  spawnParticles(x, y, count, color, speed, dirAngle = null, streak = false) {
    if (this.particles.length > 280) return;
    for (let i = 0; i < count; i++) {
      const a = dirAngle !== null ? dirAngle + rand(-0.85, 0.85) : Math.random() * Math.PI * 2;
      const s = rand(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: rand(2.4, 5.8),
        color,
        streak,
        life: rand(0.2, 0.45),
        maxLife: 0.45,
      });
    }
  }

  updateEffects(dt) {
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      const rate = s.type === 'impact_cut' ? 5.2
        : s.type === 'iaido_flash' ? 2.4
        : s.type === 'thunder_dash' || s.type === 'thrust' ? 2.8
        : s.type === 'arc' ? 2.6 : s.type === 'ring' ? 3.2 : 4.5;
      s.alpha -= dt * rate;
      if (s.alpha <= 0) this.slashes.splice(i, 1);
    }
    for (let i = this.kanjiBursts.length - 1; i >= 0; i--) {
      const k = this.kanjiBursts[i];
      k.y -= 28 * dt;
      k.life -= dt;
      if (k.life <= 0) this.kanjiBursts.splice(i, 1);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.alpha -= dt * 3.8;
      if (b.alpha <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.05, dt);
      pt.vy *= Math.pow(0.05, dt);
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.x = clamp(c.x + c.vx * dt, 30, ARENA_W - 30);
      c.y = clamp(c.y + c.vy * dt, 30, ARENA_H - 30);
      c.vx *= Math.pow(0.015, dt);
      c.vy *= Math.pow(0.015, dt);
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (Math.random() < 0.45) {
        this.cb.onDecal?.({
          type: 'slash',
          x: c.x,
          y: c.y,
          angle: c.hitAngle,
          len: c.radius * 0.85,
          width: 3,
          color: c.isBossOrElite ? 'rgba(214, 51, 36, 0.2)' : 'rgba(20, 18, 16, 0.16)',
        });
      }
      if (c.life <= 0) {
        // Final landing splatter where the knocked-back body dissolves into ink!
        this.cb.onDecal?.({
          type: 'splatter',
          x: c.x,
          y: c.y,
          r: c.radius * 1.15,
          angle: c.hitAngle,
          heavy: c.isBossOrElite,
          color: c.isBossOrElite ? 'rgba(214, 51, 36, 0.35)' : 'rgba(18, 16, 15, 0.3)',
        });
        this.corpses.splice(i, 1);
      }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.x = clamp(sh.x + sh.vx * dt, 26, ARENA_W - 26);
      sh.y = clamp(sh.y + sh.vy * dt, 26, ARENA_H - 26);
      sh.z += sh.vz * dt;
      sh.vz -= 760 * dt;
      if (sh.z <= 0) {
        sh.z = 0;
        sh.vz = Math.abs(sh.vz) * 0.42;
        sh.vx *= 0.58;
        sh.vy *= 0.58;
        sh.vrot *= 0.6;
      }
      sh.rot += sh.vrot * dt;
      sh.life -= dt;
      if (sh.life <= 0) this.shards.splice(i, 1);
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 3.6;
      if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
    }
    for (let i = this.enemyAfterimages.length - 1; i >= 0; i--) {
      this.enemyAfterimages[i].alpha -= dt * 2.8;
      if (this.enemyAfterimages[i].alpha <= 0) this.enemyAfterimages.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age = (pop.age || 0) + dt;
      pop.x += (pop.vx || 0) * dt;
      pop.y += pop.vy * dt;
      if (pop.gravity) pop.vy += pop.gravity * dt;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }

  // ==================== WAVE COMPLETION, LEVEL-UP & SHOP ====================
  shrineWonThisWave() {
    return this.wave === 10 && !this.endless && this.shrineTrial === 'cleared';
  }

  finishWave() {
    if (this.shrineTrial === 'active' || this.shrineTrial === 'failed') return;
    // Brotato-faithful Salvage Bag: uncollected coins go into goldBag (cashed out 2x on active pickups next wave — zero free passive inflation!)
    const bonus = 1 + this.computedStats.goldBonusPct / 100;
    let bagged = 0;
    for (const pk of this.pickups) {
      if (pk.type === 'gold') {
        bagged += Math.max(1, Math.round(pk.value * bonus));
        if (pk.xp > 0) this.gainXp(Math.round(pk.xp * 0.5));
      }
    }
    this.goldBag = Math.min(240, (this.goldBag || 0) + bagged);
    this.pickups = [];
    // Wave 1-2 gentle starter nudge so opening build feels smooth; Wave 3+ economy is 100% earned!
    if (this.wave <= 2) this.gold += 8;

    // Victory check at Wave 10 (unless already in endless mode)
    if (this.wave === 10 && !this.endless) {
      this.shrineEnding = this.shrineTrial === 'cleared' ? 'unbound' : this.altarSacrifices > 0 ? 'keeper' : 'mortal';
      this.state = 'victory';
      sound.fanfare();
      this.cb.onPhaseChange?.('victory');
      return;
    }

    // Feature 5: Completing a Bell Tower Greed Wave grants 25% off the entire upcoming shop shelf!
    if (this.bellChallengeActive) {
      this.bellShopDiscount = 0.25;
      this.bellChallengeActive = false;
    } else {
      this.bellShopDiscount = 0;
    }

    this.rerollCount = 0;
    this.rollShop(true);
    if (this.intro && this.wave === 1) {
      const weapon = this.weapons.find((w) => w.tier < 4);
      if (weapon) {
        this.shopSlots[0] = {
          kind: 'weapon', weaponId: weapon.id, tier: weapon.tier, cost: Math.min(8, this.gold),
          starterLesson: true, locked: false, sold: false,
        };
      }
    }
    this.rollBloodAltar();

    sound.waveClose();

    if (this.pendingLevelUps > 0) {
      this.state = 'levelup';
      this.cb.onPhaseChange?.('levelup');
    } else {
      this.state = 'shop';
      this.cb.onPhaseChange?.('shop');
    }
  }

  getLevelUpChoices() {
    const isDesp = this.desperateModalActive;
    const pool = [...LEVELUP_BLESSINGS];
    // Score every blessing against the player's CURRENT build for dynamic 4-tier rarity!
    const scored = pool.map((b) => {
      const effects = {};
      for (const [k, v] of Object.entries(b.effects || {})) {
        effects[k] = isDesp ? Number((v * 2).toFixed(3)) : v;
      }
      const healNow = b.healNow ? (isDesp ? b.healNow * 2 : b.healNow) : 0;
      const candidate = {
        ...b,
        name: isDesp ? `【绝境双倍】${b.name}` : b.name,
        desc: isDesp ? `双倍补短板：${b.desc}（效果×2）` : b.desc,
        effects,
        healNow,
      };
      candidate.dynamic = evaluateCardDynamicRarity(this, candidate);
      return candidate;
    });

    // If desperate revival, offer top 3 highest-value deficit-filling cards!
    if (isDesp) {
      scored.sort((a, b) => b.dynamic.gainPct - a.dynamic.gainPct);
      return scored.slice(0, 3);
    }

    // Normal level-up: pick 3 distinct blessings (at least 1 from top half so there's always an exciting choice!)
    scored.sort((a, b) => b.dynamic.gainPct - a.dynamic.gainPct);
    const topHalf = scored.slice(0, 5);
    const rest = scored.slice(5);
    const out = [];
    if (topHalf.length > 0) {
      out.push(topHalf.splice(Math.floor(Math.random() * topHalf.length), 1)[0]);
    }
    const combined = [...topHalf, ...rest];
    while (out.length < 3 && combined.length > 0) {
      out.push(combined.splice(Math.floor(Math.random() * combined.length), 1)[0]);
    }
    // Sort displayed cards slightly randomized or highest first
    return out;
  }

  chooseLevelUp(blessing) {
    this.applyStatDelta(blessing.effects, blessing.healNow || 0);
    const wasDesperate = this.desperateModalActive;
    this.desperateModalActive = false;
    this.director.onPowerSpike(wasDesperate ? 2.0 : 1.15);
    sound.stamp();

    if (wasDesperate) {
      // Return straight back into live combat after desperate comeback pick!
      this.state = 'playing';
      this.cb.onPhaseChange?.('playing');
      return;
    }

    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    if (this.pendingLevelUps > 0) {
      this.cb.onPhaseChange?.('levelup');
    } else {
      this.state = 'shop';
      this.cb.onPhaseChange?.('shop');
    }
  }

  // Brotato-faithful reroll curve: cheap first reroll encourages spending spare gold, steady linear escalation per roll!
  getRerollCost() {
    const base = Math.max(2, Math.floor(this.wave * 1.15) + 1);
    const step = Math.max(2, Math.floor(this.wave * 0.9) + 1);
    return base + this.rerollCount * step;
  }

  rerollShop() {
    const cost = this.getRerollCost();
    if (this.gold < cost) return false;
    this.gold -= cost;
    this.rerollCount++;
    this.rollShop(true);
    sound.stamp();
    return true;
  }

  rollShop(keepLocked = true) {
    for (let i = 0; i < 4; i++) {
      const existing = this.shopSlots[i];
      if (keepLocked && existing && !existing.sold && (existing.locked || (existing.starterLesson && this.wave === 1))) {
        continue;
      }
      this.shopSlots[i] = this.generateShopOffer(i);
    }
  }

  // Feature 5: Risk of Rain 2 East Bell Tower Greed Challenge toggle in shop
  toggleBellChallenge() {
    if (this.state !== 'shop') return false;
    this.bellChallengeArmed = !this.bellChallengeArmed;
    if (this.bellChallengeArmed) sound.templeBell();
    else sound.stamp();
    return this.bellChallengeArmed;
  }

  generateShopOffer(slotIndex) {
    const disc = 1 - (this.bellShopDiscount || 0);
    const discounted = disc < 0.999;

    // Hidden Mythic Easter Egg (~1/50 runs): spawns 太古朱砂印 once in slot 3!
    if (slotIndex === 3 && this.mythicRun && !this.mythicOffered && this.wave >= this.mythicWave && !this.ownedItems.includes(MYTHIC_RELIC.id)) {
      this.mythicOffered = true;
      return {
        kind: 'item',
        itemId: MYTHIC_RELIC.id,
        tier: 4,
        mythic: true,
        cost: Math.max(1, Math.round(MYTHIC_RELIC.cost * disc)),
        discounted,
        locked: false,
        sold: false,
      };
    }

    const roll = Math.random();
    const unownedMuts = MUTATION_LIST.filter((m) => !this.mutations.has(m.id));
    // Brotato-faithful wave inflation: affordable early, juicy 140~290g T3/T4 chase items in late waves!
    const priceCurve = (base) => Math.max(1, Math.round((base + this.wave * 1.5) * (1 + (this.wave - 1) * 0.10) * disc));

    // Guarantee weapons in slot 0 (and frequently slot 1) while leaving rich item slots when 6 weapons are full.
    // Once all 6 equipped weapons are already maxed at Tier 4, pivot ALL slots to high-tier items & unowned mutations so nothing is unbuyable!
    const allowedWeapons = this.getAllowedWeaponList();
    const allWeaponsMaxed = this.weapons.length >= 6 && this.weapons.every((w) => w.tier >= 4);
    const needWeapons = this.weapons.length < 6;
    const isWeaponSlot = !allWeaponsMaxed && allowedWeapons.length > 0 && (
      slotIndex === 0 || (slotIndex === 1 && roll < (needWeapons ? 0.68 : 0.45)) || (needWeapons && roll < 0.35)
    );

    if (isWeaponSlot) {
      // Brotato Smart Weapon Bias (~58% chance to roll an owned upgradeable weapon from class-allowed pool!)
      let wDef = pick(allowedWeapons);
      let tier = rollBrotatoTier(this.wave);
      const upgradeable = this.weapons.filter((w) => w.tier < 4 && this.isWeaponAllowed(w.id));
      if (upgradeable.length > 0 && Math.random() < 0.58) {
        const chosen = pick(upgradeable);
        wDef = WEAPONS[chosen.id] || wDef;
        // Favor matching tier (for instant merge) or strictly higher tier in late waves!
        if (Math.random() < 0.55) tier = chosen.tier;
        else if (tier < chosen.tier) tier = Math.min(4, chosen.tier + 1);
      }
      return {
        kind: 'weapon',
        weaponId: wDef.id,
        tier,
        cost: priceCurve(getWeaponTierCost(wDef, tier)),
        discounted,
        locked: false,
        sold: false,
      };
    }

    // Rare chance to offer an Isaac Mutation right in the normal shop too!
    if (unownedMuts.length > 0 && roll > 0.84) {
      const mut = pick(unownedMuts);
      return {
        kind: 'mutation',
        mutationId: mut.id,
        tier: 3,
        cost: priceCurve(mut.shopCost + 24),
        discounted,
        locked: false,
        sold: false,
      };
    }

    // Brotato 4-tier stat item (T1 凡品 -> T2 精良 -> T3 传世 -> T4 绝品红装!)
    const item = pick(SHOP_ITEMS);
    const tier = rollBrotatoTier(this.wave);
    const baseItemCost = Math.round((item.cost + 6) * (ITEM_TIER_COST_MULT[tier] || 1));
    return {
      kind: 'item',
      itemId: item.id,
      tier,
      cost: priceCurve(baseItemCost),
      discounted,
      locked: false,
      sold: false,
    };
  }

  rollBloodAltar() {
    const unowned = MUTATION_LIST.filter((m) => !this.mutations.has(m.id));
    const discount = 1 - (this.computedStats.bloodAltarDiscount || 0);
    const escalation = this.altarSacrifices * 8;
    const offers = [];
    // 1 forbidden altar offer on normal waves, 2 on Elite/Boss waves so mutations stay precious!
    const offerCount = (this.waveCfg?.isElite || this.waveCfg?.isBoss) ? 2 : 1;

    const pool = [...unowned];
    for (let i = 0; i < offerCount; i++) {
      if (pool.length > 0) {
        const idx = Math.floor(Math.random() * pool.length);
        const mut = pool.splice(idx, 1)[0];
        offers.push({
          kind: 'mutation',
          mutationId: mut.id,
          name: mut.name,
          desc: mut.desc,
          hpCost: Math.max(12, Math.round((mut.hpCost + escalation) * discount)),
          claimed: false,
        });
      } else {
        offers.push({
          kind: 'pact',
          name: '赤墨禁契',
          desc: '+30% 全局伤害，+12% 攻击速度，+18 鎏金护盾',
          effects: { damagePct: 30, attackSpeedPct: 12, shield: 18 },
          hpCost: Math.max(14, Math.round((20 + escalation) * discount)),
          claimed: false,
        });
      }
    }
    this.altarSlots = offers;
  }

  toggleLockSlot(index) {
    const slot = this.shopSlots[index];
    if (!slot || slot.sold || slot.starterLesson) return;
    slot.locked = !slot.locked;
    sound.stamp();
  }

  getShopMergeTarget(slot) {
    if (slot.tier >= 4 || (!slot.starterLesson && this.weapons.length < 6)) return null;
    return this.weapons.find((w) => w.id === slot.weaponId && w.tier === slot.tier) || null;
  }

  getShopReplaceTarget(slot) {
    if (!slot || slot.kind !== 'weapon' || this.weapons.length < 6) return null;
    if (this.getShopMergeTarget(slot)) return null;
    let lowest = null;
    for (const w of this.weapons) {
      if (w.tier < slot.tier && (!lowest || w.tier < lowest.tier)) {
        lowest = w;
      }
    }
    if (!lowest) return null;
    const oldDef = WEAPONS[lowest.id];
    const refund = Math.round(getWeaponTierCost(oldDef, lowest.tier) * 0.5);
    const netCost = Math.max(1, slot.cost - refund);
    return { weapon: lowest, refund, netCost };
  }

  buyShopSlot(index) {
    const slot = this.shopSlots[index];
    if (!slot || slot.sold) return { ok: false, reason: '魂印不足' };

    if (slot.kind === 'weapon') {
      if (!this.isWeaponAllowed(slot.weaponId)) return { ok: false, reason: '此职业不可执此兵器' };
      const match = this.getShopMergeTarget(slot);
      if (!match && this.weapons.length < 6) {
        if (this.gold < slot.cost) return { ok: false, reason: '魂印不足' };
        this.gold -= slot.cost;
        this.addWeapon(slot.weaponId, slot.tier);
        const added = this.weapons.at(-1);
        slot.sold = true;
        slot.locked = false;
        this.director.onPowerSpike(slot.tier >= 2 ? 1.8 : 1.1);
        const forgedTier4 = slot.tier >= 4;
        if (forgedTier4) sound.templeBell();
        else sound.stamp();
        return { ok: true, forgedTier4, weaponId: slot.weaponId, weaponUid: added?.uid };
      }
      if (match) {
        if (this.gold < slot.cost) return { ok: false, reason: '魂印不足' };
        this.gold -= slot.cost;
        match.tier++;
        slot.sold = true;
        slot.locked = false;
        this.recalcStats();
        this.director.onPowerSpike(2.2);
        const forgedTier4 = match.tier >= 4;
        if (forgedTier4) sound.templeBell();
        else sound.fanfare();
        return { ok: true, merged: true, forgedTier4, weaponId: match.id, weaponUid: match.uid };
      }
      const rep = this.getShopReplaceTarget(slot);
      if (rep) {
        if (this.gold < rep.netCost) return { ok: false, reason: '魂印不足' };
        const oldIdx = this.weapons.indexOf(rep.weapon);
        if (oldIdx !== -1) this.weapons.splice(oldIdx, 1);
        this.gold -= rep.netCost;
        this.addWeapon(slot.weaponId, slot.tier);
        const added = this.weapons.at(-1);
        slot.sold = true;
        slot.locked = false;
        this.recalcStats();
        this.director.onPowerSpike(slot.tier >= 3 ? 2.1 : 1.5);
        const forgedTier4 = slot.tier >= 4;
        if (forgedTier4) sound.templeBell();
        else sound.fanfare();
        return { ok: true, replaced: true, forgedTier4, weaponId: slot.weaponId, weaponUid: added?.uid };
      }
      return { ok: false, reason: '兵器栏已满（可先合阶或售出）' };
    }

    if (this.gold < slot.cost) return { ok: false, reason: '魂印不足' };

    if (slot.kind === 'mutation') {
      if (this.mutations.has(slot.mutationId)) return { ok: false, reason: '已掌握此禁术' };
      this.gold -= slot.cost;
      this.mutations.add(slot.mutationId);
      slot.sold = true;
      slot.locked = false;
      this.director.onPowerSpike(2.4);
      sound.fanfare();
      return { ok: true };
    }

    if (slot.kind === 'item') {
      const item = slot.itemId === MYTHIC_RELIC.id
        ? MYTHIC_RELIC
        : SHOP_ITEMS.find((it) => it.id === slot.itemId);
      const scaled = scaleItemForTier(item, slot.tier || 1);
      this.gold -= slot.cost;
      this.ownedItems.push(item.id);
      this.applyStatDelta(scaled.effects, scaled.healNow || 0);
      slot.sold = true;
      slot.locked = false;
      this.director.onPowerSpike(item.mythic ? 3.2 : (slot.tier || 1) >= 3 ? 2.0 : 1.1);
      if (item.mythic || (slot.tier || 1) >= 4) sound.fanfare();
      else sound.stamp();
      return { ok: true };
    }

    return { ok: false };
  }

  claimBloodAltar(index) {
    if (this.state !== 'shop' || !this.player) return { ok: false };
    const offer = this.altarSlots[index];
    if (!offer || offer.claimed) return { ok: false };
    if (this.player.maxHp - offer.hpCost < 25) {
      return { ok: false, reason: '生命上限不可低于 25' };
    }
    if (offer.kind === 'mutation' && this.mutations.has(offer.mutationId)) {
      return { ok: false, reason: '已掌握此禁术' };
    }

    this.player.baseStats.maxHp -= offer.hpCost;
    this.recalcStats(false);

    if (offer.kind === 'mutation') {
      this.mutations.add(offer.mutationId);
    } else if (offer.effects) {
      this.applyStatDelta(offer.effects, 0);
    }

    offer.claimed = true;
    this.altarSacrifices++;
    this.director.onPowerSpike(2.5);
    sound.taiko(true);
    return { ok: true };
  }

  // Merge two identical same-tier weapons in sidebar
  mergeWeapon(uid) {
    const target = this.weapons.find((w) => w.uid === uid);
    if (!target || target.tier >= 4) return false;
    const partnerIdx = this.weapons.findIndex((w) => w.uid !== uid && w.id === target.id && w.tier === target.tier);
    if (partnerIdx === -1) return false;

    this.weapons.splice(partnerIdx, 1);
    target.tier++;
    this.recalcStats();
    this.director.onPowerSpike(2.2);
    const forgedTier4 = target.tier >= 4;
    if (forgedTier4) sound.templeBell();
    else sound.fanfare();
    return { ok: true, forgedTier4, weaponId: target.id, weaponUid: target.uid };
  }

  sellWeapon(uid) {
    if (this.weapons.length <= 1) return false; // Keep at least 1 weapon
    const idx = this.weapons.findIndex((w) => w.uid === uid);
    if (idx === -1) return false;
    const w = this.weapons[idx];
    const refund = Math.max(4, Math.round(getWeaponTierCost(WEAPONS[w.id], w.tier) * 0.5));
    this.weapons.splice(idx, 1);
    this.gold += refund;
    this.recalcStats();
    sound.stamp();
    return true;
  }

  canMergeWeapon(w) {
    if (w.tier >= 4) return false;
    return this.weapons.some((o) => o.uid !== w.uid && o.id === w.id && o.tier === w.tier);
  }
}
