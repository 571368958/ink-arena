// ==================== HEADLESS MONTE CARLO BALANCE SIMULATOR ====================
// Runs 100% locally in Node.js (ZERO rendering, ZERO API calls, ~2s for 36 full runs!)
// Validates Flow Channel balance across 3 player archetypes:
//   1. AFK_Bot     (buys & picks cards, NEVER moves -> must be 0% win rate!)
//   2. Casual_Bot  (normal kiting + follows dynamic gold cards -> target ~45-65% Normal win rate)
//   3. Tryhard_Bot (active kiting/dashing + elemental reactions + Blood Altar -> ~75-95% Normal, ~30-55% Asura)

import { GameEngine, ARENA_W, ARENA_H } from '../src/game.js';

// Silence Web Audio in headless Node environment
globalThis.window = globalThis.window || {};

function runSingleSim(botType, charId = 'wanderer', difficulty = 'normal') {
  const engine = new GameEngine();
  engine.difficulty = difficulty;
  engine.startNewRun(charId);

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
      doBotShopping(engine, botType);
      shopLeftSamples.push(engine.gold);
      engine.startWave(engine.wave + 1);
      continue;
    }

    if (engine.state === 'playing') {
      updateBotMovement(engine, botType);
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

  return {
    won: engine.state === 'victory',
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

function doBotShopping(engine, botType) {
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
    if (engine.altarSlots[0] && !engine.altarSlots[0].claimed && engine.player.maxHp - engine.altarSlots[0].hpCost >= 86 && Math.random() < 0.35) {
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

function updateBotMovement(engine, botType) {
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
  } else if (botType === 'casual' && immediateThreat >= 3 && p.dashCd <= 0 && Math.random() < 0.3) {
    engine.triggerDash();
  }
}

function runSuite(label, botType, difficulty, runs = 12) {
  const chars = ['wanderer', 'mystic', 'zealot'];
  const results = [];
  for (let i = 0; i < runs; i++) {
    results.push(runSingleSim(botType, chars[i % chars.length], difficulty));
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
  console.log(
    `${label.padEnd(24)} | Win: ${String(Math.round((wins / runs) * 100)).padStart(3)}% (${wins}/${runs}) | AvgWave: ${avgWave.padStart(4)} | ShopLeft: ${String(avgShopLeft).padStart(3)}g | Safety: ${avgSafety}x (max ${maxSafety}x) | ReactDmg: ${reactShare}%`
  );
}

const t0 = Date.now();
console.log('==================== 墨刃·异变 MONTE CARLO BALANCE REPORT ====================');
runSuite('AFK_Bot (Normal)', 'afk', 'normal', 12);
runSuite('Casual_Bot (Normal)', 'casual', 'normal', 12);
runSuite('Tryhard_Bot (Normal)', 'tryhard', 'normal', 12);
runSuite('Tryhard_Bot (Asura)', 'tryhard', 'asura', 9);
console.log(`==============================================================================`);
console.log(`Completed 45 full runs in ${((Date.now() - t0) / 1000).toFixed(2)}s (0 AI tokens used!)`);
