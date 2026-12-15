// ==================== Q-VERSION SUMI-INK VECTOR SPRITE PACK ====================
// Pure 4-color Q-version vector cast (Sumi-Ink, Xuan Ivory, Vermilion, Leaf Gold).
// Shared by both the 2D Canvas renderer (rasterized to 240x240 hi-DPI canvases + vermilion hit-flash)
// and the Character Select UI cards (100% WYSIWYG parity).

export const Q_HERO_SVGS = {
  // 墨客 · 1B-1 背剑歪笠团（黄金比例经典武侠斗笠）
  wanderer: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <path d="M 22,22 L 94,94" stroke="#181513" stroke-width="11" stroke-linecap="round"/>
    <path d="M 22,22 L 36,36" stroke="#2B2825" stroke-width="6" stroke-linecap="round"/>
    <path d="M 30,42 L 42,30" stroke="#EAB844" stroke-width="6" stroke-linecap="round"/>
    <path d="M 20,22 Q 10,30 14,42" fill="none" stroke="#E23728" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M 34,76 Q 12,74 10,85 Q 22,92 38,85 Z" fill="#E23728" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 36,82 Q 18,90 16,100 Q 28,99 42,89 Z" fill="#C4271A" stroke="#181513" stroke-width="3.4" stroke-linejoin="round"/>
    <ellipse cx="47" cy="105" rx="9.5" ry="6.5" fill="#181513"/>
    <ellipse cx="73" cy="105" rx="9.5" ry="6.5" fill="#181513"/>
    <path d="M 34,76 Q 32,102 60,102 Q 88,102 86,76 Z" fill="#2A2725" stroke="#181513" stroke-width="4.2" stroke-linejoin="round"/>
    <path d="M 36,88 Q 60,94 84,88" fill="none" stroke="#EAB844" stroke-width="5" stroke-linecap="round"/>
    <circle cx="60" cy="60" r="27" fill="#FAF4E6" stroke="#181513" stroke-width="4.4"/>
    <circle cx="48" cy="61" r="6" fill="#181513"/>
    <circle cx="72" cy="61" r="6" fill="#181513"/>
    <circle cx="50" cy="59" r="2.4" fill="#FFFDF5"/>
    <circle cx="74" cy="59" r="2.4" fill="#FFFDF5"/>
    <path d="M 40,52 L 53,55 M 80,52 L 67,55" stroke="#181513" stroke-width="3.6" stroke-linecap="round"/>
    <ellipse cx="39" cy="69" rx="4.8" ry="2.6" fill="#E23728" opacity="0.38"/>
    <ellipse cx="81" cy="69" rx="4.8" ry="2.6" fill="#E23728" opacity="0.38"/>
    <path d="M 56,71 Q 60,75 64,71" fill="none" stroke="#181513" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M 36,78 Q 60,86 84,78" fill="none" stroke="#E23728" stroke-width="7.5" stroke-linecap="round"/>
    <g transform="rotate(6 60 36)">
      <path d="M 16,43 Q 38,34 55,22 Q 60,19 65,22 Q 82,34 104,43 Q 60,50 16,43 Z" fill="#DEB972" stroke="#181513" stroke-width="4.2" stroke-linejoin="round"/>
      <path d="M 60,22 L 38,44 M 60,22 L 60,46 M 60,22 L 82,44" stroke="#181513" stroke-width="2" opacity="0.4"/>
      <path d="M 32,36 Q 60,41 88,36" fill="none" stroke="#181513" stroke-width="1.8" opacity="0.32"/>
      <ellipse cx="60" cy="20" rx="4.5" ry="2.8" fill="#E23728" stroke="#181513" stroke-width="2.6"/>
    </g>
  </svg>`,

  // 符师 · 3B 金环小墨灵
  mystic: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="60" cy="18" rx="22" ry="7" fill="none" stroke="#181513" stroke-width="7.5"/>
    <ellipse cx="60" cy="18" rx="22" ry="7" fill="none" stroke="#EAB844" stroke-width="4"/>
    <path d="M 60,28 Q 92,28 92,66 Q 92,98 82,104 Q 72,94 60,104 Q 48,94 38,104 Q 28,98 28,66 Q 28,28 60,28 Z" fill="#FAF4E6" stroke="#181513" stroke-width="4.5" stroke-linejoin="round"/>
    <path d="M 30,68 Q 60,82 90,68 Q 90,96 82,103 Q 72,93 60,103 Q 48,93 38,103 Q 30,96 30,68 Z" fill="#23201E" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <ellipse cx="26" cy="70" rx="8" ry="6" fill="#FAF4E6" stroke="#181513" stroke-width="3.8"/>
    <ellipse cx="94" cy="70" rx="8" ry="6" fill="#FAF4E6" stroke="#181513" stroke-width="3.8"/>
    <circle cx="60" cy="40" r="4" fill="#E23728"/>
    <ellipse cx="47" cy="54" rx="6.5" ry="8" fill="#181513"/>
    <ellipse cx="73" cy="54" rx="6.5" ry="8" fill="#181513"/>
    <circle cx="49" cy="51.5" r="2.8" fill="#FFD54F"/>
    <circle cx="75" cy="51.5" r="2.8" fill="#FFD54F"/>
    <ellipse cx="38" cy="62" rx="4.5" ry="2.5" fill="#E23728" opacity="0.35"/>
    <ellipse cx="82" cy="62" rx="4.5" ry="2.5" fill="#E23728" opacity="0.35"/>
    <circle cx="60" cy="62" r="2.5" fill="#181513"/>
    <rect x="54" y="75" width="12" height="16" rx="2" fill="#EAB844" stroke="#181513" stroke-width="3"/>
    <line x1="60" y1="79" x2="60" y2="87" stroke="#E23728" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  // 血修 · 5A 朱角小恶魔
  zealot: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <path d="M 32,74 L 10,60 L 14,82 L 24,78 L 24,88 L 36,84 Z" fill="#23201E" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 88,74 L 110,60 L 106,82 L 96,78 L 96,88 L 84,84 Z" fill="#23201E" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 84,92 Q 104,96 106,84" fill="none" stroke="#181513" stroke-width="5" stroke-linecap="round"/>
    <polygon points="103,80 112,82 106,90" fill="#E23728" stroke="#181513" stroke-width="2.5"/>
    <ellipse cx="47" cy="105" rx="9" ry="6.5" fill="#181513"/>
    <ellipse cx="73" cy="105" rx="9" ry="6.5" fill="#181513"/>
    <path d="M 34,76 Q 32,102 60,102 Q 88,102 86,76 Z" fill="#23201E" stroke="#181513" stroke-width="4.2"/>
    <path d="M 36,78 Q 60,88 84,78" fill="none" stroke="#E23728" stroke-width="6.5" stroke-linecap="round"/>
    <path d="M 38,38 Q 20,24 28,12 Q 38,20 48,32 Z" fill="#E23728" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <path d="M 82,38 Q 100,24 92,12 Q 82,20 72,32 Z" fill="#E23728" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="60" cy="58" r="26" fill="#FAF4E6" stroke="#181513" stroke-width="4.4"/>
    <ellipse cx="48" cy="58" rx="6" ry="7" fill="#E23728" stroke="#181513" stroke-width="2.8"/>
    <ellipse cx="72" cy="58" rx="6" ry="7" fill="#E23728" stroke="#181513" stroke-width="2.8"/>
    <circle cx="50" cy="55.5" r="2.5" fill="#FFFDF5"/>
    <circle cx="74" cy="55.5" r="2.5" fill="#FFFDF5"/>
    <path d="M 39,49 L 54,53 M 81,49 L 66,53" stroke="#181513" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M 51,71 Q 60,76 69,71" fill="none" stroke="#181513" stroke-width="3.2" stroke-linecap="round"/>
    <polygon points="53,72 57,72 55,77" fill="#FAF4E6" stroke="#181513" stroke-width="1.8"/>
    <polygon points="63,72 67,72 65,77" fill="#FAF4E6" stroke="#181513" stroke-width="1.8"/>
  </svg>`,
};

