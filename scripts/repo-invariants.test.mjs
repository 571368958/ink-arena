import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { GameEngine } from '../src/game.js';
import { MUTATIONS } from '../src/data.js';
import { PIXEL_SPRITE_URLS } from '../src/q_sprites.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function readGlbJson(relPath) {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  assert.equal(buf.toString('utf8', 0, 4), 'glTF', `${relPath} must be a valid GLB binary`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
}

test('all active JS/MJS source and script files pass fast batch esbuild syntax check', async () => {
  const files = [
    'dev-server.mjs',
    ...fs.readdirSync(path.join(ROOT, 'src'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join('src', f)),
    ...fs.readdirSync(path.join(ROOT, 'scripts'))
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => path.join('scripts', f)),
  ];
  await esbuild.build({
    entryPoints: files.map((rel) => path.join(ROOT, rel)),
    outdir: path.join(ROOT, '.tmp-check'),
    write: false,
    bundle: false,
    format: 'esm',
    logLevel: 'silent',
  });
  assert.ok(files.length >= 12);
});

test('HTML entrypoints have zero external CDN dependencies and vendored Three.js exists', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'vendor/three/build/three.module.js')));
  for (const htmlFile of ['index.html', 'demo.html', 'test.html']) {
    const html = readRepo(htmlFile);
    assert.equal(/<(?:script|link)\b[^>]+(?:src|href)=["']https?:\/\//i.test(html), false,
      `${htmlFile} must not load external CDN scripts or stylesheets`);
  }
});

test('live game runs HD-2D only while keeping archival src/renderer.js intact', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'src/renderer.js')), 'archival src/renderer.js must remain on disk');
  const html = readRepo('index.html');
  const main = readRepo('src/main.js');
  assert.equal(html.includes('id="game-canvas"'), false, 'pure 2D canvas must stay removed from index.html');
  assert.equal(html.includes('id="btn-view-mode"'), false, '2D toggle button must stay removed from index.html');
  assert.equal(/from\s+['"]\.\/renderer\.js['"]/.test(main), false, 'src/main.js must not import InkRenderer');
});

test('Q active skill remains removed from input, HUD, and engine', () => {
  const html = readRepo('index.html');
  const main = readRepo('src/main.js');
  assert.equal(main.includes("'KeyQ'"), false, 'src/main.js must not bind KeyQ');
  assert.equal(html.includes('id="btn-skill"'), false, 'index.html must not contain Q-skill HUD');
});

test('GLB 3D models satisfy renderer node and material binding contracts', () => {
  const rendererSrc = readRepo('src/renderer_hd2d.js');
  const glbRefs = [...rendererSrc.matchAll(/loadGlbInstances\(\s*'\.\.\/([^']+\.glb)'/g)].map((m) => m[1]);
  assert.ok(glbRefs.length >= 7, 'expected courtyard GLB model references');
  for (const rel of glbRefs) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing GLB asset: ${rel}`);
  }

  const hall = readGlbJson('assets/models/phoenix_hall.glb');
  const hallNodes = new Set((hall.nodes || []).map((n) => n.name));
  const hallMats = new Set((hall.materials || []).map((m) => m.name));
  assert.ok(hallNodes.has('SilkLeft') && hallNodes.has('SilkRight'), 'phoenix_hall.glb must keep SilkLeft/SilkRight lantern pivot nodes');
  for (const m of ['gate_bronze', 'gate_granite', 'gate_lacquer', 'gate_paper', 'gate_plaster', 'gate_silk', 'gate_slate']) {
    assert.ok(hallMats.has(m), `phoenix_hall.glb missing required material ${m}`);
  }

  const maple = readGlbJson('assets/models/autumn_maple_red.glb');
  assert.ok((maple.materials || []).some((m) => m.name === 'mat_leaf' && m.alphaMode === 'MASK'));
  const pine = readGlbJson('assets/models/ancient_pine.glb');
  assert.ok((pine.materials || []).some((m) => m.name === 'mat_pine' && m.alphaMode === 'MASK'));
  const lantern = readGlbJson('assets/models/stone_lantern.glb');
  const lanternMats = new Set((lantern.materials || []).map((m) => m.name));
  assert.ok(lanternMats.has('mat_stone') && lanternMats.has('mat_hearth'));
});

test('all referenced pixel sprites and PBR textures exist on disk', () => {
  for (const [key, rawUrl] of Object.entries(PIXEL_SPRITE_URLS)) {
    const clean = rawUrl.split('?')[0];
    const absPath = clean.startsWith('file://')
      ? fileURLToPath(clean)
      : path.join(ROOT, clean.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(absPath), `missing pixel sprite ${key}: ${absPath}`);
  }

  const rendererSrc = readRepo('src/renderer_hd2d.js');
  const pbrPrefixes = new Set([...rendererSrc.matchAll(/makePbrMat\(\s*'([^']+)'/g)].map((m) => m[1]));
  assert.ok(pbrPrefixes.size >= 5);
  for (const prefix of pbrPrefixes) {
    for (const suffix of ['_diff.webp', '_nor.webp', '_arm.webp']) {
      const rel = `assets/pbr/${prefix}${suffix}`;
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing PBR texture: ${rel}`);
    }
  }
});

