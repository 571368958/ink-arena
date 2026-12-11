// ==================== HEADLESS MONTE CARLO BALANCE SIMULATOR ====================
// Usage: node scripts/simulate_balance.mjs --seed 20261211 [--runs 60] [--intro] [--json]
// Validates Flow Channel balance across 3 player archetypes:
//   1. AFK_Bot     (buys & picks cards, NEVER moves -> must be 0% win rate!)
//   2. Casual_Bot  (normal kiting + follows dynamic gold cards -> target ~45-65% Normal win rate)
//   3. Tryhard_Bot (active kiting/dashing + elemental reactions + Blood Altar -> ~75-95% Normal, ~30-55% Asura)

import { parseArgs } from 'node:util';
import { GameEngine, ARENA_W, ARENA_H } from '../src/game.js';

const { values: options } = parseArgs({
  options: {
    seed: { type: 'string', default: '20261211' },
    runs: { type: 'string' },
    intro: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
  },
});
const baseSeed = Number(options.seed);
const runsPerSuite = options.runs === undefined ? undefined : Number(options.runs);
if (!/^\d+$/.test(options.seed) || !Number.isInteger(baseSeed) || baseSeed > 0xffffffff) {
  throw new Error('--seed must be an unsigned 32-bit integer');
}
if (runsPerSuite !== undefined && (!/^\d+$/.test(options.runs) || !Number.isSafeInteger(runsPerSuite) || runsPerSuite < 1)) {
  throw new Error('--runs must be a positive integer');
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function withEngineSeed(seed, run) {
  // The headless engine, director and loot helpers all draw from Math.random.
  const originalRandom = Math.random;
  Math.random = seededRandom(seed);
  try {
    return run();
  } finally {
    Math.random = originalRandom;
  }
}

// Silence Web Audio in headless Node environment
globalThis.window = globalThis.window || {};

function runSingleSim(botType, charId, difficulty, botRandom) {
  const engine = new GameEngine();
  engine.difficulty = difficulty;
  engine.startNewRun(charId, { intro: options.intro });
  const damageByWave = [];
  const recordWaveDamage = () => {
    damageByWave.push({ wave: engine.wave, damage: Object.fromEntries(engine.waveDamageTaken ?? []) });
  };

  const dt = 1 / 30; // 30Hz physics step for blazing-fast simulation
  let totalSimTime = 0;
  let maxSafetyMult = 1.0;
  let desperateTriggers = 0;
  let safetySamples = [];
  let shopLeftSamples = [];

  const maxSteps = 30 * 750; // hard cap ~12.5 min simulated time
  for (let step = 0; step < maxSteps; step++) {
    if (engine.state === 'victory' || engine.state === 'gameover') break;

    if (engine.state === 'levelup') {
      const choices = engine.getLevelUpChoices();
      // Bots pick highest dynamic gain card!
      choices.sort((a, b) => (b.dynamic?.gainPct || 0) - (a.dynamic?.gainPct || 0));
      engine.chooseLevelUp(choices[0]);
      continue;
    }

    if (engine.state === 'shop') {
      recordWaveDamage();
      doBotShopping(engine, botType, botRandom);
      shopLeftSamples.push(engine.gold);
      engine.startWave(engine.wave + 1);
      continue;
    }

    if (engine.state === 'playing') {
      updateBotMovement(engine, botType, botRandom);
      engine.update(dt);
      totalSimTime += dt;
      if (step % 30 === 0 && engine.director?.lastMetrics) {
        const sm = engine.director.lastMetrics.safetyMult || 1;
        if (sm > maxSafetyMult) maxSafetyMult = sm;
        safetySamples.push(sm);
      }
      desperateTriggers = engine.desperateCount;
    }
  }

  recordWaveDamage();
  return {
    won: engine.state === 'victory',
    defeatSource: engine.state === 'gameover' ? (engine.defeatSource || '未知伤害') : null,
    timedOut: !['victory', 'gameover'].includes(engine.state),
    damageByWave,
    wave: engine.wave,
    simSec: Math.round(totalSimTime),
    kills: engine.totalKills,
    totalDmg: engine.totalDamage,
    reactionDmg: engine.reactionDamageTotal,
    desperateTriggers,
    maxSafetyMult: Number(maxSafetyMult.toFixed(2)),
    avgSafetyMult: safetySamples.length
      ? Number((safetySamples.reduce((a, b) => a + b, 0) / safetySamples.length).toFixed(2))
      : 1.0,
    finalWeapons: engine.weapons.length,
    finalMutations: engine.mutations.size,
    avgShopLeft: shopLeftSamples.length
      ? Math.round(shopLeftSamples.reduce((a, b) => a + b, 0) / shopLeftSamples.length)
      : 0,
  };
}

function doBotShopping(engine, botType, random) {
  // 1. Merge any identical weapons first
  let merged = true;
  while (merged) {
    merged = false;
    for (const w of [...engine.weapons]) {
      if (engine.mergeWeapon(w.uid)) {
        merged = true;
        break;
      }
    }
  }

  // 2. Blood Altar strategy (smart risk-reward: keep healthy MaxHP cushion!)
  if (botType === 'tryhard') {
    for (let i = 0; i < engine.altarSlots.length; i++) {
      const off = engine.altarSlots[i];
      if (!off.claimed && engine.player.maxHp - off.hpCost >= 78 && engine.player.hp >= engine.player.maxHp * 0.72) {
        engine.claimBloodAltar(i);
      }
    }
  } else if (botType === 'casual') {
    if (engine.altarSlots[0] && !engine.altarSlots[0].claimed && engine.player.maxHp - engine.altarSlots[0].hpCost >= 86 && random() < 0.35) {
      engine.claimBloodAltar(0);
    }
  }

  // 3. Brotato-style shop loop: buy upgrades + use cheap rerolls to hunt matching merges & high-tier items!
  const maxRerolls = botType === 'tryhard' ? 4 : 2;
  for (let pass = 0; pass <= maxRerolls; pass++) {
    for (let i = 0; i < engine.shopSlots.length; i++) {
      const slot = engine.shopSlots[i];
      if (!slot || slot.sold || engine.gold < slot.cost) continue;
      if (slot.kind === 'weapon') {
        engine.buyShopSlot(i);
      } else if (slot.kind === 'mutation') {
        engine.buyShopSlot(i);
      } else if (slot.kind === 'item' && (engine.weapons.length >= 4 || pass >= 1)) {
        engine.buyShopSlot(i);
      }
    }
    for (const w of [...engine.weapons]) engine.mergeWeapon(w.uid);
    if (pass < maxRerolls && engine.gold >= engine.getRerollCost() + 20) {
      engine.rerollShop();
    } else {
      break;
    }
  }
}

function updateBotMovement(engine, botType, random) {
  engine.keys.clear();
  if (botType === 'afk') return; // Strictly stand still!

  const p = engine.player;
  let fx = 0;
  let fy = 0;
  const skill = botType === 'tryhard' ? 1.0 : 0.68;

  // 1. Repel from enemies
  let immediateThreat = 0;
  for (const e of engine.enemies) {
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const dangerR = 165 * skill + 60;
    if (d < dangerR) {
      const weight = Math.pow((dangerR - d) / dangerR, 1.8) * (e.kind === 'boss' || e.kind === 'elite' ? 2.4 : 1.0);
      fx += (dx / d) * weight * 4.5;
      fy += (dy / d) * weight * 4.5;
      if (d < 82) immediateThreat++;
    }
  }

  // 2. Dodge enemy bullets
  for (const b of engine.enemyBullets) {
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 165 * skill + 40) {
      // Perpendicular sidestep + push away
      const w = ((200 - d) / 200) * 5.2 * skill;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
      if (d < 62) immediateThreat++;
    }
  }

  // 3. Evade anti-AFK crimson hazard circles!
  for (const h of engine.hazards) {
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < h.r + 58) {
      fx += (dx / d) * 9.0 * skill;
      fy += (dy / d) * 9.0 * skill;
      if (d < h.r + 10 && h.timer < 0.35) immediateThreat += 2;
    }
  }

  // 4. Gentle pull toward nearby gold/heal pickups when safe
  if (immediateThreat === 0) {
    let bestPk = null;
    let bestD = 360;
    for (const pk of engine.pickups) {
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      const prio = pk.type === 'heal' && p.hp < p.maxHp * 0.75 ? d * 0.45 : d;
      if (prio < bestD) {
        bestD = prio;
        bestPk = pk;
      }
    }
    if (bestPk) {
      const dx = bestPk.x - p.x;
      const dy = bestPk.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      fx += (dx / d) * 1.4;
      fy += (dy / d) * 1.4;
    }
  }

  // 5. Soft arena center bias so bot doesn't corner itself
  const cx = ARENA_W * 0.5 - p.x;
  const cy = ARENA_H * 0.5 - p.y;
  const cd = Math.hypot(cx, cy) || 1;
  if (cd > 260) {
    fx += (cx / cd) * ((cd - 260) / 300) * 2.4;
    fy += (cy / cd) * ((cd - 260) / 300) * 2.4;
  }

  // Gentle circular kite drift if neutral
  if (Math.hypot(fx, fy) < 0.35) {
    const a = engine.elapsed * 0.9;
    fx = Math.cos(a);
    fy = Math.sin(a);
  }

  if (fx > 0.25) engine.keys.add('KeyD');
  else if (fx < -0.25) engine.keys.add('KeyA');
  if (fy > 0.25) engine.keys.add('KeyS');
  else if (fy < -0.25) engine.keys.add('KeyW');

  // Smart dash on high threat
  if (botType === 'tryhard' && immediateThreat >= 2 && p.dashCd <= 0) {
    engine.triggerDash();
  } else if (botType === 'casual' && immediateThreat >= 3 && p.dashCd <= 0 && random() < 0.3) {
    engine.triggerDash();
  }
}

