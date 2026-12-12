// The court and shop share a mountain silhouette, not the boss sprite.
import { SHRINE_AWAKENING_COUNT } from './game.js';

export const SHRINE_PHASES = ['闭目', '佛影初现', '金裂', '泣金', '开眼', '无相苏醒'];
export const shrineStage = (engine) => engine.state === 'title' ? 0 : Math.min(SHRINE_AWAKENING_COUNT, engine.altarSacrifices);
const icon = new Image();
icon.src = new URL('../assets/mist_ridge.webp', import.meta.url).href;
const painted = document.createElement('canvas');
let lastStage = -1;

// Bake the gold into the actual fissures of the distant cliff, only when the stage changes.
export function shrineLandscape(stage) {
  if (!icon.complete || !icon.naturalWidth) return null;
  if (stage === lastStage) return painted;
  if (lastStage < 0) {
    painted.width = icon.naturalWidth;
    painted.height = icon.naturalHeight;
  }
  lastStage = stage;
  const ctx = painted.getContext('2d');
  ctx.save();
  ctx.setTransform(painted.width / 2172, 0, 0, painted.height / 724, 0, 0);
  ctx.clearRect(0, 0, 2172, 724);
  ctx.drawImage(icon, 0, 0, 2172, 724);
  ctx.shadowColor = '#ff9717';
  ctx.shadowBlur = 6;
  ctx.lineJoin = ctx.lineCap = 'round';
  const inlay = (d, width) => {
    const path = new Path2D(d);
    ctx.lineWidth = width * 1.9;
    ctx.strokeStyle = '#bd74235c';
    ctx.stroke(path);
    ctx.lineWidth = width;
    ctx.strokeStyle = width < 2.4 ? '#edb762b8' : '#ffe39a';
    ctx.stroke(path);
  };
  if (stage >= 2) {
    inlay('M1153 0l-6 33 13 18 -12 18 -26 2 5 18 -14 17 11 29 -13 14 18 20 -9 32 13 26 -12 10 6 27 -17 16 -6 28', 2.1);
    inlay('M1120 201l-23 -9 -17 19 -24 10 M1129 169l24 9 12 11 15 1 42 27 M1160 51l22 6 18 30', 1.3);
  }
  if (stage >= 3) {
    inlay('M1067 153q4 25 3 51l3 18v127', 3.5);
    inlay('M1073 360v22 M1073 396v4', 3);
  }
  function eye(x, y, rot, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(size, size);
    ctx.fillStyle = '#ffbf57';
    const slit = new Path2D('M-57 4 Q-18 -9 54 0 Q15 13 -57 4');
    ctx.fill(slit);
    ctx.fillStyle = '#ffffe4';
    ctx.fillRect(0, -5, 7, 13);
    inlay('M3 -20v39 M-35 2h77', 2);
    ctx.restore();
  }
  if (stage >= 4) eye(1061, 155, -.28, 1);
  if (stage >= 5) {
    eye(910, 226, -.48, .66);
    inlay('M907 225l-6 31 9 22 -6 30v59', 2.5);
    inlay('M1066 145l-3 -15 -14 -12 1 -16 -16 -11 -15 -36 -24 -13', 2.1);
  }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[2172, 0], [0, 724]]) {
    const haze = ctx.createLinearGradient(0, 0, x, y);
    haze.addColorStop(0, 'transparent');
    haze.addColorStop(.085, '#000');
    haze.addColorStop(y ? .45 : .84, '#000');
    haze.addColorStop(1, 'transparent');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, 2172, 724);
  }
  ctx.restore();
  return painted;
}

export function paintShrine(canvas, stage) {
  const ridge = shrineLandscape(stage);
  if (!ridge) {
    if (!icon.complete) icon.addEventListener('load', () => paintShrine(canvas, stage), { once: true });
    return;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(canvas.width / 360, 0, 0, canvas.height / 360, 0, 0);
  ctx.clearRect(0, 0, 360, 360);
  ctx.filter = 'brightness(1.7) saturate(.86)';
  ctx.drawImage(ridge, 715, 0, 602, 602, 0, 0, 360, 360);
  ctx.filter = 'none';
  const edge = ctx.createRadialGradient(180, 170, 103, 180, 170, 179);
  edge.addColorStop(0, '#000');
  edge.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 360, 360);
  ctx.restore();
}

