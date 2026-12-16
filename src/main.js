// ==================== MAIN ENTRY & GAME LOOP (HD-2D ONLY) ====================

import { GameEngine } from './game.js';
import { HD2DRenderer } from './renderer_hd2d.js';
import { UIController } from './ui.js';
import { sound } from './audio.js';

const canvas3d = document.getElementById('game-canvas-3d');
const fxCanvas = document.getElementById('fx-overlay');
const gameShell = document.getElementById('game-shell');

let rendererHd2d = null;
try {
  rendererHd2d = new HD2DRenderer(canvas3d, fxCanvas);
} catch (err) {
  console.error('[InkArena] HD-2D WebGL init failed:', err);
  const label = document.getElementById('loading-label');
  const isGlErr = /webgl|context/i.test(String(err?.message || err));
  if (label) {
    label.textContent = isGlErr
      ? '当前浏览器未启用 WebGL，无法启动 HD-2D 画面'
      : `画面初始化失败：${err?.message || err}`;
  }
}

function getActiveRenderer() {
  return rendererHd2d;
}

function syncMoodButton() {
  const btnMood = document.getElementById('btn-time-mood');
  if (btnMood && rendererHd2d) {
    const m = rendererHd2d.activeMood;
    btnMood.textContent = m === 'dusk' ? '昏' : m === 'night' ? '夜' : '昼';
  }
  const fov = rendererHd2d ? rendererHd2d.baseFov : 30;
  const btnFov = document.getElementById('btn-fov');
  if (btnFov) btnFov.textContent = `视野 ${fov}°`;
  const sliderFov = document.getElementById('slider-fov');
  if (sliderFov) {
    sliderFov.value = String(fov);
    const min = Number(sliderFov.min) || 22;
    const max = Number(sliderFov.max) || 46;
    const pct = max > min ? Math.max(0, Math.min(1, (fov - min) / (max - min))) * 100 : 0;
    sliderFov.style.setProperty('--mr-range-pct', `${pct}%`);
  }
  const valFov = document.getElementById('val-fov');
  if (valFov) valFov.textContent = `${fov}°`;
  const tiltPct = rendererHd2d ? Math.round((rendererHd2d.tiltShiftScale ?? 1) * 100) : 100;
  const sliderTilt = document.getElementById('slider-tilt');
  if (sliderTilt) {
    sliderTilt.value = String(tiltPct);
    const min = Number(sliderTilt.min) || 0;
    const max = Number(sliderTilt.max) || 150;
    const pct = max > min ? Math.max(0, Math.min(1, (tiltPct - min) / (max - min))) * 100 : 0;
    sliderTilt.style.setProperty('--mr-range-pct', `${pct}%`);
  }
  const valTilt = document.getElementById('val-tilt');
  if (valTilt) valTilt.textContent = tiltPct === 0 ? '关闭' : `${tiltPct}%`;
  const btnQuality = document.getElementById('btn-quality');
  if (btnQuality && rendererHd2d) {
    const q = rendererHd2d.qualityTier || 'high';
    btnQuality.textContent = q === 'low' ? '流畅' : q === 'medium' ? '均衡' : '极清';
  }
  const btnFps = document.getElementById('btn-fps-toggle');
  if (btnFps) btnFps.textContent = showFps ? '开' : '关';
  const fpsEl = document.getElementById('fps-badge');
  if (fpsEl) fpsEl.classList.toggle('hidden', !showFps);
}

let showFps = true;
try {
  const savedFps = localStorage.getItem('ink-sanctum-fps-v1');
  if (savedFps === '0') showFps = false;
} catch (_) {}
syncMoodButton();

let ui = null;

let bossExecHideTimer = null;
function showBossExecuteStamp({ name = '无面墨尊', isShrineBoss = false, kanji = '斩' } = {}) {
  const el = document.getElementById('boss-execute-stamp');
  if (!el) return;
  const kEl = el.querySelector('.boss-exec-kanji');
  const sEl = el.querySelector('.boss-exec-sub');
  if (kEl) kEl.textContent = kanji;
  if (sEl) sEl.textContent = isShrineBoss ? `${name} · 归寂` : `${name} · 已破`;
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
  noon:  '秋岚初起',
  dusk:  '残阳照刹',
  night: '骤雨夜鸣',
};
let poeticChapterTimer = null;
let lastChapterRunWave = -1;
function showPoeticChapter(mood = 'noon') {
  const el = document.getElementById('poetic-chapter');
  if (!el) return;
  const title = MOOD_CHAPTERS[mood] || MOOD_CHAPTERS.noon;
  const tEl = el.querySelector('.poetic-chapter-title');
  if (tEl) tEl.textContent = title;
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
    syncMoodButton();
    if (engine.state === 'playing') showPoeticChapter(mood);
  };
}

