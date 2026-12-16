import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA_W, ARENA_H, COURTYARD_BLOCKERS, clampToCourtyard, isInsideCourtyard, GameEngine, SHRINE_AWAKENING_COUNT } from '../src/game.js';
import {
  CHARACTERS,
  DIFFICULTIES,
  LEVELUP_BLESSINGS,
  SHOP_ITEMS,
  WEAPONS,
  applyDiminishingStats,
  scaleItemForTier,
} from '../src/data.js';
import { shouldFlipEnemySpriteX } from '../src/q_sprites.js';

globalThis.window = {};

// Deterministic Mulberry32 PRNG for reproducible property-based fuzz tests
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ==================== PART A: EVERY FIXED BUG AS A PROPERTY TEST ====================

test('Property [Bug: backward-walking sprites & charge facing]: facing invariant holds across all kinds, directions, and knockbacks', () => {
  const leftAuthored = new Set(['dasher', 'brute', 'elite']);
  const allKinds = ['imp', 'spitter', 'dasher', 'mitosis', 'mini', 'brute', 'elite', 'boss'];
  for (const kind of allKinds) {
    for (const dir of [-1, 1]) {
      const expectedFlip = leftAuthored.has(kind) ? dir > 0 : dir < 0;
      assert.equal(shouldFlipEnemySpriteX(kind, dir), expectedFlip, `sprite mirror mismatch for ${kind} dir=${dir}`);
    }
  }

  // Randomized knockback impulses during locked charge must never flip faceDir
  const rng = createRng(1001);
  for (let trial = 0; trial < 30; trial++) {
    const game = new GameEngine();
    game.startNewRun('wanderer');
    const dir = rng() < 0.5 ? 1 : -1;
    game.spawnEnemy('dasher', game.player.x - dir * 130, game.player.y);
    const [e] = game.enemies;
    e.dashActive = 0.35;
    e.dashVx = dir * 640;
    e.dashVy = 0;
    e.faceDir = dir;
    e.kbx = -dir * (100 + rng() * 600);
    game.updateEnemies(0.02);
    assert.equal(e.faceDir, dir, 'knockback must never flip locked-charge facing');
  }
});

test('Property [Bug: passive melee precision-dodge]: dashing near non-charging enemies never triggers slow-mo across 60 random trajectories', () => {
  const rng = createRng(2002);
  const nonChargingKinds = ['imp', 'spitter', 'brute', 'mitosis', 'elite', 'boss'];
  for (let i = 0; i < 60; i++) {
    const game = new GameEngine();
    game.startNewRun('wanderer');
    game.weapons = [];
    game.spawnMarkers = [];
    game.spawnTimer = 999;
    const p = game.player;
    const kind = nonChargingKinds[i % nonChargingKinds.length];
    const ang = rng() * Math.PI * 2;
    const rad = 45 + rng() * 35;
    game.spawnEnemy(kind, p.x + Math.cos(ang) * rad, p.y + Math.sin(ang) * rad);
    const [e] = game.enemies;
    e.dashCd = 99;
    e.shootCd = 99;
    e.skillCd = 99;
    e.dashActive = 0;
    game.keys.add(['KeyW', 'KeyA', 'KeyS', 'KeyD'][i % 4]);
    game.triggerDash();
    game.update(0.03);
    assert.equal(game.precisionSlowTime, 0, `passive ${kind} contact must not trigger precision dodge (trial ${i})`);
  }
});

test('Property [Bug: updateEnemies array-splice crash on multi-kill Iaido]: 40 dense-mob precision counters never throw', () => {
  const rng = createRng(3003);
  for (let trial = 0; trial < 40; trial++) {
    const game = new GameEngine();
    game.startNewRun('wanderer');
    game.spawnMarkers = [];
    game.spawnTimer = 999;
    const p = game.player;
    const count = 4 + Math.floor(rng() * 14);
    for (let k = 0; k < count; k++) {
      game.spawnEnemy(k === 0 ? 'dasher' : 'imp', p.x + 25 + rng() * 80, p.y + (rng() - 0.5) * 60);
      game.enemies[k].hp = 1; // Guarantee multi-kill splice inside performIaidoCounter!
    }
    const bull = game.enemies[0];
    bull.dashActive = 0.4;
    bull.dashVx = -665;
    bull.dashVy = 0;
    bull.x = p.x + 48;
    bull.y = p.y;
    game.keys.add('KeyW');
    game.triggerDash();
    assert.doesNotThrow(() => {
      for (let f = 0; f < 4; f++) game.update(0.02);
    });
    for (const rem of game.enemies) {
      assert.ok(rem && rem.hp > 0, 'no undefined or dead enemy may remain after splice');
    }
  }
});