function runSuite(label, botType, difficulty, defaultRuns) {
  const runs = runsPerSuite ?? defaultRuns;
  const chars = ['wanderer', 'mystic', 'zealot'];
  const results = [];
  const waves = new Map();
  for (let i = 0; i < runs; i++) {
    const seed = (baseSeed + i) >>> 0;
    const botRandom = seededRandom(seed ^ 0x9e3779b9);
    const result = withEngineSeed(seed, () => runSingleSim(botType, chars[i % chars.length], difficulty, botRandom));
    results.push(result);
    for (const { wave, damage } of result.damageByWave) {
      if (!waves.has(wave)) waves.set(wave, { wave, reached: 0, deaths: 0, defeats: {}, damage: {} });
      const entry = waves.get(wave);
      entry.reached++;
      for (const [source, hp] of Object.entries(damage)) {
        entry.damage[source] = (entry.damage[source] || 0) + hp;
      }
      if (wave === result.wave && result.defeatSource) {
        entry.deaths++;
        entry.defeats[result.defeatSource] = (entry.defeats[result.defeatSource] || 0) + 1;
      }
    }
  }
  const wins = results.filter((r) => r.won).length;
  const avgWave = (results.reduce((s, r) => s + r.wave, 0) / runs).toFixed(1);
  const avgSec = Math.round(results.reduce((s, r) => s + r.simSec, 0) / runs);
  const avgDesp = (results.reduce((s, r) => s + r.desperateTriggers, 0) / runs).toFixed(2);
  const avgSafety = (results.reduce((s, r) => s + r.avgSafetyMult, 0) / runs).toFixed(2);
  const maxSafety = Math.max(...results.map((r) => r.maxSafetyMult)).toFixed(2);
  const reactShare = (
    (results.reduce((s, r) => s + r.reactionDmg, 0) /
      Math.max(1, results.reduce((s, r) => s + r.totalDmg, 0))) *
    100
  ).toFixed(1);

  const avgShopLeft = Math.round(results.reduce((s, r) => s + r.avgShopLeft, 0) / runs);
  return {
    label, runs, wins, avgWave, avgSec, avgShopLeft, avgSafety, maxSafety, reactShare, avgDesp,
    timeouts: results.filter((r) => r.timedOut).length,
    waves: [...waves.values()].sort((a, b) => a.wave - b.wave),
  };
}

