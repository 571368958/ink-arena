// ==================== AI FLOW DIRECTOR & BUILD POWER EVALUATOR ====================
// Inspired by Left 4 Dead's AI Director & Roguelike Flow Channel engineering:
// 1. Measures player & monsters on the SAME ruler (effective DPS deducting overkill + EHP)
// 2. Strictly reads ONLY player build data + independent wave baseline HP (ZERO self-excitation!)
// 3. Loose rubber-band catch-up delay (graceTimer) so every upgrade feels genuinely strong
// 4. Strong measured-DPS safety net (up to 4.5x) so broken combos still require active movement
// 5. Breathing tension rhythm (Push -> Catharsis -> Breather) to prevent kiting fatigue
// 6. Dynamic 4-tier card rarity based on real projected build power gain

import { WEAPONS, getWeaponTierMult, DIFFICULTIES, applyDiminishingStats } from './data.js';

// Independent reference mob HP per wave (NEVER reads director output -> prevents control-system self-excitation!)
export function getRefMobHp(wave) {
  return Math.round(32 * (1.2 + (wave - 1) * 0.48 + Math.pow(Math.max(0, wave - 2), 1.45) * 0.28));
}

// Per-projectile damage sharing when stacking extra projectiles (prevents runaway exponential scaling)
export function getExtraProjDamageShare(extraProj) {
  if (!extraProj || extraProj <= 0) return 1.0;
  return 1 / (1 + extraProj * 0.14);
}

/**
 * Pure theoretical build evaluator on a unified ruler (Effective DPS + Effective HP).
 * Takes ONLY player state + wave index (never director state).
 */
export function evaluatePlayerPower(weapons, rawStats, mutations, wave = 1, currentShield = 0) {
  const s = applyDiminishingStats(rawStats);
  const refMobHp = getRefMobHp(wave);
  const asMult = Math.max(0.25, 1 + s.attackSpeedPct / 100);
  const dmgMult = Math.max(0.3, 1 + s.damagePct / 100);
  const critChance = Math.min(0.92, Math.max(0, s.critChance));
  const critMult = Math.max(1.2, s.critMult);

  const hasDouble = mutations.has('double_shot');
  const hasSplit = mutations.has('split_ink');
  const hasPierce = mutations.has('piercing');
  const hasRicochet = mutations.has('ricochet');
  const hasHoming = mutations.has('homing');
  const hasBrimstone = mutations.has('brimstone');
  const hasBlossom = mutations.has('crimson_blossom');
  const hasOrbitals = mutations.has('orbitals');

  const extraProj = (s.extraProj || 0) + (hasDouble ? 1 : 0);
  const projShare = getExtraProjDamageShare(extraProj);

  let totalEffDps = 0;
  let totalAttacksPerSec = 0;

  for (const w of weapons) {
    const def = WEAPONS[w.id];
    if (!def) continue;
    const cd = Math.max(0.14, def.cooldown / asMult);
    const rate = 1 / cd;
    totalAttacksPerSec += rate;

    const effCrit = Math.min(0.95, critChance + (def.critBonus || 0));
    const avgCritFactor = 1 + effCrit * (critMult - 1);
    const singleHit = def.baseDamage * getWeaponTierMult(w.tier) * dmgMult * avgCritFactor;

    // Deduct overkill waste against independent wave reference mob HP!
    // (Sniper/high-hit weapons don't get overestimated when mobs have low HP)
    const capHit = Math.min(singleHit, refMobHp * 1.25 + singleHit * 0.22);

    let mult = 1.0;
    if (def.type === 'melee_arc') {
      mult = 2.05 + (hasDouble ? 0.55 : 0);
    } else if (def.type === 'melee_thrust') {
      mult = 1.85 + (hasDouble ? 0.5 : 0);
    } else if (def.type === 'boomerang') {
      mult = 2.35 * (1 + extraProj * 0.72) * projShare;
    } else {
      const projCount = 1 + extraProj;
      let hitTargetFactor = 1.0;
      if (def.splashRadius > 0) hitTargetFactor *= 1.65;
      if (hasPierce) hitTargetFactor *= 1.38;
      if (hasRicochet) hitTargetFactor *= 1.24;
      if (hasHoming || def.homing > 0) hitTargetFactor *= 1.14;
      if (hasSplit) hitTargetFactor *= 1.32;
      mult = projCount * projShare * hitTargetFactor;
    }

    totalEffDps += capHit * rate * mult;
  }

  // Brimstone laser contribution (every 6th attack)
  if (hasBrimstone && totalAttacksPerSec > 0) {
    totalEffDps += (totalAttacksPerSec / 6) * (34 * dmgMult) * 2.4;
  }
  if (hasBlossom) totalEffDps *= 1.24;
  if (hasOrbitals) totalEffDps += 18 + wave * 3.5;

  // Elemental status & pairwise reaction synergy valuation
  const stCount = (s.bleedChance > 0.05 ? 1 : 0) + (s.burnChance > 0.05 ? 1 : 0) + (s.bindChance > 0.05 ? 1 : 0);
  if (stCount === 1) totalEffDps *= 1.14;
  else if (stCount === 2) totalEffDps *= 1.38;
  else if (stCount >= 3) totalEffDps *= 1.56;

  // Effective HP (EHP): MaxHP + Shield mitigated by armor & dodge + 20s sustain value
  const armor = s.armor || 0;
  const armorMult = armor >= 0 ? 15 / (15 + armor) : 1 + Math.abs(armor) * 0.07;
  const dodgeFactor = 1 / Math.max(0.4, 1 - Math.min(0.6, s.dodge || 0));
  const sustainHp = ((s.hpRegen || 0) * 18) + ((s.lifesteal || 0) * totalAttacksPerSec * 14);
  const ehp = ((s.maxHp + currentShield + sustainHp) / armorMult) * dodgeFactor;

  // Move speed & range mobility contribution
  const mobilityFactor = 0.85 + Math.min(0.45, ((s.moveSpeed || 230) - 180) / 360) + Math.min(0.25, (s.rangePct || 0) / 220);

  // Unified geometric power score (balances offense + survivability + mobility)
  const powerScore = Math.pow(Math.max(10, totalEffDps), 0.68) * Math.pow(Math.max(40, ehp), 0.32) * mobilityFactor;

  return {
    effDps: Math.max(12, totalEffDps),
    ehp: Math.max(50, ehp),
    powerScore,
  };
}