export const Q_ENEMY_SVGS = {
  // 小墨猫团 (imp / mini)
  imp: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <path d="M 30,82 Q 10,72 16,52 Q 20,44 26,48" fill="none" stroke="#181513" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="46" cy="100" rx="8" ry="6" fill="#181513"/>
    <ellipse cx="74" cy="100" rx="8" ry="6" fill="#181513"/>
    <path d="M 32,48 L 28,24 L 48,38 Q 60,34 72,38 L 92,24 L 88,48 Q 98,66 90,86 Q 82,100 60,100 Q 38,100 30,86 Q 22,66 32,48 Z" fill="#22201E" stroke="#181513" stroke-width="4.4" stroke-linejoin="round"/>
    <polygon points="34,34 38,44 44,40" fill="#E23728"/>
    <polygon points="86,34 82,44 76,40" fill="#E23728"/>
    <ellipse cx="47" cy="64" rx="9" ry="10.5" fill="#E23728" stroke="#181513" stroke-width="3"/>
    <ellipse cx="73" cy="64" rx="9" ry="10.5" fill="#E23728" stroke="#181513" stroke-width="3"/>
    <circle cx="49" cy="61" r="3.4" fill="#FFFDF5"/>
    <circle cx="75" cy="61" r="3.4" fill="#FFFDF5"/>
    <path d="M 50,79 Q 60,86 70,79" fill="none" stroke="#FAF4E6" stroke-width="3" stroke-linecap="round"/>
    <polygon points="52,80 56,80 54,86" fill="#FAF4E6"/>
    <polygon points="64,80 68,80 66,86" fill="#FAF4E6"/>
  </svg>`,

  // 暴躁牛角团 (dasher)
  dasher: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <path d="M 36,42 Q 16,28 24,14 Q 36,24 46,34 Z" fill="#E23728" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <path d="M 84,42 Q 104,28 96,14 Q 84,24 74,34 Z" fill="#E23728" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <rect x="38" y="92" width="14" height="14" rx="5" fill="#181513"/>
    <rect x="68" y="92" width="14" height="14" rx="5" fill="#181513"/>
    <rect x="24" y="34" width="72" height="64" rx="30" fill="#3B3835" stroke="#181513" stroke-width="4.4"/>
    <path d="M 27,78 Q 60,86 93,78 L 90,90 Q 60,96 30,90 Z" fill="#EAB844" stroke="#181513" stroke-width="3.6"/>
    <circle cx="45" cy="58" r="8" fill="#FAF4E6" stroke="#181513" stroke-width="3"/>
    <circle cx="75" cy="58" r="8" fill="#FAF4E6" stroke="#181513" stroke-width="3"/>
    <circle cx="47" cy="59" r="3.8" fill="#E23728"/>
    <circle cx="73" cy="59" r="3.8" fill="#E23728"/>
    <path d="M 34,47 L 54,54" stroke="#181513" stroke-width="5" stroke-linecap="round"/>
    <path d="M 86,47 L 66,54" stroke="#181513" stroke-width="5" stroke-linecap="round"/>
    <rect x="46" y="69" width="28" height="9" rx="4" fill="#FAF4E6" stroke="#181513" stroke-width="3"/>
    <path d="M 55,69 L 55,78 M 65,69 L 65,78" stroke="#181513" stroke-width="2.4"/>
  </svg>`,

  // 鬼脸小灯笼 (spitter)
  spitter: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <circle cx="60" cy="14" r="6" fill="none" stroke="#181513" stroke-width="4"/>
    <path d="M 60,90 Q 52,102 48,112 L 60,108 L 68,113 Q 66,102 60,90 Z" fill="#E23728" stroke="#181513" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="28" y="24" width="64" height="62" rx="26" fill="#E84B2A" stroke="#181513" stroke-width="4.4"/>
    <ellipse cx="60" cy="55" rx="22" ry="24" fill="#FFB74D" opacity="0.72"/>
    <path d="M 44,26 Q 38,55 44,84 M 76,26 Q 82,55 76,84" fill="none" stroke="#181513" stroke-width="2.4" opacity="0.45"/>
    <rect x="42" y="18" width="36" height="10" rx="4" fill="#23201E" stroke="#181513" stroke-width="3.6"/>
    <rect x="45" y="82" width="30" height="9" rx="4" fill="#23201E" stroke="#181513" stroke-width="3.6"/>
    <path d="M 41,49 Q 48,41 54,49 Q 48,54 41,49 Z" fill="#FFFDF2" stroke="#181513" stroke-width="2.8"/>
    <path d="M 66,49 Q 72,41 79,49 Q 72,54 66,49 Z" fill="#FFFDF2" stroke="#181513" stroke-width="2.8"/>
    <path d="M 43,64 Q 60,76 77,64 Q 68,68 60,65 Q 52,68 43,64 Z" fill="#FFFDF2" stroke="#181513" stroke-width="2.8" stroke-linejoin="round"/>
  </svg>`,

  // 大眼墨灵豆 (mitosis)
  mitosis: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <circle cx="60" cy="58" r="42" fill="none" stroke="#EAB844" stroke-width="5" stroke-dasharray="18 8"/>
    <path d="M 60,18 Q 92,48 92,72 Q 92,102 60,102 Q 28,102 28,72 Q 28,48 60,18 Z" fill="#23201E" stroke="#181513" stroke-width="4.4" stroke-linejoin="round"/>
    <path d="M 28,66 Q 8,54 14,74 Q 20,82 30,78 Z" fill="#FAF4E6" stroke="#181513" stroke-width="3.6"/>
    <path d="M 92,66 Q 112,54 106,74 Q 100,82 90,78 Z" fill="#FAF4E6" stroke="#181513" stroke-width="3.6"/>
    <circle cx="60" cy="68" r="20" fill="#FAF4E6" stroke="#181513" stroke-width="4"/>
    <circle cx="60" cy="68" r="10.5" fill="#E23728" stroke="#181513" stroke-width="3"/>
    <circle cx="60" cy="68" r="4.5" fill="#181513"/>
    <circle cx="64" cy="63" r="3.2" fill="#FFFDF5"/>
  </svg>`,

  // 狼牙胖鬼将 (brute / elite)
  brute: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <path d="M 74,44 L 106,16 L 114,26 L 82,54 Z" fill="#4A4540" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="94" cy="24" r="3.5" fill="#EAB844" stroke="#181513" stroke-width="2"/>
    <circle cx="104" cy="30" r="3.5" fill="#EAB844" stroke="#181513" stroke-width="2"/>
    <path d="M 38,32 Q 26,12 38,10 Q 46,20 48,30 Z" fill="#E23728" stroke="#181513" stroke-width="4"/>
    <path d="M 82,32 Q 94,12 82,10 Q 74,20 72,30 Z" fill="#E23728" stroke="#181513" stroke-width="4"/>
    <rect x="20" y="30" width="80" height="74" rx="26" fill="#2A2725" stroke="#181513" stroke-width="4.5"/>
    <rect x="34" y="34" width="52" height="36" rx="16" fill="#FAF4E6" stroke="#181513" stroke-width="4"/>
    <circle cx="48" cy="51" r="6" fill="#E23728" stroke="#181513" stroke-width="2.5"/>
    <circle cx="72" cy="51" r="6" fill="#E23728" stroke="#181513" stroke-width="2.5"/>
    <path d="M 38,42 L 54,47 M 82,42 L 66,47" stroke="#181513" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M 46,62 Q 60,57 74,62" fill="none" stroke="#181513" stroke-width="3.5" stroke-linecap="round"/>
    <polygon points="48,61 53,61 50.5,67" fill="#FAF4E6" stroke="#181513" stroke-width="2"/>
    <polygon points="67,61 72,61 69.5,67" fill="#FAF4E6" stroke="#181513" stroke-width="2"/>
    <rect x="24" y="76" width="72" height="14" rx="6" fill="#EAB844" stroke="#181513" stroke-width="3.8"/>
    <circle cx="60" cy="83" r="6" fill="#E23728" stroke="#181513" stroke-width="3"/>
  </svg>`,

  // 千墨大魔王 (boss)
  boss: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <circle cx="60" cy="56" r="48" fill="none" stroke="#EAB844" stroke-width="6" stroke-dasharray="22 10"/>
    <path d="M 24,52 Q 8,96 20,108 L 100,108 Q 112,96 96,52 Z" fill="#1E1C1A" stroke="#E23728" stroke-width="4" stroke-linejoin="round"/>
    <path d="M 36,36 Q 10,20 18,6 Q 34,12 46,28 Z" fill="#E23728" stroke="#181513" stroke-width="4"/>
    <path d="M 84,36 Q 110,20 102,6 Q 86,12 74,28 Z" fill="#E23728" stroke="#181513" stroke-width="4"/>
    <polygon points="44,28 50,12 60,22 70,12 76,28" fill="#EAB844" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <rect x="26" y="28" width="68" height="72" rx="28" fill="#23201E" stroke="#181513" stroke-width="4.5"/>
    <circle cx="60" cy="44" r="6" fill="#EAB844" stroke="#181513" stroke-width="2.5"/>
    <circle cx="46" cy="57" r="7.5" fill="#E23728" stroke="#181513" stroke-width="2.8"/>
    <circle cx="74" cy="57" r="7.5" fill="#E23728" stroke="#181513" stroke-width="2.8"/>
    <circle cx="48" cy="55" r="2.8" fill="#FFFDF5"/>
    <circle cx="76" cy="55" r="2.8" fill="#FFFDF5"/>
    <circle cx="60" cy="82" r="11" fill="#EAB844" stroke="#181513" stroke-width="3.5"/>
    <circle cx="60" cy="82" r="4.5" fill="#E23728"/>
  </svg>`,
};