test('Property [Bug: shrine hidden boss trigger]: shrineBoss spawns iff wave === 10 && sacrifices >= 5 && !endless', () => {
  for (const wave of [5, 8, 10, 12, 13]) {
    for (const sacrifices of [0, 4, SHRINE_AWAKENING_COUNT, 7]) {
      for (const endless of [false, true]) {
        const game = new GameEngine();
        game.startNewRun('wanderer');
        game.altarSacrifices = sacrifices;
        game.endless = endless;
        game.startWave(wave);
        game.updateSpawning(1.2);
        const expectShrine = wave === 10 && sacrifices >= SHRINE_AWAKENING_COUNT && !endless;
        const hasShrineBoss = game.enemies.some((e) => e.shrineBoss);
        assert.equal(hasShrineBoss, expectShrine, `wave=${wave} sacrifices=${sacrifices} endless=${endless}`);
      }
    }
  }
});

test('Property [Bug: non-positive damage heals enemy]: 100 random non-positive/NaN damage calls never heal or corrupt weaponDamage', () => {
  const rng = createRng(4004);
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.spawnEnemy('brute', 500, 500);
  const e = game.enemies[0];
  const initHp = e.hp;
  const badValues = [0, -1, -50, NaN, -Infinity, Infinity];
  for (let i = 0; i < 100; i++) {
    const val = i < badValues.length ? badValues[i] : -(rng() * 500);
    game.damageEnemy(e, val, false, 0, 0, false, 'katana');
    assert.equal(e.hp, initHp, `enemy hp mutated by invalid dmg=${val}`);
    assert.equal(game.weaponDamage.get('katana') || 0, 0, `weaponDamage corrupted by invalid dmg=${val}`);
  }
});

// ==================== PART B: HIDDEN INVARIANTS & FORMAL BOUND PROOFS ====================

test('Invariant [Monotonicity & Caps]: applyDiminishingStats is monotonic non-decreasing and strictly bounded across 200 random pairs', () => {
  const rng = createRng(5005);
  const keys = ['damagePct', 'attackSpeedPct', 'critChance', 'armor', 'dodge', 'bleedChance', 'burnChance', 'bindChance'];
  for (let i = 0; i < 200; i++) {
    const a = {};
    const b = {};
    for (const k of keys) {
      const base = k.includes('Chance') || k === 'dodge' ? rng() * 3 : -50 + rng() * 400;
      const delta = k.includes('Chance') || k === 'dodge' ? rng() * 2 : rng() * 200;
      a[k] = base;
      b[k] = base + delta;
    }
    const sa = applyDiminishingStats(a);
    const sb = applyDiminishingStats(b);
    for (const k of keys) {
      assert.ok(Number.isFinite(sa[k]) && Number.isFinite(sb[k]), `${k} must be finite`);
      assert.ok(sb[k] >= sa[k] - 1e-12, `applyDiminishingStats violated monotonicity on ${k}`);
    }
    assert.ok(sb.critChance <= 0.92 + 1e-12);
    assert.ok(sb.dodge <= 0.6 + 1e-12);
    assert.ok(sb.bleedChance <= 0.48 + 1e-12);
    assert.ok(sb.burnChance <= 0.48 + 1e-12);
    assert.ok(sb.bindChance <= 0.48 + 1e-12);
  }
});

