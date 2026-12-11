// ==================== GAME DATA CATALOG ====================
// 《墨刃·异变》 Brotato × The Binding of Isaac Fusion

export const TIER_NAMES = ['', '凡品', '精锻', '鎏金', '绝世'];
export const TIER_ROMAN = ['', 'I', 'II', 'III', 'IV'];
export const CN_NUMS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾', '拾壹', '拾贰', '拾叁', '拾肆', '拾伍'];

export function toChineseNum(n) {
  if (n <= 15) return CN_NUMS[n] || String(n);
  return String(n);
}

// 3 Playable Characters (Brotato-style distinct kits)
export const CHARACTERS = [
  {
    id: 'wanderer',
    name: '墨客',
    emblem: '墨',
    role: '均衡剑铳 · 稳健构筑',
    desc: '刀弩并行，适合第一次闯刹。',
    skill: { name: '踏叶回锋', seal: '锋', cooldown: 10, range: 236, damage: 35, knockback: 250,
      desc: '朝面向刺出金色刀气，击退直线上的敌人。' },
    startWeapons: ['katana', 'flintlock'],
    startMutations: [],
    stats: {
      maxHp: 100,
      shield: 0,
      damagePct: 0,
      attackSpeedPct: 0,
      critChance: 0.12,
      critMult: 1.85,
      moveSpeed: 235,
      armor: 2,
      dodge: 0.05,
      lifesteal: 0,
      hpRegen: 0.6,
      pickupRange: 95,
      rangePct: 0,
      goldBonusPct: 0,
      bloodAltarDiscount: 0,
      lowHpDmgBonus: 0,
      bleedChance: 0.06,
      burnChance: 0,
      bindChance: 0,
    },
    traits: [
      { text: '初始佩器：断水刀 + 赤炎弩', type: 'gold' },
      { text: '+12% 暴击率，+2 护甲', type: 'pos' },
      { text: '每波结束后自动回复 15% 生命', type: 'pos' },
    ],
  },
  {
    id: 'mystic',
    name: '符师',
    emblem: '符',
    role: '玄术弹幕 · 异变狂潮',
    desc: '符弹天生穿透，开局自带护盾。',
    skill: { name: '落符封庭', seal: '符', cooldown: 13, radius: 140, duration: 2.4,
      desc: '在原地布符阵，持续 2.4 秒拦截穿入阵内的敌弹。' },
    startWeapons: ['talisman', 'talisman'],
    startMutations: ['piercing'],
    stats: {
      maxHp: 75,
      shield: 20,
      damagePct: 8,
      attackSpeedPct: 12,
      critChance: 0.08,
      critMult: 1.8,
      moveSpeed: 248,
      armor: 0,
      dodge: 0.08,
      lifesteal: 0,
      hpRegen: 0.3,
      pickupRange: 120,
      rangePct: 15,
      goldBonusPct: 10,
      bloodAltarDiscount: 0,
      lowHpDmgBonus: 0,
      bleedChance: 0,
      burnChance: 0,
      bindChance: 0.07,
    },
    traits: [
      { text: '初始佩器：追魂符笔 ×2 + 天生异变【穿心长虹】', type: 'gold' },
      { text: '+12% 攻速，+20 鎏金护盾，+15% 射程', type: 'pos' },
      { text: '-25 初始最大生命，0 初始护甲', type: 'neg' },
    ],
  },
  {
    id: 'zealot',
    name: '血修',
    emblem: '血',
    role: '献祭狂战 · 越伤越狂',
    desc: '血量越低，出手越重。可用吸血换取持续作战。',
    skill: { name: '焚血震衣', seal: '焚', cooldown: 12, radius: 152, hpCost: 0.08, damage: 44,
      desc: '耗去相当于 8% 生命上限的血量，震退近敌。血越少，震波越强。' },
    startWeapons: ['katana', 'spear'],
    startMutations: [],
    stats: {
      maxHp: 125,
      shield: 0,
      damagePct: 10,
      attackSpeedPct: 5,
      critChance: 0.08,
      critMult: 2.0,
      moveSpeed: 230,
      armor: 1,
      dodge: 0.03,
      lifesteal: 0.12,
      hpRegen: 0,
      pickupRange: 95,
      rangePct: 0,
      goldBonusPct: 0,
      bloodAltarDiscount: 0.35,
      lowHpDmgBonus: 0.65,
      bleedChance: 0.07,
      burnChance: 0,
      bindChance: 0,
    },
    traits: [
      { text: '初始佩器：断水刀 + 破军枪，125 高额血量', type: 'gold' },
      { text: '+12% 吸血，血祭祭坛耗血 -35%，残血最高 +65% 伤害', type: 'pos' },
      { text: '0 自然回血（需靠吸血维持状态）', type: 'neg' },
    ],
  },
];

