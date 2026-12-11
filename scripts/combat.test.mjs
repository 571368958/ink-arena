import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA_W, ARENA_H, GameEngine } from '../src/game.js';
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
  assert.ok(Math.abs(p.y - (y - game.computedStats.moveSpeed * 3.25 * 0.04)) < 1e-8);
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
    { difficulty: 'normal', dasher: 0.40, elite: 0.55, boss: 0.50, curse: 0.98 },
    { difficulty: 'asura', dasher: 0.37, elite: 0.52, boss: 0.47, curse: 0.94 },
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
  assert.equal(charger.telegraph, 0.40);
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

test('pixel sprite mirroring accounts for the bull facing left in its frames', () => {
  assert.equal(shouldFlipEnemySpriteX('dasher', -1), false);
  assert.equal(shouldFlipEnemySpriteX('dasher', 1), true);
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

test('character skills respect cooldowns and resolve their distinct effects', () => {
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.player.facing = 0;
  game.spawnEnemy('brute', game.player.x + 90, game.player.y);
  game.spawnEnemy('brute', game.player.x - 90, game.player.y);
  const [front, behind] = game.enemies;
  assert.equal(game.triggerSkill(), true);
  assert.ok(front.hp < front.maxHp);
  assert.equal(behind.hp, behind.maxHp);
  assert.equal(game.triggerSkill(), false);

  game.startNewRun('mystic');
  assert.equal(game.triggerSkill(), true);
  const ward = game.skillWard;
  game.player.y += 205;
  game.spawnEnemyBullet({ x: ward.x - 155, y: ward.y, name: '灯笼' }, 0, 400, 12, 8);
  game.spawnEnemyBullet({ x: ward.x - 155, y: ward.y + 180, name: '灯笼' }, 0, 400, 12, 8);
  game.updateEnemyBullets(0.06);
  assert.equal(game.enemyBullets.length, 1);
  assert.equal(game.enemyBullets[0].y, ward.y + 180);
  game.startWave(2);
  assert.equal(game.skillWard, null);
  assert.ok(game.skillCooldown > 0);

  game.startNewRun('zealot');
  const cost = game.getSkillHpCost();
  game.player.hp = cost;
  assert.equal(game.triggerSkill(), false);
  assert.equal(game.skillCooldown, 0);
  game.player.hp = cost + 15;
  game.spawnEnemy('brute', game.player.x + 90, game.player.y);
  const enemy = game.enemies[0];
  assert.equal(game.triggerSkill(), true);
  assert.equal(game.player.hp, 15);
  assert.ok(enemy.hp < enemy.maxHp);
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
