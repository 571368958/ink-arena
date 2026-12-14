import { SHRINE_AWAKENING_COUNT } from './game.js';

export const SHRINE_PHASES = ['闭目', '佛影初现', '金裂', '泣金', '开眼', '无相苏醒'];
export const shrineStage = (engine) => engine.state === 'title' ? 0 : Math.min(SHRINE_AWAKENING_COUNT, engine.altarSacrifices);
// The icon belongs only to the shop. No portrait or painted sky in the arena.
const icon = new Image();
icon.src = new URL('../assets/pixel/shrine_avatar.webp', import.meta.url).href;

export function paintShrine(canvas, stage) {
  if (!icon.complete || !icon.naturalWidth) {
    if (!icon.complete) icon.addEventListener('load', () => paintShrine(canvas, stage), { once: true });
    return;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(canvas.width / 360, 0, 0, canvas.height / 360, 0, 0);
  ctx.clearRect(0, 0, 360, 360);
  ctx.strokeStyle = '#dbac6860';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(180, 165, 129, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.imageSmoothingEnabled = false;
  ctx.filter = `saturate(${.28 + stage * .15}) brightness(${.75 + stage * .085})`;
  ctx.drawImage(icon, 54, 39, 252, 252);
  ctx.filter = 'none';
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * .6;
    ctx.fillStyle = i < stage ? '#ffdc8d' : '#4a4a37';
    ctx.shadowBlur = i < stage ? 11 : 0;
    ctx.shadowColor = '#ffa129';
    ctx.beginPath();
    ctx.arc(180 + 141 * Math.sin(a), 165 - 141 * Math.cos(a), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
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