test('Invariant [Purity & Exactness]: previewBlessing never mutates state and matches applyStatDelta across 100 random builds (incl. clamped maxHp)', () => {
  const rng = createRng(6006);
  for (let i = 0; i < 100; i++) {
    const game = new GameEngine();
    const char = CHARACTERS[i % CHARACTERS.length];
    game.startNewRun(char.id);
    // Fuzz starting baseStats including extreme negative maxHp (forces 25 floor clamping!)
    if (i % 5 === 0) game.applyStatDelta({ maxHp: -120 });
    game.player.hp = Math.max(1, Math.round(game.player.maxHp * (0.1 + rng() * 0.9)));
    const blessing = LEVELUP_BLESSINGS[i % LEVELUP_BLESSINGS.length];

    const snapStats = { ...game.computedStats };
    const snapHp = game.player.hp;
    const snapMaxHp = game.player.maxHp;
    const snapShield = game.player.shield;

    const preview = game.previewBlessing(blessing);
    assert.deepEqual(game.computedStats, snapStats, 'previewBlessing must be pure');
    assert.equal(game.player.hp, snapHp);
    assert.equal(game.player.maxHp, snapMaxHp);
    assert.equal(game.player.shield, snapShield);

    game.applyStatDelta(blessing.effects, blessing.healNow || 0);
    assert.equal(game.player.maxHp, preview.maxHp, `maxHp mismatch on trial ${i}`);
    assert.equal(game.player.hp, preview.hp, `hp mismatch on trial ${i}`);
    assert.equal(game.player.shield, preview.shield, `shield mismatch on trial ${i}`);
    assert.ok(game.player.maxHp >= 25, 'maxHp must respect 25 floor');
    assert.ok(game.player.hp >= 1 && game.player.hp <= game.player.maxHp);
  }
});

test('Invariant [Clamped Lower Bounds]: stacking negative shop items 20x never breaks maxHp >= 25 or inverts multipliers', () => {
  const negItems = ['greedy_brush', 'heavy_inkstone', 'glass_blade', 'gale_boots', 'vermilion_eye', 'mad_ink_pill'];
  for (const itemId of negItems) {
    const game = new GameEngine();
    game.startNewRun('mystic');
    game.gold = 99999;
    for (let k = 0; k < 20; k++) {
      game.shopSlots[0] = { kind: 'item', itemId, tier: 4, cost: 10, sold: false, locked: false };
      game.buyShopSlot(0);
    }
    const s = game.computedStats;
    assert.ok(game.player.maxHp >= 25, `${itemId} pushed maxHp below 25: ${game.player.maxHp}`);
    assert.ok(game.player.hp >= 1 && game.player.hp <= game.player.maxHp);
    assert.ok(s.moveSpeed >= 130, `${itemId} broke moveSpeed floor: ${s.moveSpeed}`);
    assert.ok(s.damagePct >= -60, `${itemId} broke damagePct floor: ${s.damagePct}`);
    assert.ok(s.attackSpeedPct >= -60, `${itemId} broke attackSpeedPct floor: ${s.attackSpeedPct}`);
    assert.ok(s.rangePct >= -50, `${itemId} broke rangePct floor: ${s.rangePct}`);
    assert.ok(s.armor >= -10, `${itemId} broke armor floor: ${s.armor}`);
  }
});

test('Invariant [Economy & Shop Closure]: 150 random shop/merge/sell/reroll operations preserve gold >= 0, 1..6 weapons, tier 1..4, cost >= 1', () => {
  const rng = createRng(7007);
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.finishWave();
  game.gold = 500;
  for (let step = 0; step < 150; step++) {
    const op = Math.floor(rng() * 5);
    if (op === 0) game.buyShopSlot(Math.floor(rng() * 4));
    else if (op === 1) game.rerollShop();
    else if (op === 2 && game.weapons.length > 0) game.mergeWeapon(game.weapons[Math.floor(rng() * game.weapons.length)].uid);
    else if (op === 3 && game.weapons.length > 0) game.sellWeapon(game.weapons[Math.floor(rng() * game.weapons.length)].uid);
    else {
      game.bellShopDiscount = rng() < 0.5 ? 0.25 : 0;
      game.rollShop(true);
    }
    assert.ok(Number.isFinite(game.gold) && game.gold >= 0, `invalid gold=${game.gold}`);
    assert.ok(game.weapons.length >= 1 && game.weapons.length <= 6, `invalid weapon count=${game.weapons.length}`);
    for (const w of game.weapons) {
      assert.ok(w.tier >= 1 && w.tier <= 4 && Number.isInteger(w.tier), `invalid weapon tier=${w.tier}`);
      assert.ok(Boolean(WEAPONS[w.id]), `unknown weapon id=${w.id}`);
    }
    for (const slot of game.shopSlots) {
      if (slot) assert.ok(Number.isFinite(slot.cost) && slot.cost >= 1, `invalid shop cost=${slot.cost}`);
    }
  }
});