export const Q_WEAPON_SVGS = {
  // 断水刀：厚墨弧刃古刀 + 宣纸寒锋 + 鎏金云纹护手 + 朱红刀穗（+X 朝右）
  katana: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <path d="M -46,2 Q -56,12 -52,22 Q -46,18 -42,10" fill="#E23728" stroke="#181513" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="-46" y="-5" width="22" height="10" rx="4" fill="#2A2725" stroke="#181513" stroke-width="3.8"/>
    <path d="M -40,-4 L -36,4 M -33,-4 L -29,4" stroke="#EAB844" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="-46" cy="0" r="4.5" fill="#EAB844" stroke="#181513" stroke-width="2.8"/>
    <path d="M -20,-6 Q 12,-9 46,-14 L 54,-2 Q 26,12 -20,8 Z" fill="#1E1C1A" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <path d="M -16,5 Q 16,7 48,-2 Q 24,10 -16,7 Z" fill="#FAF4E6"/>
    <path d="M -14,-1 Q 12,-2 34,-6" fill="none" stroke="#E23728" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M -24,-13 Q -17,-14 -17,0 Q -17,14 -24,13 Q -27,0 -24,-13 Z" fill="#EAB844" stroke="#181513" stroke-width="3.4"/>
  </svg>`,

  // 赤炎弩：国风鎏金墨竹臂弩 + 朱砂重箭（+X 朝右）
  flintlock: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <path d="M 10,-32 Q 30,-16 26,0 Q 30,16 10,32" fill="none" stroke="#181513" stroke-width="9.5" stroke-linecap="round"/>
    <path d="M 10,-32 Q 30,-16 26,0 Q 30,16 10,32" fill="none" stroke="#EAB844" stroke-width="4" stroke-linecap="round"/>
    <path d="M 11,-30 L -16,0 L 11,30" fill="none" stroke="#181513" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M -44,6 Q -34,-5 -18,-5 L 28,-5 L 34,0 L 28,5 L -24,5 Q -32,12 -40,14 Z" fill="#2A2725" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <rect x="-12" y="-6" width="12" height="12" rx="2" fill="#E23728" stroke="#181513" stroke-width="3"/>
    <line x1="-14" y1="0" x2="46" y2="0" stroke="#181513" stroke-width="5.5" stroke-linecap="round"/>
    <polygon points="36,-7 55,0 36,7 41,0" fill="#E23728" stroke="#181513" stroke-width="3" stroke-linejoin="round"/>
    <path d="M -16,0 L -24,-6 M -16,0 L -24,6" stroke="#EAB844" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`,

  // 追魂符笔：悬空判官大墨毫 + 飘动朱砂灵符
  talisman: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <g transform="translate(-14, -4) rotate(-14)">
      <path d="M -14,-24 Q 0,-28 14,-22 Q 18,0 12,24 Q -2,28 -14,22 Q -10,0 -14,-24 Z" fill="#FAF4E6" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
      <path d="M -6,-14 L 6,-14 M 0,-16 L 0,14 M -7,-3 Q 0,-7 7,-3 M -6,7 Q 0,13 6,7" fill="none" stroke="#E23728" stroke-width="3.2" stroke-linecap="round"/>
    </g>
    <g transform="translate(10, 4) rotate(32)">
      <rect x="-32" y="-5" width="38" height="10" rx="4" fill="#2A2725" stroke="#181513" stroke-width="3.8"/>
      <rect x="4" y="-6.5" width="10" height="13" rx="2" fill="#EAB844" stroke="#181513" stroke-width="3.2"/>
      <path d="M 14,-6 Q 32,-9 44,0 Q 32,9 14,6 Z" fill="#FAF4E6" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
      <path d="M 28,-5 Q 37,-5 44,0 Q 37,5 28,5 Q 31,0 28,-5 Z" fill="#E23728"/>
      <circle cx="-33" cy="0" r="4" fill="#E23728" stroke="#181513" stroke-width="2.8"/>
    </g>
  </svg>`,

  // 金轮刃：乾坤太极刃轮
  chakram: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <path d="M 0,-34 Q 24,-34 32,-10 Q 20,-18 4,-20 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M 34,0 Q 34,24 10,32 Q 18,20 20,4 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M 0,34 Q -24,34 -32,10 Q -20,18 -4,20 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M -34,0 Q -34,-24 -10,-32 Q -18,-20 -20,-4 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.6" stroke-linejoin="round"/>
    <circle cx="0" cy="0" r="21" fill="none" stroke="#181513" stroke-width="11"/>
    <circle cx="0" cy="0" r="21" fill="none" stroke="#EAB844" stroke-width="5.5"/>
    <circle cx="0" cy="0" r="11" fill="#E23728" stroke="#181513" stroke-width="3.4"/>
    <circle cx="0" cy="0" r="4.5" fill="#FAF4E6" stroke="#181513" stroke-width="2.4"/>
  </svg>`,

  // 破军枪：武将红缨盘龙枪（+X 朝右）
  spear: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <rect x="-50" y="-4" width="66" height="8" rx="3" fill="#2A2725" stroke="#181513" stroke-width="3.6"/>
    <circle cx="-48" cy="0" r="5" fill="#EAB844" stroke="#181513" stroke-width="3"/>
    <path d="M 12,-3 Q 2,-18 -14,-14 Q -4,-5 8,-1 Z" fill="#E23728" stroke="#181513" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M 12,3 Q 0,20 -16,15 Q -4,6 8,1 Z" fill="#E23728" stroke="#181513" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="10" y="-7.5" width="9" height="15" rx="3" fill="#EAB844" stroke="#181513" stroke-width="3.2"/>
    <path d="M 19,-11 Q 36,-7 56,0 Q 36,7 19,11 L 24,0 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 24,0 L 50,0" stroke="#FAF4E6" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  // 朱砂禅杖：鎏金九环锡杖 + 悬浮赤红丹珠（+X 朝右）
  staff: `<svg viewBox="-60 -42 120 84" xmlns="http://www.w3.org/2000/svg">
    <rect x="-50" y="-4.5" width="62" height="9" rx="3.5" fill="#2A2725" stroke="#181513" stroke-width="3.6"/>
    <rect x="-24" y="-5.5" width="12" height="11" rx="2" fill="#E23728" stroke="#181513" stroke-width="3"/>
    <rect x="6" y="-7" width="9" height="14" rx="2.5" fill="#EAB844" stroke="#181513" stroke-width="3"/>
    <path d="M 15,-14 Q 36,-24 46,0 Q 36,24 15,14" fill="none" stroke="#181513" stroke-width="10" stroke-linecap="round"/>
    <path d="M 15,-14 Q 36,-24 46,0 Q 36,24 15,14" fill="none" stroke="#EAB844" stroke-width="4.8" stroke-linecap="round"/>
    <circle cx="34" cy="-19" r="5" fill="none" stroke="#181513" stroke-width="4.5"/>
    <circle cx="34" cy="-19" r="5" fill="none" stroke="#EAB844" stroke-width="2.2"/>
    <circle cx="34" cy="19" r="5" fill="none" stroke="#181513" stroke-width="4.5"/>
    <circle cx="34" cy="19" r="5" fill="none" stroke="#EAB844" stroke-width="2.2"/>
    <circle cx="29" cy="0" r="10" fill="#E23728" stroke="#181513" stroke-width="3.6"/>
    <circle cx="32" cy="-3" r="3.4" fill="#FFD54F"/>
  </svg>`,
};

