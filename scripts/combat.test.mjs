import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA_W, ARENA_H, GameEngine, SHRINE_AWAKENING_COUNT } from '../src/game.js';
import { MUTATIONS, WEAPONS } from '../src/data.js';
import { shouldFlipEnemySpriteX } from '../src/q_sprites.js';

globalThis.window = {}; // The browser audio context is optional in headless tests.

test('opening lesson stages one charger and offers an affordable matched upgrade', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer', { intro: true });
  assert.deepEqual(game.spawnMarkers.map((marker) => marker.kind), ['dasher']);

  game.finishWave();
  const offer = game.shopSlots[0];
  const target = game.getShopMergeTarget(offer);
  assert.equal(target.tier, 1);
  assert.ok(offer.cost <= game.gold);
  assert.equal(game.buyShopSlot(0).merged, true);
  assert.equal(target.tier, 2);
  assert.equal(game.weapons.length, 2);

  game.startWave(2);
  assert.ok(game.spawnMarkers.length > 1);
});

test('practice bull survives automatic fire and gets multiple charges before normal spawning', () => {
  let chargePrompts = 0;
  const game = new GameEngine({ onBanner: (text) => {
    if (text.startsWith('等牛妖冲到身前')) chargePrompts++;
  } });
  game.startNewRun('wanderer', { intro: true });
  const waveTime = game.waveTimeLeft;
  for (let i = 0; i < 7 * 60; i++) game.update(1 / 60);

  const [charger] = game.enemies;
  assert.equal(game.enemies.length, 1);
  assert.equal(charger.hp, charger.maxHp);
  assert.ok(chargePrompts >= 2);
  assert.equal(game.waveTimeLeft, waveTime);
  assert.ok(game.dodgePracticeTime > 0);

  for (let i = 0; i < 8 * 60; i++) game.update(1 / 60);
  assert.equal(game.dodgePracticeTime, 0);
  assert.ok(game.waveTimeLeft < waveTime);
});

test('dodging the practice charge ends training and slows enemies while the player keeps moving', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer', { intro: true });
  game.spawnMarkers = [];
  game.weapons = [];
  const p = game.player;
  game.spawnEnemy('dasher', p.x + 46, p.y, true);
  const [charger] = game.enemies;
  charger.dashActive = 0.4;
  charger.dashVx = -510;

  game.keys.add('KeyW');
  game.triggerDash();
  game.update(0.02);
  game.update(0.02);
  assert.equal(game.dodgePracticeTime, 0);
  assert.equal(game.precisionDash, null);
  assert.equal(p.hp, p.maxHp);
  assert.ok(game.precisionSlowTime > 0);
  assert.equal(charger.chargeResolved, true);

  const y = p.y;
  const x = charger.x;
  const waveTime = game.waveTimeLeft;
  game.update(0.04);
  assert.ok(Math.abs(p.y - (y - game.computedStats.moveSpeed * 3.5 * 0.04)) < 1e-8);
  assert.ok(Math.abs(charger.x - (x - 510 * 0.04 * 0.32)) < 1e-8);
  assert.ok(Math.abs(game.waveTimeLeft - (waveTime - 0.04 * 0.32)) < 1e-8);

  game.damageEnemy(charger, 1, false);
  assert.equal(charger.hp, charger.maxHp - 1);
});

test('precision requires a real attack inside the window and can trigger again on a new dash', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.weapons = [];
  game.spawnMarkers = [];
  game.spawnTimer = 100;
  const p = game.player;
  game.keys.add('KeyW');
  game.triggerDash();
  for (let i = 0; i < 9; i++) game.update(1 / 30);
  assert.equal(game.precisionDash, null);
  assert.equal(game.precisionSlowTime, 0);
  game.spawnEnemyBullet({ x: p.x - 30, y: p.y, name: '灯笼' }, 0, 400, 7, 8);
  game.update(0.03);
  assert.equal(game.precisionSlowTime, 0);

  for (let attempt = 0; attempt < 2; attempt++) {
    p.dashCd = 0;
    p.dashTime = 0;
    game.precisionSlowTime = 0;
    p.x = 720;
    p.y = 460;
    game.triggerDash();
    game.enemyBullets = [];
    game.spawnEnemyBullet({ x: p.x - 50, y: p.y, name: '灯笼' }, 0, 1600, 7, 8);
    const [bullet] = game.enemyBullets;
    game.update(0.05);
    assert.ok(game.precisionSlowTime > 0);
    assert.equal(game.precisionDash, null);
    assert.equal(bullet.precisionDodged, true);
  }
});

test('a detonating curse ring can be precisely dodged by leaving its area', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.startWave(2);
  game.spawnMarkers = [];
  const p = game.player;
  game.hazards.push({ x: p.x, y: p.y, r: 58, dmg: 15, timer: 0.11 });
  game.keys.add('KeyW');
  game.triggerDash();
  for (let i = 0; i < 4; i++) game.update(0.03);
  assert.ok(p.y < 460 - 69);
  assert.equal(p.hp, p.maxHp);
  assert.equal(game.hazards.length, 0);
  assert.ok(game.precisionSlowTime > 0);
});

test('combat charge and curse warnings use the shorter timing, while practice stays generous', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer', { intro: true });
  game.spawnEnemy('dasher', game.player.x - 150, game.player.y, true);
  const [trainer] = game.enemies;
  trainer.dashCd = 0;
  game.updateEnemies(0.01);
  assert.equal(trainer.telegraph, 0.86);

  const modes = [
    { difficulty: 'normal', dasher: 0.46, elite: 0.55, boss: 0.50, curse: 0.98 },
    { difficulty: 'asura', dasher: 0.39, elite: 0.52, boss: 0.47, curse: 0.94 },
  ];
  for (const mode of modes) {
    game.difficulty = mode.difficulty;
    game.startWave(5);
    for (const kind of ['dasher', 'elite', 'boss']) {
      game.spawnEnemy(kind, game.player.x - 170, game.player.y);
      const enemy = game.enemies.at(-1);
      enemy.dashCd = 0;
      game.updateEnemies(0.01);
      assert.equal(enemy.telegraph, mode[kind]);
      assert.equal(enemy.dashDuration, kind === 'boss' ? 0.50 : 0.40);
    }

    game.hazardTimer = 0;
    game.updateHazards(0.01);
    assert.equal(game.hazards[0].maxTimer, mode.curse);
    assert.ok(Math.abs(game.hazards[0].timer - (mode.curse - 0.01)) < 1e-8);
  }
});