test('Invariant [Finite State, Bounds & Zero-Zombie Combat]: 180-tick fuzzed combat across all characters & difficulties stays finite and bounded', () => {
  const rng = createRng(8008);
  for (const char of CHARACTERS) {
    for (const diff of Object.keys(DIFFICULTIES)) {
      const game = new GameEngine();
      game.difficulty = diff;
      game.startNewRun(char.id);
      game.startWave(5);
      game.godMode = true;
      game.director.lastMetrics.speedMult; // must be initialized finite before first update!
      assert.ok(Number.isFinite(game.director.lastMetrics.speedMult));

      const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
      for (let tick = 0; tick < 180; tick++) {
        game.keys.clear();
        game.keys.add(keys[Math.floor(rng() * 4)]);
        if (tick % 25 === 0) game.triggerDash();
        game.update(1 / 60);
        const p = game.player;
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.hp));
        assert.ok(p.x >= 30 && p.x <= ARENA_W - 30, `player.x out of bounds: ${p.x}`);
        assert.ok(p.y >= 30 && p.y <= ARENA_H - 30, `player.y out of bounds: ${p.y}`);
        assert.ok(p.hp <= p.maxHp && p.maxHp >= 25);
        for (const e of game.enemies) {
          assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.hp));
          assert.ok(e.hp > 0, `zombie enemy hp=${e.hp} left in enemies array`);
        }
        for (const pr of game.projectiles) {
          assert.ok(Number.isFinite(pr.x) && Number.isFinite(pr.y) && Number.isFinite(pr.vx) && Number.isFinite(pr.vy));
        }
      }
    }
  }
});

test('Invariant [Item Tier Scaling]: scaleItemForTier produces finite scaled effects across all items and tiers 1..4', () => {
  for (const item of SHOP_ITEMS) {
    for (const tier of [1, 2, 3, 4]) {
      const scaled = scaleItemForTier(item, tier);
      for (const [k, v] of Object.entries(scaled.effects)) {
        assert.ok(Number.isFinite(v), `non-finite scaled effect ${item.id} T${tier}.${k}`);
      }
      assert.ok(Array.isArray(scaled.lines) && scaled.lines.length === item.lines.length);
    }
  }
});

test('Invariant [Phoenix Hall Compound Walkable Bounds]: 300 random points clamped to courtyard never enter any podium blocker and alcoves remain walkable', () => {
  const rng = createRng(9009);
  assert.equal(COURTYARD_BLOCKERS.length, 5);

  // Recessed west & east courtyard alcoves flanking Chūdō must be walkable!
  assert.equal(isInsideCourtyard(360, 90, 20), true, 'west alcove between Chūdō and west wing should be walkable');
  assert.equal(isInsideCourtyard(1800, 90, 20), true, 'east alcove between Chūdō and east wing should be walkable');
  // Podium interiors must be blocked!
  assert.equal(isInsideCourtyard(1080, 120, 20), false, 'Chūdō podium interior must be blocked');
  assert.equal(isInsideCourtyard(1080, 210, 20), false, 'front staircase interior must be blocked');
  assert.equal(isInsideCourtyard(60, 180, 20), false, 'west forward wing arm must be blocked');
  assert.equal(isInsideCourtyard(2100, 180, 20), false, 'east forward wing arm must be blocked');
  assert.equal(isInsideCourtyard(360, 10, 0), false, 'north gallery apron strip must be blocked');

  // 300 random points across entire arena + outside margins always resolve outside all 5 podium blockers
  for (let i = 0; i < 300; i++) {
    const rx = -100 + rng() * (ARENA_W + 200);
    const ry = -100 + rng() * (ARENA_H + 200);
    const p = clampToCourtyard(rx, ry, 44);
    assert.ok(p.x >= 44 && p.x <= ARENA_W - 44 && p.y >= 44 && p.y <= ARENA_H - 44);
    for (const b of COURTYARD_BLOCKERS) {
      const insideRaw = p.x > b.x0 && p.x < b.x1 && p.y < b.y1;
      assert.equal(insideRaw, false, `clamped point (${p.x},${p.y}) landed inside blocker ${b.id}`);
    }
  }

  // Bug regression [weapon clipping into central stairs/podiums]: orbiting weapons around a hero standing at the stairs apron always clamp cleanly in front of stairs
  const heroAtStairs = clampToCourtyard(1080, 260, 44);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const wp = clampToCourtyard(heroAtStairs.x + Math.cos(a) * 68, heroAtStairs.y + Math.sin(a) * 68, 40);
    for (const b of COURTYARD_BLOCKERS) {
      const inside = wp.x > b.x0 && wp.x < b.x1 && wp.y < b.y1;
      assert.equal(inside, false, `weapon orbit point (${wp.x},${wp.y}) clipped into blocker ${b.id}`);
    }
  }
});