export const Q_PROJ_SVGS = {
  // 朱砂破甲重箭 (赤炎弩 / 默认箭矢, +X 朝右)
  slug: `<svg viewBox="-85 -38 155 76" xmlns="http://www.w3.org/2000/svg">
    <path d="M -80,0 Q -48,-9 -16,-3 L -16,3 Q -48,9 -80,0 Z" fill="#EAB844" opacity="0.62"/>
    <path d="M -66,0 Q -42,-4 -14,-1.5 L -14,1.5 Q -42,4 -66,0 Z" fill="#E23728" opacity="0.78"/>
    <path d="M -32,0 L -48,-13 L -34,-12 L -22,0 L -34,12 L -48,13 Z" fill="#EAB844" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <rect x="-32" y="-4" width="56" height="8" rx="3" fill="#23201E" stroke="#181513" stroke-width="3.8"/>
    <rect x="14" y="-6" width="8" height="12" rx="2" fill="#EAB844" stroke="#181513" stroke-width="3"/>
    <polygon points="18,-13 58,0 18,13 26,0" fill="#E23728" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <path d="M 27,0 L 48,0" stroke="#FFFDF5" stroke-width="2.8" stroke-linecap="round"/>
  </svg>`,

  // 破军枪双生墨针 (+X 朝右)
  needle: `<svg viewBox="-85 -34 155 68" xmlns="http://www.w3.org/2000/svg">
    <path d="M -78,0 Q -40,-7 10,-5 L 58,0 L 10,5 Q -40,7 -78,0 Z" fill="#181513"/>
    <path d="M -32,0 Q 8,-4 52,0 Q 8,4 -32,0 Z" fill="#E23728"/>
    <path d="M 4,0 L 46,0" stroke="#FFFDF5" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  // 燃金追魂灵符 (+X 朝右)
  talisman: `<svg viewBox="-85 -38 140 76" xmlns="http://www.w3.org/2000/svg">
    <path d="M -80,5 Q -52,-10 -22,0 Q -48,13 -80,5 Z" fill="#EAB844" opacity="0.65"/>
    <path d="M -64,2 Q -40,-5 -16,0" fill="none" stroke="#FFFDF5" stroke-width="2.6" stroke-linecap="round" opacity="0.78"/>
    <g transform="rotate(5)">
      <path d="M -26,-16 Q 4,-20 34,-14 Q 38,0 32,16 Q 2,20 -28,14 Q -22,0 -26,-16 Z" fill="#FAF4E6" stroke="#181513" stroke-width="4.2" stroke-linejoin="round"/>
      <path d="M -14,-7 L -14,7 M -18,0 L 20,0 M -2,-9 Q 6,0 -2,9 M 12,-8 L 12,8" fill="none" stroke="#E23728" stroke-width="3.8" stroke-linecap="round"/>
      <circle cx="28" cy="0" r="4.2" fill="#EAB844" stroke="#181513" stroke-width="2.4"/>
    </g>
  </svg>`,

  // 乾坤太极飞轮 (方形自转)
  chakram: `<svg viewBox="-46 -46 92 92" xmlns="http://www.w3.org/2000/svg">
    <circle cx="0" cy="0" r="39" fill="none" stroke="#EAB844" stroke-width="4" stroke-dasharray="28 18" opacity="0.72"/>
    <path d="M 0,-34 Q 22,-34 31,-9 Q 20,-16 4,-19 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 34,0 Q 34,22 9,31 Q 16,20 19,4 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M 0,34 Q -22,34 -31,9 Q -20,16 -4,19 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <path d="M -34,0 Q -34,-22 -9,-31 Q -16,-20 -19,-4 Z" fill="#1E1C1A" stroke="#181513" stroke-width="3.8" stroke-linejoin="round"/>
    <circle cx="0" cy="0" r="20" fill="none" stroke="#181513" stroke-width="10"/>
    <circle cx="0" cy="0" r="20" fill="none" stroke="#EAB844" stroke-width="5"/>
    <circle cx="0" cy="0" r="10.5" fill="#E23728" stroke="#181513" stroke-width="3.4"/>
    <circle cx="0" cy="0" r="4.2" fill="#FAF4E6"/>
  </svg>`,

  // 炽焰丹火墨球 (朱砂禅杖爆弹, +X 朝右)
  orb: `<svg viewBox="-76 -38 124 76" xmlns="http://www.w3.org/2000/svg">
    <path d="M -68,-4 Q -36,-26 8,-22 Q 28,-18 32,0 Q 28,18 8,22 Q -36,26 -68,4 Q -42,8 -30,0 Q -42,-8 -68,-4 Z" fill="#1E1C1A" stroke="#181513" stroke-width="4" stroke-linejoin="round"/>
    <path d="M -40,0 Q -18,-17 10,-15 Q 25,-12 26,0 Q 25,12 10,15 Q -18,17 -40,0 Z" fill="#E23728"/>
    <circle cx="8" cy="0" r="11.5" fill="#F2C14E" stroke="#181513" stroke-width="3.2"/>
    <circle cx="11" cy="-3" r="4.2" fill="#FFFDF5"/>
    <circle cx="-58" cy="-14" r="4.2" fill="#E23728" stroke="#181513" stroke-width="2.4"/>
    <circle cx="-48" cy="17" r="3.6" fill="#181513"/>
  </svg>`,

  // 狂草破空月牙剑气 (+X 朝右 — 宽大炸毛笔锋 + 飞墨残滴)
  crescent: `<svg viewBox="-52 -56 108 112" xmlns="http://www.w3.org/2000/svg">
    <path d="M -38,-48 Q 42,-36 48,0 Q 42,36 -38,48 Q 4,24 10,0 Q 4,-24 -38,-48 Z" fill="#141210"/>
    <path d="M -46,-34 Q -14,-24 4,-16 L -12,-14 Q -30,-22 -46,-34 Z" fill="#141210" opacity="0.88"/>
    <path d="M -46,34 Q -14,24 4,16 L -12,14 Q -30,22 -46,34 Z" fill="#141210" opacity="0.88"/>
    <path d="M -16,-39 Q 38,-25 42,0 Q 38,25 -16,39 Q 18,17 20,0 Q 18,-17 -16,-39 Z" fill="#E23728"/>
    <path d="M -4,-30 Q 34,-16 37,0 Q 34,16 -4,30 Q 22,12 24,0 Q 22,-12 -4,-30 Z" fill="#F2C864"/>
    <path d="M 8,-22 Q 32,-10 34,0 Q 32,10 8,22" fill="none" stroke="#FFFDF5" stroke-width="4.2" stroke-linecap="round"/>
    <ellipse cx="-32" cy="-16" rx="7" ry="2.2" transform="rotate(-14 -32 -16)" fill="#141210"/>
    <ellipse cx="-26" cy="22" rx="6" ry="2" transform="rotate(18 -26 22)" fill="#E23728"/>
    <ellipse cx="-42" cy="4" rx="5.5" ry="1.8" fill="#141210"/>
  </svg>`,

  // 分裂墨玉滴 (+X 朝右)
  droplet_ink: `<svg viewBox="-34 -24 68 48" xmlns="http://www.w3.org/2000/svg">
    <path d="M -26,0 Q -10,-14 8,-12 Q 22,-10 22,0 Q 22,10 8,12 Q -10,14 -26,0 Z" fill="#1E1C1A" stroke="#181513" stroke-width="4"/>
    <circle cx="9" cy="-3.5" r="3.8" fill="#FAF4E6"/>
  </svg>`,

  // 紫冥索敌魂珠 (+X 朝右)
  droplet_purple: `<svg viewBox="-34 -24 68 48" xmlns="http://www.w3.org/2000/svg">
    <path d="M -26,0 Q -10,-14 8,-12 Q 22,-10 22,0 Q 22,10 8,12 Q -10,14 -26,0 Z" fill="#7E42A8" stroke="#181513" stroke-width="4"/>
    <circle cx="9" cy="-3.5" r="3.8" fill="#F5D9FF"/>
  </svg>`,

  // 敌方妖火鬼瞳弹 (+X 朝右)
  enemy_bullet: `<svg viewBox="-56 -28 96 56" xmlns="http://www.w3.org/2000/svg">
    <path d="M -52,0 Q -26,-16 4,-16 L 4,16 Q -26,16 -52,0 Z" fill="#181513" opacity="0.88"/>
    <path d="M -36,0 Q -16,-10 4,-10 L 4,10 Q -16,10 -36,0 Z" fill="#E23728"/>
    <circle cx="12" cy="0" r="20" fill="#181513"/>
    <circle cx="12" cy="0" r="15.5" fill="#FF3222"/>
    <circle cx="12" cy="0" r="9.5" fill="#FFFDF5" stroke="#181513" stroke-width="2.4"/>
    <circle cx="14" cy="0" r="4.6" fill="#E23728"/>
  </svg>`,

  // 鎏金方孔魂印 (掉落货币)
  pickup_gold: `<svg viewBox="-36 -36 72 72" xmlns="http://www.w3.org/2000/svg">
    <circle cx="0" cy="0" r="26" fill="#EAB844" stroke="#181513" stroke-width="4.6"/>
    <circle cx="0" cy="0" r="19" fill="none" stroke="#9E6E19" stroke-width="2.6"/>
    <rect x="-8.5" y="-8.5" width="17" height="17" rx="1.5" fill="#181513"/>
    <rect x="-4.5" y="-4.5" width="9" height="9" fill="#FAF4E6"/>
    <path d="M -18,-18 L -14,-10 M -22,-14 L -10,-14" stroke="#FFFDF5" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,

  // 朱砂回春丹葫芦 (回血掉落)
  pickup_heal: `<svg viewBox="-32 -36 64 72" xmlns="http://www.w3.org/2000/svg">
    <circle cx="0" cy="11" r="17" fill="#E23728" stroke="#181513" stroke-width="4.2"/>
    <circle cx="0" cy="-9" r="11" fill="#E23728" stroke="#181513" stroke-width="4.2"/>
    <path d="M -9,-1 L 9,-1" stroke="#EAB844" stroke-width="4.4" stroke-linecap="round"/>
    <rect x="-5" y="-24" width="10" height="6.5" rx="2" fill="#EAB844" stroke="#181513" stroke-width="3"/>
    <path d="M -5.5,11 L 5.5,11 M 0,5.5 L 0,16.5" stroke="#FFFDF5" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`,

  // 鎏金护法太极珠 (异变：护身金珠)
  orbital_bead: `<svg viewBox="-32 -32 64 64" xmlns="http://www.w3.org/2000/svg">
    <circle cx="0" cy="0" r="23" fill="#EAB844" stroke="#181513" stroke-width="4.4"/>
    <path d="M 0,-15 A 15,15 0 0,1 0,15 A 7.5,7.5 0 0,1 0,0 A 7.5,7.5 0 0,0 0,-15 Z" fill="#E23728" stroke="#181513" stroke-width="2.6"/>
    <circle cx="0" cy="-7.5" r="3" fill="#FAF4E6"/>
    <circle cx="0" cy="7.5" r="3" fill="#181513"/>
  </svg>`,
};

