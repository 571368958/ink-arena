// ==================== MAIN ENTRY & GAME LOOP (HD-2D DEFAULT + 2D TOGGLE) ====================

import { GameEngine } from './game.js';
import { InkRenderer } from './renderer.js';
import { HD2DRenderer } from './renderer_hd2d.js';
import { UIController } from './ui.js';
import { sound } from './audio.js';

const canvas3d = document.getElementById('game-canvas-3d');
const canvas2d = document.getElementById('game-canvas');
const fxCanvas = document.getElementById('fx-overlay');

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
  onPhaseChange: (phase) => ui?.showPhase(phase),
  onPlayerHit: () => ui?.flashMingSeal(),
  onBanner: (text) => ui?.showBanner(text),
});

ui = new UIController(engine);
ui.showPhase('title');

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
  sound.stamp();
  const btnMood = document.getElementById('btn-time-mood');
  if (btnMood) btnMood.textContent = next === 'dusk' ? '昏' : next === 'night' ? '夜' : '昼';
});

// Expose for quick inspection/debugging
window.__INK_GAME__ = engine;

// ==================== INPUT BINDINGS ====================
window.addEventListener('resize', () => {
  renderer2d.resize();
  rendererHd2d?.resize();
});

window.addEventListener('keydown', (ev) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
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

if (joyZone && joyBase && joyKnob) {
  let activeTouchId = null;
  let originX = 0;
  let originY = 0;
  const maxDist = 48;

  const resetJoy = () => {
    activeTouchId = null;
    engine.touchMove.active = false;
    engine.touchMove.x = 0;
    engine.touchMove.y = 0;
    joyBase.classList.remove('active');
    joyBase.style.left = '';
    joyBase.style.top = '';
    joyKnob.style.transform = 'translate(-50%, -50%)';
  };

  const updateJoyFromPoint = (cx, cy) => {
    const dx = cx - originX;
    const dy = cy - originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxDist, dist);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    const kx = nx * clamped;
    const ky = ny * clamped;
    joyKnob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
    engine.touchMove.active = true;
    engine.touchMove.x = kx / maxDist;
    engine.touchMove.y = ky / maxDist;
  };

  joyZone.addEventListener('touchstart', (ev) => {
    if (engine.state !== 'playing') return;
    ev.preventDefault();
    if (activeTouchId !== null) return;
    const t = ev.changedTouches[0];
    activeTouchId = t.identifier;
    const rect = joyZone.getBoundingClientRect();
    originX = t.clientX;
    originY = t.clientY;
    joyBase.style.left = `${t.clientX - rect.left}px`;
    joyBase.style.top = `${t.clientY - rect.top}px`;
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
  btnTouchDash.addEventListener('touchstart', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    engine.triggerDash();
  }, { passive: false });
  btnTouchDash.addEventListener('click', (ev) => {
    ev.stopPropagation();
    engine.triggerDash();
  });
}

// ==================== ANIMATION LOOP ====================
let lastTs = performance.now();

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
    active.render(engine);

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
