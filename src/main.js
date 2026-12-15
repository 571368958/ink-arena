// ==================== MAIN ENTRY & GAME LOOP (HD-2D DEFAULT + 2D TOGGLE) ====================

import { GameEngine } from './game.js';
import { InkRenderer } from './renderer.js';
import { HD2DRenderer } from './renderer_hd2d.js';
import { UIController } from './ui.js';
import { sound } from './audio.js';

const canvas3d = document.getElementById('game-canvas-3d');
const canvas2d = document.getElementById('game-canvas');
const fxCanvas = document.getElementById('fx-overlay');
const gameShell = document.getElementById('game-shell');

const renderer2d = new InkRenderer(canvas2d);
let rendererHd2d = null;
let viewMode = 'hd2d';

try {
  rendererHd2d = new HD2DRenderer(canvas3d, fxCanvas);
} catch (err) {
  console.warn('[InkArena] HD-2D WebGL init failed, falling back to 2D:', err);
  viewMode = '2d';
}

function getActiveRenderer() {
  return viewMode === 'hd2d' && rendererHd2d ? rendererHd2d : renderer2d;
}

function syncViewModeDOM() {
  const isHd = viewMode === 'hd2d' && Boolean(rendererHd2d);
  canvas3d.classList.toggle('hidden', !isHd);
  fxCanvas.classList.toggle('hidden', !isHd);
  canvas2d.classList.toggle('hidden', isHd);

  const btnView = document.getElementById('btn-view-mode');
  const btnMood = document.getElementById('btn-time-mood');
  if (btnView) btnView.textContent = isHd ? 'HD-2D' : '2D';
  if (btnMood) {
    btnMood.classList.toggle('hidden', !isHd);
    if (isHd && rendererHd2d) {
      const m = rendererHd2d.activeMood;
      btnMood.textContent = m === 'dusk' ? '昏' : m === 'night' ? '夜' : '昼';
    }
  }
}
syncViewModeDOM();

let ui = null;

let bossExecHideTimer = null;
function showBossExecuteStamp({ name = '无面墨尊', isShrineBoss = false, kanji = '斩' } = {}) {
  const el = document.getElementById('boss-execute-stamp');
  if (!el) return;
  const kEl = el.querySelector('.boss-exec-kanji');
  const sEl = el.querySelector('.boss-exec-sub');
  if (kEl) kEl.textContent = kanji;
  if (sEl) sEl.textContent = isShrineBoss ? `${name} · 破妄伏诛` : `${name} · 伏诛`;
  el.classList.remove('hidden', 'exec-play');
  void el.offsetWidth;
  el.classList.add('exec-play');
  clearTimeout(bossExecHideTimer);
  bossExecHideTimer = setTimeout(() => {
    el.classList.remove('exec-play');
    el.classList.add('hidden');
  }, 1700);
}

// Feature 4: Hollow Knight-style Poetic 4-Char Chapter Title + Resonant Temple Bronze Bell
const MOOD_CHAPTERS = {
  noon:  ['秋岚初起', '古刹风定 · 昼'],
  dusk:  ['残阳照刹', '红枫染阶 · 昏'],
  night: ['骤雨夜鸣', '孤灯映刃 · 夜'],
};
let poeticChapterTimer = null;
let lastChapterRunWave = -1;
function showPoeticChapter(mood = 'noon') {
  const el = document.getElementById('poetic-chapter');
  if (!el) return;
  const [title, sub] = MOOD_CHAPTERS[mood] || MOOD_CHAPTERS.noon;
  const tEl = el.querySelector('.poetic-chapter-title');
  const sEl = el.querySelector('.poetic-chapter-sub');
  if (tEl) tEl.textContent = title;
  if (sEl) sEl.textContent = sub;
  sound.templeBell();
  el.classList.remove('hidden', 'chapter-play');
  void el.offsetWidth;
  el.classList.add('chapter-play');
  clearTimeout(poeticChapterTimer);
  poeticChapterTimer = setTimeout(() => {
    el.classList.remove('chapter-play');
    el.classList.add('hidden');
  }, 3450);
}

if (rendererHd2d) {
  rendererHd2d.onMoodChanged = (mood) => {
    if (engine.state === 'playing') showPoeticChapter(mood);
  };
}