/**
 * Generates our approved high-contrast dry-brush Enso calligraphy ring
 * (款 1 · 浓墨飞溅 干笔破圆) once into a crisp transparent offscreen canvas.
 */
export function createCalligraphyEnsoCanvas(size = 520, R = 186) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const makeNoise2D = (seed) => {
    const rand = mulberry32(seed);
    const perm = new Uint8Array(512);
    const vals = new Float32Array(256);
    for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rand(); }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

    const n2 = (x, y) => {
      const xi = Math.floor(x) & 255;
      const yi = Math.floor(y) & 255;
      const xf = x - Math.floor(x);
      const yf = y - Math.floor(y);
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      const aa = vals[perm[perm[xi] + yi]];
      const ba = vals[perm[perm[xi + 1] + yi]];
      const ab = vals[perm[perm[xi] + yi + 1]];
      const bb = vals[perm[perm[xi + 1] + yi + 1]];
      return (aa * (1 - u) + ba * u) * (1 - v) + (ab * (1 - u) + bb * u) * v;
    };
    return (x, y) =>
      n2(x, y) * 0.5 +
      n2(x * 2.1, y * 2.1) * 0.28 +
      n2(x * 4.7, y * 4.7) * 0.14 +
      n2(x * 9.5, y * 9.5) * 0.08;
  };

  const cx = size * 0.5;
  const cy = size * 0.5;
  const seed = 1337;
  const nFine = makeNoise2D(seed);
  const nMed = makeNoise2D(seed + 111);
  const nCoarse = makeNoise2D(seed + 333);
  const rand = mulberry32(seed + 555);

  const BRISTLE_BINS = 256;
  const bristleGroove = new Float32Array(BRISTLE_BINS);
  for (let i = 0; i < BRISTLE_BINS; i++) {
    const f = i / BRISTLE_BINS;
    const b1 = Math.sin(f * Math.PI * 19 + 0.4) * 0.45;
    const b2 = Math.cos(f * Math.PI * 43 + 1.9) * 0.35;
    const b3 = Math.sin(f * Math.PI * 87 + 3.1) * 0.25;
    const b4 = (rand() - 0.5) * 0.25;
    bristleGroove[i] = 0.5 + (b1 + b2 + b3 + b4) * 0.52;
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const r = Math.hypot(dx, dy);
      if (r < R * 0.55 || r > R * 1.45) continue;

      const ang = Math.atan2(dy, dx);
      const u = (((-ang - 0.55) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
      const targetR = R * (
        1.0 +
        0.025 * Math.sin(ang * 2 + 0.8) +
        0.018 * Math.cos(ang * 3 - 0.5) +
        (nCoarse(px * 0.012, py * 0.012) - 0.5) * 0.05
      );
      const distFromCore = r - targetR;

      let halfW = R * (0.088 + 0.032 * Math.sin(u * Math.PI * 1.35));
      if (u < 0.06) halfW *= Math.pow(u / 0.06, 0.55);
      if (u > 0.72) halfW *= (1 - (u - 0.72) / 0.32) * 1.2;
      if (u > 0.96) halfW = 0;

      if (halfW > 1) {
        const edgeWarp = (nMed(px * 0.055, py * 0.055) - 0.5) * (halfW * 0.65);
        const normD = (distFromCore + edgeWarp) / halfW;
        const absD = Math.abs(normD);
        if (absD < 1.38) {
          const bIdx = Math.max(0, Math.min(BRISTLE_BINS - 1, Math.floor(((normD + 1.35) / 2.7 + Math.sin(ang * 3) * 0.04) * BRISTLE_BINS)));
          const bristleVal = bristleGroove[bIdx];
          const paper = nFine(px * 0.14, py * 0.14);
          const dryness = Math.pow(absD, 1.85) * 0.85 + Math.max(0, (u - 0.55) / 0.42) * 0.72;
          const density = (1.18 - dryness) - (1 - bristleVal) * (0.48 + u * 0.55) - (1 - paper) * 0.36;

          if (density > 0.02) {
            const a = Math.max(0, Math.min(1, (density - 0.02) * 3.8));
            const crispA = a * a * (3 - 2 * a);
            const idx = (py * size + px) * 4;
            data[idx] = 17;
            data[idx + 1] = 15;
            data[idx + 2] = 13;
            data[idx + 3] = Math.round(crispA * 245);
          }
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle 360-degree calligraphy guide hairline at exact radius R so the pickup boundary stays readable even across the Enso dry-brush gap!
  ctx.save();
  ctx.strokeStyle = 'rgba(22, 18, 15, 0.36)';
  ctx.lineWidth = Math.max(2, size * 0.0055);
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Crisp jet-black flung ink splatters along dry-brush scatter zone
  for (let s = 0; s < 46; s++) {
    const a = s < 32 ? (-0.7 + (rand() - 0.5) * 1.45) : rand() * Math.PI * 2;
    const spread = s < 32 ? (rand() * 0.28 - 0.06) : ((rand() - 0.45) * 0.22);
    const sr = R * (1 + spread);
    const sx = cx + Math.cos(a) * sr;
    const sy = cy + Math.sin(a) * sr;
    const big = rand() < 0.14;
    const rx = big ? (3.5 + rand() * 5.2) : (0.9 + Math.pow(rand(), 1.8) * 3.1);
    const ry = rx * (0.55 + rand() * 0.45);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + Math.PI * 0.5 + (rand() - 0.5) * 0.7);
    ctx.fillStyle = `rgba(17, 15, 13, ${(0.72 + rand() * 0.28).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return cv;
}

const pxUrl = (name) => new URL(`../assets/pixel/${name}.webp?v=10`, import.meta.url).href;

export const PIXEL_SPRITE_URLS = {
  hero_wanderer: pxUrl('hero_wanderer'),
  hero_mystic: pxUrl('hero_mystic'),
  hero_zealot: pxUrl('hero_zealot'),
  hero_wanderer_anim: pxUrl('hero_wanderer_anim'),
  hero_mystic_anim: pxUrl('hero_mystic_anim'),
  hero_zealot_anim: pxUrl('hero_zealot_anim'),
  hero_wanderer_idle: pxUrl('hero_wanderer_idle'),
  hero_mystic_idle: pxUrl('hero_mystic_idle'),
  hero_zealot_idle: pxUrl('hero_zealot_idle'),
  imp: pxUrl('imp'),
  mini: pxUrl('imp'),
  dasher: pxUrl('dasher'),
  spitter: pxUrl('spitter'),
  mitosis: pxUrl('mitosis'),
  brute: pxUrl('brute'),
  elite: pxUrl('brute'),
  elite_raise: pxUrl('elite_raise'),
  elite_slam: pxUrl('elite_slam'),
  boss: pxUrl('boss'),
  boss_crouch: pxUrl('boss_crouch'),
  boss_draw: pxUrl('boss_draw'),
  shrine_avatar: pxUrl('shrine_avatar'),
  imp_anim: pxUrl('imp_anim'),
  mini_anim: pxUrl('imp_anim'),
  dasher_anim: pxUrl('dasher_anim'),
  spitter_anim: pxUrl('spitter_anim'),
  mitosis_anim: pxUrl('mitosis_anim'),
  brute_anim: pxUrl('brute_anim'),
  elite_anim: pxUrl('brute_anim'),
  boss_anim: pxUrl('boss_anim'),
  wp_katana: pxUrl('wp_katana'),
  wp_flintlock: pxUrl('wp_flintlock'),
  wp_talisman: pxUrl('wp_talisman'),
  wp_chakram: pxUrl('wp_chakram'),
  wp_spear: pxUrl('wp_spear'),
  wp_staff: pxUrl('wp_staff'),
  wp_kanabo: pxUrl('wp_kanabo'),
  pk_gold: pxUrl('pk_gold'),
  pk_heal: pxUrl('pk_heal'),
};

// The bull (dasher) and red ogre (brute / elite) marching strips and still frames face left in the source art.
const ENEMY_SPRITE_NATIVE_FACING = { dasher: -1, brute: -1, elite: -1 };

export function shouldFlipEnemySpriteX(kind, faceDir) {
  return faceDir !== (ENEMY_SPRITE_NATIVE_FACING[kind] ?? 1);
}

/**
 * Loads crisp 16-bit Q-chibi pixel WebP sprites (heroes, enemies, weapons & pickups)
 * plus SVG projectile sprites, and pre-bakes tinted hero/enemy hit-flash canvases.
 */
export function loadQSpritePack(onEntryLoaded) {
  const sprites = {};
  const flashSprites = {};

  const pixelNeedFlash = new Set([
    'hero_wanderer', 'hero_mystic', 'hero_zealot',
    'hero_wanderer_anim', 'hero_mystic_anim', 'hero_zealot_anim',
    'hero_wanderer_idle', 'hero_mystic_idle', 'hero_zealot_idle',
    'imp', 'mini', 'dasher', 'spitter', 'mitosis', 'brute', 'elite', 'boss', 'shrine_avatar',
    'imp_anim', 'mini_anim', 'dasher_anim', 'spitter_anim', 'mitosis_anim', 'brute_anim', 'elite_anim', 'boss_anim',
  ]);
  const byPixelUrl = new Map();
  for (const [key, url] of Object.entries(PIXEL_SPRITE_URLS)) {
    if (byPixelUrl.has(url)) {
      byPixelUrl.get(url).keys.push(key);
    } else {
      byPixelUrl.set(url, { keys: [key], needFlash: pixelNeedFlash.has(key) });
    }
  }
  for (const [url, info] of byPixelUrl.entries()) {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 128;
      const h = img.naturalHeight || 128;
      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = w;
      baseCanvas.height = h;
      const bctx = baseCanvas.getContext('2d');
      bctx.imageSmoothingEnabled = false;
      bctx.drawImage(img, 0, 0, w, h);

      let flashCanvas = null;
      if (info.needFlash) {
        flashCanvas = document.createElement('canvas');
        flashCanvas.width = w;
        flashCanvas.height = h;
        const fctx = flashCanvas.getContext('2d');
        fctx.imageSmoothingEnabled = false;
        fctx.drawImage(img, 0, 0, w, h);
        fctx.globalCompositeOperation = 'source-in';
        fctx.fillStyle = info.keys[0].startsWith('hero_') ? '#D65B45' : '#E6D4B4';
        fctx.fillRect(0, 0, w, h);
      }

      for (const k of info.keys) {
        sprites[k] = baseCanvas;
        if (flashCanvas) flashSprites[k] = flashCanvas;
        if (onEntryLoaded) onEntryLoaded(k, baseCanvas, flashCanvas);
      }
    };
    img.src = url;
  }

  const svgManifest = [
    ['pr_slug', Q_PROJ_SVGS.slug, 180, 88],
    ['pr_needle', Q_PROJ_SVGS.needle, 180, 78],
    ['pr_talisman', Q_PROJ_SVGS.talisman, 164, 88],
    ['pr_chakram', Q_PROJ_SVGS.chakram, 128, 128],
    ['pr_orb', Q_PROJ_SVGS.orb, 160, 98],
    ['pr_crescent', Q_PROJ_SVGS.crescent, 116, 116],
    ['pr_droplet_ink', Q_PROJ_SVGS.droplet_ink, 96, 68],
    ['pr_droplet_purple', Q_PROJ_SVGS.droplet_purple, 96, 68],
    ['pr_enemy_bullet', Q_PROJ_SVGS.enemy_bullet, 140, 82],
    ['orb_bead', Q_PROJ_SVGS.orbital_bead, 96, 96],
  ];
  for (const [key, rawSvg, w, h] of svgManifest) {
    const sizedSvg = rawSvg.replace('<svg ', `<svg width="${w}" height="${h}" `);
    const img = new Image();
    img.onload = () => {
      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = w;
      baseCanvas.height = h;
      const bctx = baseCanvas.getContext('2d');
      bctx.drawImage(img, 0, 0, w, h);
      sprites[key] = baseCanvas;
      if (onEntryLoaded) onEntryLoaded(key, baseCanvas, null);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sizedSvg);
  }

  return { sprites, flashSprites };
}