test('charge facing stays locked when the player crosses behind the enemy', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.spawnEnemy('dasher', game.player.x - 120, game.player.y);
  const [charger] = game.enemies;
  charger.dashCd = 0;
  game.updateEnemies(0.02);
  assert.equal(charger.telegraph, 0.46);
  assert.equal(charger.faceDir, 1);

  game.player.x = charger.x - 140;
  game.updateEnemies(0.02);
  assert.equal(charger.faceDir, 1);

  charger.telegraph = 0;
  charger.dashActive = 0.005;
  const startX = charger.x;
  game.updateEnemies(0.02);
  assert.ok(charger.x > startX);
  assert.equal(charger.faceDir, 1);

  charger.kbx = 300;
  game.updateEnemies(0.02);
  assert.equal(charger.faceDir, -1, 'knockback should not dictate facing');
});

test('pixel sprite mirroring accounts for left-facing bull and red ogre frames', () => {
  assert.equal(shouldFlipEnemySpriteX('dasher', -1), false);
  assert.equal(shouldFlipEnemySpriteX('dasher', 1), true);
  assert.equal(shouldFlipEnemySpriteX('brute', -1), false);
  assert.equal(shouldFlipEnemySpriteX('brute', 1), true);
  assert.equal(shouldFlipEnemySpriteX('elite', -1), false);
  assert.equal(shouldFlipEnemySpriteX('elite', 1), true);
  assert.equal(shouldFlipEnemySpriteX('imp', -1), true);
  assert.equal(shouldFlipEnemySpriteX('imp', 1), false);
});

test('wave four charges pass through the east courtyard and leave enemy bullets in play', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.startWave(4);
  const east = ARENA_W - 226;
  const y = ARENA_H * 0.55;
  game.spawnEnemy('dasher', east - 65, y);
  const [charger] = game.enemies;
  charger.dashActive = 0.4;
  charger.dashVx = 510;
  const bullet = { x: east + 20, y };
  game.enemyBullets = [bullet];

  game.updateEnemies(0.14);

  assert.ok(charger.x > east);
  assert.ok(charger.dashActive > 0);
  assert.deepEqual(game.enemyBullets, [bullet]);
});

test('recap attributes actual HP loss and effective weapon damage', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.computedStats.dodge = 0;
  game.computedStats.armor = 0;
  game.desperateCount = 1;
  game.player.invuln = 0;
  game.player.shield = 5;
  game.damagePlayer(8, '朱砂咒阵');
  assert.equal(game.waveDamageTaken.get('朱砂咒阵'), 3);
  assert.equal(game.defeatSource, null);

  game.spawnEnemy('imp', 100, 100);
  const enemy = game.enemies[0];
  enemy.hp = 2;
  game.damageEnemy(enemy, 20, false, 0, 0, false, 'katana');
  assert.equal(game.weaponDamage.get('katana'), 2);

  game.player.hp = 5;
  game.player.invuln = 0;
  game.damagePlayer(16, '鬼面赤灯笼 · 弹幕');
  assert.equal(game.state, 'gameover');
  assert.equal(game.defeatSource, '鬼面赤灯笼 · 弹幕');
  assert.equal(game.waveDamageTaken.get(game.defeatSource), 5);
});

test('blessing preview matches applied stats and shield without mutating the current build', () => {
  const game = new GameEngine();
  game.startNewRun('mystic');
  game.player.hp = 20;
  const current = { ...game.computedStats };
  const priorHp = game.player.hp;
  const blessing = { effects: { maxHp: 24, shield: 15, attackSpeedPct: 88 }, healNow: 24 };
  const preview = game.previewBlessing(blessing);
  assert.deepEqual(game.computedStats, current);
  assert.equal(game.player.hp, priorHp);
  game.applyStatDelta(blessing.effects, blessing.healNow);
  assert.equal(game.computedStats.maxHp, preview.maxHp);
  assert.equal(game.computedStats.attackSpeedPct, preview.attackSpeedPct);
  assert.equal(game.player.hp, preview.hp);
  assert.equal(game.player.shield, preview.shield);
});

test('shrine preserves mutation names, discount, escalation, and minimum max health', () => {
  const game = new GameEngine();
  game.startNewRun('zealot');
  game.rollBloodAltar();
  const offer = game.altarSlots[0];
  const original = MUTATIONS[offer.mutationId];
  assert.equal(offer.name, original.name);
  assert.equal(offer.hpCost, Math.max(12, Math.round(original.hpCost * 0.65)));
  assert.equal(game.claimBloodAltar(0).ok, false, 'not available outside shop');

  game.state = 'shop';
  const maxHp = game.player.maxHp;
  game.altarSlots.push({ ...offer });
  assert.equal(game.claimBloodAltar(0).ok, true);
  assert.equal(game.player.maxHp, maxHp - offer.hpCost);
  assert.ok(game.mutations.has(offer.mutationId));
  assert.equal(game.altarSacrifices, 1);
  assert.equal(game.claimBloodAltar(0).ok, false, 'cannot take a claimed offer twice');
  assert.equal(game.claimBloodAltar(1).ok, false, 'cannot take an already-owned mutation');

  game.startWave(3);
  game.finishWave();
  assert.equal(game.altarSlots.length, 2, 'elite wave still rolls two');
  for (const off of game.altarSlots) {
    assert.equal(off.hpCost, Math.max(12, Math.round((MUTATIONS[off.mutationId].hpCost + 8) * 0.65)));
  }
  const expensive = game.altarSlots[0];
  const tooLow = 24 + expensive.hpCost;
  game.applyStatDelta({ maxHp: tooLow - game.player.maxHp });
  assert.equal(game.claimBloodAltar(0).ok, false);
  assert.equal(game.altarSacrifices, 1);
  assert.equal(game.player.maxHp, tooLow);
  game.applyStatDelta({ maxHp: 1 });
  assert.equal(game.claimBloodAltar(0).ok, true);
  assert.equal(game.player.maxHp, 25);
});