const engine = new GameEngine({
  onDecal: (d) => {
    renderer2d.paintDecal(d);
    rendererHd2d?.paintDecal(d);
  },
  onClearDecals: () => {
    renderer2d.clearDecals();
    rendererHd2d?.clearDecals();
  },
  onHudDirty: (force) => ui?.updateHud(force),
  onPhaseChange: (phase) => {
    ui?.showPhase(phase);
    if (phase === 'title' || phase === 'gameover' || phase === 'victory') {
      lastChapterRunWave = -1;
    } else if (phase === 'playing' && engine.wave === 1 && lastChapterRunWave !== 1) {
      lastChapterRunWave = 1;
      showPoeticChapter(rendererHd2d?.activeMood || 'noon');
    }
  },
  onPlayerHit: () => ui?.flashMingSeal(),
  onBanner: (text) => ui?.showBanner(text),
  onBossExecuted: (info) => showBossExecuteStamp(info),
});

ui = new UIController(engine);
ui.showPhase('title');

// Show curated Demo banner when opened via /demo.html or ?demo=1 / ?preview=weapons
if (window.location?.search?.includes('demo=1') || window.location?.search?.includes('preview=weapons')) {
  document.getElementById('demo-mode-banner')?.classList.remove('hidden');
  document.title = '墨刹 · 满配神兵演示版 | INK SANCTUM DEMO';
}

// Dynamically mount full Test Sandbox Panel ONLY when opened via /test.html or ?test=1 (zero production overhead!)
if (window.location?.search?.includes('test=1')) {
  import('./sandbox.js').then(({ initSandbox }) => {
    initSandbox({ engine, ui, getActiveRenderer, rendererHd2d });
  }).catch((err) => console.error('[Sandbox] init failed:', err));
}

// HUD View-Mode & Courtyard Time-of-Day Controls
document.getElementById('btn-view-mode')?.addEventListener('click', () => {
  if (!rendererHd2d) return;
  viewMode = viewMode === 'hd2d' ? '2d' : 'hd2d';
  sound.stamp();
  syncViewModeDOM();
  getActiveRenderer().resize();
});

document.getElementById('btn-time-mood')?.addEventListener('click', () => {
  if (!rendererHd2d) return;
  const next = rendererHd2d.cycleMood();
  if (engine.state === 'playing') showPoeticChapter(next);
  else sound.stamp();
  const btnMood = document.getElementById('btn-time-mood');
  if (btnMood) btnMood.textContent = next === 'dusk' ? '昏' : next === 'night' ? '夜' : '昼';
});

// ==================== FULLSCREEN & LANDSCAPE ORIENTATION LOCK ====================
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnTitleFullscreen = document.getElementById('btn-title-fullscreen');

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function syncFullscreenButtons() {
  const active = isFullscreenActive();
  if (btnFullscreen) btnFullscreen.textContent = active ? '退全屏' : '全屏';
  if (btnTitleFullscreen) btnTitleFullscreen.textContent = active ? '退出全屏' : '全屏横屏';
}

async function toggleFullscreenLandscape() {
  sound.stamp();
  const target = document.getElementById('game-shell') || document.documentElement;
  if (isFullscreenActive()) {
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    } catch (_) {}
    try {
      screen.orientation?.unlock?.();
    } catch (_) {}
    syncFullscreenButtons();
    setTimeout(() => {
      renderer2d.resize();
      rendererHd2d?.resize();
    }, 120);
    return;
  }

  let entered = false;
  try {
    if (target.requestFullscreen) {
      await target.requestFullscreen({ navigationUI: 'hide' });
      entered = true;
    } else if (target.webkitRequestFullscreen) {
      await target.webkitRequestFullscreen();
      entered = true;
    }
  } catch (_) {}

  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (_) {}

  if (!entered) {
    // Graceful hint for iOS Safari where Fullscreen API is unavailable on iPhone
    ui?.showBanner('请横握手机即可自动全视野横屏游玩');
  }
  syncFullscreenButtons();
  setTimeout(() => {
    renderer2d.resize();
    rendererHd2d?.resize();
  }, 150);
}

btnFullscreen?.addEventListener('click', toggleFullscreenLandscape);
btnTitleFullscreen?.addEventListener('click', toggleFullscreenLandscape);
document.addEventListener('fullscreenchange', () => {
  syncFullscreenButtons();
  renderer2d.resize();
  rendererHd2d?.resize();
});
document.addEventListener('webkitfullscreenchange', () => {
  syncFullscreenButtons();
  renderer2d.resize();
  rendererHd2d?.resize();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    renderer2d.resize();
    rendererHd2d?.resize();
  }, 180);
});