// 6 Distinct Orbiting Weapons (Brotato 6-slot system + Tier I~IV scaling)
export const WEAPONS = {
  katana: {
    id: 'katana',
    name: '断水刀',
    glyph: '刀',
    tags: ['利刃', '近战'],
    type: 'melee_arc',
    baseCost: 18,
    baseDamage: 18,
    cooldown: 0.72,
    range: 145,
    arc: 2.05,
    knockback: 230,
    critBonus: 0.06,
    desc: '挥出凌厉朱砂弧斩，大范围击退并留下地面刀痕。',
  },
  flintlock: {
    id: 'flintlock',
    name: '赤炎弩',
    glyph: '弩',
    tags: ['火器', '远程'],
    type: 'projectile',
    baseCost: 20,
    baseDamage: 24,
    cooldown: 0.88,
    range: 430,
    projSpeed: 680,
    projRadius: 6,
    knockback: 210,
    critBonus: 0.14,
    color: '#D63324',
    desc: '高暴击国风鎏金墨竹臂弩，射出重型朱砂箭矢并附带强劲击退。',
  },
  talisman: {
    id: 'talisman',
    name: '追魂符笔',
    glyph: '符',
    tags: ['玄术', '远程'],
    type: 'projectile',
    baseCost: 19,
    baseDamage: 13,
    cooldown: 0.52,
    range: 460,
    projSpeed: 420,
    projRadius: 6,
    homing: 3.4,
    knockback: 80,
    critBonus: 0.04,
    color: '#C9963B',
    desc: '挥动悬空判官墨毫甩出自动索敌的朱砂灵符，稳定清怪。',
  },
  chakram: {
    id: 'chakram',
    name: '金轮刃',
    glyph: '轮',
    tags: ['利刃', '玄术'],
    type: 'boomerang',
    baseCost: 22,
    baseDamage: 16,
    cooldown: 0.96,
    range: 340,
    projSpeed: 500,
    projRadius: 11,
    knockback: 110,
    critBonus: 0.1,
    color: '#C9963B',
    desc: '掷出穿透回旋的鎏金轮刃，去回皆可切割敌群。',
  },
  spear: {
    id: 'spear',
    name: '破军枪',
    glyph: '枪',
    tags: ['近战', '火器'],
    type: 'melee_thrust',
    baseCost: 19,
    baseDamage: 22,
    cooldown: 0.66,
    range: 175,
    knockback: 190,
    critBonus: 0.12,
    desc: '超长距离疾风直刺，贯穿一条直线上的敌人。',
  },
  staff: {
    id: 'staff',
    name: '朱砂禅杖',
    glyph: '杖',
    tags: ['玄术', '远程'],
    type: 'explosive_orb',
    baseCost: 24,
    baseDamage: 21,
    cooldown: 1.05,
    range: 400,
    projSpeed: 390,
    projRadius: 9,
    splashRadius: 72,
    knockback: 160,
    critBonus: 0.05,
    color: '#D63324',
    desc: '摇动鎏金九环锡杖轰出浓墨丹火珠，命中后爆裂泼洒大范围墨伤。',
  },
};

export const WEAPON_LIST = Object.values(WEAPONS);

