// ==================== 墨刹 · 演武台全功能测试面板 (ONLY LOADED UNDER ?test=1 / test.html) ====================
// Zero overhead in normal production builds. Provides instant access to all bosses, hidden shrine boss,
// character active skills, precision dodge slow-mo, 1-4 tier weapons, mutations, shrine stages & 7 BGM tracks.

import { CHARACTERS, WEAPONS, WEAPON_LIST, MUTATION_LIST } from './data.js';
import { ARENA_W, ARENA_H, SHRINE_AWAKENING_COUNT } from './game.js';
import { SHRINE_PHASES } from './shrine.js';
import { TRACKS } from './score.js';
import { sound } from './audio.js';

const SANDBOX_CSS = `
.sb-toggle {
  position: fixed;
  right: max(14px, env(safe-area-inset-right));
  top: max(102px, calc(env(safe-area-inset-top) + 94px));
  z-index: 95;
  padding: 6px 12px;
  background: linear-gradient(135deg, #211B16, #14110E);
  color: #F4CA5E;
  border: 2px solid #C9963B;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  font-family: var(--font-serif, serif);
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 1px;
  cursor: pointer;
  touch-action: manipulation;
}
.sb-toggle:hover { background: #2D241C; }
.sb-toggle.is-open { border-color: #E23728; color: #FAF4E6; background: #8F1E16; }

.sb-panel {
  position: fixed;
  right: max(14px, env(safe-area-inset-right));
  top: max(138px, calc(env(safe-area-inset-top) + 130px));
  width: min(332px, calc(100vw - 24px));
  max-height: calc(100dvh - 156px);
  z-index: 94;
  background: rgba(24, 20, 17, 0.94);
  color: #F4ECDC;
  border: 2px solid #C9963B;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.62);
  display: flex;
  flex-direction: column;
  font-size: 12px;
  backdrop-filter: blur(6px);
}
.sb-panel.hidden { display: none; }

.sb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(201, 150, 59, 0.35);
  background: rgba(201, 150, 59, 0.12);
}
.sb-title {
  font-family: var(--font-serif, serif);
  font-size: 14px;
  font-weight: 900;
  color: #F4CA5E;
}
.sb-head-links { display: flex; gap: 8px; align-items: center; }
.sb-head-links a {
  color: #E5B85B;
  font-size: 11px;
  text-decoration: underline;
}

.sb-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-bottom: 1px solid rgba(201, 150, 59, 0.3);
}
.sb-tab {
  padding: 7px 4px;
  background: transparent;
  color: #C7BAA6;
  border: none;
  border-bottom: 2px solid transparent;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.sb-tab.active {
  color: #F4CA5E;
  border-bottom-color: #E23728;
  background: rgba(226, 55, 40, 0.16);
}

.sb-body {
  padding: 10px;
  overflow-y: auto;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sb-sec-title {
  font-size: 11px;
  font-weight: 800;
  color: #E5B85B;
  letter-spacing: 0.6px;
  margin-bottom: 5px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.sb-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
}
.sb-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.sb-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.sb-btn {
  padding: 6px 7px;
  background: #2C241E;
  color: #FAF4E6;
  border: 1px solid rgba(234, 184, 68, 0.32);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  text-align: center;
  transition: background 0.1s ease, border-color 0.1s ease;
}
.sb-btn:hover { background: #3D3229; border-color: #EAB844; }
.sb-btn:active { transform: scale(0.97); }
.sb-btn.accent { background: #9E1F14; border-color: #E23728; color: #FFF8EB; }
.sb-btn.accent:hover { background: #BE281B; }
.sb-btn.on { background: #1F5C4E; border-color: #52E5C6; color: #E8FFF9; }
.sb-btn.gold { background: #664914; border-color: #F4CA5E; color: #FFF5D2; }

.sb-status {
  padding: 6px 8px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 11px;
  color: #D7CBB8;
  line-height: 1.45;
}

@media (max-height: 520px) and (orientation: landscape) {
  .sb-toggle { top: 48px; padding: 4px 9px; font-size: 11px; }
  .sb-panel { top: 78px; max-height: calc(100dvh - 88px); width: 300px; }
}
`;