// Expose for quick inspection/debugging
window.__INK_GAME__ = engine;

// ==================== INPUT BINDINGS ====================
window.addEventListener('resize', () => {
  renderer2d.resize();
  rendererHd2d?.resize();
});

window.addEventListener('keydown', (ev) => {
  if (engine.state === 'playing' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
    ev.preventDefault();
  }
  engine.keys.add(ev.code);

  if (ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
    engine.triggerDash();
  }

  if (ev.code === 'Escape') {
    if (engine.state === 'playing' || engine.state === 'paused') {
      ui.togglePause();
    }
  }
});

window.addEventListener('keyup', (ev) => {
  engine.keys.delete(ev.code);
});

window.addEventListener('blur', () => {
  engine.keys.clear();
  engine.mouse.down = false;
});

function bindPointerCanvas(el) {
  el.addEventListener('mousemove', (ev) => {
    engine.mouse.screenX = ev.clientX;
    engine.mouse.screenY = ev.clientY;
  });
  el.addEventListener('mousedown', (ev) => {
    if (ev.button === 0) {
      engine.mouse.down = true;
      engine.mouse.screenX = ev.clientX;
      engine.mouse.screenY = ev.clientY;
    }
  });
}
bindPointerCanvas(canvas3d);
bindPointerCanvas(canvas2d);

window.addEventListener('mouseup', () => {
  engine.mouse.down = false;
});

// ==================== MOBILE TOUCH CONTROLS (VIRTUAL JOYSTICK + DASH SEAL) ====================
const touchControls = document.getElementById('touch-controls');
const joyZone = document.getElementById('touch-joy-zone');
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');
const btnTouchDash = document.getElementById('btn-touch-dash');

let touchUiEnabled = false;
function enableTouchUI() {
  if (touchUiEnabled) return;
  touchUiEnabled = true;
  touchControls?.classList.remove('hidden');
  document.body.classList.add('is-touch');
}