test('mortal and keeper victories retain the ordinary final boss and allow endless', () => {
  for (const [purchases, ending] of [[0, 'mortal'], [1, 'keeper'], [4, 'keeper']]) {
    const game = new GameEngine();
    game.startNewRun('wanderer');
    game.altarSacrifices = purchases;
    game.startWave(10);
    game.updateSpawning(1.2);
    assert.equal(game.bossRef.name, '无面墨尊');
    assert.equal(game.bossRef.shrineBoss, false);
    assert.equal(game.shrineTrial, 'inactive');
    game.finishWave();
    assert.equal(game.state, 'victory');
    assert.equal(game.shrineEnding, ending);
    game.endless = true;
    game.startWave(11);
    game.finishWave();
    assert.equal(game.state, 'shop');
  }
});

test('five shrine trades earn a hidden final boss that survives the wave timer', () => {
  const game = new GameEngine();
  game.startNewRun('zealot');
  game.applyStatDelta({ maxHp: 125 });
  for (let wave = 5; wave < 10; wave++) {
    game.startWave(wave);
    game.finishWave();
    assert.ok(game.claimBloodAltar(0).ok);
  }
  assert.equal(game.altarSacrifices, SHRINE_AWAKENING_COUNT);
  game.startWave(10);
  assert.equal(game.shrineTrial, 'active');
  assert.equal(game.spawnMarkers.filter((m) => m.kind === 'boss').length, 1);
  assert.ok(game.spawnMarkers.every((m) => m.kind !== 'elite'));
  game.waveTimeLeft = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'playing', 'does not skip the hidden boss during the spawn warning');
  game.updateSpawning(1.2);
  const boss = game.bossRef;
  assert.equal(boss.name, '古佛·无相');
  assert.equal(boss.shrineBoss, true);
  assert.ok(boss.hp > 0);
  game.update(1 / 60);
  game.finishWave();
  assert.equal(game.state, 'playing', 'overtime until the boss is defeated');
  game.damageEnemy(boss, boss.hp, false);
  game.hitstop = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'victory');
  assert.equal(game.shrineTrial, 'cleared');
  assert.equal(game.shrineEnding, 'unbound');
  game.endless = true;
  game.startWave(12);
  game.updateSpawning(1.2);
  assert.equal(game.bossRef.shrineBoss, false, 'does not recur during endless');

  game.startNewRun();
  assert.equal(game.altarSacrifices, 0);
  assert.equal(game.shrineEnding, null);
  assert.equal(game.shrineTrial, 'inactive');
});

test('the hidden boss marks fixed curse circles and records a real defeat', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.altarSacrifices = SHRINE_AWAKENING_COUNT;
  game.startWave(10);
  game.updateSpawning(1.2);
  const boss = game.bossRef;
  game.enemies = [boss];
  const p = game.player;
  boss.x = p.x + 250;
  boss.y = p.y;
  boss.shrineCastCount = 1;
  boss.shootCd = 0;
  game.updateEnemies(1 / 60);
  assert.equal(game.hazards.length, 3);
  const mark = game.hazards.find((h) => h.r === 74);
  assert.equal(mark.x, p.x);
  assert.equal(mark.y, p.y);
  assert.equal(mark.maxTimer, 1.1);
  assert.equal(mark.source, '无相佛眼');
  p.x += 125;
  game.updateHazards(0.8);
  assert.equal(game.player.hp, game.player.maxHp, 'no damage before the warning ends');
  assert.notEqual(mark.x, p.x, 'marks do not track the player');
  game.updateHazards(0.4);
  assert.equal(game.player.hp, game.player.maxHp, 'walking out avoids the hit');
  assert.equal(game.hazards.length, 0);
  game.desperateCount = 1;
  p.invuln = 0;
  p.hp = 1;
  game.damagePlayer(10, '古佛·无相');
  assert.equal(game.state, 'gameover');
  assert.equal(game.shrineTrial, 'failed');
  assert.equal(game.shrineEnding, null);
});

test('precision dodge ignores passive walking contact but triggers slow-mo + Iaido counter on fast bull charges', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.weapons = [];
  game.spawnMarkers = [];
  game.spawnTimer = 100;
  const p = game.player;

  // 1. Passive walking Red Ogre must NOT trigger precision dodge
  game.spawnEnemy('brute', p.x + 56, p.y);
  game.keys.add('KeyA');
  game.triggerDash();
  game.update(0.03);
  assert.equal(game.precisionSlowTime, 0, 'passive melee walking contact must not trigger slow-mo');
  assert.equal(game.slashes.some((s) => s.type === 'iaido_flash'), false);

  // 2. Fast combat Bull charge (665 speed) MUST trigger slow-mo + Iaido counter-slash
  game.enemies = [];
  p.dashCd = 0;
  p.dashTime = 0;
  game.precisionDash = null;
  game.precisionSlowTime = 0;
  game.spawnEnemy('dasher', p.x + 180, p.y);
  const [bull] = game.enemies;
  bull.dashCd = 0;
  game.updateEnemies(0.01);
  assert.ok(Math.hypot(bull.dashVx, bull.dashVy) >= 660, 'combat bull charge speed should be boosted (~665)');

  bull.x = p.x + 52;
  bull.telegraph = 0;
  bull.dashActive = 0.4;
  bull.dashVx = -665;
  bull.dashVy = 0;
  const startHp = bull.hp;
  game.keys.clear();
  game.keys.add('KeyW');
  game.triggerDash();
  game.update(0.03);
  assert.ok(game.precisionSlowTime > 0, 'fast bull charge dodge should trigger slow-mo');
  assert.equal(bull.chargeResolved, true);
  assert.ok(game.slashes.some((s) => s.type === 'iaido_flash'), 'should emit straight-line Iaido flash');
  assert.ok(bull.hp < startHp, 'Iaido counter-slash should damage the dodged charging bull');
});