// Travel between the cost preview, the stone brow and the player's new seal.
// All effects are local to the shop: no timers, input locks or delayed game logic.
export function playVow(panel, card, seal) {
  if (!panel.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const statue = panel.querySelector('canvas');
  const relative = (el, y = .5) => {
    const r = el.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    return [r.left + r.width / 2 - p.left, r.top + r.height * y - p.top];
  };
  const origin = relative(card.querySelector('.shrine-cost'));
  const brow = relative(statue, .23);
  const target = seal && seal.getBoundingClientRect().top < innerHeight ? seal : card;
  const end = relative(target);
  function fly(from, to, delay, gold) {
    const mote = document.createElement('i');
    mote.className = 'vow-mote' + (gold ? ' is-gold' : '');
    mote.setAttribute('aria-hidden', 'true');
    if (gold) mote.textContent = '印';
    panel.append(mote);
    const frames = Array.from({ length: 17 }, (_, i) => {
      const u = i / 16;
      const arc = Math.sin(u * Math.PI);
      const x = from[0] + (to[0] - from[0]) * u;
      const y = from[1] + (to[1] - from[1]) * u - arc * (gold ? 16 : 38);
      return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${.55 + arc * .65})`,
        opacity: Math.min(1, arc * 4) };
    });
    mote.animate(frames, { duration: 385, delay, fill: 'both' }).onfinish = () => mote.remove();
  }
  for (let i = 0; i < 5; i++) fly(origin, brow, i * 17, false);
  statue.animate([{ filter: 'none' }, { filter: 'brightness(2) drop-shadow(0 0 9px #fb3)' },
    { filter: 'none' }], { delay: 270, duration: 360 });
  fly(brow, end, 430, true);
  target.animate([{ boxShadow: '0 0 18px #ffd864' }, { boxShadow: 'none' }], { delay: 750, duration: 220 });
}

// Gold breaks follow the edges of the arena, not the player's position.
let faults;
export function fractureMap() {
  if (faults) return faults;
  faults = document.createElement('canvas');
  faults.width = 1440;
  faults.height = 920;
  const ctx = faults.getContext('2d');
  ctx.lineJoin = 'round';
  // Small, non-repeating seams, with broken glints instead of neon warning stripes.
  let seed = 173;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  function split(x, y, length, angle, weight) {
    while (length > 0) {
      const d = 7 + random() * 19;
      const a = angle + (random() - .5) * 1.48;
      const nx = x + d * Math.cos(a);
      const ny = y + d * Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.strokeStyle = '#090d10';
      ctx.lineWidth = weight * 2.4;
      ctx.stroke();
      ctx.lineWidth = weight * .53;
      ctx.strokeStyle = random() > .3 ? '#f4b84e' : '#936931';
      ctx.stroke();
      if (weight > 1.7 && random() < .36) split(nx, ny, 37 + random() * 54, a + 1.1, 1.15);
      x = nx;
      y = ny;
      weight *= .87;
      length -= d;
    }
  }
  for (let i = 0; i < 2; i++) {
    ctx.save();
    if (i) { ctx.translate(1440, 920); ctx.rotate(Math.PI); }
    for (let k = 0; k < 6; k++) {
      split(0, (k + random()) * 154, 95 + random() * 170, .1, 6);
      split((k + random()) * 240, 0, 60 + random() * 114, 1.6, 5);
    }
    ctx.restore();
  }
  return faults;
}

export function drawInkShrine(ctx, engine, width, height) {
  const stage = shrineStage(engine);
  if (!stage) return;
  ctx.save();
  const ridge = shrineLandscape(stage);
  if (ridge) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = .15 + stage * .043;
    ctx.drawImage(ridge, 0, 0, width, width / 3);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  if (stage === 5) {
    ctx.globalAlpha = .85;
    ctx.drawImage(fractureMap(), 0, 0, width, height);
  }
  if (stage >= 3) {
    ctx.globalAlpha = .68;
    ctx.fillStyle = '#edb845';
    for (let i = 0; i < 17; i++) {
      const t = engine.elapsed + i * 29;
      ctx.save();
      ctx.translate((i * 389) % width + 14 * Math.sin(t), height - t * 35 % height);
      ctx.rotate(t);
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
  }
  ctx.restore();
}