const engine = new GameEngine({
  onDecal: (d) => {
    rendererHd2d?.paintDecal(d);
  },
  onClearDecals: () => {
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

// Auto-start title BGM immediately if the browser allows autoplay; otherwise unlock cleanly on the VERY FIRST touch/click/key anywhere on screen (no need to click a specific button!).
{
  const kickTitleBgm = () => {
    const ctx = sound.ensure();
    if (!ctx) return;
    const ensurePhase = () => {
      if (sound.score && !sound.score.active && !sound.bgmMuted) {
        sound.score.phase(engine.state || 'title', engine);
      }
    };
    if (ctx.state === 'running') {
      ensurePhase();
      cleanupUnlock();
    } else {
      ctx.resume().then(() => {
        if (ctx.state === 'running') {
          ensurePhase();
          cleanupUnlock();
        }
      }).catch(() => {});
    }
  };
  const cleanupUnlock = () => {
    window.removeEventListener('pointerdown', kickTitleBgm, true);
    window.removeEventListener('touchstart', kickTitleBgm, true);
    window.removeEventListener('keydown', kickTitleBgm, true);
  };
  window.addEventListener('pointerdown', kickTitleBgm, { capture: true, passive: true });
  window.addEventListener('touchstart', kickTitleBgm, { capture: true, passive: true });
  window.addEventListener('keydown', kickTitleBgm, { capture: true, passive: true });
  kickTitleBgm();
}

// Show curated Demo banner when opened via /demo.html or ?demo=1 / ?preview=weapons
if (window.location?.search?.includes('demo=1') || window.location?.search?.includes('preview=weapons')) {
  document.getElementById('demo-mode-banner')?.classList.remove('hidden');
  document.title = '墨刹 · 演示版 | INK SANCTUM DEMO';
}

// Dynamically mount full Test Sandbox Panel ONLY when opened via /test.html or ?test=1 (zero production overhead!)
if (window.location?.search?.includes('test=1')) {
  import('./sandbox.js').then(({ initSandbox }) => {
    initSandbox({ engine, ui, getActiveRenderer, rendererHd2d });
  }).catch((err) => console.error('[Sandbox] init failed:', err));
}

// Courtyard FOV & Time-of-Day Controls
const FOV_LABEL = (deg) => (deg <= 26 ? '近景' : deg <= 33 ? '标准' : deg <= 40 ? '广角' : '阔景');
document.getElementById('btn-fov')?.addEventListener('click', () => {
  if (!rendererHd2d) return;
  const next = rendererHd2d.cycleFov();
  sound.stamp();
  syncMoodButton();
  ui?.showBanner(`视野：${next}° · ${FOV_LABEL(next)}`);
});
document.getElementById('slider-fov')?.addEventListener('input', (ev) => {
  if (!rendererHd2d) return;
  rendererHd2d.setFov(ev.target.value, true);
  syncMoodButton();
});
document.getElementById('slider-fov')?.addEventListener('change', () => {
  sound.stamp();
});
document.getElementById('slider-tilt')?.addEventListener('input', (ev) => {
  if (!rendererHd2d) return;
  rendererHd2d.setTiltShift(Number(ev.target.value) / 100, true);
  syncMoodButton();
});
document.getElementById('slider-tilt')?.addEventListener('change', () => {
  sound.stamp();
});

document.getElementById('btn-quality')?.addEventListener('click', () => {
  if (!rendererHd2d) return;
  const next = rendererHd2d.cycleQuality();
  syncMoodButton();
  sound.stamp();
  const label = next === 'low' ? '流畅（高帧省电）' : next === 'medium' ? '均衡（轻量光影）' : '极清（完整电影画质）';
  ui?.showBanner(`画质已切至 · ${label}`);
});

document.getElementById('btn-fps-toggle')?.addEventListener('click', () => {
  showFps = !showFps;
  try { localStorage.setItem('ink-sanctum-fps-v1', showFps ? '1' : '0'); } catch (_) {}
  syncMoodButton();
  sound.stamp();
});

document.getElementById('btn-time-mood')?.addEventListener('click', () => {
  if (!rendererHd2d) return;
  const next = rendererHd2d.cycleMood();
  if (engine.state === 'playing') showPoeticChapter(next);
  else sound.stamp();
  syncMoodButton();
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
  // Detect mobile browsers (Via / Quark / UC) that wrap HTML5 requestFullscreen in a native <video> brightness/volume swipe overlay
  const ua = navigator.userAgent || '';
  if (!isFullscreenActive() && /\bVia\b|Quark|UCBrowser/i.test(ua)) {
    ui?.showBanner('Via/夸克等浏览器网页全屏会触发亮度音量手势，请横握手机用浏览器菜单「全屏」或「添加到桌面」');
    return;
  }
  // Request fullscreen on documentElement (not an inner div) so mobile browsers treat it as a web app rather than a <video> player with brightness/volume swipe bars!
  const target = document.documentElement;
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
    rendererHd2d?.resize();
  }, 150);
}

btnFullscreen?.addEventListener('click', toggleFullscreenLandscape);
btnTitleFullscreen?.addEventListener('click', toggleFullscreenLandscape);
document.addEventListener('fullscreenchange', () => {
  syncFullscreenButtons();
  rendererHd2d?.resize();
});
document.addEventListener('webkitfullscreenchange', () => {
  syncFullscreenButtons();
  rendererHd2d?.resize();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    rendererHd2d?.resize();
  }, 180);
});

