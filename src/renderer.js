// ==================== PURE 2D INK & VERMILION CANVAS RENDERER ====================
// Crisp 4-color palette: Warm Xuan Paper, Sumi-Ink Black, Vivid Vermilion & Leaf Gold.

import { ARENA_W, ARENA_H } from './game.js';
import { WEAPONS } from './data.js';
import { drawChargeLine } from './courtyard.js';
import { drawPrecisionAura } from './precision_vfx.js';
import { drawInkShrine } from './shrine.js';
import { loadQSpritePack, createCalligraphyEnsoCanvas, shouldFlipEnemySpriteX } from './q_sprites.js';

export class InkRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = ARENA_W;
    this.bgCanvas.height = ARENA_H;
    this.buildArenaPaper();

    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = ARENA_W;
    this.decalCanvas.height = ARENA_H;
    this.decalCtx = this.decalCanvas.getContext('2d');

    this.sprites = {};
    this.flashSprites = {};
    this.loadSprites();

    // High-contrast hand-brushed dry-ink Enso range ring (款 1 · 浓墨飞溅 干笔破圆), baked once for 60fps
    this.ensoRingSize = 520;
    this.ensoRingRadius = 186;
    this.ensoRingCanvas = createCalligraphyEnsoCanvas(this.ensoRingSize, this.ensoRingRadius);

    this.resize();
  }

  loadSprites() {
    const pack = loadQSpritePack();
    this.sprites = pack.sprites;
    this.flashSprites = pack.flashSprites;
  }

  getHeroSpriteKey(engine) {
    const id = engine.charDef?.id || engine.selectedCharId || 'wanderer';
    const key = `hero_${id}`;
    return this.sprites[key] ? key : 'hero_wanderer';
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
  }

  buildArenaPaper() {
    const c = this.bgCanvas.getContext('2d');
    c.fillStyle = '#F5EFE1';
    c.fillRect(0, 0, ARENA_W, ARENA_H);

    const vig = c.createRadialGradient(
      ARENA_W / 2, ARENA_H / 2, 220,
      ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.65
    );
    vig.addColorStop(0, 'rgba(255, 252, 245, 0.4)');
    vig.addColorStop(1, 'rgba(198, 184, 155, 0.34)');
    c.fillStyle = vig;
    c.fillRect(0, 0, ARENA_W, ARENA_H);

    // Expressive sumi-ink wash clouds in the 4 corners
    const paintCornerWash = (cx, cy, ang) => {
      c.save();
      c.translate(cx, cy);
      c.rotate(ang);
      for (let i = 0; i < 6; i++) {
        c.fillStyle = `rgba(22, 20, 18, ${0.06 + (i % 3) * 0.03})`;
        c.beginPath();
        c.ellipse(i * 22 - 20, (i % 2 ? 18 : -16), 95 - i * 8, 42 - i * 3, 0.25, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = 'rgba(18, 16, 15, 0.72)';
      c.beginPath();
      c.moveTo(-40, -18);
      c.lineTo(155, 4);
      c.lineTo(90, 14);
      c.lineTo(125, 26);
      c.lineTo(-40, 22);
      c.closePath();
      c.fill();
      c.restore();
    };
    paintCornerWash(30, 30, 0.62);
    paintCornerWash(ARENA_W - 30, 30, Math.PI - 0.62);
    paintCornerWash(30, ARENA_H - 30, -0.62);
    paintCornerWash(ARENA_W - 30, ARENA_H - 30, Math.PI + 0.62);

    // Organic Xuan paper fiber texture
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * ARENA_W;
      const y = Math.random() * ARENA_H;
      const len = 3 + Math.random() * 14;
      const a = Math.random() * Math.PI;
      c.strokeStyle = i % 4 === 0 ? 'rgba(110, 96, 78, 0.09)' : 'rgba(255, 253, 246, 0.35)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      c.stroke();
    }

    // Centerpiece Zen Enso ink ring
    c.save();
    c.translate(ARENA_W / 2, ARENA_H / 2);
    c.strokeStyle = 'rgba(22, 20, 18, 0.05)';
    c.lineWidth = 26;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, 210, 0.3, Math.PI * 1.9);
    c.stroke();
    c.restore();

    // Crisp Sumi-Ink & Vermilion double border frame
    c.strokeStyle = '#141210';
    c.lineWidth = 7;
    c.strokeRect(18, 18, ARENA_W - 36, ARENA_H - 36);
    c.strokeStyle = 'rgba(214, 51, 36, 0.6)';
    c.lineWidth = 1.6;
    c.strokeRect(28, 28, ARENA_W - 56, ARENA_H - 56);
  }

  clearDecals() {
    this.decalCtx.clearRect(0, 0, ARENA_W, ARENA_H);
  }

  paintDecal(d) {
    const c = this.decalCtx;
    c.save();
    if (d.type === 'splatter') {
      c.translate(d.x, d.y);
      c.fillStyle = d.vermilion ? 'rgba(214, 51, 36, 0.14)' : 'rgba(20, 18, 16, 0.09)';
      c.beginPath();
      c.arc(0, 0, d.r * 1.15, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = d.color || 'rgba(18, 16, 15, 0.38)';
      const spikes = d.heavy ? 14 : 9;
      c.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + (d.angle || 0);
        const rad = i % 2 === 0 ? d.r * (0.65 + Math.random() * 0.85) : d.r * (0.22 + Math.random() * 0.25);
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();

      const dir = d.angle ?? Math.random() * Math.PI * 2;
      const dropCount = d.heavy ? 12 : 6;
      for (let i = 0; i < dropCount; i++) {
        const a = dir + (Math.random() - 0.5) * 1.5;
        const dd = d.r * (0.7 + Math.random() * 1.6);
        const rx = 2 + Math.random() * (d.heavy ? 5.5 : 3.5);
        c.save();
        c.translate(Math.cos(a) * dd, Math.sin(a) * dd);
        c.rotate(a);
        c.beginPath();
        c.ellipse(0, 0, rx * 1.8, rx * 0.75, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    } else if (d.type === 'slash') {
      c.translate(d.x, d.y);
      c.rotate(d.angle);
      const half = (d.len || 70) * 0.5;
      const maxW = (d.width || 4.8) * 0.72;
      c.fillStyle = d.color || 'rgba(20, 18, 16, 0.16)';
      // Tapered dry-brush slash mark on Xuan paper
      c.beginPath();
      c.moveTo(-half, 2);
      c.quadraticCurveTo(0, -10 - maxW, half, 0);
      c.quadraticCurveTo(0, -10 + maxW * 0.6, -half, 2);
      c.closePath();
      c.fill();
      // Subtle stray bristle hairline
      c.strokeStyle = d.color || 'rgba(20, 18, 16, 0.14)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(-half * 0.78, 5);
      c.quadraticCurveTo(half * 0.05, -6, half * 0.85, 3);
      c.stroke();
    } else if (d.type === 'crit_x') {
      c.translate(d.x, d.y);
      c.rotate(Math.random() * 0.6 - 0.3);
      c.strokeStyle = 'rgba(154, 114, 59, 0.32)';
      c.lineWidth = 3.2;
      c.lineCap = 'round';
      const s = d.r || 18;
      c.beginPath();
      c.moveTo(-s, -s * 0.7); c.lineTo(s, s * 0.7);
      c.moveTo(s * 0.8, -s); c.lineTo(-s * 0.8, s);
      c.stroke();
    }
    c.restore();
  }

  getCameraPos(engine) {
    const margin = 24;
    const zoom = engine.camera.zoom || 1;
    const halfW = this.viewW / (2 * zoom);
    const halfH = this.viewH / (2 * zoom);
    let cx = engine.camera.x;
    let cy = engine.camera.y;

    if (ARENA_W + margin * 2 <= halfW * 2) cx = ARENA_W / 2;
    else cx = Math.max(halfW - margin, Math.min(ARENA_W - halfW + margin, cx));

    if (ARENA_H + margin * 2 <= halfH * 2) cy = ARENA_H / 2;
    else cy = Math.max(halfH - margin, Math.min(ARENA_H - halfH + margin, cy));

    return { x: cx, y: cy };
  }

  screenToWorld(engine, sx, sy) {
    const cam = this.getCameraPos(engine);
    const zoom = engine.camera.zoom || 1;
    return {
      x: (sx - this.viewW / 2) / zoom + cam.x,
      y: (sy - this.viewH / 2) / zoom + cam.y,
    };
  }

  render(engine, precisionStrength = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = '#181512';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const cam = this.getCameraPos(engine);
    const zoom = engine.camera.zoom || 1;
    const shakeX = (engine.camera.punchX || 0) + (engine.camera.shake > 0 ? (Math.random() - 0.5) * engine.camera.shake * 2.0 : 0);
    const shakeY = (engine.camera.punchY || 0) + (engine.camera.shake > 0 ? (Math.random() - 0.5) * engine.camera.shake * 2.0 : 0);

    ctx.translate(this.viewW / 2 + shakeX, this.viewH / 2 + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);

    // 1. Arena Paper + Persistent Ink Decals
    ctx.drawImage(this.bgCanvas, 0, 0);
    drawInkShrine(ctx, engine, ARENA_W, ARENA_H);
    ctx.drawImage(this.decalCanvas, 0, 0);

    if (!engine.player) {
      ctx.restore();
      return;
    }

    // 2. Spawn Warning Runes & Anti-AFK Crimson Hazard Seals
    this.drawSpawnMarkers(ctx, engine);
    this.drawHazards(ctx, engine);

    // 3. Pickups
    this.drawPickups(ctx, engine);

    // 4. Dash Afterimages (using active Q-version hero sprite!)
    const hKey = this.getHeroSpriteKey(engine);
    const hsp = this.sprites[hKey];
    for (const ai of engine.afterimages) {
      ctx.save();
      ctx.globalAlpha = ai.alpha * 0.36;
      if (hsp) {
        const th = 74;
        ctx.translate(ai.x, ai.y - 6);
        if (Math.cos(engine.player.facing) < 0) ctx.scale(-1, 1);
        ctx.drawImage(hsp, -th / 2, -th / 2, th, th);
      } else {
        this.drawRoninSilhouette(ctx, ai.x, ai.y, 1, 1, false, 0, true);
      }
      ctx.restore();
    }

    // 5. Blasted Corpses, Bouncing Shards & Live Enemies
    this.drawCorpsesAndShards(ctx, engine);
    this.drawEnemies(ctx, engine);

    // 6. Hero + Pure Vermilion Brush Aura + Orbitals + 6 Weapons
    this.drawHeroAuraRing(ctx, engine);
    if (precisionStrength > 0) {
      const p = engine.player;
      drawPrecisionAura(ctx, p.x, p.y + p.radius * 0.55, p.radius * 2.75, p.radius * 1.04, precisionStrength);
    }
    this.drawPlayer(ctx, engine);
    this.drawOrbitals(ctx, engine);
    this.drawWeapons(ctx, engine);

    // 7. Pure Ink / Vermilion / Gold Slashes, Beams & Projectiles
    this.drawSlashesAndBeams(ctx, engine);
    this.drawProjectiles(ctx, engine);
    this.drawEnemyBullets(ctx, engine);

    // 8. Particles, Kanji Bursts & Elastic Popups
    this.drawParticles(ctx, engine);
    this.drawKanjiBursts(ctx, engine);
    this.drawPopups(ctx, engine);

    if (engine.state === 'playing' && (engine.manualAim || engine.mouse.down)) {
      this.drawReticle(ctx, engine.mouse.x, engine.mouse.y);
    }

    ctx.restore();

    if (engine.player && engine.player.hitFlash > 0) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      const a = Math.min(0.42, engine.player.hitFlash * 1.5);
      const g = ctx.createRadialGradient(
        this.viewW / 2, this.viewH / 2, this.viewH * 0.3,
        this.viewW / 2, this.viewH / 2, this.viewW * 0.7
      );
      g.addColorStop(0, 'rgba(214, 51, 36, 0)');
      g.addColorStop(1, `rgba(214, 51, 36, ${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }
  }

  drawHeroAuraRing(ctx, engine) {
    const p = engine.player;
    const t = engine.elapsed;
    const s = engine.computedStats || {};
    if (!this.ensoRingCanvas) return;

    // 1:1 exact coin-pickup magnet range ring (synced with HD-2D mode & coin edge contact!)
    const pickupRange = Math.max(60, s.pickupRange || 95);
    const hasPullingCoin = (engine.pickups || []).some((pk) => pk.magnet);
    const drawSize = (this.ensoRingSize / this.ensoRingRadius) * pickupRange;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(t * 0.22);
    ctx.globalAlpha = hasPullingCoin ? 0.68 : 0.36;
    ctx.drawImage(this.ensoRingCanvas, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();
  }

  drawRoninSilhouette(ctx, x, y, sx, sy, hitFlash, walkPhase, ghost = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);

    const ink = hitFlash ? '#D63324' : '#141210';
    const white = '#F5EFE1';
    const sway = Math.sin(walkPhase) * 3.5;

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-14, -4);
    ctx.lineTo(14, -4);
    ctx.lineTo(19 + sway * 0.4, 15);
    ctx.lineTo(10, 12);
    ctx.lineTo(5 + sway * 0.6, 22);
    ctx.lineTo(-1, 16);
    ctx.lineTo(-7 - sway * 0.5, 23);
    ctx.lineTo(-12, 14);
    ctx.lineTo(-19 + sway * 0.3, 16);
    ctx.closePath();
    ctx.fill();

    if (!ghost) {
      ctx.strokeStyle = white;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9, -2);
      ctx.lineTo(0, 6);
      ctx.lineTo(9, -2);
      ctx.stroke();

      ctx.strokeStyle = '#D63324';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(15, 3 + sway * 0.5, 22, -2 + sway);
      ctx.stroke();
    }

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(24, -7);
    ctx.quadraticCurveTo(0, -1, -24, -7);
    ctx.closePath();
    ctx.fill();

    if (!ghost) {
      ctx.strokeStyle = white;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, -25);
      ctx.lineTo(-5, -6);
      ctx.moveTo(0, -25);
      ctx.lineTo(8, -6);
      ctx.moveTo(-22, -7);
      ctx.quadraticCurveTo(0, -2, 22, -7);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPlayer(ctx, engine) {
    const p = engine.player;
    ctx.save();
    ctx.fillStyle = 'rgba(20, 18, 16, 0.24)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 26, 22, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (p.invuln > 0 && Math.floor(engine.elapsed * 24) % 2 === 0 && p.dashTime <= 0) {
      ctx.globalAlpha = 0.52;
    }

    if (p.shield > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = '#C9963B';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([10, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, 34, engine.elapsed * 1.4, engine.elapsed * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const moving = Math.hypot(p.vx, p.vy) > 18;
    const faceDir = p.faceDir ?? (Math.cos(p.facing) < -0.1 ? -1 : 1);

    const hKey = this.getHeroSpriteKey(engine);
    const animSp = moving
      ? this.sprites[`${hKey}_anim`]
      : (this.sprites[`${hKey}_idle`] || this.sprites[`${hKey}_anim`]);
    const animFsp = moving
      ? this.flashSprites[`${hKey}_anim`]
      : (this.flashSprites[`${hKey}_idle`] || this.flashSprites[`${hKey}_anim`]);
    const sp = animSp || this.sprites[hKey];
    const fsp = animSp ? animFsp : this.flashSprites[hKey];
    if (sp) {
      const th = 96;
      ctx.translate(p.x, p.y - 16);
      ctx.scale(faceDir * p.squash, Math.max(0.62, 2 - p.squash));
      if (animSp) {
        const frames = Math.max(1, Math.round(animSp.width / animSp.height));
        const fw = animSp.width / frames;
        const fh = animSp.height;
        const fi = moving
          ? (Math.floor(p.walkPhase / 1.12) % frames)
          : (this.sprites[`${hKey}_idle`] ? (Math.floor(engine.elapsed * 6.8) % frames) : 0);
        ctx.drawImage(animSp, fi * fw, 0, fw, fh, -th / 2, -th / 2, th, th);
        if (p.hitFlash > 0 && fsp) {
          ctx.globalAlpha = Math.min(0.85, p.hitFlash * 3.2);
          ctx.drawImage(fsp, fi * fw, 0, fw, fh, -th / 2, -th / 2, th, th);
        }
      } else {
        ctx.drawImage(sp, -th / 2, -th / 2, th, th);
        if (p.hitFlash > 0 && fsp) {
          ctx.globalAlpha = Math.min(0.85, p.hitFlash * 3.2);
          ctx.drawImage(fsp, -th / 2, -th / 2, th, th);
        }
      }
    } else {
      const bob = Math.sin(p.walkPhase) * 2.2;
      this.drawRoninSilhouette(ctx, p.x, p.y + bob, p.squash, 2 - p.squash, p.hitFlash > 0, p.walkPhase, false);
    }
    ctx.restore();
  }

  drawOrbitals(ctx, engine) {
    if (!engine.mutations.has('orbitals')) return;
    const p = engine.player;
    const sp = this.sprites.orb_bead;
    for (let i = 0; i < 2; i++) {
      const ang = engine.orbitalAngle + (i / 2) * Math.PI * 2;
      const ox = p.x + Math.cos(ang) * 74;
      const oy = p.y + Math.sin(ang) * 74;
      ctx.save();
      ctx.translate(ox, oy);
      if (sp) {
        ctx.rotate(ang);
        ctx.drawImage(sp, -13, -13, 26, 26);
      } else {
        ctx.fillStyle = '#E4B65B';
        ctx.strokeStyle = '#141210';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawWeapons(ctx, engine) {
    for (const w of engine.weapons) {
      if (w.wx === undefined) continue;
      ctx.save();
      const kickX = Math.cos(w.angle) * w.kick;
      const kickY = Math.sin(w.angle) * w.kick;
      ctx.translate(w.wx + kickX, w.wy + kickY);
      ctx.rotate(w.angle);

      if (w.tier >= 2) {
        ctx.strokeStyle = w.tier === 4 ? '#D63324' : w.tier === 3 ? '#C9963B' : 'rgba(214, 51, 36, 0.45)';
        ctx.lineWidth = w.tier === 4 ? 2.8 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
      }

      const wsp = this.sprites[`wp_${w.id}`];
      if (wsp) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (w.id === 'chakram') {
          ctx.rotate(engine.elapsed * 7.5);
        } else if (w.id === 'talisman') {
          ctx.rotate(-w.angle + Math.sin(engine.elapsed * 5 + w.uid) * 0.14);
        } else {
          if (Math.cos(w.angle) < 0) ctx.scale(1, -1);
          // 16-bit pixel weapons are drawn natively at -45 deg (top-right); rotate +45 deg to align with aim!
          ctx.rotate(Math.PI * 0.25);
        }

        const sizeTable = {
          katana: [52, 52],
          flintlock: [50, 50],
          talisman: [48, 48],
          chakram: [44, 44],
          spear: [58, 58],
          staff: [56, 56],
        };
        const [dw, dh] = sizeTable[w.id] || [52, 52];
        ctx.drawImage(wsp, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      } else {
        // Fallback minimal silhouette while SVG rasterizes on first frame
        ctx.fillStyle = '#141210';
        ctx.fillRect(-16, -3, 36, 6);
      }

      if (w.flash > 0) {
        ctx.save();
        ctx.translate(28, 0);
        ctx.globalAlpha = w.flash;
        ctx.fillStyle = '#E4B65B';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const r = k % 2 === 0 ? 15 * w.flash : 4 * w.flash;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  drawCorpsesAndShards(ctx, engine) {
    for (const c of engine.corpses || []) {
      const u = Math.max(0, c.life / c.maxLife);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = u * 0.92;
      ctx.scale(1.22 - u * 0.22, 0.78 + u * 0.22);

      const sp = this.sprites[c.kind];
      const fsp = this.flashSprites[c.kind];
      if (sp) {
        const th = c.radius * 3.0;
        ctx.drawImage(sp, -th / 2, -th / 2, th, th);
        if (fsp && u > 0.45) {
          ctx.globalAlpha = u * 0.75;
          ctx.drawImage(fsp, -th / 2, -th / 2, th, th);
        }
      } else {
        ctx.fillStyle = u > 0.72 ? '#B6A48C' : u > 0.42 ? '#56463B' : '#141210';
        ctx.strokeStyle = '#F5EFE1';
        ctx.lineWidth = 2;
        const r = c.radius * (0.7 + u * 0.35);
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.lineTo(0, -r * 0.85);
        ctx.lineTo(-r * 1.05, -r * 0.35);
        ctx.lineTo(-r * 0.8, r * 0.85);
        ctx.lineTo(r * 0.45, r * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const sh of engine.shards || []) {
      const alpha = Math.min(1, (sh.life / sh.maxLife) * 1.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(20, 18, 16, 0.16)';
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y + 4, sh.size * 0.7, sh.size * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(sh.x, sh.y - sh.z);
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.color;
      ctx.strokeStyle = '#F5EFE1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sh.size, 0);
      ctx.lineTo(-sh.size * 0.7, -sh.size * 0.65);
      ctx.lineTo(-sh.size * 0.35, sh.size * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  drawEnemies(ctx, engine) {
    for (const e of engine.enemies) {
      if (e.telegraph > 0) {
        const end = { x: e.x + e.dashVx * e.dashDuration, y: e.y + e.dashVy * e.dashDuration };
        drawChargeLine(ctx, e, end, e.kind === 'boss' ? 5 : 4, [12, 7]);
      }

      ctx.save();
      const jMag = e.hitJitter > 0 ? Math.min(7.5, e.hitJitter * 68) : 0;
      const jx = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
      const jy = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
      ctx.translate(e.x + jx, e.y + jy);

      ctx.fillStyle = 'rgba(20, 18, 16, 0.2)';
      ctx.beginPath();
      ctx.ellipse(0, e.radius * 0.85, e.radius * 0.95, e.radius * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      const faceDir = e.faceDir;
      const sq = e.squash || 1;
      const isFloating = e.kind === 'spitter' || e.kind === 'mitosis' || e.kind === 'boss';
      const framePhase = isFloating ? e.spin * 3.8 : e.walkFrame;
      const runBob = isFloating ? Math.sin(e.spin * 2.0) * 2.6 : 0;
      const wobble = 0;

      const awakened = e.shrineBoss && this.sprites.shrine_avatar;
      const animSp = !awakened && this.sprites[`${e.kind}_anim`];
      const animFsp = this.flashSprites[`${e.kind}_anim`];
      const sp = awakened || animSp || this.sprites[e.kind];
      const fsp = awakened ? this.flashSprites.shrine_avatar : (animSp ? animFsp : this.flashSprites[e.kind]);
      if (sp) {
        // Rotating sacred wrath ring behind Elite / Boss sprites!
        if (e.kind === 'elite' || e.kind === 'boss') {
          ctx.save();
          ctx.rotate(e.spin * 0.65);
          ctx.strokeStyle = e.kind === 'boss' ? '#D63324' : '#C9963B';
          ctx.lineWidth = e.kind === 'boss' ? 4.5 : 3.2;
          ctx.setLineDash([18, 9]);
          ctx.beginPath();
          ctx.arc(0, -6, e.radius * 1.45, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        const heightTable = {
          mini: 42,
          imp: 58,
          spitter: 64,
          dasher: 76,
          mitosis: 68,
          brute: 92,
          elite: 112,
          boss: 142,
        };
        const th = awakened ? 119 : heightTable[e.kind] || 62;

        ctx.translate(0, runBob - th * 0.14);
        ctx.rotate(wobble);
        const spriteDir = !awakened && shouldFlipEnemySpriteX(e.kind, faceDir) ? -1 : 1;
        ctx.scale(spriteDir * sq, Math.max(0.54, 2 - sq));
        if (animSp) {
          const frames = Math.max(1, Math.round(animSp.width / animSp.height));
          const fw = animSp.width / frames;
          const fh = animSp.height;
          const eFrame = Math.floor(framePhase) % frames;
          ctx.drawImage(animSp, eFrame * fw, 0, fw, fh, -th / 2, -th / 2, th, th);
          if (e.hitFlash > 0 && fsp) {
            ctx.globalAlpha = e.hitFlash > 0.08 ? 0.52 : 0.24;
            ctx.drawImage(fsp, eFrame * fw, 0, fw, fh, -th / 2, -th / 2, th, th);
          }
        } else {
          ctx.drawImage(sp, -th / 2, -th / 2, th, th);
          if (e.hitFlash > 0 && fsp) {
            ctx.globalAlpha = e.hitFlash > 0.08 ? 0.52 : 0.24;
            ctx.drawImage(fsp, -th / 2, -th / 2, th, th);
          }
        }
        ctx.restore();

        if (e.hp < e.maxHp && e.kind !== 'boss' && e.kind !== 'elite') {
          const bw = Math.max(30, e.radius * 2.0);
          const ratio = Math.max(0, e.hp / e.maxHp);
          ctx.fillStyle = '#141210';
          ctx.fillRect(e.x - bw / 2 - 1, e.y - th * 0.64 - 8, bw + 2, 5.5);
          ctx.fillStyle = '#D63324';
          ctx.fillRect(e.x - bw / 2, e.y - th * 0.64 - 7, bw * ratio, 3.5);
        }
        continue;
      }

      ctx.translate(0, runBob);
      ctx.scale(faceDir * sq, Math.max(0.52, 2 - sq));

      const isPeakFlash = e.hitFlash > 0.08;
      const bodyFill = isPeakFlash ? '#B6A48C' : e.hitFlash > 0 ? '#4B4239' : '#11100F';
      const facetStroke = isPeakFlash ? '#FFF7E6' : '#F5EFE1';
      const eyeColor = isPeakFlash ? '#141210' : '#E03727';

      if (e.shape === 'diamond') {
        const s = e.radius / 16;
        const leg = Math.sin(e.spin * 5) * 4 * s;
        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(19 * s, -3 * s);
        ctx.lineTo(13 * s, -12 * s);
        ctx.lineTo(15 * s, -18 * s);
        ctx.lineTo(7 * s, -12 * s);
        ctx.lineTo(-10 * s, -11 * s);
        ctx.lineTo(-21 * s, -17 * s);
        ctx.lineTo(-15 * s, -4 * s);
        ctx.lineTo(-18 * s - leg, 14 * s);
        ctx.lineTo(-11 * s - leg, 14 * s);
        ctx.lineTo(-6 * s, 4 * s);
        ctx.lineTo(5 * s, 5 * s);
        ctx.lineTo(10 * s + leg, 14 * s);
        ctx.lineTo(16 * s + leg, 14 * s);
        ctx.lineTo(12 * s, 3 * s);
        ctx.lineTo(18 * s, 2 * s);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(13 * s, -12 * s); ctx.lineTo(4 * s, -2 * s); ctx.lineTo(-10 * s, -11 * s);
        ctx.moveTo(4 * s, -2 * s); ctx.lineTo(-6 * s, 4 * s);
        ctx.moveTo(4 * s, -2 * s); ctx.lineTo(12 * s, 3 * s);
        ctx.stroke();

        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.moveTo(11 * s, -8 * s); ctx.lineTo(15 * s, -6.5 * s); ctx.lineTo(11 * s, -5 * s);
        ctx.closePath();
        ctx.fill();
      } else if (e.shape === 'arrow') {
        const s = e.radius / 17;
        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(14 * s, -22 * s); ctx.lineTo(10 * s, -10 * s); ctx.lineTo(2 * s, -12 * s);
        ctx.lineTo(-4 * s, -23 * s); ctx.lineTo(-6 * s, -10 * s); ctx.lineTo(-18 * s, -4 * s);
        ctx.lineTo(-15 * s, 14 * s); ctx.lineTo(-7 * s, 14 * s); ctx.lineTo(-3 * s, 6 * s);
        ctx.lineTo(7 * s, 6 * s); ctx.lineTo(11 * s, 15 * s); ctx.lineTo(18 * s, 14 * s);
        ctx.lineTo(20 * s, -1 * s);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(10 * s, -10 * s); ctx.lineTo(3 * s, 2 * s); ctx.lineTo(-15 * s, -2 * s);
        ctx.moveTo(3 * s, 2 * s); ctx.lineTo(17 * s, 2 * s);
        ctx.stroke();

        ctx.fillStyle = eyeColor;
        ctx.fillRect(9 * s, -6 * s, 6 * s, 3 * s);
      } else if (e.shape === 'eye') {
        const s = e.radius / 16;
        const flap = Math.sin(e.spin * 6) * 5 * s;
        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(0, -14 * s); ctx.lineTo(22 * s, -10 * s + flap); ctx.lineTo(14 * s, 4 * s);
        ctx.lineTo(19 * s, 12 * s); ctx.lineTo(0, 14 * s); ctx.lineTo(-19 * s, 12 * s);
        ctx.lineTo(-14 * s, 4 * s); ctx.lineTo(-22 * s, -10 * s + flap);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(0, -12 * s); ctx.lineTo(18 * s, -8 * s + flap);
        ctx.moveTo(0, -12 * s); ctx.lineTo(-18 * s, -8 * s + flap);
        ctx.stroke();

        ctx.fillStyle = '#F5EFE1';
        ctx.beginPath();
        ctx.ellipse(0, 0, 8 * s, 4.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.arc(0, 0, 3.6 * s, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'hex') {
        const s = e.radius / 19;
        ctx.fillStyle = bodyFill;
        ctx.strokeStyle = '#C9963B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + e.spin * 0.4;
          const r = k % 2 === 0 ? 21 * s : 14 * s;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-12 * s, -8 * s); ctx.lineTo(12 * s, 8 * s);
        ctx.moveTo(12 * s, -8 * s); ctx.lineTo(-12 * s, 8 * s);
        ctx.stroke();

        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.arc(-5 * s, -2 * s, 3 * s, 0, Math.PI * 2);
        ctx.arc(5 * s, -2 * s, 3 * s, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'square') {
        const s = e.radius / 25;
        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(-12 * s, -28 * s); ctx.lineTo(-7 * s, -18 * s); ctx.lineTo(7 * s, -18 * s);
        ctx.lineTo(12 * s, -28 * s); ctx.lineTo(25 * s, -12 * s); ctx.lineTo(22 * s, 20 * s);
        ctx.lineTo(-22 * s, 20 * s); ctx.lineTo(-25 * s, -12 * s);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-22 * s, -10 * s); ctx.lineTo(0, 2 * s); ctx.lineTo(22 * s, -10 * s);
        ctx.moveTo(0, 2 * s); ctx.lineTo(0, 19 * s);
        ctx.stroke();

        ctx.strokeStyle = '#C9963B';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(-14 * s, -14 * s, 28 * s, 12 * s);
        ctx.fillStyle = eyeColor;
        ctx.fillRect(-10 * s, -10 * s, 20 * s, 4.5 * s);
      } else if (e.shape === 'elite' || e.shape === 'boss') {
        const s = e.radius / 36;
        ctx.save();
        ctx.rotate(e.spin * 0.7);
        ctx.strokeStyle = e.kind === 'boss' ? '#D63324' : '#C9963B';
        ctx.lineWidth = 4;
        ctx.setLineDash([18, 9]);
        ctx.beginPath();
        ctx.arc(0, 0, 44 * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(-26 * s, -42 * s); ctx.lineTo(-14 * s, -20 * s); ctx.lineTo(0, -32 * s);
        ctx.lineTo(14 * s, -20 * s); ctx.lineTo(26 * s, -42 * s); ctx.lineTo(36 * s, -10 * s);
        ctx.lineTo(28 * s, 28 * s); ctx.lineTo(0, 36 * s); ctx.lineTo(-28 * s, 28 * s);
        ctx.lineTo(-36 * s, -10 * s);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = facetStroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-32 * s, -8 * s); ctx.lineTo(0, 6 * s); ctx.lineTo(32 * s, -8 * s);
        ctx.moveTo(0, -28 * s); ctx.lineTo(0, 34 * s);
        ctx.moveTo(-18 * s, 22 * s); ctx.lineTo(0, 6 * s); ctx.lineTo(18 * s, 22 * s);
        ctx.stroke();

        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.arc(0, -12 * s, 7 * s, 0, Math.PI * 2);
        ctx.arc(-13 * s, -3 * s, 5 * s, 0, Math.PI * 2);
        ctx.arc(13 * s, -3 * s, 5 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.moveTo(10, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.arc(2, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      if (e.hp < e.maxHp && e.kind !== 'boss' && e.kind !== 'elite') {
        const bw = Math.max(28, e.radius * 1.9);
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = '#141210';
        ctx.fillRect(e.x - bw / 2 - 1, e.y - e.radius - 16, bw + 2, 5.5);
        ctx.fillStyle = '#D63324';
        ctx.fillRect(e.x - bw / 2, e.y - e.radius - 15, bw * ratio, 3.5);
      }
    }
  }

  // Helper: fill a tapered calligraphic brush ribbon along an arc [a0 -> a1]
  fillBrushArcRibbon(ctx, cx, cy, rBase, a0, a1, maxWidth, seed, rFlare = 0.1, wobbleAmp = 0.14, steps = 26) {
    const outer = [];
    const inner = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps; // 0 = wispy tail, 1 = sharp leading brush tip
      const ang = a0 + (a1 - a0) * u;
      // Asymmetric calligraphy pressure curve: long razor tail -> bold mid-front body -> crisp flick tip
      const profile = Math.pow(u, 0.78) * Math.pow(1 - u, 0.36) * 2.05;
      const wobble = wobbleAmp > 0
        ? 1 + Math.sin(u * 14 + seed) * wobbleAmp + Math.cos(u * 25 + seed * 1.7) * (wobbleAmp * 0.5)
        : 1;
      const halfW = Math.max(0, maxWidth * 0.5 * profile * wobble);
      const r = rBase * (1 - rFlare * 0.45 + u * rFlare);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      outer.push([cx + ca * (r + halfW), cy + sa * (r + halfW)]);
      inner.push([cx + ca * (r - halfW), cy + sa * (r - halfW)]);
    }
    ctx.beginPath();
    ctx.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Helper: fill a tapered calligraphic needle/spear brush stroke from (x1,y1) to (x2,y2)
  fillBrushLineRibbon(ctx, x1, y1, x2, y2, maxWidth, seed, steps = 16) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const left = [];
    const right = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const profile = Math.pow(u, 0.65) * Math.pow(1 - u, 0.42) * 2.15;
      const wobble = 1 + Math.sin(u * 12 + seed) * 0.14;
      const hw = Math.max(0, maxWidth * 0.5 * profile * wobble);
      const px = x1 + dx * u;
      const py = y1 + dy * u;
      left.push([px + nx * hw, py + ny * hw]);
      right.push([px - nx * hw, py - ny * hw]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  drawSlashesAndBeams(ctx, engine) {
    for (const s of engine.slashes) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.alpha);
      if (s.type === 'arc') {
        const progress = 1 - Math.max(0, Math.min(1, s.alpha));
        const dir = s.swingDir || 1;
        const fromA = dir > 0 ? s.startAngle : s.endAngle;
        const toA = dir > 0 ? s.endAngle : s.startAngle;
        const rawHead = Math.min(1, progress / 0.19);
        const headT = 1 - Math.pow(1 - rawHead, 3.4);
        const rawTail = Math.max(0, (progress - 0.14) / 0.86);
        const tailT = Math.pow(rawTail, 1.85);

        const a0 = fromA + (toA - fromA) * tailT;
        const a1 = fromA + (toA - fromA) * headT;
        const span = Math.abs(a1 - a0);
        if (span > 0.03) {
          const rMain = s.radius * (1.0 + progress * 0.10);
          const seed = s.seed || 1.7;
          const fade = Math.min(1, s.alpha * 1.55);
          const tierBoost = 1 + Math.max(0, (s.tier || 1) - 1) * 0.15;
          const accent = s.isFlame ? '#E24528' : (s.tier >= 3 ? '#D6A146' : '#F3E8D0');

          ctx.globalAlpha = fade * 0.24;
          ctx.fillStyle = '#141210';
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain - 4, a0, a1, 56 * tierBoost * (0.55 + s.alpha * 0.45), seed + 1.2, 0.17, 0.15, 22);

          ctx.globalAlpha = fade * 0.96;
          ctx.fillStyle = '#110F0E';
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain, a0, a1, 36 * tierBoost * (0.52 + s.alpha * 0.48), seed, 0.16, 0.26, 28);

          ctx.globalAlpha = fade * 0.88;
          ctx.fillStyle = '#FBF5E8';
          const feibaiEnd = a0 + (a1 - a0) * 0.88;
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain - 4, a0 + (a1 - a0) * 0.06, feibaiEnd, 5.6 * tierBoost * s.alpha, seed + 4.1, 0.14, 0.28, 20);
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain + 5, a0 + (a1 - a0) * 0.14, a0 + (a1 - a0) * 0.78, 3.4 * tierBoost * s.alpha, seed + 7.3, 0.15, 0.30, 16);

          ctx.globalAlpha = fade * 0.84;
          ctx.fillStyle = '#181513';
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain + 16, a0 + (a1 - a0) * 0.10, a1, 8.0 * tierBoost * s.alpha, seed + 9.2, 0.18, 0.28, 18);
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain - 18, a0, a0 + (a1 - a0) * 0.80, 6.4 * tierBoost * s.alpha, seed + 12.5, 0.12, 0.26, 16);

          ctx.globalAlpha = fade * 0.96;
          ctx.fillStyle = accent;
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain + 8.5, a0 + (a1 - a0) * 0.20, a1, (s.isFlame ? 13.5 : 10.5) * tierBoost * s.alpha, seed + 2.8, 0.16, 0.12, 22);

          ctx.globalAlpha = fade * 0.96;
          ctx.fillStyle = '#FFFFFF';
          this.fillBrushArcRibbon(ctx, s.x, s.y, rMain + 11, a0 + (a1 - a0) * 0.44, a1, 4.4 * tierBoost * s.alpha, seed + 5.5, 0.16, 0.06, 14);

          for (const dr of s.drops || []) {
            if (dr.u > headT + 0.06 || dr.u < tailT * 0.7) continue;
            const dAng = fromA + (toA - fromA) * dr.u;
            const fling = progress * 24;
            const dR = rMain + dr.rOff + fling;
            const dx = s.x + Math.cos(dAng) * dR;
            const dy = s.y + Math.sin(dAng) * dR;
            ctx.save();
            ctx.translate(dx, dy);
            ctx.rotate(dAng + (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5));
            ctx.globalAlpha = fade * 0.88;
            ctx.fillStyle = dr.gold ? '#F2C864' : dr.vermilion ? '#E23728' : '#141210';
            ctx.beginPath();
            ctx.ellipse(0, 0, dr.rx * (0.9 + progress * 0.6), dr.ry * (0.7 + s.alpha * 0.4), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      } else if (s.type === 'iaido_flash') {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#141210';
        ctx.lineWidth = 12 * s.alpha;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        ctx.strokeStyle = '#E23728';
        ctx.lineWidth = 5.5 * s.alpha;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.8 * s.alpha;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        ctx.restore();
      } else if (s.type === 'thrust' || s.type === 'thunder_dash') {
        const seed = s.seed || 2.5;
        const dx = s.x2 - s.x1;
        const dy = s.y2 - s.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const accent = s.type === 'thunder_dash' ? '#E8B84B' : '#FFFDF6';

        // Grand roaring ink lance
        ctx.fillStyle = '#141210';
        this.fillBrushLineRibbon(ctx, s.x1, s.y1, s.x2, s.y2, 28 * s.alpha, seed, 16);
        // Dry-brush paper feibai streak inside
        ctx.fillStyle = '#F5EFE1';
        this.fillBrushLineRibbon(
          ctx,
          s.x1 + dx * 0.12 + nx * 1.8, s.y1 + dy * 0.12 + ny * 1.8,
          s.x1 + dx * 0.82 + nx * 1.2, s.y1 + dy * 0.82 + ny * 1.2,
          2.6 * s.alpha, seed + 3.1, 12
        );
        // Stray bristle hairlines flanking the thrust
        ctx.fillStyle = '#141210';
        this.fillBrushLineRibbon(
          ctx,
          s.x1 + dx * 0.05 + nx * 8, s.y1 + dy * 0.05 + ny * 8,
          s.x1 + dx * 0.78 + nx * 5.5, s.y1 + dy * 0.78 + ny * 5.5,
          2.4 * s.alpha, seed + 5.7, 10
        );
        // Paper-white or gold edge along the spear tip
        ctx.fillStyle = accent;
        this.fillBrushLineRibbon(
          ctx,
          s.x1 + dx * 0.28 - nx * 2.2, s.y1 + dy * 0.28 - ny * 2.2,
          s.x2, s.y2,
          5.2 * s.alpha, seed + 8.4, 12
        );
      } else if (s.type === 'ring') {
        const curR = s.maxRadius * (s.fromCenter ? 1 - s.alpha * 0.94 : 1.28 - s.alpha * 0.65);
        ctx.strokeStyle = '#141210';
        ctx.lineWidth = 10 * s.alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 5 * s.alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, curR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.type === 'impact_cut') {
        ctx.translate(s.x, s.y);
        const expand = 1.25 - s.alpha * 0.55;
        ctx.strokeStyle = s.isCrit ? '#A57535' : '#141210';
        ctx.lineWidth = (s.isCrit ? 5.5 : 3.5) * s.alpha;
        ctx.beginPath();
        ctx.arc(0, 0, s.ringR * expand, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(s.angle || 0);
        const halfL = s.len * 0.5 * (0.8 + (1 - s.alpha) * 0.45);
        const halfW = (s.isCrit ? 7.5 : 4.8) * s.alpha;

        ctx.fillStyle = '#141210';
        ctx.beginPath();
        ctx.moveTo(halfL + 4, 0); ctx.lineTo(0, -(halfW + 2.2));
        ctx.lineTo(-(halfL + 4), 0); ctx.lineTo(0, halfW + 2.2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = s.isCrit ? '#C79549' : '#E9DDC4';
        ctx.beginPath();
        ctx.moveTo(halfL, 0); ctx.lineTo(0, -halfW);
        ctx.lineTo(-halfL, 0); ctx.lineTo(0, halfW);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.moveTo(halfL * 0.72, 0); ctx.lineTo(0, -halfW * 0.38);
        ctx.lineTo(-halfL * 0.72, 0); ctx.lineTo(0, halfW * 0.38);
        ctx.closePath();
        ctx.fill();

        if (s.isCrit) {
          ctx.rotate(Math.PI * 0.5);
          ctx.fillStyle = '#C79549';
          ctx.beginPath();
          ctx.moveTo(halfL * 0.65, 0); ctx.lineTo(0, -halfW * 0.65);
          ctx.lineTo(-halfL * 0.65, 0); ctx.lineTo(0, halfW * 0.65);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    for (const b of engine.beams) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.alpha);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#141210';
      ctx.lineWidth = b.width * b.alpha + 12;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = '#D63324';
      ctx.lineWidth = b.width * b.alpha;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = '#FFF7D6';
      ctx.lineWidth = Math.max(3, b.width * 0.36 * b.alpha);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawKanjiBursts(ctx, engine) {
    for (const k of engine.kanjiBursts || []) {
      const u = Math.max(0, k.life / k.maxLife);
      const age = k.maxLife - k.life;
      const pop = age < 0.08 ? 0.6 + (age / 0.08) * 0.8 : 1.4 - (1 - u) * 0.35;
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.rot);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, u * 2.2);
      ctx.font = `900 ${Math.round(k.size * 1.1)}px "Noto Serif SC", "Songti SC", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#F5EFE1';
      ctx.lineWidth = 7;
      ctx.strokeText(k.text, 0, 0);
      ctx.fillStyle = k.color;
      ctx.fillText(k.text, 0, 0);
      ctx.restore();
    }
  }

  drawProjectiles(ctx, engine) {
    const sizeMap = {
      pr_slug: [44, 22],
      pr_needle: [48, 20],
      pr_talisman: [38, 20],
      pr_chakram: [34, 34],
      pr_orb: [42, 26],
      pr_crescent: [36, 36],
      pr_droplet_ink: [24, 17],
      pr_droplet_purple: [26, 18],
    };

    for (const pr of engine.projectiles) {
      const ang = Math.atan2(pr.vy, pr.vx);
      if (pr.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = pr.color;
        ctx.lineCap = 'round';
        for (let i = 1; i < pr.trail.length; i++) {
          const u = i / pr.trail.length;
          ctx.globalAlpha = u * 0.45;
          ctx.lineWidth = pr.radius * u * 1.1;
          ctx.beginPath();
          ctx.moveTo(pr.trail[i - 1].x, pr.trail[i - 1].y);
          ctx.lineTo(pr.trail[i].x, pr.trail[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      let key = 'pr_slug';
      if (pr.shape === 'chakram') key = 'pr_chakram';
      else if (pr.shape === 'talisman') key = 'pr_talisman';
      else if (pr.shape === 'orb') key = 'pr_orb';
      else if (pr.shape === 'crescent') key = 'pr_crescent';
      else if (pr.shape === 'needle') key = 'pr_needle';
      else if (pr.isSplit || pr.shape === 'droplet') key = pr.color === '#6D3B8E' ? 'pr_droplet_purple' : 'pr_droplet_ink';

      const sp = this.sprites[key];
      ctx.save();
      ctx.translate(pr.x, pr.y);
      if (sp) {
        ctx.rotate(key === 'pr_chakram' ? pr.age * 16 : ang);
        const [dw, dh] = sizeMap[key] || [38, 20];
        ctx.drawImage(sp, -dw * 0.5, -dh * 0.5, dw, dh);
      } else {
        ctx.rotate(ang);
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawEnemyBullets(ctx, engine) {
    const sp = this.sprites.pr_enemy_bullet;
    for (const b of engine.enemyBullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      if (sp) {
        const ang = Math.atan2(b.vy || 0, b.vx || 1);
        const sc = Math.max(0.8, (b.radius || 7.5) / 7.2);
        ctx.rotate(ang);
        ctx.drawImage(sp, -24 * sc, -13 * sc, 42 * sc, 26 * sc);
      } else {
        ctx.fillStyle = '#141210';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E03526';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawHazards(ctx, engine) {
    for (const h of engine.hazards || []) {
      const progress = 1 - h.timer / h.maxTimer;
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = `rgba(214, 51, 36, ${0.08 + progress * 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#D63324';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, h.r * progress, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#141210';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#D63324';
      ctx.font = '900 18px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('咒', 0, 0);
      ctx.restore();
    }
  }

  drawSpawnMarkers(ctx, engine) {
    for (const m of engine.spawnMarkers) {
      const progress = 1 - m.timer / m.maxTimer;
      const r = (m.kind === 'boss' ? 42 : m.kind === 'elite' ? 30 : 18) * (0.7 + progress * 0.4);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.strokeStyle = '#D63324';
      ctx.lineWidth = m.kind === 'boss' ? 4.5 : 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r, -r); ctx.lineTo(r, r);
      ctx.moveTo(r, -r); ctx.lineTo(-r, r);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2 * progress);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPickups(ctx, engine) {
    const t = engine.elapsed;
    const spGold = this.sprites.pk_gold;
    const spHeal = this.sprites.pk_heal;
    for (const pk of engine.pickups) {
      const bob = Math.sin(t * 6 + pk.x) * 2.5;
      ctx.save();
      ctx.translate(pk.x, pk.y + bob);
      if (pk.type === 'heal') {
        if (spHeal) {
          ctx.drawImage(spHeal, -12, -14, 24, 27);
        } else {
          ctx.fillStyle = '#D63324';
          ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        if (spGold) {
          ctx.drawImage(spGold, -11, -11, 22, 22);
        } else {
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = '#E4B65B';
          ctx.fillRect(-6, -6, 12, 12);
        }
      }
      ctx.restore();
    }
  }

  drawParticles(ctx, engine) {
    for (const pt of engine.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      if (pt.streak) {
        const a = Math.atan2(pt.vy, pt.vx);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.r * 2.6, pt.r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawPopups(ctx, engine) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of engine.popups) {
      ctx.globalAlpha = Math.min(1, pop.life * 2.6);
      const age = pop.age || 0;
      const popEase = age < 0.08 ? 1 + (1 - age / 0.08) * 0.48 : 1;
      const sz = Math.round(18 * pop.scale * popEase);
      ctx.font = `900 ${sz}px "Noto Serif SC", Georgia, serif`;
      ctx.strokeStyle = '#F5EFE1';
      ctx.lineWidth = 4.2;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  drawReticle(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#D63324';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.moveTo(-18, 0); ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0); ctx.lineTo(18, 0);
    ctx.moveTo(0, -18); ctx.lineTo(0, -8);
    ctx.moveTo(0, 8); ctx.lineTo(0, 18);
    ctx.stroke();
    ctx.restore();
  }
}