test('boss execution triggers slow-mo freeze, vermilion stamp callback, and build style tinting classifies cleanly', () => {
  const executed = [];
  const game = new GameEngine({ onBossExecuted: (info) => executed.push(info) });
  game.startNewRun('wanderer');
  game.startWave(10);
  game.updateSpawning(1.2);
  const boss = game.bossRef;
  assert.ok(boss && boss.kind === 'boss');
  game.killEnemy(boss, false, 0);
  assert.ok(game.bulletTime >= 0.55);
  assert.equal(executed.length, 1);
  assert.equal(executed[0].kanji, '斩');

  // Verify build-style visual tint classification
  game.player.baseStats.bleedChance = 0.30;
  game.player.baseStats.burnChance = 0;
  game.player.baseStats.bindChance = 0;
  game.recalcStats();
  assert.equal(game.getBuildStyle(), 'bleed');
  game.player.baseStats.bleedChance = 0;
  game.player.baseStats.burnChance = 0.30;
  game.recalcStats();
  assert.equal(game.getBuildStyle(), 'burn');
  game.player.baseStats.burnChance = 0;
  game.player.baseStats.bindChance = 0.30;
  game.recalcStats();
  assert.equal(game.getBuildStyle(), 'bind');
});

test('all 6 Tier-4 weapons trigger their distinct evolution mechanics', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.spawnMarkers = [];
  game.enemies = [];

  // 1. Katana Tier 4: every 3rd swing fires a giant piercing crescent wave
  game.weapons = [];
  game.addWeapon('katana', 4);
  const katana = game.weapons[0];
  katana.wx = game.player.x; katana.wy = game.player.y; katana.angle = 0;
  game.fireWeapon(katana, WEAPONS.katana, 145);
  game.fireWeapon(katana, WEAPONS.katana, 145);
  assert.equal(game.projectiles.length, 0);
  game.fireWeapon(katana, WEAPONS.katana, 145);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].shape, 'crescent');
  assert.ok(game.projectiles[0].pierce >= 6 && game.projectiles[0].radius >= 20);

  // 2. Flintlock Tier 4: 3-bolt piercing fan volley
  game.projectiles = [];
  game.weapons = [];
  game.addWeapon('flintlock', 4);
  const flint = game.weapons[0];
  flint.wx = game.player.x; flint.wy = game.player.y; flint.angle = 0;
  game.fireWeapon(flint, WEAPONS.flintlock, 430);
  assert.equal(game.projectiles.length, 3);
  assert.ok(game.projectiles.every((p) => p.pierce >= 2));

  // 3. Talisman Tier 4: every 3rd cast fires 3 homing talismans
  game.projectiles = [];
  game.weapons = [];
  game.addWeapon('talisman', 4);
  const tali = game.weapons[0];
  tali.wx = game.player.x; tali.wy = game.player.y; tali.angle = 0;
  game.fireWeapon(tali, WEAPONS.talisman, 460);
  assert.equal(game.projectiles.length, 1);
  game.projectiles = [];
  game.fireWeapon(tali, WEAPONS.talisman, 460);
  assert.equal(game.projectiles.length, 1);
  game.projectiles = [];
  game.fireWeapon(tali, WEAPONS.talisman, 460);
  assert.equal(game.projectiles.length, 3);
  assert.ok(game.projectiles.every((p) => p.shape === 'talisman' && p.homing > 0));

  // 4. Spear Tier 4: every thrust launches a piercing golden gale needle
  game.projectiles = [];
  game.weapons = [];
  game.addWeapon('spear', 4);
  const spear = game.weapons[0];
  spear.wx = game.player.x; spear.wy = game.player.y; spear.angle = 0;
  game.fireWeapon(spear, WEAPONS.spear, 175);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].shape, 'needle');
  assert.ok(game.projectiles[0].pierce >= 5);

  // 5. Chakram Tier 4: hovers at apex and repeatedly clears hitIds to shred
  game.projectiles = [];
  game.weapons = [];
  game.addWeapon('chakram', 4);
  const chak = game.weapons[0];
  chak.wx = game.player.x; chak.wy = game.player.y; chak.angle = 0;
  game.fireWeapon(chak, WEAPONS.chakram, 340);
  const [disc] = game.projectiles;
  assert.equal(disc.hoverSpin, true);
  disc.age = 0.43;
  disc.hitIds.add(999);
  for (let i = 0; i < 6; i++) game.updateProjectiles(0.05);
  assert.ok(Math.hypot(disc.vx, disc.vy) < 250, 'Tier-4 chakram should slow down to hover-spin at apex');
  assert.equal(disc.hitIds.has(999), false, 'Tier-4 chakram should clear hitIds periodically while hovering');

  // 6. Staff Tier 4: explodes into 4 radial mini embers on hit
  game.projectiles = [];
  game.weapons = [];
  game.addWeapon('staff', 4);
  const staff = game.weapons[0];
  staff.wx = 600; staff.wy = 460; staff.angle = 0;
  game.spawnEnemy('brute', 630, 460);
  game.fireWeapon(staff, WEAPONS.staff, 400);
  assert.equal(game.projectiles[0].clusterSplit, true);
  game.updateProjectiles(0.06);
  const embers = game.projectiles.filter((p) => p.isSplit && p.shape === 'orb' && p.splashRadius > 0);
  assert.equal(embers.length, 4, 'Tier-4 staff orb should split into 4 radial explosive embers');
});