export function getWeaponTierMult(tier) {
  return [0, 1, 1.55, 2.35, 3.55][tier] || 1;
}

export function getWeaponTierCost(weapon, tier) {
  return Math.round(weapon.baseCost * ([0, 1.0, 1.8, 3.2, 5.4][tier] || 1));
}

// Brotato-faithful 4-tier shop rarity progression (T1 凡品 -> T2 精良 -> T3 传世 -> T4 绝品红装!)
export const ITEM_TIER_STAT_MULT = [0, 1.0, 1.65, 2.45, 3.5];
export const ITEM_TIER_COST_MULT = [0, 1.0, 1.85, 3.1, 5.0];

export function rollBrotatoTier(wave) {
  const r = Math.random();
  if (wave >= 8) {
    if (r < 0.28) return 4;
    if (r < 0.66) return 3;
    if (r < 0.92) return 2;
    return 1;
  }
  if (wave >= 6) {
    if (r < 0.14) return 4;
    if (r < 0.44) return 3;
    if (r < 0.82) return 2;
    return 1;
  }
  if (wave >= 4) {
    if (r < 0.18) return 3;
    if (r < 0.60) return 2;
    return 1;
  }
  if (wave >= 2) {
    if (r < 0.26) return 2;
    return 1;
  }
  return 1;
}

export function scaleItemForTier(item, tier = 1) {
  if (!item || tier <= 1 || item.mythic) {
    return { effects: item?.effects || {}, lines: item?.lines || [], healNow: item?.healNow || 0 };
  }
  const posMult = ITEM_TIER_STAT_MULT[tier] || 1;
  const negMult = [0, 1, 1.2, 1.4, 1.6][tier] || 1;
  const effects = {};
  for (const [k, v] of Object.entries(item.effects || {})) {
    if (typeof v !== 'number') {
      effects[k] = v;
      continue;
    }
    const mult = v >= 0 ? posMult : negMult;
    const isSmallFrac = Math.abs(v) > 0 && Math.abs(v) < 1;
    effects[k] = isSmallFrac ? Number((v * mult).toFixed(2)) : Math.round(v * mult);
  }
  const lines = (item.lines || []).map((l) => {
    const mult = l.type === 'neg' ? negMult : posMult;
    const text = l.text.replace(/([+-])(\d+(?:\.\d+)?)/g, (_, sign, numStr) => {
      const n = Number(numStr);
      const scaled = numStr.includes('.') ? Number((n * mult).toFixed(1)) : Math.max(1, Math.round(n * mult));
      return `${sign}${scaled}`;
    });
    return { ...l, text };
  });
  const healNow = item.healNow ? Math.round(item.healNow * posMult) : 0;
  return { effects, lines, healNow };
}

// Weapon Tag Synergies (Brotato-style 2/4/6 set bonuses)
export const SYNERGIES = {
  '利刃': {
    name: '利刃',
    thresholds: [2, 4, 6],
    bonuses: [
      { attackSpeedPct: 12, critMult: 0.25, label: '+12% 攻速，+25% 暴伤' },
      { attackSpeedPct: 26, critMult: 0.55, label: '+26% 攻速，+55% 暴伤' },
      { attackSpeedPct: 45, critMult: 1.0, label: '+45% 攻速，+100% 暴伤' },
    ],
  },
  '火器': {
    name: '火器',
    thresholds: [2, 4, 6],
    bonuses: [
      { rangePct: 15, damagePct: 12, label: '+15% 射程，+12% 伤害' },
      { rangePct: 30, damagePct: 28, label: '+30% 射程，+28% 伤害' },
      { rangePct: 50, damagePct: 50, label: '+50% 射程，+50% 伤害' },
    ],
  },
  '玄术': {
    name: '玄术',
    thresholds: [2, 4, 6],
    bonuses: [
      { damagePct: 14, pickupRange: 30, label: '+14% 伤害，+30 吸取' },
      { damagePct: 30, pickupRange: 60, extraProj: 1, label: '+30% 伤害，所有远程 +1 弹体' },
      { damagePct: 55, pickupRange: 100, extraProj: 2, label: '+55% 伤害，所有远程 +2 弹体' },
    ],
  },
  '近战': {
    name: '近战',
    thresholds: [2, 4, 6],
    bonuses: [
      { armor: 3, lifesteal: 0.05, label: '+3 护甲，+5% 吸血' },
      { armor: 7, lifesteal: 0.12, label: '+7 护甲，+12% 吸血' },
      { armor: 14, lifesteal: 0.22, label: '+14 护甲，+22% 吸血' },
    ],
  },
};