const t0 = Date.now();
const suites = [
  runSuite('AFK_Bot (Normal)', 'afk', 'normal', 12),
  runSuite('Casual_Bot (Normal)', 'casual', 'normal', 12),
  runSuite('Tryhard_Bot (Normal)', 'tryhard', 'normal', 12),
  runSuite('Tryhard_Bot (Asura)', 'tryhard', 'asura', 9),
];

if (options.json) {
  console.log(JSON.stringify({ seed: baseSeed, intro: options.intro, suites }, null, 2));
} else {
  console.log(`墨刹 MONTE CARLO BALANCE REPORT | Seed: ${baseSeed} | Intro: ${options.intro ? 'on' : 'off'}`);
  for (const suite of suites) {
    const { label, wins, runs, avgWave, avgShopLeft, avgSafety, maxSafety, reactShare, timeouts } = suite;
    console.log(`${label.padEnd(24)} | Win: ${Math.round(wins / runs * 100)}% (${wins}/${runs}) | AvgWave: ${avgWave} | ShopLeft: ${avgShopLeft}g | Safety: ${avgSafety}x (max ${maxSafety}x) | ReactDmg: ${reactShare}% | Timeouts: ${timeouts}`);
    for (const { wave, reached, deaths, damage } of suite.waves) {
      const [source, hp] = Object.entries(damage).sort((a, b) => b[1] - a[1])[0] || [];
      console.log(`  第 ${wave} 波 | 死亡 ${deaths}/${reached}${source ? ` | 主要掉血来源 ${source} (${Math.round(hp)} HP)` : ''}`);
    }
  }
  const runCount = suites.reduce((sum, suite) => sum + suite.runs, 0);
  console.log(`Simulated ${runCount} runs in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
}