// Auto-enable on touch-capable or narrow mobile devices
if (
  (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
  navigator.maxTouchPoints > 0 ||
  window.innerWidth <= 860
) {
  enableTouchUI();
}
window.addEventListener('touchstart', enableTouchUI, { passive: true, once: true });

// Global gameplay touchmove guard: suppresses browser vertical swipe / pull-to-refresh gestures across both halves of screen
const gameShellEl = document.getElementById('game-shell');
if (gameShellEl) {
  gameShellEl.addEventListener('touchmove', (ev) => {
    if (engine.state === 'playing' && !ev.target?.closest?.('.scroll-panel')) {
      ev.preventDefault();
    }
  }, { passive: false });
}

if (joyZone && joyBase && joyKnob) {
  let activeTouchId = null;
  let originX = 0;
  let originY = 0;
  const maxDist = 52;
  const deadZone = 0.11;
  const followRatio = 1.18;

  const setBasePos = (cx, cy) => {
    const rect = joyZone.getBoundingClientRect();
    const pad = 58;
    const lx = Math.max(pad, Math.min(rect.width - pad, cx - rect.left));
    const ly = Math.max(pad, Math.min(rect.height - pad, cy - rect.top));
    originX = rect.left + lx;
    originY = rect.top + ly;
    joyBase.style.left = `${lx}px`;
    joyBase.style.top = `${ly}px`;
  };

  const resetJoy = () => {
    activeTouchId = null;
    engine.touchMove.active = false;
    engine.touchMove.x = 0;
    engine.touchMove.y = 0;
    joyBase.classList.remove('active', 'moving');
    joyBase.style.left = '';
    joyBase.style.top = '';
    joyKnob.style.transform = 'translate(-50%, -50%)';
  };

  const updateJoyFromPoint = (cx, cy) => {
    let dx = cx - originX;
    let dy = cy - originY;
    let dist = Math.hypot(dx, dy);

    // Smooth elastic follow-anchor: if thumb pulls past outer ring, anchor slides along so rapid reversal is instant!
    if (dist > maxDist * followRatio) {
      const pull = dist - maxDist * followRatio;
      const nx = dx / dist;
      const ny = dy / dist;
      setBasePos(originX + nx * pull, originY + ny * pull);
      dx = cx - originX;
      dy = cy - originY;
      dist = Math.hypot(dx, dy);
    }

    const clamped = Math.min(maxDist, dist);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    const kx = nx * clamped;
    const ky = ny * clamped;
    joyKnob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;

    const rawMag = clamped / maxDist;
    if (rawMag <= deadZone) {
      engine.touchMove.active = true;
      engine.touchMove.x = 0;
      engine.touchMove.y = 0;
      joyBase.classList.remove('moving');
    } else {
      const effMag = (rawMag - deadZone) / (1 - deadZone);
      engine.touchMove.active = true;
      engine.touchMove.x = nx * effMag;
      engine.touchMove.y = ny * effMag;
      const deg = (Math.atan2(ny, nx) * 180) / Math.PI;
      joyBase.style.setProperty('--joy-angle', `${deg.toFixed(1)}deg`);
      joyBase.classList.add('moving');
    }
  };

  joyZone.addEventListener('touchstart', (ev) => {
    if (engine.state !== 'playing') return;
    ev.preventDefault();
    if (activeTouchId !== null) return;
    const t = ev.changedTouches[0];
    activeTouchId = t.identifier;
    setBasePos(t.clientX, t.clientY);
    joyBase.classList.add('active');
    updateJoyFromPoint(t.clientX, t.clientY);
  }, { passive: false });

  joyZone.addEventListener('touchmove', (ev) => {
    if (activeTouchId === null) return;
    ev.preventDefault();
    for (const t of ev.changedTouches) {
      if (t.identifier === activeTouchId) {
        updateJoyFromPoint(t.clientX, t.clientY);
        break;
      }
    }
  }, { passive: false });

  const endHandler = (ev) => {
    if (activeTouchId === null) return;
    for (const t of ev.changedTouches) {
      if (t.identifier === activeTouchId) {
        resetJoy();
        break;
      }
    }
  };
  joyZone.addEventListener('touchend', endHandler, { passive: true });
  joyZone.addEventListener('touchcancel', endHandler, { passive: true });
  window.addEventListener('blur', resetJoy);
}

if (btnTouchDash) {
  const fireTouchDash = () => {
    const prevCd = engine.player?.dashCd || 0;
    engine.triggerDash();
    if (prevCd <= 0 && (engine.player?.dashCd || 0) > 0) {
      navigator.vibrate?.(16);
    }
  };
  btnTouchDash.addEventListener('touchstart', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    btnTouchDash.classList.add('pressed');
    fireTouchDash();
  }, { passive: false });
  btnTouchDash.addEventListener('touchend', () => btnTouchDash.classList.remove('pressed'), { passive: true });
  btnTouchDash.addEventListener('touchcancel', () => btnTouchDash.classList.remove('pressed'), { passive: true });
  btnTouchDash.addEventListener('click', (ev) => {
    ev.stopPropagation();
    fireTouchDash();
  });
}

// ==================== ANIMATION LOOP ====================
let lastTs = performance.now();
let precisionVignette = 0;
let firstFrame = true;

function frame(ts) {
  requestAnimationFrame(frame);

  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  try {
    const active = getActiveRenderer();
    const wPos = active.screenToWorld(engine, engine.mouse.screenX, engine.mouse.screenY);
    engine.mouse.x = wPos.x;
    engine.mouse.y = wPos.y;

    engine.update(dt);

    // Hold the cue while time is slow, then fade over the final quarter second.
    const precisionStrength = engine.state === 'playing' ? Math.min(1, engine.precisionSlowTime / 0.25) : 0;
    if (precisionStrength !== precisionVignette) {
      precisionVignette = precisionStrength;
      gameShell.style.setProperty('--precision-vignette', precisionStrength);
    }
    active.render(engine, precisionStrength);
    if (firstFrame) {
      firstFrame = false;
      ui.finishLoading();
    }

    // Keep mood button label synced when wave auto-transitions time of day
    if (viewMode === 'hd2d' && rendererHd2d) {
      const btnMood = document.getElementById('btn-time-mood');
      const lbl = rendererHd2d.activeMood === 'dusk' ? '昏' : rendererHd2d.activeMood === 'night' ? '夜' : '昼';
      if (btnMood && btnMood.textContent !== lbl) btnMood.textContent = lbl;
    }
  } catch (err) {
    console.error('[InkArena] frame error:', err);
  }
}

requestAnimationFrame(frame);