// Isaac-Style Mutation Relics (Transform projectile mechanics & stack wildly!)
export const MUTATIONS = {
  split_ink: {
    id: 'split_ink',
    name: '墨滴分裂',
    short: '分裂',
    shopCost: 42,
    hpCost: 20,
    desc: '所有弹幕命中或消散时，炸裂为 2 枚四散的小型墨滴（可连锁触发其余异变！）。',
  },
  ricochet: {
    id: 'ricochet',
    name: '金石弹墙',
    short: '弹墙',
    shopCost: 36,
    hpCost: 16,
    desc: '弹幕触碰竞技场边缘时反弹 2 次，每次反弹伤害 +25% 并留下金痕。',
  },
  piercing: {
    id: 'piercing',
    name: '穿心长虹',
    short: '穿透',
    shopCost: 38,
    hpCost: 18,
    desc: '所有远程弹幕额外穿透 2 名敌人，贯穿敌群阵线。',
  },
  homing: {
    id: 'homing',
    name: '紫冥索敌',
    short: '追踪',
    shopCost: 44,
    hpCost: 20,
    desc: '所有弹幕染上幽紫灵墨，强力弯曲追踪附近敌人！',
  },
  double_shot: {
    id: 'double_shot',
    name: '双生墨影',
    short: '双发',
    shopCost: 52,
    hpCost: 26,
    desc: '每次攻击额外追加 +1 枚并行弹体（近战挥砍追加一道飞墨剑气！）。',
  },
  crimson_blossom: {
    id: 'crimson_blossom',
    name: '赤莲爆燃',
    short: '爆燃',
    shopCost: 40,
    hpCost: 18,
    desc: '暴击有 26% 几率、击杀有 40% 几率触发朱砂莲华爆炸，对周围敌人造成范围伤害。',
  },
  orbitals: {
    id: 'orbitals',
    name: '护身金珠',
    short: '护珠',
    shopCost: 38,
    hpCost: 18,
    desc: '召唤 2 颗高速环绕的鎏金墨珠，定期格挡敌方弹幕并碾伤靠近的敌人。',
  },
  brimstone: {
    id: 'brimstone',
    name: '硫磺朱线',
    short: '朱线',
    shopCost: 54,
    hpCost: 28,
    desc: '每第 6 次攻击迸发贯穿全屏的「朱砂鎏金激光笔锋」，焚尽直线所有敌人！',
  },
};

export const MUTATION_LIST = Object.values(MUTATIONS);

