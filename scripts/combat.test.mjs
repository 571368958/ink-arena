import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../src/game.js';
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
  assert.equal(game.courtyardBell, null);
});

test('charge facing stays locked when the player crosses behind the enemy', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.spawnEnemy('dasher', game.player.x - 120, game.player.y);
  const [charger] = game.enemies;
  charger.dashCd = 0;
  game.updateEnemies(0.02);
  assert.ok(charger.telegraph > 0);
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

test('only a charging bull rings the bell, clears nearby bullets and exposes itself once per wave', () => {
  const game = new GameEngine();
  game.startNewRun();
  game.startWave(4);
  const bell = game.courtyardBell;
  game.spawnEnemy('dasher', bell.x - 54, bell.y);
  const [charger] = game.enemies;
  game.updateEnemies(0.02);
  assert.equal(bell.rung, false);

  game.enemyBullets = [{ x: bell.x + 20, y: bell.y }, { x: bell.x - 260, y: bell.y }];
  charger.x = bell.x - 70;
  charger.dashActive = 0.4;
  charger.dashVx = 510;
  game.updateEnemies(0.04);
  assert.equal(bell.rung, true);
  assert.equal(game.enemyBullets.length, 1);
  assert.equal(charger.dashActive, 0);
  assert.ok(charger.bellStun > 0);

  game.spawnEnemy('dasher', bell.x - 70, bell.y);
  const second = game.enemies[1];
  second.dashActive = 0.4;
  second.dashVx = 510;
  game.updateEnemies(0.05);
  assert.equal(second.bellStun, 0);
  game.startWave(5);
  assert.equal(game.courtyardBell.rung, false);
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