test('pickup Enso ring keeps 1:1 radius calibration and magnet margin', () => {
  const rendererSrc = readRepo('src/renderer_hd2d.js');
  const gameSrc = readRepo('src/game.js');
  assert.ok(
    rendererSrc.includes('const drawW = (this.ensoRingSize / this.ensoRingRadius) * rWorld;'),
    'Enso ring diameter formula must remain (ensoRingSize / ensoRingRadius) * rWorld without an extra * 2'
  );
  assert.ok(gameSrc.includes('if (d <= range + 14) pk.magnet = true;'), 'coin magnet trigger must align with coin edge (+14px)');
});

test('shrine simulator API and 8 mutation IDs remain stable and only altar trades count', () => {
  const expectedIds = ['split_ink', 'ricochet', 'piercing', 'homing', 'double_shot', 'crimson_blossom', 'orbitals', 'brimstone'];
  assert.deepEqual(Object.keys(MUTATIONS), expectedIds);

  globalThis.window = {};
  const game = new GameEngine();
  game.startNewRun('mystic'); // starts with 'piercing' mutation
  assert.equal(typeof game.rollBloodAltar, 'function');
  assert.equal(typeof game.claimBloodAltar, 'function');
  assert.equal(game.altarSacrifices, 0, 'starting character mutation must not count as shrine trade');

  game.gold = 999;
  game.shopSlots[0] = { kind: 'mutation', mutationId: 'homing', cost: 44, sold: false, locked: false };
  assert.equal(game.buyShopSlot(0).ok, true);
  assert.ok(game.mutations.has('homing'));
  assert.equal(game.altarSacrifices, 0, 'shop mutation purchase must not count as shrine trade');
});

test('desperate revival is strictly capped at once per run and safe mid-bullet iteration', () => {
  globalThis.window = {};
  const game = new GameEngine();
  game.startNewRun('wanderer');
  game.computedStats.dodge = 0;
  game.computedStats.armor = 0;
  const p = game.player;
  p.shield = 0;
  p.invuln = 0;
  p.hp = 5;

  // Populate multiple overlapping bullets so splice + triggerDesperateRevival array rewrite runs mid-loop
  game.enemyBullets = [
    { x: p.x, y: p.y, vx: 0, vy: 0, dmg: 20, radius: 12, life: 2, source: '灯笼' },
    { x: p.x + 2, y: p.y, vx: 0, vy: 0, dmg: 20, radius: 12, life: 2, source: '灯笼' },
    { x: p.x + 400, y: p.y, vx: 0, vy: 0, dmg: 20, radius: 12, life: 2, source: '灯笼' },
  ];
  assert.doesNotThrow(() => game.updateEnemyBullets(0.016));
  assert.equal(game.desperateCount, 1);
  assert.notEqual(game.state, 'gameover');

  // Across a later wave, a second lethal blow must end the run
  game.startWave(2);
  game.computedStats.dodge = 0;
  game.computedStats.armor = 0;
  game.player.shield = 0;
  game.player.invuln = 0;
  game.player.hp = 5;
  game.damagePlayer(40, '赤鬼');
  assert.equal(game.desperateCount, 1);
  assert.equal(game.state, 'gameover');
});