// Brotato-Style Trade-off Shop Items (Strong upside + tactical downside)
export const SHOP_ITEMS = [
  {
    id: 'mad_ink_pill',
    name: '狂墨丹',
    cost: 18,
    effects: { attackSpeedPct: 22, armor: -2 },
    lines: [
      { text: '+22% 攻击速度', type: 'pos' },
      { text: '-2 护甲', type: 'neg' },
    ],
  },
  {
    id: 'heavy_inkstone',
    name: '重砚镇甲',
    cost: 20,
    effects: { armor: 5, maxHp: 18, moveSpeed: -16 },
    lines: [
      { text: '+5 护甲，+18 最大生命', type: 'pos' },
      { text: '-16 移动速度', type: 'neg' },
    ],
  },
  {
    id: 'blood_seal',
    name: '嗜血朱印',
    cost: 22,
    effects: { lifesteal: 0.09, damagePct: 16, hpRegen: -0.5 },
    lines: [
      { text: '+9% 吸血，+16% 伤害', type: 'pos' },
      { text: '-0.5/秒 自然回血', type: 'neg' },
    ],
  },
  {
    id: 'gold_shield_charm',
    name: '鎏金护心符',
    cost: 19,
    effects: { shield: 28, dodge: 0.06 },
    lines: [
      { text: '立刻获得 +28 鎏金护盾', type: 'gold' },
      { text: '+6% 闪避几率', type: 'pos' },
    ],
  },
  {
    id: 'greedy_brush',
    name: '贪饕墨管',
    cost: 16,
    effects: { goldBonusPct: 28, pickupRange: 55, maxHp: -10 },
    lines: [
      { text: '+28% 魂印收益，+55 吸取范围', type: 'pos' },
      { text: '-10 最大生命', type: 'neg' },
    ],
  },
  {
    id: 'gale_boots',
    name: '踏墨疾风靴',
    cost: 18,
    effects: { moveSpeed: 32, dodge: 0.1, damagePct: -5 },
    lines: [
      { text: '+32 移动速度，+10% 闪避', type: 'pos' },
      { text: '-5% 伤害', type: 'neg' },
    ],
  },
  {
    id: 'vermilion_eye',
    name: '朱砂鬼瞳',
    cost: 21,
    effects: { critChance: 0.14, critMult: 0.35, maxHp: -8 },
    lines: [
      { text: '+14% 暴击率，+35% 暴击伤害', type: 'pos' },
      { text: '-8 最大生命', type: 'neg' },
    ],
  },
  {
    id: 'lotus_tea',
    name: '莲露清茶',
    cost: 17,
    effects: { maxHp: 22, hpRegen: 1.4 },
    lines: [
      { text: '+22 最大生命，+1.4/秒 生命回复', type: 'pos' },
      { text: '立刻回复 30 点生命', type: 'gold' },
    ],
    healNow: 30,
  },
  {
    id: 'glass_blade',
    name: '琉璃绝锋',
    cost: 25,
    effects: { damagePct: 34, critChance: 0.08, armor: -4 },
    lines: [
      { text: '+34% 全局伤害，+8% 暴击率', type: 'pos' },
      { text: '-4 护甲（高风险高回报）', type: 'neg' },
    ],
  },
  {
    id: 'long_scroll',
    name: '万里画卷',
    cost: 17,
    effects: { rangePct: 28, attackSpeedPct: 10 },
    lines: [
      { text: '+28% 攻击射程，+10% 攻速', type: 'pos' },
    ],
  },
  {
    id: 'bleed_shard',
    name: '断墨残刃',
    cost: 18,
    effects: { bleedChance: 0.16, damagePct: 12 },
    lines: [
      { text: '+16% 断墨流血几率，+12% 全局伤害', type: 'pos' },
      { text: '断墨 + 灼朱/缚魂 有几率触发高额连锁反应', type: 'gold' },
    ],
  },
  {
    id: 'burn_tinder',
    name: '赤莲火折',
    cost: 18,
    effects: { burnChance: 0.16, critChance: 0.06 },
    lines: [
      { text: '+16% 灼朱焚烧几率，+6% 暴击率', type: 'pos' },
      { text: '灼朱 + 断墨/缚魂 有几率触发血墨爆燃与朱雷', type: 'gold' },
    ],
  },
  {
    id: 'bind_jade',
    name: '镇魂古玉',
    cost: 18,
    effects: { bindChance: 0.16, shield: 14 },
    lines: [
      { text: '+16% 缚魂迟缓几率，+14 鎏金护盾', type: 'pos' },
      { text: '缚魂 + 灼朱/断墨 有几率触发连锁朱雷与碎墨凌迟', type: 'gold' },
    ],
  },
];