// Expose for quick inspection/debugging
window.__INK_GAME__ = engine;

// ==================== INPUT BINDINGS ====================
window.addEventListener('resize', () => {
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

// Global gameplay touch guard: suppresses browser vertical swipe (brightness/volume/pull-to-refresh) across both left & right halves of screen
const gameShellEl = document.getElementById('game-shell');
if (gameShellEl) {
  const shouldGuardTouch = (ev) => {
    if (engine.state !== 'playing') return false;
    const tgt = ev.target;
    if (!tgt || typeof tgt.closest !== 'function') return true;
    return !tgt.closest('.scroll-panel, button, input, select, textarea, a, #sandbox-drawer');
  };
  gameShellEl.addEventListener('touchstart', (ev) => {
    if (shouldGuardTouch(ev)) {
      ev.preventDefault();
    }
  }, { passive: false });
  gameShellEl.addEventListener('touchmove', (ev) => {
    if (shouldGuardTouch(ev)) {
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
let fpsFrames = 0;
let fpsLastSample = lastTs;
let fpsWorstDtMs = 0;
const fpsBadgeEl = document.getElementById('fps-badge');

function frame(ts) {
  requestAnimationFrame(frame);

  const rawDtMs = Math.max(0, ts - lastTs);
  const dt = Math.min(0.05, rawDtMs / 1000);
  lastTs = ts;

  if (showFps && fpsBadgeEl) {
    fpsFrames++;
    if (rawDtMs > fpsWorstDtMs && rawDtMs < 400) fpsWorstDtMs = rawDtMs;
    const span = ts - fpsLastSample;
    if (span >= 500) {
      const fps = Math.round((fpsFrames * 1000) / span);
      const lowFps = fpsWorstDtMs > 0 ? Math.min(fps, Math.max(1, Math.round(1000 / fpsWorstDtMs))) : fps;
      const q = rendererHd2d?.qualityTier || 'high';
      const qLabel = q === 'low' ? '流畅' : q === 'medium' ? '均衡' : '极清';
      fpsBadgeEl.textContent = `${fps} FPS · 低${lowFps} · ${qLabel}`;
      fpsBadgeEl.classList.toggle('fps-good', fps >= 48 && lowFps >= 36);
      fpsBadgeEl.classList.toggle('fps-mid', !(fps >= 48 && lowFps >= 36) && lowFps >= 22);
      fpsBadgeEl.classList.toggle('fps-low', lowFps < 22);
      fpsFrames = 0;
      fpsWorstDtMs = 0;
      fpsLastSample = ts;
    }
  }

  try {
    const active = getActiveRenderer();
    if (!active) return;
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
  } catch (err) {
    console.error('[InkArena] frame error:', err);
  }
}

requestAnimationFrame(frame);