test('East Bell Tower greed challenge spawns Bounty Elite, drops bounty gold, and discounts next shop by 25%', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.finishWave();
  assert.equal(game.state, 'shop');
  assert.equal(game.toggleBellChallenge(), true);
  assert.equal(game.bellChallengeArmed, true);

  game.startWave(2);
  assert.equal(game.bellChallengeArmed, false);
  assert.equal(game.bellChallengeActive, true);
  const bountyMarkers = game.spawnMarkers.filter((m) => m.opts?.bounty);
  assert.equal(bountyMarkers.length, 1);

  game.updateSpawning(1.0);
  const bounty = game.enemies.find((e) => e.bountyElite);
  assert.ok(bounty, 'Bounty Elite should spawn in the East courtyard');
  assert.equal(bounty.name, '金甲鬼将');

  const pickupsBefore = game.pickups.length;
  game.killEnemy(bounty, false, 0);
  const bountyCoins = game.pickups.slice(pickupsBefore).filter((p) => p.type === 'gold');
  const totalBountyVal = bountyCoins.reduce((sum, c) => sum + c.value, 0);
  assert.ok(totalBountyVal >= 70, 'Bounty Elite should drop massive bonus gold');
  assert.ok(game.kanjiBursts.some((k) => k.text === '赏'), 'Bounty Elite kill should pop gold 赏 kanji');

  game.finishWave();
  assert.equal(game.bellShopDiscount, 0.25);
  assert.ok(game.shopSlots.every((s) => s.discounted), 'All next-shop offers should carry 25% discount');

  // Next wave without ringing bell resets discount cleanly
  game.startWave(3);
  game.finishWave();
  assert.equal(game.bellShopDiscount, 0);
});

test('kill streak increments on kills and decays back to zero after inactivity window', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.spawnMarkers = [];
  game.enemies = [];
  for (let i = 0; i < 6; i++) {
    game.spawnEnemy('imp', 300 + i * 30, 300);
    game.killEnemy(game.enemies[0], false, 0);
  }
  assert.equal(game.killStreak, 6);
  assert.ok(game.killStreakTimer > 2.0);
  game.update(1.5);
  assert.equal(game.killStreak, 6);
  game.update(1.2);
  assert.equal(game.killStreak, 0);
});

test('Boss and Elite signature skills trigger shockwaves, whirlwinds, cross-slash lines, ink trails, and rotating solar beams', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.weapons = [];
  game.spawnMarkers = [];
  game.enemies = [];
  const p = game.player;

  // 1. Elite Seismic Slam -> expanding shockwave ring + precision dodgeable!
  game.spawnEnemy('elite', p.x + 120, p.y);
  const elite = game.enemies[0];
  game.triggerEliteSlam(elite);
  assert.equal(elite.skillState, 'slam_windup');
  for (let i = 0; i < 18; i++) game.update(0.06);
  assert.equal(game.enemyShockwaves.length, 1, 'Elite slam should spawn an expanding shockwave ring');

  // 2. Elite Whirlwind -> transitions from windup to active spinning state
  game.triggerEliteWhirlwind(elite);
  assert.equal(elite.skillState, 'whirl_windup');
  for (let i = 0; i < 12; i++) game.update(0.06);
  assert.equal(elite.skillState, 'whirl_active', 'Elite whirlwind should enter active spin phase');

  // 3. Boss Multi-Flash Iaido (连闪·无间居合) -> crouch -> vanish rapid multi-slashes -> teleport behind player!
  game.enemies = [];
  game.enemyShockwaves = [];
  game.spawnEnemy('boss', p.x + 200, p.y);
  const boss = game.enemies[0];
  const bossStartX = boss.x;
  game.triggerBossCrossSlash(boss);
  assert.equal(game.enemySlashLines.length, 2);
  assert.equal(boss.skillState, 'iaido_windup');
  assert.ok(boss.iaidoComboLeft >= 2, 'Boss should queue multiple rapid follow-up iaido slashes');
  for (let i = 0; i < 9; i++) game.update(0.06);
  assert.equal(boss.skillState, 'iaido_vanish', 'Boss should vanish into ink shadow mid-iaido');
  assert.equal(boss.stealthAlpha, 0);
  assert.equal(boss.untargetable, true);
  // Advance through all rapid shadow-blink follow-up slashes
  let maxLinesSeen = game.enemySlashLines.length;
  let maxAfterimagesSeen = game.enemyAfterimages.length;
  for (let i = 0; i < 20; i++) {
    game.update(0.06);
    maxLinesSeen = Math.max(maxLinesSeen, game.enemySlashLines.length);
    maxAfterimagesSeen = Math.max(maxAfterimagesSeen, game.enemyAfterimages.length);
  }
  assert.ok(maxLinesSeen >= 4, 'Multi-flash iaido should emit rapid follow-up blade lines');
  assert.equal(boss.skillState, 'iaido_recover', 'Boss should reappear in sheathing pose after rapid combo');
  assert.equal(boss.stealthAlpha, 1);
  assert.ok(Math.abs(boss.x - bossStartX) > 60, 'Boss should teleport behind/flank the player on slash');
  assert.ok(maxAfterimagesSeen >= 2, 'Boss blink should spawn ink afterimage trail');

  // 3B. Boss Ink Sword Ring (墨狱剑阵) + Chain Dash (二连瞬冲)
  game.enemySlashLines = [];
  game.enemySwordNodes = [];
  game.triggerBossSwordRing(boss);
  assert.ok(game.enemySwordNodes.length >= 4 && game.enemySlashLines.length >= 4, 'Boss sword ring should spawn 4+ hovering blades & aiming lines');
  game.triggerBossChainDash(boss);
  assert.equal(boss.dashChainLeft, 1, 'Boss chain dash should queue a reverse follow-up dash');

  // 4. Boss Charge Ink Trail (滞燃墨迹) -> spawns delayed hazard spots while charging
  game.hazards = [];
  boss.skillState = null;
  boss.dashActive = 0.45;
  boss.dashVx = -400;
  boss.dashVy = 0;
  boss.inkTrailTimer = 0;
  game.updateEnemies(0.05);
  assert.ok(game.hazards.some((h) => h.inkTrail), 'Boss charge should leave delayed-detonation ink trail hazards');

  // 5. Hidden Shrine Boss Rotating Solar Beams (大日转轮) + Triple Golden Shockwaves (万佛震环)
  game.startWave(10);
  game.altarSacrifices = SHRINE_AWAKENING_COUNT;
  game.shrineTrial = 'active';
  game.enemies = [];
  game.enemyShockwaves = [];
  game.spawnEnemy('boss', ARENA_W * 0.5, 240);
  const shrineBoss = game.enemies[0];
  game.triggerShrineSolarBeams(shrineBoss);
  assert.equal(game.enemyRotBeams.length, 1);
  const beam = game.enemyRotBeams[0];
  assert.ok(beam.count >= 3, 'Shrine solar beams should sweep 3+ pillars');
  const initAngle = beam.angle;
  for (let i = 0; i < 20; i++) game.update(0.06);
  assert.ok(beam.windup <= 0 && beam.angle > initAngle, 'Shrine solar beams should activate and rotate clockwise');

  game.godMode = true;
  game.enemyRotBeams = [];
  game.triggerShrineBuddhaWaves(shrineBoss);
  assert.equal(shrineBoss.skillState, 'buddha_pulse');
  let maxWavesSeen = 0;
  for (let i = 0; i < 24; i++) {
    game.update(0.06);
    maxWavesSeen = Math.max(maxWavesSeen, game.enemyShockwaves.length);
  }
  assert.ok(maxWavesSeen >= 2, 'Shrine Buddha waves should release staggered golden shockwave rings');
});