// Ultra-Rare Hidden Mythic Relic (~1 in 50 runs easter egg!)
// Tooltip shows epic stats; secretly also applies 0.70x director pressure so that dream run melts bosses!
export const MYTHIC_RELIC = {
  id: 'mythic_seal',
  name: '太古朱砂印',
  cost: 28,
  mythic: true,
  effects: { damagePct: 45, attackSpeedPct: 25, critChance: 0.2, shield: 30, bleedChance: 0.11, burnChance: 0.11 },
  lines: [
    { text: '【天命神话 · 极罕奇遇】+45% 伤害，+25% 攻速，+20% 暴击', type: 'gold' },
    { text: '附带断墨与灼朱双印记，+30 鎏金护盾（墨魂天命庇佑）', type: 'pos' },
  ],
};

// Diminishing returns curve: linear up to softCap (first ~4 upgrades), then smoothly tapering!
function softCapStat(val, softCap, scale) {
  if (val <= softCap) return val;
  const excess = val - softCap;
  return softCap + (excess * scale) / (excess + scale);
}

export function applyDiminishingStats(raw) {
  const s = { ...raw };
  s.damagePct = softCapStat(s.damagePct || 0, 75, 165);
  s.attackSpeedPct = softCapStat(s.attackSpeedPct || 0, 75, 140);
  s.critChance = Math.min(0.92, softCapStat(s.critChance || 0, 0.48, 0.55));
  s.armor = softCapStat(s.armor || 0, 16, 26);
  s.dodge = Math.min(0.6, softCapStat(s.dodge || 0, 0.35, 0.32));
  s.bleedChance = Math.min(0.48, softCapStat(s.bleedChance || 0, 0.25, 0.28));
  s.burnChance = Math.min(0.48, softCapStat(s.burnChance || 0, 0.25, 0.28));
  s.bindChance = Math.min(0.48, softCapStat(s.bindChance || 0, 0.25, 0.28));
  return s;
}

// Level-up Blessings (3-choice calligraphy cards — dynamic rarity computed live per build!)
export const LEVELUP_BLESSINGS = [
  { id: 'lu_dmg', rarity: '朱砂·武韵', name: '笔走龙蛇', desc: '+18% 全局伤害', effects: { damagePct: 18 } },
  { id: 'lu_as', rarity: '朱砂·疾风', name: '狂草连书', desc: '+18% 攻击速度', effects: { attackSpeedPct: 18 } },
  { id: 'lu_hp', rarity: '墨玉·养生', name: '厚墨载命', desc: '+24 最大生命，并立刻回复 24 生命', effects: { maxHp: 24 }, healNow: 24 },
  { id: 'lu_crit', rarity: '鎏金·破绽', name: '点睛一笔', desc: '+12% 暴击率，+25% 暴击伤害', effects: { critChance: 0.12, critMult: 0.25 } },
  { id: 'lu_spd', rarity: '墨影·身法', name: '踏雪无痕', desc: '+26 移动速度，+8% 闪避几率', effects: { moveSpeed: 26, dodge: 0.08 } },
  { id: 'lu_armor', rarity: '玄铁·镇纸', name: '端砚护体', desc: '+4 护甲，+15 鎏金护盾', effects: { armor: 4, shield: 15 } },
  { id: 'lu_leech', rarity: '血墨·秘法', name: '饮朱回春', desc: '+8% 吸血，+1.0/秒 回血', effects: { lifesteal: 0.08, hpRegen: 1.0 } },
  { id: 'lu_gold', rarity: '鎏金·聚宝', name: '点墨成金', desc: '+24% 魂印获取，+50 吸取范围', effects: { goldBonusPct: 24, pickupRange: 50 } },
  { id: 'lu_bleed', rarity: '血墨·异常', name: '墨刃裂伤', desc: '+15% 断墨流血几率，+8% 全局伤害', effects: { bleedChance: 0.15, damagePct: 8 } },
  { id: 'lu_burn', rarity: '朱砂·异常', name: '朱火焚笺', desc: '+15% 灼朱焚烧几率，+6% 暴击率', effects: { burnChance: 0.15, critChance: 0.06 } },
  { id: 'lu_bind', rarity: '紫冥·异常', name: '紫符缚魂', desc: '+15% 缚魂迟缓几率，+8% 攻击速度', effects: { bindChance: 0.15, attackSpeedPct: 8 } },
];