/**
 * Evaluates a candidate Level-Up Blessing card against the player's CURRENT build
 * and assigns a dynamic 4-tier rarity color (gray / blue / purple / gold) + gain%.
 */
export function evaluateCardDynamicRarity(engine, blessing) {
  const before = evaluatePlayerPower(
    engine.weapons,
    engine.computedStats,
    engine.mutations,
    engine.wave,
    engine.player?.shield || 0
  );

  // Clone base stats and simulate adding this blessing
  const simBase = { ...engine.player.baseStats };
  let simShield = engine.player.shield || 0;
  for (const [k, v] of Object.entries(blessing.effects || {})) {
    if (k === 'shield') simShield += v;
    else if (simBase[k] !== undefined) simBase[k] += v;
    else simBase[k] = v;
  }

  // Re-apply active synergy bonuses onto simBase cleanly
  const simComputed = { ...engine.computedStats };
  for (const [k, v] of Object.entries(blessing.effects || {})) {
    if (k !== 'shield') {
      simComputed[k] = (simComputed[k] || 0) + v;
    }
  }

  const after = evaluatePlayerPower(
    engine.weapons,
    simComputed,
    engine.mutations,
    engine.wave,
    simShield
  );

  let gainPct = (after.powerScore - before.powerScore) / Math.max(1, before.powerScore);

  // Survival urgency boost: if player is low HP or fragile for current wave, defensive/sustain cards shine brighter!
  const hpRatio = engine.player ? engine.player.hp / Math.max(1, engine.player.maxHp) : 1;
  const isDefensive = Boolean(blessing.effects?.maxHp || blessing.effects?.armor || blessing.effects?.shield || blessing.effects?.lifesteal || blessing.healNow);
  if (isDefensive && hpRatio < 0.55) {
    gainPct += (0.55 - hpRatio) * 0.24;
  }
  // Economy cards have real wave-over-wave compound value early on
  if (blessing.effects?.goldBonusPct) {
    gainPct += engine.wave <= 5 ? 0.11 : 0.05;
  }
  // Status-reaction completion bonus! (If player already has 1 status, picking a 2nd triggers massive combos!)
  const hasBleed = (engine.computedStats.bleedChance || 0) > 0.05;
  const hasBurn = (engine.computedStats.burnChance || 0) > 0.05;
  const hasBind = (engine.computedStats.bindChance || 0) > 0.05;
  if ((blessing.effects?.bleedChance && !hasBleed && (hasBurn || hasBind)) ||
      (blessing.effects?.burnChance && !hasBurn && (hasBleed || hasBind)) ||
      (blessing.effects?.bindChance && !hasBind && (hasBleed || hasBurn))) {
    gainPct += 0.14;
  }

  let tier = 'gray';
  let tierLabel = '素墨·寻常';
  if (gainPct >= 0.145) {
    tier = 'gold';
    tierLabel = '鎏金·绝配';
  } else if (gainPct >= 0.095) {
    tier = 'purple';
    tierLabel = '紫冥·上佳';
  } else if (gainPct >= 0.055) {
    tier = 'blue';
    tierLabel = '青黛·合用';
  }

  return {
    tier,
    tierLabel,
    gainPct: Math.max(1, Math.round(gainPct * 100)),
  };
}