test('realistic PBR mode, adjustable FOV, pause-only audio controls, and restrained copy guardrails remain intact', () => {
  const rendererSrc = readRepo('src/renderer_hd2d.js');
  assert.equal(rendererSrc.includes('toggleRenderStyle('), false, '3-to-2 cel toggle must stay removed');
  assert.ok(rendererSrc.includes('setFov(') && rendererSrc.includes('cycleFov(') && rendererSrc.includes('ink-sanctum-fov-v1'));
  const indexHtml = readRepo('index.html');
  assert.ok(indexHtml.includes('id="btn-fov"') && indexHtml.includes('id="slider-fov"'));
  assert.ok(indexHtml.includes('id="btn-settings"') && indexHtml.includes('id="hud-weapon-count"'));
  assert.ok(indexHtml.includes('id="slider-bgm"') && indexHtml.includes('id="slider-sfx"'));
  assert.ok(rendererSrc.includes('MirrorRainBackdrop') && rendererSrc.includes('computeSevenZoneBlur'));
  assert.equal(indexHtml.includes('id="btn-art-style"'), false, 'HUD art-style toggle must stay removed');
  assert.equal(indexHtml.includes('id="btn-bgm"'), false, 'HUD bgm toggle must stay removed');
  assert.equal(indexHtml.includes('id="btn-mute"'), false, 'HUD sfx toggle must stay removed');

  const retiredTerms = ['舍身狂刃战神', '鎏金赏金鬼将', '绝世超武', '血劫·修罗', '一骑讨 · 死斗', '笔墨暂歇', '墨尽刃折', '天命神话'];
  const uiFiles = ['index.html', 'src/data.js', 'src/ui.js', 'src/main.js'];
  for (const rel of uiFiles) {
    const text = readRepo(rel);
    for (const term of retiredTerms) {
      assert.equal(text.includes(term), false, `${rel} reintroduced retired chuunibyou term: ${term}`);
    }
  }
});

test('MirrorRainBackdrop helper integrity and 3-tier quality / tilt-shift contracts hold', () => {
  const mirrorSrc = readRepo('src/mirror_pool.js');
  for (const fn of ['makeNoiseTexture', 'makeLotusTexture', 'makeMountainAtlas', 'makeMapleAtlas', 'makeQuads', 'horizontalQuad']) {
    assert.ok(mirrorSrc.includes(`function ${fn}(`), `src/mirror_pool.js missing required helper ${fn}()`);
  }
  const rendererSrc = readRepo('src/renderer_hd2d.js');
  assert.ok(rendererSrc.includes('setQuality(') && rendererSrc.includes('cycleQuality(') && rendererSrc.includes('ink-sanctum-quality-v1'));
  assert.ok(rendererSrc.includes('setTiltShift(') && rendererSrc.includes('ink-sanctum-tilt-v1'));
  const indexHtml = readRepo('index.html');
  assert.ok(indexHtml.includes('id="btn-quality"') && indexHtml.includes('id="slider-tilt"'));
});

test('offline.js is gitignored and never tracked in git', () => {
  const gitignore = readRepo('.gitignore');
  assert.ok(gitignore.split(/\r?\n/).some((line) => line.trim() === 'offline.js'));
  const tracked = execFileSync('git', ['ls-files', 'offline.js'], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.equal(tracked, '', 'generated offline.js bundle must never be committed');
});