test('Boss 50% HP phase-2 transition, Tier-4 forge flag, precisionDodgeCount, and bestKillStreak track cleanly', () => {
  const banners = [];
  const game = new GameEngine({ onBanner: (text) => banners.push(text) });
  game.startNewRun('wanderer');
  game.spawnMarkers = [];
  game.enemies = [];

  // 1. Boss 50% HP phase-2 trigger once
  game.startWave(10);
  game.updateSpawning(1.2);
  const boss = game.bossRef;
  assert.equal(boss.phase2Triggered, false);
  game.damageEnemy(boss, Math.ceil(boss.maxHp * 0.55), false);
  assert.equal(boss.phase2Triggered, true);
  assert.ok(game.bulletTime >= 0.24);
  assert.ok(banners.includes('墨尊半血 · 剑势转急'));

  // 2. Tier-4 merge returns forgedTier4 = true
  game.weapons = [];
  game.addWeapon('katana', 3);
  game.addWeapon('katana', 3);
  const res = game.mergeWeapon(game.weapons[0].uid);
  assert.equal(res.ok, true);
  assert.equal(res.forgedTier4, true);
  assert.equal(game.weapons[0].tier, 4);

  // 3. Kill streak tracks bestKillStreak across decay
  game.enemies = [];
  for (let i = 0; i < 7; i++) {
    game.spawnEnemy('imp', 300 + i * 24, 300);
    game.killEnemy(game.enemies[0], false, 0);
  }
  assert.equal(game.bestKillStreak, 7);

  // 4. Precision dodge increments precisionDodgeCount
  const p = game.player;
  game.precisionDash = { x: p.x, y: p.y, remaining: 0.3 };
  const ok = game.tryPrecisionDodge(p.x - 10, p.y, p.x + 10, p.y, 40, false, false, null);
  assert.equal(ok, true);
  assert.equal(game.precisionDodgeCount, 1);
});

import { Score as MusicScore, TRACKS as MUSIC_TRACKS } from '../src/score.js';
import { sound as gameSound } from '../src/audio.js';