// Recommended Build Guides (In-game Codex + Shop Highlighting)
export const BUILD_GUIDES = [
  {
    id: 'arcane_barrage',
    name: '玄术弹幕流',
    seal: '弹',
    badge: '最稳清屏 · 满屏追踪分裂',
    charId: 'mystic',
    charName: '符师',
    weaponIds: ['talisman', 'staff'],
    synergyNote: '4~6 玄术（远程 +1/+2 弹体）',
    mutationIds: ['split_ink', 'homing', 'double_shot', 'ricochet', 'piercing'],
    itemIds: ['mad_ink_pill', 'long_scroll', 'gold_shield_charm'],
    tip: '开局符师自带穿透，前期速凑 4 玄术；血祭优先拿「墨滴分裂」，分裂墨滴会继承穿透/追踪/弹墙，后期满屏自动索敌清场。',
  },
  {
    id: 'double_chakram',
    name: '双羁绊金轮流',
    seal: '轮',
    badge: '双6羁绊天花板 · 无限穿透',
    charId: 'wanderer',
    charName: '墨客 / 符师',
    weaponIds: ['chakram'],
    synergyNote: '4~6 利刃 + 4~6 玄术（双满羁绊！）',
    mutationIds: ['double_shot', 'crimson_blossom', 'orbitals'],
    itemIds: ['vermilion_eye', 'mad_ink_pill', 'gale_boots'],
    tip: '金轮刃同时拥有「利刃+玄术」双标签！见金轮必买并合成高阶，绕着怪群拉扯让十几片金轮去回反复绞杀。',
  },
  {
    id: 'blood_berserker',
    name: '血祭狂刃战神',
    seal: '血',
    badge: '越伤越狂 · 吸血硬刚妖皇',
    charId: 'zealot',
    charName: '血修',
    weaponIds: ['katana', 'spear'],
    synergyNote: '4~6 近战（高护甲+吸血）+ 利刃',
    mutationIds: ['double_shot', 'orbitals', 'crimson_blossom'],
    itemIds: ['heavy_inkstone', 'blood_seal', 'gold_shield_charm'],
    tip: '血修血祭耗血 -35%，优先献祭拿「双生墨影」（让近战挥砍附带穿透飞墨剑气）与「护身金珠」挡弹幕，堆高护甲配合吸血站撸精英。',
  },
  {
    id: 'brimstone_laser',
    name: '高频硫磺激光流',
    seal: '光',
    badge: '全屏朱线洗地 · 极爽爆发',
    charId: 'wanderer',
    charName: '墨客 / 符师',
    weaponIds: ['talisman', 'spear', 'flintlock'],
    synergyNote: '高频 6 器 + 狂堆攻速与暴击',
    mutationIds: ['brimstone', 'crimson_blossom', 'double_shot'],
    itemIds: ['mad_ink_pill', 'vermilion_eye', 'glass_blade'],
    tip: '「硫磺朱线」每第 4 次攻击迸发全屏激光！装满 6 把快攻速兵器并狂堆攻速与暴击，几乎每秒都在全场扫射朱砂激光。',
  },
];

// Difficulty Presets (Brotato-calibrated tension!)
export const DIFFICULTIES = {
  normal: {
    id: 'normal',
    name: '入墨·标准',
    desc: '走位拾印，波间整备。适合熟悉兵器与妖阵。',
    hpMult: 0.96,
    dmgMult: 0.91,
    speedMult: 1.01,
    spawnRateMult: 0.98,
    bulletSpeedMult: 1.03,
    goldMult: 1.02,
  },
  asura: {
    id: 'asura',
    name: '血劫·修罗',
    desc: '刷怪更密，敌人更耐打，弹幕更快。魂印奖励更高。',
    hpMult: 1.22,
    dmgMult: 1.06,
    speedMult: 1.09,
    spawnRateMult: 1.18,
    bulletSpeedMult: 1.15,
    goldMult: 1.18,
  },
};