/**
 * Stateful AI Flow Director managing dynamic spawn pressure, loose rubber-band grace
 * timers, measured-DPS safety-net correction, and breathing combat rhythm.
 */
export class FlowDirector {
  constructor() {
    this.reset();
  }

  reset() {
    this.lockedTargetDps = 28;
    this.currentTargetDps = 28;
    this.graceTimer = 0; // Loose rubber-band delay: monsters stay at old strength while you enjoy new power!
    this.dmgWindow = []; // Rolling 5s real-damage samples { t, dmg }
    this.elapsed = 0;
    this.waveElapsed = 0;
    this.safetyMult = 1.0;
    this.rhythmPhase = 'push'; // 'push' (紧) | 'breather' (松)
    this.rhythmTimer = 11;
    this.evasionStress = 0; // Tracks sustained high-intensity kiting / taking hits
    this.lastMetrics = { effDps: 28, ehp: 100, measuredDps: 0, hpScale: 1, spawnRateMult: 1 };
  }

  onWaveStart(engine) {
    this.waveElapsed = 0;
    this.dmgWindow = [];
    this.rhythmPhase = 'push';
    this.rhythmTimer = 10 + Math.random() * 4;
    // Slight baseline floor each wave so higher waves naturally escalate even if player skips shop
    const metrics = evaluatePlayerPower(
      engine.weapons,
      engine.computedStats,
      engine.mutations,
      engine.wave,
      engine.player?.shield || 0
    );
    const waveFloorDps = 24 * (1 + (engine.wave - 1) * 0.52 + Math.pow(Math.max(0, engine.wave - 2), 1.35) * 0.25);
    const target = Math.max(waveFloorDps, metrics.effDps);
    if (this.graceTimer <= 0) {
      this.currentTargetDps = Math.max(this.currentTargetDps, target * 0.92);
    }
  }

  /**
   * Called whenever player upgrades/merges/buys a strong relic.
   * Deliberately loosens the rubber-band so the player gets a true power-spike honeymoon!
   * Bigger spike -> longer honeymoon (10s for small card -> 28~42s for tier merge / mutation!).
   */
  onPowerSpike(magnitude = 1.0) {
    const baseSec = magnitude >= 2.2 ? 26 : magnitude >= 1.5 ? 16 : 9;
    const jitter = Math.random() * (magnitude >= 2.2 ? 14 : 6);
    this.graceTimer = Math.min(44, Math.max(this.graceTimer, baseSec + jitter));
  }

  recordDamage(dmg) {
    this.dmgWindow.push({ t: this.elapsed, dmg });
  }

  recordPlayerStress(amount = 0.25) {
    this.evasionStress = Math.min(1.5, this.evasionStress + amount);
  }