function makeScoreHarness() {
  class Param {
    constructor(value = 0) {
      this.value = value;
      this.events = [];
    }
    setValueAtTime(value, time) {
      this.events.push(['set', value, time]);
      return this;
    }
    setTargetAtTime(value, time, tau) {
      this.events.push(['target', value, time, tau]);
      return this;
    }
    linearRampToValueAtTime(value, time) {
      this.events.push(['linear', value, time]);
      return this;
    }
    exponentialRampToValueAtTime(value, time) {
      this.events.push(['exponential', value, time]);
      return this;
    }
    cancelScheduledValues(time) {
      this.events = this.events.filter((e) => e[2] < time);
      return this;
    }
  }

  class AudioNodeMock {
    constructor() {
      this.disconnected = false;
    }
    connect(destination) {
      this.destination = destination;
      return destination;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  const ctx = {
    currentTime: 0,
    state: 'running',
    createGain() {
      return Object.assign(new AudioNodeMock(), { gain: new Param(1) });
    },
    createBiquadFilter() {
      return Object.assign(new AudioNodeMock(), { frequency: new Param(350), Q: new Param(1) });
    },
    createBufferSource() {
      return Object.assign(new AudioNodeMock(), {
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        started: null,
        stopped: null,
        start(when, offset) {
          assert.equal(this.started, null);
          this.started = [when, offset];
        },
        stop(when) {
          assert.ok(this.started !== null);
          this.stopped = when;
        },
      });
    },
  };

  const master = ctx.createGain();
  master.gain.value = 0.83;
  const score = new MusicScore(ctx, master);
  const loads = [];
  score.load = async (key) => {
    loads.push(key);
    return { duration: MUSIC_TRACKS[key].seconds + 0.2, key };
  };
  return { score, ctx, master, loads };
}

function assertNear(actual, expected, epsilon = 1e-8) {
  assert.ok(Math.abs(actual - expected) < epsilon, `Expected ${actual} near ${expected}`);
}

function scoreWave(wave = 1, extra = {}) {
  return {
    wave,
    waveCfg: { isBoss: false, isElite: false, ...extra },
    desperateModalActive: false,
  };
}

test('music score graph isolates user BGM volume from phase mixing and fixes filter Q', async () => {
  const { score, master } = makeScoreHarness();
  assert.equal(score.filter.Q.value, 0.7);
  assert.equal(score.filter.destination, score.mixGain);
  assert.equal(score.mixGain.destination, master);
  assert.equal(score.mixGain.gain.value, 0.52);

  await score.phase('playing', scoreWave());
  const original = score.active;

  score.phase('paused', scoreWave());
  assert.equal(score.focus, 0.31);
  assert.equal(score.active, original);
  assert.deepEqual(score.filter.frequency.events.at(-1), ['target', 980, 0, 0.13]);
  assertNear(score.mixGain.gain.events.at(-1)[1], 0.52 * 0.31);

  score.phase('levelup', { ...scoreWave(), desperateModalActive: true });
  assert.equal(score.focus, 0.48);
  assert.equal(score.active, original);

  await score.phase('playing', scoreWave());
  assert.equal(score.focus, 1);
  assert.equal(score.active, original);

  score.mix(true);
  score.mix(false);
  assert.equal(master.gain.value, 0.83);
  assert.deepEqual(master.gain.events, []);
});

test('music score prewarms shop during combat and evicts title synchronously', async () => {
  const { score, loads } = makeScoreHarness();
  await score.play('title');
  assert.ok(score.cache.has('title'));

  const playing = score.phase('playing', scoreWave());
  assert.equal(score.cache.has('title'), false);
  await playing;
  await score.buffer('shop');
  assert.equal(score.cache.has('shop'), true);
  assert.equal(loads.filter((k) => k === 'shop').length, 1);

  await score.phase('levelup', scoreWave());
  assert.equal(loads.filter((k) => k === 'shop').length, 1);

  await score.buffer('elite');
  await score.buffer('boss');
  assert.ok(score.cache.size <= 3);
});

test('Zen curtain transition schedules fade, 700Hz sweep, 300ms breath, levelup veil and shop opening', async () => {
  for (const key of ['combat', 'elite', 'boss']) {
    const { score, ctx } = makeScoreHarness();
    await score.play(key);
    await score.buffer('shop');
    const old = score.active;

    ctx.currentTime = 10;
    const ready = score.phase('levelup', scoreWave(3));
    assert.equal(score.active.key, 'shop');
    const incoming = score.active;
    assert.equal(score.focus, 0.72);
    assert.deepEqual(score.filter.frequency.events.at(-1), ['target', 1480, 10, 0.13]);
    assertNear(incoming.source.started[0], 10.78);
    assertNear(incoming.source.started[1], 0.1 + MUSIC_TRACKS.shop.seconds / 2);

    const sweep = old.tone.frequency.events.at(-1);
    assert.equal(sweep[0], 'exponential');
    assert.equal(sweep[1], 700);
    assertNear(sweep[2], 10.48);

    const fade = old.bus.gain.events.at(-1);
    assert.equal(fade[0], 'linear');
    assert.equal(fade[1], 0);
    assertNear(fade[2], 10.48);
    assertNear(old.source.stopped, 10.485);
    assertNear(incoming.bus.gain.events.at(-1)[2], 11.63);
    await ready;

    // Entering shop lifts veil without restarting the shop cue
    ctx.currentTime = 10.2;
    await score.phase('shop', scoreWave(3));
    assert.equal(score.active, incoming);
    assert.equal(score.focus, 1);
    assert.deepEqual(score.filter.frequency.events.at(-1), ['target', 20000, 10.2, 0.22]);

    old.source.onended();
    assert.equal(score.active, incoming);
    assert.equal(old.bus.disconnected, true);
    assert.equal(old.tone.disconnected, true);
  }
});

test('rapid next-wave skips scheduled shop cleanly during breath and BGM slider stays isolated', async () => {
  const { score, ctx, master } = makeScoreHarness();
  await score.phase('playing', scoreWave());
  await score.buffer('shop');

  ctx.currentTime = 5;
  await score.phase('levelup', scoreWave());
  const shop = score.active;
  assertNear(shop.source.started[0], 5.78);

  ctx.currentTime = 5.2;
  await score.phase('playing', scoreWave(2));
  assertNear(shop.source.stopped, 5.2);
  assert.equal(shop.source.disconnected, true);
  assert.equal(score.active.key, 'combat');
  assertNear(score.active.source.started[0], 5.72);
  assertNear(score.active.source.started[1], 16.1);

  const controller = Object.assign(Object.create(gameSound), {
    ctx,
    score,
    masterBgm: master,
    bgmVolume: 0.83,
    bgmMuted: false,
    saveAudioPrefs() {},
  });
  controller.toggleBgm();
  assert.equal(controller.bgmMuted, true);
  assert.deepEqual(master.gain.events.at(-1), ['set', 0, 5.28]);
  controller.setBgmVolume(0.37);
  assert.equal(controller.bgmMuted, false);
  const afterSlider = structuredClone(master.gain.events);
  await score.phase('levelup', scoreWave(2));
  await score.phase('shop', scoreWave(2));
  assert.deepEqual(master.gain.events, afterSlider);
});

test('class weapon pools isolate shop offers and block forbidden weapons', () => {
  const cases = [
    { id: 'wanderer', allowed: new Set(['katana', 'spear', 'flintlock']), forbidden: 'talisman' },
    { id: 'mystic', allowed: new Set(['talisman', 'staff', 'chakram', 'flintlock']), forbidden: 'katana' },
    { id: 'zealot', allowed: new Set(['katana', 'spear']), forbidden: 'flintlock' },
  ];
  for (const c of cases) {
    const game = new GameEngine();
    game.startNewRun(c.id);
    game.wave = 5;
    game.gold = 9999;
    for (let r = 0; r < 25; r++) {
      game.rollShop();
      for (const slot of game.shopSlots) {
        if (slot?.kind === 'weapon') {
          assert.ok(c.allowed.has(slot.weaponId), `${c.id} rolled forbidden weapon ${slot.weaponId}`);
        }
      }
    }
    game.shopSlots[0] = { kind: 'weapon', weaponId: c.forbidden, tier: 1, cost: 10, locked: false, sold: false };
    const res = game.buyShopSlot(0);
    assert.equal(res.ok, false, `${c.id} must not buy forbidden weapon ${c.forbidden}`);
  }
});

test('exclusive class active skills work distinctly for wanderer (闪), mystic (护), and zealot (狂)', () => {
  // 1. Wanderer: buffed dash grants 拔刀势 buff & slices enemy in path
  const wGame = new GameEngine();
  wGame.startNewRun('wanderer');
  wGame.enemies = [];
  wGame.player.facing = 0;
  wGame.spawnEnemy('imp', wGame.player.x + 80, wGame.player.y);
  const impHpBefore = wGame.enemies[0].hp;
  wGame.triggerDash();
  assert.ok(wGame.player.dashTime > 0, 'wanderer should physically dash');
  assert.ok(wGame.player.dashBuffTimer >= 1.4, 'wanderer dash should grant 拔刀势 buff');
  assert.ok(!wGame.enemies[0] || wGame.enemies[0].hp < impHpBefore, 'wanderer dash should slash enemy along path');

  // 2. Mystic: 镇灵结界 does NOT dash, clears bullets, binds nearby foes & adds temporary shield
  const mGame = new GameEngine();
  mGame.startNewRun('mystic');
  mGame.enemies = [];
  mGame.enemyBullets = [{ x: mGame.player.x + 70, y: mGame.player.y, vx: -50, vy: 0, radius: 8, dmg: 10, life: 3 }];
  mGame.spawnEnemy('imp', mGame.player.x + 90, mGame.player.y);
  const shieldBefore = mGame.player.shield;
  mGame.triggerDash();
  assert.equal(mGame.player.dashTime, 0, 'mystic must not dash');
  assert.equal(mGame.precisionDash, null, 'mystic must not trigger precision dash');
  assert.equal(mGame.enemyBullets.length, 0, 'mystic ward should clear nearby enemy bullets');
  assert.ok(mGame.player.shield > shieldBefore, 'mystic ward should grant temporary shield');
  assert.ok(!mGame.enemies[0] || mGame.enemies[0].bindTimer > 0, 'mystic ward should bind nearby foes');

  // 3. Zealot: 燃血霸体 does NOT dash, sacrifices 15% HP (keeping >=1), activates 3.5s super-armor & -45% dmg
  const zGame = new GameEngine();
  zGame.startNewRun('zealot');
  zGame.weapons = [];
  zGame.player.invuln = 0;
  zGame.player.baseStats.dodge = 0;
  zGame.player.baseStats.armor = 0;
  zGame.recalcStats(true);
  const hpBefore = zGame.player.hp;
  zGame.triggerDash();
  assert.equal(zGame.player.dashTime, 0, 'zealot must not dash');
  assert.ok(zGame.player.hp < hpBefore && zGame.player.hp >= 1, 'zealot blood fury sacrifices HP safely');
  assert.ok(zGame.player.bloodFuryTimer >= 3.4, 'zealot blood fury should last 3.5s');
  const hpAfterCast = zGame.player.hp;
  zGame.damagePlayer(20, 'test');
  assert.equal(hpAfterCast - zGame.player.hp, 11, 'blood fury should cut 20 raw damage by 45% to 11');
});

test('shop pivots off unbuyable weapons when 6 Tier-4 weapons are equipped and supports one-click higher-tier swap', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.wave = 8;
  game.gold = 9999;

  // Fill 6 slots with Tier 4 weapons -> shop must roll ZERO unbuyable weapon slots
  game.weapons = [];
  for (let i = 0; i < 6; i++) game.addWeapon('katana', 4);
  for (let r = 0; r < 15; r++) {
    game.rollShop();
    for (const slot of game.shopSlots) {
      assert.notEqual(slot.kind, 'weapon', 'all-Tier-4 6-slot build must not receive unbuyable weapon offers');
    }
  }

  // With 6 slots including one Tier 1 weapon, buying a Tier 4 weapon swaps out the Tier 1 cleanly!
  game.weapons[0].tier = 1;
  game.shopSlots[0] = { kind: 'weapon', weaponId: 'flintlock', tier: 4, cost: 200, locked: false, sold: false };
  const rep = game.getShopReplaceTarget(game.shopSlots[0]);
  assert.ok(rep && rep.weapon.tier === 1 && rep.netCost < 200);
  const bought = game.buyShopSlot(0);
  assert.equal(bought.ok, true);
  assert.equal(bought.replaced, true);
  assert.equal(game.weapons.length, 6);
  assert.ok(game.weapons.every((w) => w.tier === 4));
});

test('precision dodge grants no shield, uses longer default CD, and parries bullets & blade strikes', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  assert.ok(game.player.dashMaxCd >= 2.2, 'wanderer default dash CD should be longer (>= 2.2s)');

  // 1. Bullet parry: reflects enemy bullet into a player crit counter-shot and grants ZERO shield
  game.enemies = [];
  game.projectiles = [];
  game.spawnEnemy('spitter', game.player.x + 220, game.player.y);
  const shooter = game.enemies[0];
  game.player.shield = 0;
  game.precisionDash = { x: game.player.x, y: game.player.y, remaining: 0.3 };
  game.enemyBullets = [{
    x: game.player.x + 12,
    y: game.player.y,
    owner: shooter,
    source: 'spitter',
    vx: -240,
    vy: 0,
    dmg: 12,
    radius: 8,
    life: 3,
  }];
  game.updateEnemyBullets(0.05);
  assert.equal(game.player.shield, 0, 'precision dodge/parry must NOT grant shield');
  assert.equal(game.parryCount, 1, 'bullet parry should increment parryCount');
  assert.equal(game.enemyBullets.length, 0, 'parried enemy bullet should be removed');
  assert.ok(game.projectiles.some((pr) => pr.weaponId === 'parry' && pr.isCrit), 'parried bullet should reflect back as crit projectile');
  assert.ok(game.popups.some((pop) => pop.text === '弹反!'), 'bullet parry should show 弹反! popup');

  // 2. Blade parry: staggers blade attacker and grants ZERO shield
  game.spawnEnemy('elite', game.player.x + 95, game.player.y);
  const oni = game.enemies.at(-1);
  game.precisionDash = { x: game.player.x, y: game.player.y, remaining: 0.3 };
  const bladeOk = game.tryPrecisionDodge(oni.x, oni.y, oni.x, oni.y, 140, false, false, oni, 'blade');
  assert.equal(bladeOk, true);
  assert.equal(game.player.shield, 0, 'blade parry must NOT grant shield');
  assert.equal(game.parryCount, 2, 'blade parry should increment parryCount');
  assert.ok(oni.hitStun > 0, 'blade parry should stagger the parried attacker');
});