export function initSandbox({ engine, ui, getActiveRenderer, rendererHd2d }) {
  // Inject scoped stylesheet only when ?test=1 is active
  const styleEl = document.createElement('style');
  styleEl.textContent = SANDBOX_CSS;
  document.head.appendChild(styleEl);

  // Update title banner so user clearly knows they are in Test Sandbox mode
  document.title = '墨刹 · 演武台测试版 | INK SANCTUM SANDBOX';
  const banner = document.getElementById('demo-mode-banner');
  if (banner) {
    banner.innerHTML = `
      <span class="demo-pill">演武台 · 全功能测试版</span>
      <span>支持一键直达全部 Boss/隐藏神龛试炼、切换三角色、精准闪避、1~4 阶神兵与七首原声（按 Tab 或右上「试剑台」展开）</span>
      <a href="./" class="demo-switch-link">切换正式版</a>
    `;
    banner.classList.remove('hidden');
  }

  // Helper: guarantee a live run is started before executing in-combat test actions
  const ensurePlaying = () => {
    if (!engine.player || engine.state === 'title') {
      engine.startNewRun(engine.selectedCharId || 'wanderer');
    } else if (engine.state !== 'playing') {
      engine.state = 'playing';
      engine.cb.onPhaseChange?.('playing');
    }
  };

  const syncUi = () => {
    engine.recalcStats?.();
    engine.cb.onHudDirty?.(true);
    renderTabBody();
  };

  // Floating toggle button
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.id = 'btn-sandbox-toggle';
  toggleBtn.className = 'sb-toggle';
  toggleBtn.textContent = '试剑台 ▾';
  toggleBtn.title = '展开/收起演武台测试面板 (Tab)';

  // Panel container
  const panel = document.createElement('aside');
  panel.id = 'sandbox-panel';
  panel.className = 'sb-panel hidden';
  panel.innerHTML = `
    <div class="sb-head">
      <span class="sb-title">演武台 · 测试控制台</span>
      <div class="sb-head-links">
        <a href="./demo.html">演示版</a>
        <a href="./">正式版</a>
      </div>
    </div>
    <div class="sb-tabs" id="sb-tabs">
      <button type="button" class="sb-tab active" data-tab="boss">首领/怪</button>
      <button type="button" class="sb-tab" data-tab="skill">角色/演出</button>
      <button type="button" class="sb-tab" data-tab="build">神兵/异变</button>
      <button type="button" class="sb-tab" data-tab="world">场景/曲目</button>
    </div>
    <div class="sb-body" id="sb-body"></div>
  `;

  document.getElementById('game-shell')?.appendChild(toggleBtn);
  document.getElementById('game-shell')?.appendChild(panel);

  let isOpen = false;
  let activeTab = 'boss';

  const setOpen = (next) => {
    isOpen = next;
    panel.classList.toggle('hidden', !isOpen);
    toggleBtn.classList.toggle('is-open', isOpen);
    toggleBtn.textContent = isOpen ? '收起试剑台 ▴' : '试剑台 ▾';
    if (isOpen) renderTabBody();
  };

  toggleBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpen(!isOpen);
  });

  // Prevent canvas clicks / hotkeys leaking through panel
  panel.addEventListener('mousedown', (ev) => ev.stopPropagation());
  panel.addEventListener('touchstart', (ev) => ev.stopPropagation(), { passive: true });
  panel.addEventListener('touchmove', (ev) => ev.stopPropagation(), { passive: true });

  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'Tab') {
      ev.preventDefault();
      setOpen(!isOpen);
    }
  });

  panel.querySelector('#sb-tabs').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.sb-tab');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    panel.querySelectorAll('.sb-tab').forEach((b) => b.classList.toggle('active', b === btn));
    renderTabBody();
  });

  // Action dispatcher
  const runAction = (action, arg) => {
    sound.stamp();
    if (action === 'toggle-god') {
      engine.godMode = !engine.godMode;
      engine.cb.onBanner?.(engine.godMode ? '测试：无敌锁血已开启' : '测试：无敌锁血已关闭');
    } else if (action === 'toggle-nocd') {
      engine.noCooldown = !engine.noCooldown;
      if (engine.noCooldown && engine.player) {
        engine.player.dashCd = 0;
      }
      engine.cb.onBanner?.(engine.noCooldown ? '测试：闪避零冷却' : '测试：恢复正常冷却');
    } else if (action === 'toggle-freeze') {
      engine.freezeSpawns = !engine.freezeSpawns;
      engine.cb.onBanner?.(engine.freezeSpawns ? '测试：已暂停自动刷怪（靶场模式）' : '测试：恢复自动刷怪');
    } else if (action === 'clear-field') {
      ensurePlaying();
      engine.enemies = [];
      engine.spawnMarkers = [];
      engine.enemyBullets = [];
      engine.hazards = [];
      engine.bossRef = null;
      engine.cb.onBanner?.('测试：已清空全场敌人与弹幕');
    } else if (action === 'jump-wave') {
      ensurePlaying();
      const w = Number(arg);
      engine.endless = false;
      engine.shrineTrial = 'inactive';
      engine.dodgePracticeTime = 0;
      engine.startWave(w);
      engine.cb.onBanner?.(`测试：已跳转至第 ${w} 波`);
    } else if (action === 'jump-hidden-boss') {
      ensurePlaying();
      engine.endless = false;
      engine.altarSacrifices = SHRINE_AWAKENING_COUNT;
      engine.dodgePracticeTime = 0;
      engine.startWave(10);
      engine.cb.onBanner?.('测试：第 10 波 · 五誓觉醒隐藏神龛终极试炼！');
    } else if (action === 'spawn-mob') {
      ensurePlaying();
      const p = engine.player;
      const sx = Math.max(120, Math.min(ARENA_W - 120, p.x + 210));
      const sy = Math.max(150, Math.min(ARENA_H - 120, p.y - 20));
      if (arg === 'shrine_boss') {
        engine.wave = 10;
        engine.endless = false;
        engine.altarSacrifices = SHRINE_AWAKENING_COUNT;
        engine.shrineTrial = 'active';
        engine.spawnEnemy('boss', ARENA_W * 0.5, 225);
        engine.cb.onBanner?.('测试：已召唤隐藏神龛守护神像 Boss！');
      } else {
        engine.spawnEnemy(arg, sx, sy);
      }
    } else if (action === 'switch-char') {
      ensurePlaying();
      const def = CHARACTERS.find((c) => c.id === arg);
      if (def) {
        engine.selectedCharId = def.id;
        engine.charDef = def;
        engine.cb.onBanner?.(`测试：已切换角色「${def.name}」`);
      }
    } else if (action === 'trigger-precision') {
      ensurePlaying();
      const p = engine.player;
      engine.precisionDash = { x: p.x, y: p.y, remaining: 0.35 };
      engine.tryPrecisionDodge(p.x - 10, p.y, p.x + 10, p.y, 40, false, false);
    } else if (action === 'spawn-practice-bull') {
      ensurePlaying();
      engine.enemies = [];
      engine.spawnMarkers = [];
      engine.enemyBullets = [];
      engine.dodgePracticeTime = 12;
      engine.spawnEnemy('dasher', Math.min(ARENA_W - 120, engine.player.x + 210), engine.player.y, true);
      engine.cb.onBanner?.('测试：冲锋练功牛妖已就位（按 Space 贴脸精准闪避！）');
    } else if (action === 'spawn-curse') {
      ensurePlaying();
      const p = engine.player;
      engine.hazards.push({ x: p.x, y: p.y, r: 64, timer: 1.25, maxTimer: 1.25, dmg: 16 });
    } else if (action === 'trigger-desperate') {
      ensurePlaying();
      engine.desperateCount = 0;
      engine.triggerDesperateRevival();
    } else if (action === 'open-shop') {
      ensurePlaying();
      engine.rerollCount = 0;
      engine.rollShop(true);
      engine.rollBloodAltar();
      engine.state = 'shop';
      engine.cb.onPhaseChange?.('shop');
    } else if (action === 'open-levelup') {
      ensurePlaying();
      engine.pendingLevelUps = Math.max(1, engine.pendingLevelUps || 0);
      engine.state = 'levelup';
      engine.cb.onPhaseChange?.('levelup');
    } else if (action === 'preview-ending') {
      ensurePlaying();
      engine.wave = 10;
      engine.shrineEnding = arg; // 'mortal' | 'keeper' | 'unbound'
      engine.state = 'victory';
      sound.fanfare();
      engine.cb.onPhaseChange?.('victory');
    } else if (action === 'add-gold') {
      ensurePlaying();
      engine.gold += 1000;
      engine.cb.onBanner?.('测试：+1000 魂印');
    } else if (action === 'full-heal') {
      ensurePlaying();
      engine.player.hp = engine.player.maxHp;
      engine.player.shield = Math.max(engine.player.shield, 40);
    } else if (action === 'loadout-all6') {
      ensurePlaying();
      const tier = Number(arg) || 4;
      engine.weapons = [];
      ['katana', 'flintlock', 'talisman', 'spear', 'staff', 'chakram'].forEach((id) => engine.addWeapon(id, tier));
      engine.cb.onBanner?.(`测试：已装备 6 把 ${tier} 阶神兵！`);
    } else if (action === 'loadout-showcase') {
      ensurePlaying();
      engine.weapons = [];
      engine.addWeapon('katana', 1);
      engine.addWeapon('flintlock', 2);
      engine.addWeapon('talisman', 2);
      engine.addWeapon('spear', 3);
      engine.addWeapon('staff', 4);
      engine.addWeapon('chakram', 4);
      engine.cb.onBanner?.('测试：已装配 1~4 阶全兵器升阶展示！');
    } else if (action === 'add-weapon') {
      ensurePlaying();
      if (engine.weapons.length >= 6) engine.weapons.shift();
      engine.addWeapon(arg, 4);
    } else if (action === 'set-all-tier') {
      ensurePlaying();
      const t = Number(arg);
      engine.weapons.forEach((w) => { w.tier = t; });
      engine.cb.onBanner?.(`测试：全部佩器已设为 ${t} 阶`);
    } else if (action === 'toggle-mut') {
      ensurePlaying();
      if (engine.mutations.has(arg)) engine.mutations.delete(arg);
      else engine.mutations.add(arg);
    } else if (action === 'mut-all') {
      ensurePlaying();
      if (arg === 'on') MUTATION_LIST.forEach((m) => engine.mutations.add(m.id));
      else engine.mutations.clear();
    } else if (action === 'set-shrine') {
      ensurePlaying();
      const st = Number(arg);
      engine.altarSacrifices = st;
      engine.cb.onBanner?.(`神龛觉醒阶段 ${st}/5：${SHRINE_PHASES[st] || ''}`);
    } else if (action === 'set-mood') {
      if (rendererHd2d) {
        rendererHd2d.manualMood = arg;
        rendererHd2d.setMood(arg);
        if (engine.state === 'playing') rendererHd2d.onMoodChanged?.(arg);
        const btnMood = document.getElementById('btn-time-mood');
        if (btnMood) btnMood.textContent = arg === 'dusk' ? '昏' : arg === 'night' ? '夜' : '昼';
      }
    } else if (action === 'test-low-hp') {
      ensurePlaying();
      engine.godMode = false;
      engine.player.hp = Math.max(1, Math.round(engine.player.maxHp * 0.18));
      engine.player.shield = 0;
      engine.heartbeatTimer = 0.82;
      sound.heartbeat(1.0);
      engine.cb.onBanner?.('测试：已设为 18% 残血（立刻触发双拍心跳 + 水墨血晕）');
    } else if (action === 'test-bell-wave') {
      ensurePlaying();
      engine.bellChallengeArmed = true;
      engine.startWave(Math.max(2, engine.wave));
    } else if (action === 'cast-boss-skill') {
      ensurePlaying();
      const p = engine.player;
      const sx = Math.max(140, Math.min(ARENA_W - 140, p.x + 240));
      const sy = Math.max(170, Math.min(ARENA_H - 140, p.y - 20));
      if (arg === 'elite_slam' || arg === 'elite_whirl') {
        let el = engine.enemies.find((x) => x.kind === 'elite');
        if (!el) {
          engine.spawnEnemy('elite', sx, sy);
          el = engine.enemies.at(-1);
        }
        if (arg === 'elite_slam') {
          engine.triggerEliteSlam(el);
          engine.cb.onBanner?.('演武：赤甲大鬼将 · 震地（可闪避穿波反斩）');
        } else {
          engine.triggerEliteWhirlwind(el);
          engine.cb.onBanner?.('演武：赤甲大鬼将 · 旋风（带吸力，可精准闪避）');
        }
      } else if (arg === 'boss_cross' || arg === 'boss_swords' || arg === 'boss_dash') {
        let b = engine.enemies.find((x) => x.kind === 'boss' && !x.shrineBoss);
        if (!b) {
          engine.wave = Math.max(engine.wave, 10);
          engine.spawnEnemy('boss', sx, sy);
          b = engine.enemies.at(-1);
        }
        if (arg === 'boss_cross') {
          engine.triggerBossCrossSlash(b);
          engine.cb.onBanner?.('演武：无面墨尊 · 连闪');
        } else if (arg === 'boss_swords') {
          engine.triggerBossSwordRing(b);
          engine.cb.onBanner?.('演武：无面墨尊 · 剑阵');
        } else {
          engine.triggerBossChainDash(b);
          engine.cb.onBanner?.('演武：无面墨尊 · 二连瞬冲');
        }
      } else if (arg === 'shrine_solar' || arg === 'shrine_waves') {
        let sb = engine.enemies.find((x) => x.shrineBoss);
        if (!sb) {
          engine.wave = 10;
          engine.endless = false;
          engine.altarSacrifices = SHRINE_AWAKENING_COUNT;
          engine.shrineTrial = 'active';
          engine.spawnEnemy('boss', ARENA_W * 0.5, 240);
          sb = engine.enemies.at(-1);
        }
        if (arg === 'shrine_solar') {
          engine.triggerShrineSolarBeams(sb);
          engine.cb.onBanner?.('演武：古佛·无相 · 转轮');
        } else {
          engine.triggerShrineBuddhaWaves(sb);
          engine.cb.onBanner?.('演武：古佛·无相 · 佛震');
        }
      }
    } else if (action === 'set-art-style') {
      if (rendererHd2d) {
        rendererHd2d.setRenderStyle(arg);
        const btnArt = document.getElementById('btn-art-style');
        if (btnArt) btnArt.textContent = arg === 'cel' ? '3渲2' : '写实';
        engine.cb.onBanner?.(arg === 'cel' ? '画风已切换：3渲2 动画风（赛璐璐+墨线）' : '画风已切换：原版写实 PBR');
      }
    } else if (action === 'set-kurosawa') {
      if (rendererHd2d) {
        rendererHd2d.setKurosawaOverride(arg);
        const labels = { auto: '自动（Boss战触发）', on: '常开（黑泽明朱红）', off: '关闭' };
        engine.cb.onBanner?.(`电影滤镜已切换：${labels[arg] || arg}`);
      }
    } else if (action === 'preview-boss-stamp') {
      ensurePlaying();
      if (rendererHd2d) {
        rendererHd2d.setKurosawaOverride('on');
        rendererHd2d.triggerBossEntrance('无面墨尊', false);
        sound.taiko(true);
      }
    } else if (action === 'preview-boss-exec') {
      ensurePlaying();
      engine.bulletTime = 0.58;
      engine.addCameraImpact(13.5, 1.09, 0.085, true);
      sound.bossExecute();
      engine.cb.onBossExecuted?.({ name: '无面墨尊', isShrineBoss: false, kanji: '斩' });
    } else if (action === 'set-build-style') {
      ensurePlaying();
      const bs = engine.player.baseStats;
      bs.bleedChance = arg === 'bleed' ? 0.35 : 0;
      bs.burnChance = arg === 'burn' ? 0.35 : 0;
      bs.bindChance = arg === 'bind' ? 0.35 : 0;
      bs.critChance = arg === 'crit' ? 0.45 : 0.12;
      engine.recalcStats();
      const map = { bleed: '血刃流（猩红）', burn: '业火流（琥珀）', bind: '符缚流（幽青）', crit: '会心流（鎏金）' };
      engine.cb.onBanner?.(`测试：已切换刀光流派染色 → ${map[arg] || '默认'}`);
    } else if (action === 'play-bgm') {
      sound.setBgmMode(arg);
    } else if (action === 'quick-start') {
      engine.startNewRun(engine.selectedCharId || 'wanderer');
      engine.godMode = true;
      engine.gold = 999;
      engine.cb.onBanner?.('演武台快速入局：已默认开启无敌锁血 + 999 魂印');
    }
    syncUi();
  };

  function renderTabBody() {
    const body = panel.querySelector('#sb-body');
    if (!body) return;
    const p = engine.player;
    const waveText = engine.state === 'playing' ? `第 ${engine.wave} 波 · 怪 ${engine.enemies.length}` : `状态：${engine.state}`;
    const shrineText = `神龛 ${engine.altarSacrifices}/${SHRINE_AWAKENING_COUNT} (${SHRINE_PHASES[Math.min(5, engine.altarSacrifices)] || ''})`;
    const charText = engine.charDef ? engine.charDef.name : '未入局';

    let html = `
      <div class="sb-status">
        <div>${waveText} ｜ ${charText} ｜ ${shrineText}</div>
        <div>HP ${p ? `${Math.ceil(p.hp)}/${p.maxHp}` : '-'} ｜ 印 ${engine.gold} ｜ 异变 ${engine.mutations.size}</div>
      </div>
    `;

    if (activeTab === 'boss') {
      html += `
        <div>
          <div class="sb-sec-title"><span>核心开关（防暴毙 / 纯靶场）</span></div>
          <div class="sb-grid-3">
            <button class="sb-btn ${engine.godMode ? 'on' : ''}" data-act="toggle-god">无敌锁血</button>
            <button class="sb-btn ${engine.noCooldown ? 'on' : ''}" data-act="toggle-nocd">零冷却</button>
            <button class="sb-btn ${engine.freezeSpawns ? 'on' : ''}" data-act="toggle-freeze">暂停刷怪</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>直达关键波次与首领战</span></div>
          <div class="sb-grid">
            <button class="sb-btn" data-act="jump-wave" data-arg="1">第 1 波（开局）</button>
            <button class="sb-btn" data-act="jump-wave" data-arg="5">第 5 波 · 墨尊分身</button>
            <button class="sb-btn" data-act="jump-wave" data-arg="8">第 8 波 · 中期双压</button>
            <button class="sb-btn gold" data-act="jump-wave" data-arg="10">第 10 波 · 无面墨尊</button>
          </div>
          <div style="margin-top:5px;">
            <button class="sb-btn accent" style="width:100%;" data-act="jump-hidden-boss">★ 第 10 波 · 隐藏神龛终极 Boss（五誓觉醒）</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title">
            <span>单怪召唤（前方定点刷新）</span>
            <button class="sb-btn" style="padding:2px 7px;font-size:10.5px;" data-act="clear-field">一键清场</button>
          </div>
          <div class="sb-grid">
            <button class="sb-btn" data-act="spawn-mob" data-arg="imp">噬墨妖猫</button>
            <button class="sb-btn" data-act="spawn-mob" data-arg="spitter">鬼面赤灯笼</button>
            <button class="sb-btn" data-act="spawn-mob" data-arg="dasher">冲阵牛妖</button>
            <button class="sb-btn" data-act="spawn-mob" data-arg="mitosis">墨眼史莱姆</button>
            <button class="sb-btn" data-act="spawn-mob" data-arg="brute">赤鬼力士</button>
            <button class="sb-btn" data-act="spawn-mob" data-arg="elite">赤甲大鬼将</button>
            <button class="sb-btn gold" data-act="spawn-mob" data-arg="boss">无面墨尊</button>
            <button class="sb-btn accent" data-act="spawn-mob" data-arg="shrine_boss">隐藏神像 Boss</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>首领 / 精英专属新技能直试</span></div>
          <div class="sb-grid">
            <button class="sb-btn accent" data-act="cast-boss-skill" data-arg="elite_slam">大鬼将 · 震地</button>
            <button class="sb-btn accent" data-act="cast-boss-skill" data-arg="elite_whirl">大鬼将 · 旋风</button>
            <button class="sb-btn gold" data-act="cast-boss-skill" data-arg="boss_cross">墨尊 · 连闪</button>
            <button class="sb-btn gold" data-act="cast-boss-skill" data-arg="boss_swords">墨尊 · 剑阵</button>
            <button class="sb-btn gold" data-act="cast-boss-skill" data-arg="boss_dash">墨尊 · 二连瞬冲</button>
            <button class="sb-btn gold" data-act="cast-boss-skill" data-arg="shrine_solar">古佛 · 转轮</button>
            <button class="sb-btn accent" style="grid-column:1/-1;" data-act="cast-boss-skill" data-arg="shrine_waves">古佛 · 佛震（三连金环）</button>
          </div>
        </div>
      `;
    } else if (activeTab === 'skill') {
      const curId = engine.charDef?.id || engine.selectedCharId;
      html += `
        <div>
          <div class="sb-sec-title"><span>局内实时切换三角色</span></div>
          <div class="sb-grid-3">
            ${CHARACTERS.map((c) => `
              <button class="sb-btn ${curId === c.id ? 'on' : ''}" data-act="switch-char" data-arg="${c.id}">
                ${c.name}
              </button>
            `).join('')}
          </div>
          <div style="margin-top:5px;">
            <button class="sb-btn ${engine.noCooldown ? 'on' : ''}" style="width:100%;" data-act="toggle-nocd">闪避零冷却</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>水墨慢动作 & 特色演出测试</span></div>
          <div class="sb-grid">
            <button class="sb-btn accent" data-act="trigger-precision">触发精准闪避·居合反斩</button>
            <button class="sb-btn gold" data-act="preview-boss-exec">预览 Boss 斩杀定格+朱印音效</button>
            <button class="sb-btn gold" data-act="test-bell-wave">直达东楼鸣钟·赏金鬼将战</button>
            <button class="sb-btn accent" data-act="test-low-hp">设为 22% 残血（心跳+血晕）</button>
            <button class="sb-btn" data-act="spawn-practice-bull">召唤练功冲锋牛妖</button>
            <button class="sb-btn" data-act="spawn-curse">脚下生成 3D 咒阵</button>
            <button class="sb-btn" data-act="trigger-desperate">触发「绝境逢生」弹窗</button>
            <button class="sb-btn" data-act="open-shop">打开墨肆 & 誓约神龛</button>
            <button class="sb-btn" data-act="open-levelup">弹出境界突破选卡</button>
          </div>
          <div class="sb-sec-title" style="margin-top:6px;"><span>流派刀光染色一键试看</span></div>
          <div class="sb-grid-4">
            <button class="sb-btn" data-act="set-build-style" data-arg="bleed">血·猩红</button>
            <button class="sb-btn" data-act="set-build-style" data-arg="burn">火·琥珀</button>
            <button class="sb-btn" data-act="set-build-style" data-arg="bind">缚·幽青</button>
            <button class="sb-btn" data-act="set-build-style" data-arg="crit">暴·鎏金</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>三结局结算界面直览</span></div>
          <div class="sb-grid-3">
            <button class="sb-btn" data-act="preview-ending" data-arg="mortal">凡尘结局</button>
            <button class="sb-btn" data-act="preview-ending" data-arg="keeper">守誓结局</button>
            <button class="sb-btn gold" data-act="preview-ending" data-arg="unbound">破妄真结局</button>
          </div>
        </div>
      `;
    } else if (activeTab === 'build') {
      html += `
        <div>
          <div class="sb-sec-title"><span>六器一键满配 & 升阶光效切换</span></div>
          <div class="sb-grid">
            <button class="sb-btn gold" data-act="loadout-showcase">1~4 阶全兵器展示</button>
            <button class="sb-btn accent" data-act="loadout-all6" data-arg="4">全 6 器 4 阶朱炎神兵</button>
            <button class="sb-btn" data-act="add-gold">+1000 魂印</button>
            <button class="sb-btn" data-act="full-heal">回满生命 + 40 护盾</button>
          </div>
          <div class="sb-grid-4" style="margin-top:5px;">
            <button class="sb-btn" data-act="set-all-tier" data-arg="1">全 1 阶</button>
            <button class="sb-btn" data-act="set-all-tier" data-arg="2">全 2 阶</button>
            <button class="sb-btn" data-act="set-all-tier" data-arg="3">全 3 阶</button>
            <button class="sb-btn gold" data-act="set-all-tier" data-arg="4">全 4 阶</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>添加单把 4 阶武器</span></div>
          <div class="sb-grid-3">
            ${WEAPON_LIST.map((w) => `<button class="sb-btn" data-act="add-weapon" data-arg="${w.id}">+${w.name}</button>`).join('')}
          </div>
        </div>
        <div>
          <div class="sb-sec-title">
            <span>八大弹幕异变开关</span>
            <span>
              <button class="sb-btn" style="padding:2px 6px;font-size:10px;" data-act="mut-all" data-arg="on">全开</button>
              <button class="sb-btn" style="padding:2px 6px;font-size:10px;" data-act="mut-all" data-arg="off">全关</button>
            </span>
          </div>
          <div class="sb-grid">
            ${MUTATION_LIST.map((m) => `
              <button class="sb-btn ${engine.mutations.has(m.id) ? 'on' : ''}" data-act="toggle-mut" data-arg="${m.id}">
                ${engine.mutations.has(m.id) ? '✓ ' : ''}${m.name}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      html += `
        <div>
          <div class="sb-sec-title"><span>无相神龛觉醒阶段 (0 ~ 5 阶实时演化)</span></div>
          <div class="sb-grid-3">
            ${SHRINE_PHASES.map((label, idx) => `
              <button class="sb-btn ${engine.altarSacrifices === idx ? 'on' : ''}" data-act="set-shrine" data-arg="${idx}">
                ${idx} · ${label}
              </button>
            `).join('')}
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>3D 建筑与植物画风（实时对比）</span></div>
          <div class="sb-grid">
            <button class="sb-btn ${(rendererHd2d?.renderStyle || 'cel') === 'cel' ? 'on' : ''}" data-act="set-art-style" data-arg="cel">3渲2 动画风</button>
            <button class="sb-btn ${rendererHd2d?.renderStyle === 'pbr' ? 'on' : ''}" data-act="set-art-style" data-arg="pbr">原版写实 PBR</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>古刹时辰光影</span></div>
          <div class="sb-grid-3">
            <button class="sb-btn" data-act="set-mood" data-arg="noon">昼 · 苍岚</button>
            <button class="sb-btn" data-act="set-mood" data-arg="dusk">昏 · 血枫</button>
            <button class="sb-btn" data-act="set-mood" data-arg="night">夜 · 骤雨</button>
          </div>
        </div>
        <div>
          <div class="sb-sec-title"><span>Boss 战 · 黑泽明朱红电影模式</span></div>
          <div class="sb-grid-3">
            <button class="sb-btn ${(rendererHd2d?.kurosawaOverride || 'auto') === 'auto' ? 'on' : ''}" data-act="set-kurosawa" data-arg="auto">自动(Boss)</button>
            <button class="sb-btn ${rendererHd2d?.kurosawaOverride === 'on' ? 'on' : ''}" data-act="set-kurosawa" data-arg="on">常开预览</button>
            <button class="sb-btn ${rendererHd2d?.kurosawaOverride === 'off' ? 'on' : ''}" data-act="set-kurosawa" data-arg="off">关闭</button>
          </div>
          <button class="sb-btn accent" style="width:100%;margin-top:5px;" data-act="preview-boss-stamp">重播 Boss 朱红印章出场演出</button>
        </div>
        <div>
          <div class="sb-sec-title"><span>七首原创原声即时切歌</span></div>
          <div class="sb-grid">
            ${Object.entries(TRACKS).map(([k, t]) => `
              <button class="sb-btn" data-act="play-bgm" data-arg="${k}">♪ ${t.scene} · ${t.name}</button>
            `).join('')}
          </div>
        </div>
        <div>
          <button class="sb-btn accent" style="width:100%;" data-act="quick-start">一键开战（默认无敌锁血 + 999 魂印）</button>
        </div>
      `;
    }

    body.innerHTML = html;
  }

  panel.querySelector('#sb-body').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    runAction(btn.dataset.act, btn.dataset.arg);
  });

  // Auto-open panel when user enters combat in test mode if they haven't dismissed it
  let autoOpenedOnce = false;
  const origPhase = engine.cb.onPhaseChange;
  engine.cb.onPhaseChange = (phase) => {
    origPhase?.(phase);
    if (phase === 'playing' && !autoOpenedOnce) {
      autoOpenedOnce = true;
      setOpen(true);
    } else if (isOpen) {
      renderTabBody();
    }
  };

  renderTabBody();
}