// Wave Configurations (Ranged-heavy bullet pressure + escalating multi-Elite & multi-Boss encounters!)
export function getWaveConfig(wave, diffId = 'normal') {
  const diff = DIFFICULTIES[diffId] || DIFFICULTIES.normal;
  // Mid-Bosses on Waves 5 & 8, Full Boss on Wave 10, Endless Bosses every 3 waves after 10!
  const isBoss = wave === 5 || wave === 8 || wave === 10 || (wave > 10 && wave % 3 === 0);
  const bossCount = wave >= 15 && isBoss ? 2 : isBoss ? 1 : 0;
  const bossHpScale = wave === 5 ? 0.36 : wave === 8 ? 0.56 : 1.0;

  // Escalating Elites starting Wave 3 -> 11 Elites + 3 Bosses across a full 10-wave run!
  let startElites = 0;
  let midElites = 0;
  if (wave === 3) { startElites = 1; midElites = 0; }
  else if (wave === 4) { startElites = 1; midElites = 1; }
  else if (wave === 5) { startElites = 0; midElites = 1; }
  else if (wave === 6 || wave === 7) { startElites = 1; midElites = 1; }
  else if (wave === 8) { startElites = 1; midElites = 0; }
  else if (wave === 9) { startElites = 2; midElites = 1; }
  else if (wave === 10) { startElites = 1; midElites = 1; }
  else if (wave > 10) { startElites = 2; midElites = Math.min(3, 1 + Math.floor((wave - 10) / 2)); }

  const isElite = (startElites + midElites) > 0;
  const duration = wave === 10 ? 58 : isBoss ? 48 : Math.min(46, 24 + wave * 2.1);
  const baseInterval = Math.max(0.46, 0.98 - wave * 0.044);
  const spawnInterval = baseInterval / diff.spawnRateMult;
  // Balanced ramp: crisp readable waves + heavy Boss/Elite encounters without Wave 5+ mob flooding or one-shots!
  const hpMult = (0.90 + (wave - 1) * 0.34 + Math.pow(Math.max(0, wave - 2), 1.36) * 0.20) * diff.hpMult;
  const dmgMult = (0.68 + (wave - 1) * 0.072 + Math.pow(Math.max(0, wave - 4), 1.05) * 0.015) * diff.dmgMult;
  const waveSpeedBoost = 1 + Math.max(0, wave - 2) * 0.022;
  const waveBulletBoost = 1 + Math.max(0, wave - 2) * 0.024;

  // High ranged ratio (33% Wave 1 -> 40-46% Waves 2-10) so dodging & positioning stay meaningful!
  let pool;
  if (wave === 1) {
    pool = ['imp', 'dasher', 'spitter'];
  } else if (wave === 2) {
    pool = ['imp', 'dasher', 'spitter', 'spitter', 'imp'];
  } else if (wave === 3) {
    pool = ['imp', 'dasher', 'spitter', 'spitter', 'mitosis', 'spitter', 'dasher'];
  } else if (wave <= 5) {
    pool = ['imp', 'dasher', 'spitter', 'spitter', 'mitosis', 'brute', 'spitter', 'spitter', 'dasher'];
  } else {
    pool = ['dasher', 'spitter', 'spitter', 'mitosis', 'brute', 'brute', 'spitter', 'spitter', 'spitter', 'dasher'];
  }

  return {
    wave,
    duration,
    spawnInterval,
    hpMult,
    dmgMult,
    speedMult: diff.speedMult * waveSpeedBoost,
    bulletSpeedMult: diff.bulletSpeedMult * waveBulletBoost,
    goldMult: diff.goldMult,
    hazardInterval: wave >= 2 ? Math.max(1.85, 4.35 - wave * 0.25) : 999,
    pool,
    isBoss,
    isElite,
    bossCount,
    bossHpScale,
    startElites,
    midElites,
  };
}