  update(dt, engine) {
    this.elapsed += dt;
    this.waveElapsed += dt;
    this.evasionStress = Math.max(0, this.evasionStress - dt * 0.14);

    // Prune rolling 5s measured-DPS window
    const cutoff = this.elapsed - 5.0;
    while (this.dmgWindow.length > 0 && this.dmgWindow[0].t < cutoff) {
      this.dmgWindow.shift();
    }
    let windowSum = 0;
    for (let i = 0; i < this.dmgWindow.length; i++) windowSum += this.dmgWindow[i].dmg;
    const windowSpan = Math.max(2.5, Math.min(5.0, this.waveElapsed));
    const measuredDps = windowSum / windowSpan;

    // 1. Theoretical evaluation (pure player build -> zero self-excitation!)
    const metrics = evaluatePlayerPower(
      engine.weapons,
      engine.computedStats,
      engine.mutations,
      engine.wave,
      engine.player?.shield || 0
    );

    // 2. Measured-DPS Safety Net:
    // Only kicks in when actual combat DPS exceeds 1.75x theoretical (true broken-combo territory!),
    // so normal AoE skill & elemental reactions feel REWARDING instead of immediately punished!
    const rawRatio = this.waveElapsed > 4.0 ? measuredDps / Math.max(24, metrics.effDps) : 1.0;
    const targetSafety = Math.max(0.85, Math.min(3.4, rawRatio > 1.75 ? 1 + (rawRatio - 1.75) * 0.65 : 1.0));
    this.safetyMult += (targetSafety - this.safetyMult) * Math.min(1, dt * 0.45);

    // 3. Wave progression floor so ignoring upgrades still makes later waves threatening
    const waveFloorDps = 22 * (1 + (engine.wave - 1) * 0.52 + Math.pow(Math.max(0, engine.wave - 2), 1.42) * 0.28);
    const truePowerDps = Math.max(waveFloorDps, metrics.effDps * this.safetyMult);

    // 4. Loose rubber-band catch-up delay
    if (this.graceTimer > 0) {
      this.graceTimer = Math.max(0, this.graceTimer - dt);
      // During honeymoon grace, keep monsters slightly gentler so every upgrade feels awesome!
      this.currentTargetDps = Math.max(this.currentTargetDps, waveFloorDps * 0.72);
    } else {
      // Smooth gradual catch-up (never jarring Oblivion-style snap)
      this.currentTargetDps += (truePowerDps - this.currentTargetDps) * Math.min(1, dt * 0.11);
    }

    // 5. Breathing Rhythm (紧 -> 松 -> 紧) + Stress Relief (honoring player fatigue!)
    this.rhythmTimer -= dt;
    if (this.rhythmTimer <= 0 || (this.rhythmPhase === 'push' && this.evasionStress > 0.95)) {
      if (this.rhythmPhase === 'push') {
        this.rhythmPhase = 'breather';
        this.rhythmTimer = 5.5 + Math.random() * 2.5;
        this.evasionStress *= 0.35;
      } else {
        this.rhythmPhase = 'push';
        this.rhythmTimer = 10.5 + Math.random() * 3.5;
      }
    }

    const diff = DIFFICULTIES[engine.difficulty] || DIFFICULTIES.normal;
    // Hidden Mythic Relic secret pressure reduction (~1/50 runs godlike fantasy!)
    const mythicMult = engine.ownedItems?.includes('mythic_seal') ? 0.68 : 1.0;
    const rhythmSpawnMult = this.rhythmPhase === 'breather' ? 0.70 : 1.08;
    const rhythmSpeedMult = this.rhythmPhase === 'breather' ? 0.88 : 1.02;

    // 6. Compute Flow Channel Output (~1.28x stand-still target ratio without double-taxing wave HP!)
    const refDps = Math.max(26, waveFloorDps * 1.12);
    const powerRatio = Math.max(0.72, Math.min(3.2, this.currentTargetDps / refDps));

    // Gentle HP scaling (0.78x..1.72x) + juicy crowd density scaling -> feels crisp, never spongy!
    const hpScale = Math.max(0.76, Math.min(1.72, Math.pow(powerRatio, 0.38))) * mythicMult;
    const spawnRateMult = Math.max(0.70, Math.min(2.1, Math.pow(powerRatio, 0.40))) * rhythmSpawnMult * mythicMult * (diff.id === 'asura' ? 1.12 : 1.0);
    const targetMaxEnemies = Math.min(68, Math.round((15 + engine.wave * 4.0) * Math.pow(powerRatio, 0.30)));

    this.lastMetrics = {
      effDps: Math.round(metrics.effDps),
      ehp: Math.round(metrics.ehp),
      measuredDps: Math.round(measuredDps),
      safetyMult: Number(this.safetyMult.toFixed(2)),
      graceLeft: Number(this.graceTimer.toFixed(1)),
      rhythm: this.rhythmPhase,
      hpScale,
      spawnRateMult,
      speedMult: rhythmSpeedMult,
      targetMaxEnemies,
    };
  }
}
