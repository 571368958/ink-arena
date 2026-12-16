import * as THREE from 'three';

/**
 * 《墨刹》镜雨悬刹
 * Mirror-Rain Suspended Sanctum
 *
 * Target: modern Three.js / WebGL2 / browser Canvas2D.
 *
 * Public API:
 *
 *   const backdrop = new MirrorRainBackdrop(scene, {
 *     halfW: 1440 / 46 / 2,
 *     halfH: 920 / 46 / 2,
 *     wallX: 16.75,
 *     southWallZ: 11.4,
 *   });
 *
 *   backdrop.setMood('noon');
 *   backdrop.update(elapsedSeconds, stage, mood);
 *   backdrop.setForegroundBand(0.18);
 *   backdrop.dispose();
 *
 * setForegroundBand(0) restores physical world-space pool projection.
 */

const TAU = Math.PI * 2;

const PALETTE = Object.freeze({
  ink: '#151B22',
  mist: '#607C89',
  jade: '#354F50',
  red: '#C63224',
  redDark: '#8C1C14',
  gold: '#D5AA60',
  moon: '#F0E9D8',
  water: '#0B1218',
});

const MOODS = Object.freeze({
  noon: {
    warmth: 0.14,
    brightness: 1.14,
    mist: '#7593A2',
    shadow: '#4A686E',
  },
  dusk: {
    warmth: 0.92,
    brightness: 1.02,
    mist: '#736D76',
    shadow: '#3D4B54',
  },
  night: {
    warmth: 0.82,
    brightness: 0.78,
    mist: '#3A556C',
    shadow: '#1E2E3F',
  },
});

// -----------------------------------------------------------------------------
// Deterministic procedural drawing
// -----------------------------------------------------------------------------

function randomGenerator(seed) {
  let state = seed >>> 0;

  return function random() {
    state += 0x6D2B79F5;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('MirrorRainBackdrop requires CanvasRenderingContext2D.');
  }

  return { canvas, ctx };
}

function canvasTexture(canvas, color = true) {
  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = color
    ? THREE.SRGBColorSpace
    : THREE.NoColorSpace;

  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;

  texture.needsUpdate = true;

  return texture;
}

function path(ctx, data, fill, stroke, width = 1) {
  const shape = new Path2D(data);

  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(shape);
  }

  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke(shape);
  }

  return shape;
}

function circle(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

// -----------------------------------------------------------------------------
// Shared interpolated noise texture
// -----------------------------------------------------------------------------

function makeNoiseTexture() {
  const random = randomGenerator(0x731AC);
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.floor(random() * 256);
    data[i + 1] = Math.floor(random() * 256);
    data[i + 2] = Math.floor(random() * 256);
    data[i + 3] = 255;
  }

  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );

  texture.colorSpace = THREE.NoColorSpace;

  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;

  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  texture.needsUpdate = true;

  return texture;
}

// -----------------------------------------------------------------------------
// 01. 残缺莲纹 — broken ancient lotus medallion
// -----------------------------------------------------------------------------

function makeLotusTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  const random = randomGenerator(0x10A715);

  ctx.translate(256, 256);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Broken concentric stone-carved rings.
  for (const radius of [34, 42, 94, 101, 158, 166, 207, 217, 224]) {
    const count = 12 + Math.floor(random() * 8);

    for (let i = 0; i < count; i++) {
      if (random() < 0.13) continue;

      const start = TAU * i / count + random() * 0.025;
      const finish = TAU * (i + 1) / count - random() * 0.08;

      ctx.strokeStyle = `rgba(255,255,255,${0.4 + random() * 0.5})`;
      ctx.lineWidth = radius === 217 ? 3.2 : 1.4;

      ctx.beginPath();
      ctx.arc(0, 0, radius, start, finish);
      ctx.stroke();
    }
  }

  // Outer lotus petals.
  for (let i = 0; i < 16; i++) {
    if (i === 3 || i === 11) continue;

    ctx.save();
    ctx.rotate(TAU * i / 16 + 0.05);

    ctx.globalAlpha = 0.52 + random() * 0.42;

    path(
      ctx,
      [
        'M 0 -89',
        'C -28 -116 -32 -165 0 -204',
        'C 32 -165 28 -116 0 -89 Z',
      ].join(' '),
      'rgba(255,255,255,0.065)',
      '#ffffff',
      2.8,
    );

    path(
      ctx,
      'M 0 -105 C -16 -137 -9 -169 0 -190 C 9 -169 16 -137 0 -105',
      null,
      '#ffffff',
      1.2,
    );

    path(
      ctx,
      'M 0 -106 Q -3 -148 0 -181',
      null,
      '#ffffff',
      1.1,
    );

    ctx.restore();
  }

  // Inner radial petals.
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate(TAU * i / 8 + 0.24);

    path(
      ctx,
      'M 0 -30 Q -33 -66 0 -119 Q 33 -66 0 -30 Z',
      'rgba(255,255,255,0.09)',
      'rgba(255,255,255,0.88)',
      3.3,
    );

    path(
      ctx,
      'M 0 -41 Q -14 -67 0 -98 Q 14 -67 0 -41',
      null,
      'rgba(255,255,255,0.68)',
      1.6,
    );

    ctx.restore();
  }

  // Worn prayer-bead perimeter.
  for (let i = 0; i < 80; i++) {
    if (random() < 0.23) continue;

    const angle = TAU * i / 80;

    circle(
      ctx,
      Math.cos(angle) * 191,
      Math.sin(angle) * 191,
      1.2 + random() * 1.6,
      'rgba(255,255,255,0.69)',
    );
  }

  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8;

    circle(
      ctx,
      Math.cos(a) * 20,
      Math.sin(a) * 20,
      4.4,
      'rgba(255,255,255,0.8)',
    );
  }

  circle(ctx, 0, 0, 6, '#ffffff');

  // Erode the engraving using deterministic surface damage.
  ctx.globalCompositeOperation = 'destination-out';

  for (let i = 0; i < 3400; i++) {
    const a = random() * TAU;
    const distance = Math.sqrt(random()) * 234;

    const x = Math.cos(a) * distance;
    const y = Math.sin(a) * distance;

    ellipse(
      ctx,
      x,
      y,
      0.4 + random() * 3.8,
      0.3 + random() * 1.7,
      `rgba(0,0,0,${0.15 + random() * 0.76})`,
    );
  }

  // Larger areas of missing stone.
  for (let i = 0; i < 12; i++) {
    const a = random() * TAU;
    const r = 84 + random() * 130;

    ctx.save();
    ctx.translate(Math.cos(a) * r, Math.sin(a) * r);
    ctx.rotate(random() * TAU);

    ellipse(
      ctx,
      0,
      0,
      6 + random() * 23,
      3 + random() * 10,
      'rgba(0,0,0,0.86)',
    );

    ctx.restore();
  }

  ctx.globalCompositeOperation = 'source-over';

  return canvasTexture(canvas, false);
}

// -----------------------------------------------------------------------------
// 02. Ink-wash mountains and suspended waterfalls
// -----------------------------------------------------------------------------

function drawPagoda(ctx, x, y, scale, color) {
  ctx.save();

  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = color;

  ctx.fillRect(-3, -32, 6, 33);

  for (let level = 0; level < 4; level++) {
    const top = -7 - level * 7;
    const width = 12 - level * 1.75;

    ctx.beginPath();
    ctx.moveTo(-width, top + 2);
    ctx.quadraticCurveTo(-4, top + 1, 0, top - 5);
    ctx.quadraticCurveTo(4, top + 1, width, top + 2);
    ctx.lineTo(width * 0.45, top + 3);
    ctx.lineTo(-width * 0.45, top + 3);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillRect(-0.7, -42, 1.4, 12);

  circle(ctx, 0, -42, 1.2, color);

  ctx.restore();
}

function drawMountainLayer(ctx, layer) {
  const random = randomGenerator(0xBADA55 + layer * 917);

  const width = 512;
  const height = 256;

  const colors = ['#607C89', '#465F69', '#354F50'];
  const edges = ['#82969D', '#607C89', '#47606E'];

  const profile = new Float32Array(width + 1);

  const peaks = [];

  const count = 9 + layer * 3;

  for (let i = 0; i < count; i++) {
    peaks.push({
      x: (i + random() * 0.75) * width / count,
      elevation: 25 + random() * 68,
      radius: 12 + random() * 43,
    });
  }

  // A ridge with sharp, ink-painted karst summits.
  let grain = 0;

  for (let x = 0; x <= width; x++) {
    let elevation = 0;

    for (const peak of peaks) {
      const d = Math.abs(x - peak.x) / peak.radius;
      elevation = Math.max(
        elevation,
        peak.elevation * Math.exp(-d * 1.8),
      );
    }

    grain = grain * 0.73 + (random() - 0.5) * 3.8;

    profile[x] =
      146 +
      layer * 10 -
      elevation +
      Math.sin(x * 0.035 + layer) * 8 +
      grain;
  }

  // Reserve a distinct summit for the lone distant pagoda.
  if (layer === 1) {
    for (let x = 154; x <= 184; x++) {
      profile[x] = Math.min(
        profile[x],
        81 + Math.abs(x - 169) * 2.8,
      );
    }

    drawPagoda(ctx, 169, profile[169] + 2, 0.66, '#263B42');
  }

  const gradient = ctx.createLinearGradient(0, 40, 0, 248);

  gradient.addColorStop(0, colors[layer]);
  gradient.addColorStop(0.64, colors[layer]);
  gradient.addColorStop(1, PALETTE.mist);

  ctx.beginPath();

  ctx.moveTo(0, height);

  for (let x = 0; x <= width; x++) {
    ctx.lineTo(x, profile[x]);
  }

  ctx.lineTo(width, height);
  ctx.closePath();

  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Dry-brushed vertical rock strata.
  ctx.lineCap = 'round';

  for (let i = 0; i < 770; i++) {
    const x = random() * width;
    const top = profile[Math.floor(x)] + random() * 67;

    const length = 2 + random() * 48;

    ctx.strokeStyle = random() < 0.55
      ? PALETTE.ink
      : edges[layer];

    ctx.globalAlpha = 0.035 + random() * 0.16;
    ctx.lineWidth = 0.3 + random() * 2.5;

    ctx.beginPath();
    ctx.moveTo(x, top);

    ctx.quadraticCurveTo(
      x + (random() - 0.5) * 7,
      top + length * 0.45,
      x - 1 + random() * 5,
      top + length,
    );

    ctx.stroke();
  }

  ctx.globalAlpha = 1;

  // Silver waterfalls dissolving into the cloud sea.
  if (layer !== 0) {
    const falls = layer === 1
      ? [119, 360]
      : [83, 205, 407];

    for (const x of falls) {
      const top = profile[x] + 5;

      const water = ctx.createLinearGradient(x, top, x, top + 97);

      water.addColorStop(0, 'rgba(240,233,216,0.63)');
      water.addColorStop(0.36, 'rgba(216,226,225,0.39)');
      water.addColorStop(1, 'rgba(216,226,225,0)');

      ctx.strokeStyle = water;

      for (let i = 0; i < 4; i++) {
        const dx = random() * 2.7;

        ctx.lineWidth = 0.45 + random() * 0.8;

        ctx.beginPath();

        ctx.moveTo(x + dx, top);
        ctx.bezierCurveTo(
          x + dx - 1,
          top + 26,
          x + dx + 3,
          top + 60,
          x + dx + 4,
          top + 97,
        );

        ctx.stroke();
      }
    }
  }

  // Horizontal washes of atmospheric fog.
  for (let i = 0; i < 12; i++) {
    const y = 105 + random() * 120;

    const wash = ctx.createLinearGradient(0, y - 10, 0, y + 14);

    wash.addColorStop(0, 'rgba(96,124,137,0)');
    wash.addColorStop(0.5, 'rgba(96,124,137,0.18)');
    wash.addColorStop(1, 'rgba(96,124,137,0)');

    ctx.fillStyle = wash;
    ctx.fillRect(0, y - 10, width, 24);
  }

  ctx.restore();

  // Fade the lower cliff edges cleanly.
  ctx.save();

  ctx.globalCompositeOperation = 'destination-in';

  const fade = ctx.createLinearGradient(0, 0, 0, 256);

  fade.addColorStop(0, '#ffffff');
  fade.addColorStop(0.62, '#ffffff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 512, 256);

  ctx.restore();
}

function makeMountainAtlas() {
  // Three independent 512 × 256 paintings in a single GPU texture.
  const { canvas, ctx } = createCanvas(1536, 256);

  for (let layer = 0; layer < 3; layer++) {
    const tile = createCanvas(512, 256);

    drawMountainLayer(tile.ctx, layer);

    ctx.drawImage(tile.canvas, layer * 512, 0);
  }

  return canvasTexture(canvas);
}

// -----------------------------------------------------------------------------
// 03. Vermilion Japanese maple foliage
// -----------------------------------------------------------------------------

function drawMapleLeaf(ctx, x, y, size, rotation, color) {
  ctx.save();

  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(size, size);

  ctx.lineJoin = 'round';

  const rays = [
    [-1.33, 0.55],
    [-0.94, 0.79],
    [-0.47, 0.91],
    [0, 1.12],
    [0.47, 0.91],
    [0.94, 0.79],
    [1.33, 0.55],
  ];

  function point(angle, radius) {
    ctx.lineTo(
      Math.sin(angle) * radius,
      -Math.cos(angle) * radius,
    );
  }

  ctx.beginPath();
  ctx.moveTo(0, 0.1);

  for (const [a, r] of rays) {
    point(a - 0.22, r * 0.33);
    point(a - 0.21, r * 0.64);
    point(a - 0.13, r * 0.59);
    point(a - 0.115, r * 0.82);
    point(a - 0.06, r * 0.75);

    point(a, r);

    point(a + 0.06, r * 0.75);
    point(a + 0.115, r * 0.82);
    point(a + 0.13, r * 0.59);
    point(a + 0.21, r * 0.64);
    point(a + 0.22, r * 0.33);
  }

  ctx.lineTo(0, 0.1);
  ctx.closePath();

  ctx.fillStyle = color;
  ctx.fill();

  ctx.strokeStyle = 'rgba(56,18,17,0.50)';
  ctx.lineWidth = 0.027;

  ctx.beginPath();
  ctx.moveTo(-0.05, 0.39);
  ctx.lineTo(0, 0);
  ctx.lineTo(0, -0.98);

  for (const [a, r] of rays) {
    ctx.moveTo(0, 0);
    point(a, r * 0.76);
  }

  ctx.stroke();

  ctx.restore();
}

function drawMapleBough(ctx, seed) {
  const random = randomGenerator(seed);

  const leaves = [];

  const colors = [
    '#681C18',
    '#8C1C14',
    '#A3261B',
    '#C63224',
    '#C63224',
  ];

  function branch(x, y, angle, length, thickness, depth) {
    const ex = x + Math.cos(angle) * length;
    const ey = y + Math.sin(angle) * length;

    const cx = (x + ex) * 0.5;
    const cy = (y + ey) * 0.5 + (random() - 0.5) * 25;

    ctx.lineCap = 'round';

    ctx.strokeStyle = depth > 2 ? '#151B22' : '#34221F';
    ctx.lineWidth = thickness;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();

    if (depth <= 2) {
      const count = 5 + Math.floor(random() * 7);

      for (let i = 0; i < count; i++) {
        const t = random();

        const lx =
          x * (1 - t) * (1 - t) +
          2 * cx * (1 - t) * t +
          ex * t * t;

        const ly =
          y * (1 - t) * (1 - t) +
          2 * cy * (1 - t) * t +
          ey * t * t;

        leaves.push({
          x: lx + (random() - 0.5) * 55,
          y: ly + (random() - 0.35) * 42,
          size: 9 + random() * 18,
          rotation: random() * TAU,
          color: colors[Math.floor(random() * colors.length)],
        });
      }
    }

    if (depth === 0) return;

    branch(
      ex,
      ey,
      angle - 0.23 - random() * 0.49,
      length * (0.56 + random() * 0.15),
      thickness * 0.65,
      depth - 1,
    );

    branch(
      ex,
      ey,
      angle + 0.21 + random() * 0.52,
      length * (0.52 + random() * 0.21),
      thickness * 0.58,
      depth - 1,
    );
  }

  branch(-22, 4, 0.28, 159, 15, 4);
  branch(-14, 30, 0.88, 128, 11, 3);

  for (const leaf of leaves) {
    drawMapleLeaf(
      ctx,
      leaf.x,
      leaf.y,
      leaf.size,
      leaf.rotation,
      leaf.color,
    );
  }
}

function makeMapleAtlas() {
  const { canvas, ctx } = createCanvas(1024, 384);

  for (let side = 0; side < 2; side++) {
    const tile = createCanvas(512, 384);

    drawMapleBough(tile.ctx, 0xA51C + side * 913);

    ctx.drawImage(tile.canvas, side * 512, 0);
  }

  return canvasTexture(canvas);
}

function makeFloatingLeafTexture() {
  const { canvas, ctx } = createCanvas(64, 64);

  drawMapleLeaf(ctx, 32, 39, 22, 0.14, PALETTE.red);

  return canvasTexture(canvas);
}

// -----------------------------------------------------------------------------
// 04. 佛影 — sculpted Buddha reflection
// -----------------------------------------------------------------------------

function makeBuddhaTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  const random = randomGenerator(0xB0DD4);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Long carved earlobes.
  for (const side of [-1, 1]) {
    ctx.save();

    ctx.translate(256, 0);
    ctx.scale(side, 1);

    path(
      ctx,
      [
        'M 158 196',
        'C 224 137 235 229 207 280',
        'C 188 317 197 366 174 370',
        'C 148 365 158 327 154 303 Z',
      ].join(' '),
      '#35443F',
      '#89754E',
      3,
    );

    path(
      ctx,
      'M 178 228 C 217 177 211 259 184 280 Q 178 315 177 344',
      null,
      '#1D2C2E',
      8,
    );

    path(
      ctx,
      'M 184 220 Q 213 202 199 249',
      null,
      '#B49861',
      2.4,
    );

    ctx.restore();
  }

  const faceGradient = ctx.createRadialGradient(
    246, 214, 27,
    256, 251, 241,
  );

  faceGradient.addColorStop(0, '#C5AA73');
  faceGradient.addColorStop(0.34, '#9B885F');
  faceGradient.addColorStop(0.68, '#675E45');
  faceGradient.addColorStop(0.93, '#35423F');
  faceGradient.addColorStop(1, '#151B22');

  const faceShape = path(
    ctx,
    [
      'M 256 35',
      'C 128 34 67 112 73 230',
      'C 77 337 116 409 196 457',
      'Q 256 496 316 457',
      'C 396 409 435 337 439 230',
      'C 445 112 384 34 256 35 Z',
    ].join(' '),
    faceGradient,
    '#84734E',
    2.4,
  );

  ctx.save();
  ctx.clip(faceShape);

  // Weathered mineral grain, baked once.
  for (let i = 0; i < 14500; i++) {
    const x = random() * 512;
    const y = random() * 512;

    ctx.fillStyle = random() < 0.53
      ? `rgba(21,27,34,${random() * 0.14})`
      : `rgba(240,233,216,${random() * 0.11})`;

    ctx.fillRect(
      x,
      y,
      0.35 + random() * 1.7,
      0.35 + random() * 2,
    );
  }

  // Sculpted temples, eyelids, brows and cheek planes.
  for (const side of [-1, 1]) {
    ctx.save();

    ctx.translate(256, 0);
    ctx.scale(side, 1);

    const temple = ctx.createLinearGradient(40, 0, 180, 0);

    temple.addColorStop(0, 'rgba(21,27,34,0)');
    temple.addColorStop(1, 'rgba(21,27,34,0.62)');

    path(
      ctx,
      [
        'M 97 104',
        'Q 187 175 165 273',
        'Q 145 357 85 417',
        'Q 153 410 192 319',
        'L 203 130 Z',
      ].join(' '),
      temple,
    );

    const socket = ctx.createRadialGradient(
      95, 234, 2,
      95, 234, 85,
    );

    socket.addColorStop(0, 'rgba(21,27,34,0.72)');
    socket.addColorStop(1, 'rgba(21,27,34,0)');

    ellipse(ctx, 95, 235, 86, 56, socket);

    // Broad, calm arched eyebrows.
    path(
      ctx,
      [
        'M 20 222',
        'C 51 188 103 177 153 208',
        'C 112 194 65 201 28 232 Z',
      ].join(' '),
      '#283332',
      '#463F30',
      1.8,
    );

    path(
      ctx,
      'M 28 214 C 73 181 116 188 149 205',
      null,
      'rgba(213,170,96,0.65)',
      3.4,
    );

    // Upper lid.
    path(
      ctx,
      'M 39 242 C 68 218 121 219 154 238',
      null,
      'rgba(39,43,37,0.66)',
      4.4,
    );

    // Closed eyes. Shader geometry uses these exact endpoints.
    path(
      ctx,
      'M 39 244 C 71 267 121 265 154 241',
      null,
      '#151B22',
      6,
    );

    path(
      ctx,
      'M 43 247 C 76 268 120 267 150 246',
      null,
      'rgba(213,170,96,0.77)',
      2.25,
    );

    // Lower lid and cheekbone.
    path(
      ctx,
      'M 54 264 Q 101 283 144 254',
      null,
      'rgba(58,50,38,0.64)',
      3,
    );

    path(
      ctx,
      'M 62 275 Q 104 290 139 265',
      null,
      'rgba(213,170,96,0.32)',
      4,
    );

    const cheek = ctx.createRadialGradient(
      106, 295, 0,
      106, 295, 65,
    );

    cheek.addColorStop(0, 'rgba(213,170,96,0.29)');
    cheek.addColorStop(1, 'rgba(213,170,96,0)');

    ellipse(ctx, 106, 295, 65, 48, cheek);

    // Nose bridge and nostril.
    path(
      ctx,
      [
        'M 19 224',
        'C 16 271 27 295 43 312',
        'Q 49 329 24 333',
        'Q 34 320 14 317',
      ].join(' '),
      'rgba(33,40,36,0.42)',
    );

    path(
      ctx,
      'M 17 228 C 15 267 21 292 31 306',
      null,
      'rgba(213,170,96,0.66)',
      3,
    );

    path(
      ctx,
      'M 12 329 Q 27 315 41 326 Q 27 336 12 329',
      '#252B28',
    );

    // Calm half-smile.
    path(
      ctx,
      'M 0 369 Q 13 362 25 370 Q 43 375 64 363',
      null,
      '#463B2E',
      4,
    );

    path(
      ctx,
      'M 0 374 Q 34 383 61 368',
      null,
      '#282D29',
      3.5,
    );

    path(
      ctx,
      'M 0 389 Q 32 391 50 378',
      null,
      'rgba(213,170,96,0.58)',
      4,
    );

    ctx.restore();
  }

  // Nose ridge highlight.
  const bridge = ctx.createLinearGradient(236, 0, 276, 0);

  bridge.addColorStop(0, 'rgba(213,170,96,0)');
  bridge.addColorStop(0.5, 'rgba(226,198,134,0.67)');
  bridge.addColorStop(1, 'rgba(213,170,96,0)');

  path(
    ctx,
    'M 245 218 Q 252 278 233 313 Q 256 331 279 313 Q 260 278 267 218 Z',
    bridge,
  );

  ellipse(ctx, 256, 407, 32, 9, 'rgba(21,27,34,0.17)');

  // Hair cap.
  const hairShape = path(
    ctx,
    [
      'M 54 204',
      'Q 46 -14 256 -12',
      'Q 466 -14 458 204',
      'Q 421 150 357 144',
      'Q 292 132 256 143',
      'Q 185 131 125 155',
      'Q 78 171 54 204 Z',
    ].join(' '),
    '#202D30',
  );

  ctx.save();
  ctx.clip(hairShape);

  // Individual spiral curls.
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 20; col++) {
      const x = 42 + col * 23 + (row % 2) * 11.5;
      const y = 5 + row * 21;

      const curl = ctx.createRadialGradient(
        x - 3, y - 4, 1,
        x, y, 12,
      );

      curl.addColorStop(0, '#8A7950');
      curl.addColorStop(0.55, '#41493C');
      curl.addColorStop(1, '#151B22');

      circle(ctx, x, y, 12, curl);

      ctx.beginPath();

      for (let j = 0; j < 26; j++) {
        const a = j * 0.36;
        const r = j * 0.31;

        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;

        if (j === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      ctx.strokeStyle = 'rgba(213,170,96,0.48)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  ctx.restore();

  // Urna at texture coordinate (256, 183).
  const urna = ctx.createRadialGradient(254, 180, 0, 256, 183, 12);

  urna.addColorStop(0, '#F0E9D8');
  urna.addColorStop(0.32, '#D5AA60');
  urna.addColorStop(0.7, '#80633D');
  urna.addColorStop(1, '#263331');

  circle(ctx, 256, 183, 10, urna);

  ctx.restore();

  // Dissolve the chin and crown into water.
  ctx.globalCompositeOperation = 'destination-in';

  const fade = ctx.createLinearGradient(0, 0, 0, 512);

  fade.addColorStop(0, 'rgba(255,255,255,0)');
  fade.addColorStop(0.13, '#ffffff');
  fade.addColorStop(0.79, '#ffffff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 512, 512);

  return canvasTexture(canvas);
}

// -----------------------------------------------------------------------------
// Packed fracture texture
//
// R = forehead fracture
// G = mirror spiderweb
// B = independent shard displacement
// -----------------------------------------------------------------------------

function makeFractureTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  const random = randomGenerator(0xF12AC7);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);

  const count = 21;
  const angles = [];
  const rings = [];

  for (let i = 0; i < count; i++) {
    angles.push(TAU * (i + random() * 0.54) / count);
  }

  const radii = [0, 23, 49, 87, 139, 205, 295, 470, 790];

  for (let r = 0; r < radii.length; r++) {
    const ring = [];

    for (let i = 0; i < count; i++) {
      const a = angles[i] + (random() - 0.5) * 0.1;
      const distance = radii[r] * (0.82 + random() * 0.35);

      ring.push({
        x: 256 + Math.cos(a) * distance,
        y: 233 + Math.sin(a) * distance,
      });
    }

    rings.push(ring);
  }

  // Blue channel stores a constant displacement ID per shard.
  for (let r = 1; r < rings.length; r++) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;

      const polygon = [
        rings[r - 1][i],
        rings[r][i],
        rings[r][next],
        rings[r - 1][next],
      ];

      ctx.beginPath();

      for (let j = 0; j < polygon.length; j++) {
        const p = polygon[j];

        if (j === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }

      ctx.closePath();

      ctx.fillStyle = `rgb(0,0,${Math.floor(random() * 255)})`;
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Radial fractures.
  for (let i = 0; i < count; i++) {
    ctx.beginPath();

    for (let r = 0; r < rings.length; r++) {
      const p = rings[r][i];

      if (r === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }

    ctx.strokeStyle = '#00ff00';
    ctx.lineWidth = 0.8 + random() * 1.55;
    ctx.stroke();
  }

  // Broken interconnecting fractures.
  for (let r = 1; r < rings.length; r++) {
    for (let i = 0; i < count; i++) {
      if (random() < 0.34) continue;

      const a = rings[r][i];
      const b = rings[r][(i + 1) % count];

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);

      ctx.lineTo(
        (a.x + b.x) * 0.5 + (random() - 0.5) * 9,
        (a.y + b.y) * 0.5 + (random() - 0.5) * 9,
      );

      ctx.lineTo(b.x, b.y);

      ctx.strokeStyle = '#00d000';
      ctx.lineWidth = 0.65 + random() * 0.95;
      ctx.stroke();
    }
  }

  // Main golden split originating from the urna.
  let x = 256;
  let y = 183;

  ctx.strokeStyle = '#ff0000';
  ctx.lineWidth = 2.4;

  for (let i = 0; i < 21; i++) {
    const nx = x + (random() - 0.5) * 15;
    const ny = y + 6 + random() * 8;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(nx, ny);
    ctx.stroke();

    if (i % 4 === 2) {
      const direction = random() < 0.5 ? -1 : 1;

      ctx.beginPath();
      ctx.moveTo(nx, ny);

      ctx.lineTo(nx + direction * 10, ny + 5);
      ctx.lineTo(nx + direction * 17, ny + 15);
      ctx.lineTo(nx + direction * 31, ny + 19);

      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.lineWidth = 2.4;
    }

    x = nx;
    y = ny;
  }

  ctx.globalCompositeOperation = 'source-over';

  return canvasTexture(canvas, false);
}

// -----------------------------------------------------------------------------
// Geometry batching
// -----------------------------------------------------------------------------

function makeQuads(quads) {
  const positions = [];
  const uvs = [];
  const layers = [];
  const indices = [];

  for (let i = 0; i < quads.length; i++) {
    const q = quads[i];
    const base = i * 4;

    for (const vertex of q.points) {
      positions.push(...vertex);
      layers.push(q.layer ?? i);
    }

    uvs.push(
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    );

    indices.push(
      base, base + 1, base + 2,
      base, base + 2, base + 3,
    );
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );

  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(uvs, 2),
  );

  geometry.setAttribute(
    'aLayer',
    new THREE.Float32BufferAttribute(layers, 1),
  );

  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  return geometry;
}

function horizontalQuad(x0, x1, z0, z1, y, layer) {
  return {
    layer,
    points: [
      [x0, y, z1],
      [x1, y, z1],
      [x1, y, z0],
      [x0, y, z0],
    ],
  };
}

// -----------------------------------------------------------------------------
// GLSL shared utilities
// -----------------------------------------------------------------------------

function glslColor(hex) {
  const c = new THREE.Color(hex);

  return `vec3(${c.r.toFixed(7)},${c.g.toFixed(7)},${c.b.toFixed(7)})`;
}

// All authored hex colors are converted to linear working values.
const GLSL_COLORS = /* glsl */ `
  const vec3 INK   = ${glslColor(PALETTE.ink)};
  const vec3 MIST  = ${glslColor(PALETTE.mist)};
  const vec3 JADE  = ${glslColor(PALETTE.jade)};
  const vec3 RED   = ${glslColor(PALETTE.red)};
  const vec3 GOLD  = ${glslColor(PALETTE.gold)};
  const vec3 MOON  = ${glslColor(PALETTE.moon)};
  const vec3 WATER = ${glslColor(PALETTE.water)};
`;

const GLSL_COMMON = /* glsl */ `
  uniform float uTime;
  uniform float uMoodWarmth;
  uniform float uBrightness;

  uniform vec3 uMist;
  uniform vec3 uShadow;

  uniform sampler2D uNoise;

  ${GLSL_COLORS}

  float noise2(vec2 p) {
    return texture2D(uNoise, (p + 0.5) / 128.0).r;
  }

  float fbm3(vec2 p) {
    float a = noise2(p) * 0.57;

    p = mat2(1.62, 1.18, -1.18, 1.62) * p;
    a += noise2(p + 17.2) * 0.28;

    p = mat2(1.62, 1.18, -1.18, 1.62) * p;
    a += noise2(p + 39.7) * 0.15;

    return a;
  }

  float inside01(vec2 p) {
    vec2 a = step(vec2(0.0), p);
    vec2 b = step(p, vec2(1.0));

    return a.x * a.y * b.x * b.y;
  }

  // A bounded rain cell. Each drop dies before reaching its cell edge.
  float rainRing(vec2 p, float time) {
    vec2 cell = floor(p);
    vec2 local = fract(p) - 0.5;

    vec3 seed = texture2D(uNoise, (cell + 0.5) / 128.0).rgb;

    local -= (seed.xy - 0.5) * 0.34;

    float age = fract(time * 0.64 + seed.z);
    float radius = age * 0.30;

    float d = length(local) - radius;

    float envelope =
      smoothstep(0.0, 0.08, age) *
      (1.0 - smoothstep(0.55, 1.0, age));

    float ring =
      exp(-abs(d) * 95.0) *
      cos(d * 110.0);

    return ring * envelope;
  }

  float rain(vec2 p, float time) {
    float a = rainRing(p * 0.82, time);

    float b = rainRing(
      p * 1.37 + vec2(12.4, 3.7),
      time * 1.16 + 2.0
    );

    return a + b * 0.50;
  }

  float lanternStreak(
    vec2 p,
    vec2 origin,
    float width,
    float lengthScale,
    float distortion
  ) {
    vec2 d = p - origin;

    d.x += distortion;

    float column = exp(-abs(d.x) / width);
    float falloff = exp(-abs(d.y) / lengthScale);

    return column * falloff;
  }
`;

const GLSL_OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const WORLD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    vUv = uv;

    vec4 world = modelMatrix * vec4(position, 1.0);

    vWorld = world.xyz;

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BATCH_VERTEX = /* glsl */ `
  attribute float aLayer;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vLayer;

  void main() {
    vUv = uv;
    vLayer = aLayer;

    vec4 world = modelMatrix * vec4(position, 1.0);

    vWorld = world.xyz;

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// -----------------------------------------------------------------------------
// Courtyard shader
// -----------------------------------------------------------------------------

const COURTYARD_FRAGMENT = /* glsl */ `
  ${GLSL_COMMON}

  uniform sampler2D uLotus;
  uniform float uSouthWall;

  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    vec2 p = vWorld.xz;

    float t = uTime;

    float broad = fbm3(p * 0.43 + vec2(t * 0.011, 0.0));

    float puddle = smoothstep(0.39, 0.71, broad);

    float small = noise2(
      p * vec2(2.2, 5.8) +
      vec2(t * 0.055, -t * 0.12)
    );

    float drops = rain(p, t);

    float shimmer =
      smoothstep(0.53, 0.95, small) *
      (0.25 + puddle * 0.75);

    vec2 lotusUV = vec2(
      p.x / 11.8 + 0.5,
      0.5 - p.y / 11.8
    );

    float lotus =
      texture2D(uLotus, clamp(lotusUV, 0.0, 1.0)).a *
      inside01(lotusUV);

    // Broken, slightly raised glint along the engraving.
    float rim = texture2D(
      uLotus,
      clamp(lotusUV + vec2(0.0019, -0.0019), 0.0, 1.0)
    ).a * inside01(lotusUV);

    float engraving = max(rim - lotus, 0.0);

    float wobble =
      (small - 0.5) * 0.16 +
      drops * 0.025;

    float south =
      lanternStreak(
        p,
        vec2(-3.6, uSouthWall - 0.4),
        0.28,
        1.85,
        wobble
      ) +
      lanternStreak(
        p,
        vec2(3.6, uSouthWall - 0.4),
        0.28,
        1.85,
        wobble
      );

    float north =
      lanternStreak(p, vec2(-2.5, -6.0), 0.24, 1.48, wobble) +
      lanternStreak(p, vec2( 2.5, -6.0), 0.24, 1.48, wobble);

    float lantern =
      (south + north * 0.83) *
      (0.46 + small * 0.54);

    vec3 color = mix(JADE, uMist, 0.36 + puddle * 0.44);

    color *= uBrightness;

    color += uMist * shimmer * 0.23;
    color += MOON * max(drops, 0.0) * 0.095;

    color = mix(color, INK * 0.58, lotus * 0.81);

    color += JADE * engraving * 0.68;

    float lanternBoost = 0.68 + max(0.0, uMoodWarmth) * 0.92;
    color += GOLD * lantern * lanternBoost;

    float alpha =
      0.045 +
      puddle * 0.11 +
      shimmer * 0.055 +
      lotus * 0.38 +
      engraving * 0.12 +
      lantern * (0.36 + max(0.0, uMoodWarmth) * 0.22) +
      abs(drops) * 0.085;

    // Soft boundary at the courtyard edges.
    vec2 edge = min(vUv, 1.0 - vUv);

    alpha *= smoothstep(0.0, 0.014, min(edge.x, edge.y));

    gl_FragColor = vec4(color, min(alpha, 0.72));

    ${GLSL_OUTPUT}
  }
`;

// -----------------------------------------------------------------------------
// Mountain shader
// -----------------------------------------------------------------------------

const MOUNTAIN_FRAGMENT = /* glsl */ `
  ${GLSL_COMMON}

  uniform sampler2D uMountains;

  varying vec2 vUv;
  varying float vLayer;

  void main() {
    vec2 local = clamp(vUv, vec2(0.006), vec2(0.994));

    vec2 atlas = vec2(
      (local.x + vLayer) / 3.0,
      local.y
    );

    vec4 mountain = texture2D(uMountains, atlas);

    float haze = 0.47 - vLayer * 0.145;

    float driftingMist = noise2(
      vec2(
        vUv.x * 13.0 + uTime * 0.018,
        vUv.y * 4.0 + vLayer * 8.0
      )
    );

    haze += (driftingMist - 0.5) * 0.08;

    vec3 color = mix(
      mountain.rgb * uBrightness,
      uMist,
      clamp(haze, 0.0, 0.8)
    );

    color = mix(
      color,
      uShadow,
      max(-uMoodWarmth, 0.0) * 0.26
    );

    float alpha =
      mountain.a *
      (0.72 + vLayer * 0.10);

    alpha *= smoothstep(0.0, 0.035, vUv.x);
    alpha *= 1.0 - smoothstep(0.965, 1.0, vUv.x);

    gl_FragColor = vec4(color, alpha);

    ${GLSL_OUTPUT}
  }
`;

// -----------------------------------------------------------------------------
// Cloud-sea shader
// -----------------------------------------------------------------------------

const CLOUD_FRAGMENT = /* glsl */ `
  ${GLSL_COMMON}

  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vLayer;

  void main() {
    vec2 p = vWorld.xz;

    float t = uTime;

    vec2 drift = vec2(t * 0.045, -t * 0.017);

    float billow = fbm3(
      p * vec2(0.13, 0.21) + drift
    );

    float veil = fbm3(
      p * vec2(0.22, 0.08) -
      drift * 0.61 +
      vec2(18.6, 7.3)
    );

    float density = smoothstep(
      0.24,
      0.82,
      billow * 0.68 + veil * 0.45
    );

    vec3 color = mix(
      uShadow,
      uMist,
      0.48 + density * 0.49
    );

    color += MOON *
      smoothstep(0.68, 0.91, billow) *
      0.043 *
      uBrightness;

    // Camera-facing vapor edge near the cliff lip.
    float sideFade = smoothstep(
      17.3,
      20.6,
      abs(vWorld.x)
    );

    float backFade = 1.0 - smoothstep(
      -22.0,
      -17.0,
      vWorld.z
    );

    float edge = vLayer < 0.5 ? backFade : sideFade;

    float alpha = (0.58 + density * 0.36) * edge;

    alpha *= smoothstep(0.0, 0.04, vUv.y);
    alpha *= 1.0 - smoothstep(0.96, 1.0, vUv.y);

    gl_FragColor = vec4(color, alpha);

    ${GLSL_OUTPUT}
  }
`;

// -----------------------------------------------------------------------------
// Camera-edge maple shader
// -----------------------------------------------------------------------------

const MAPLE_VERTEX = /* glsl */ `
  attribute float aLayer;

  varying vec2 vUv;
  varying float vLayer;

  void main() {
    vUv = uv;
    vLayer = aLayer;

    float side = aLayer < 0.5 ? -1.0 : 1.0;

    // Leave the central 54% of the screen completely free.
    float x = side * (1.0 - uv.x * 0.46);

    float y = 1.0 - (1.0 - uv.y) * 0.52;

    gl_Position = vec4(x, y, 0.0, 1.0);
  }
`;

const MAPLE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMaples;
  uniform float uTime;
  uniform float uBrightness;

  varying vec2 vUv;
  varying float vLayer;

  void main() {
    vec2 uv = vUv;

    float weight = uv.x * (1.15 - uv.y * 0.60);

    float wave =
      sin(uTime * 0.78 + uv.y * 4.1 + vLayer * 2.6) *
      0.010;

    wave += sin(
      uTime * 1.61 + uv.x * 3.7 + vLayer
    ) * 0.0035;

    uv.x += wave * weight;
    uv.y += wave * weight * 0.71;

    uv = clamp(uv, vec2(0.008), vec2(0.992));

    vec2 atlasUV = vec2(
      (uv.x + vLayer) * 0.5,
      uv.y
    );

    // Positive mip bias gives inexpensive foreground defocus.
    vec4 leaf = texture2D(uMaples, atlasUV, 1.05);

    float feather =
      (1.0 - smoothstep(0.82, 1.0, vUv.x)) *
      smoothstep(0.0, 0.14, vUv.y);

    leaf.rgb *= 0.65 + 0.35 * uBrightness;
    leaf.a *= feather * 0.91;

    gl_FragColor = leaf;

    ${GLSL_OUTPUT}
  }
`;

// -----------------------------------------------------------------------------
// Mirror pool vertex shader
// -----------------------------------------------------------------------------

const POOL_VERTEX = /* glsl */ `
  uniform float uForegroundBand;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vAspect;

  void main() {
    vUv = uv;

    vec4 world = modelMatrix * vec4(position, 1.0);

    vWorld = world.xyz;

    vAspect =
      projectionMatrix[1][1] /
      projectionMatrix[0][0];

    if (uForegroundBand <= 0.0) {
      gl_Position = projectionMatrix * viewMatrix * world;
    } else {
      // A restrained foreground composition for the fixed HD-2D camera.
      //
      // Preserve a depth corresponding to the visible ground plane,
      // allowing opaque characters to occlude the projected water.

      vec2 ndc = vec2(
        uv.x * 2.0 - 1.0,
        -1.0 + uv.y * uForegroundBand * 2.0
      );

      vec3 ray = vec3(
        (ndc.x + projectionMatrix[2][0]) /
          projectionMatrix[0][0],

        (ndc.y + projectionMatrix[2][1]) /
          projectionMatrix[1][1],

        -1.0
      );

      float worldDirectionY = dot(
        viewMatrix[1].xyz,
        ray
      );

      float viewDepth =
        (cameraPosition.y - 0.027) /
        max(0.01, -worldDirectionY);

      vec4 projected = projectionMatrix *
        vec4(ray * viewDepth, 1.0);

      gl_Position = vec4(
        ndc,
        projected.z / projected.w,
        1.0
      );
    }
  }
`;

// -----------------------------------------------------------------------------
// Mirror pool fragment shader
// -----------------------------------------------------------------------------

const POOL_FRAGMENT = /* glsl */ `
  ${GLSL_COMMON}

  uniform sampler2D uBuddha;
  uniform sampler2D uFractures;
  uniform sampler2D uFloatingLeaf;

  uniform float uStage;
  uniform float uStageAge;
  uniform float uForegroundBand;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vAspect;

  // Completed stages persist. Newly entered stages ease in.
  float stageAmount(float stage, float duration) {
    float enabled = step(stage, uStage);
    float complete = step(stage + 0.5, uStage);

    return enabled * mix(
      smoothstep(0.0, duration, uStageAge),
      1.0,
      complete
    );
  }

  // Mirror-texture coordinates use a top-left origin.
  vec2 canvasUV(vec2 p) {
    return vec2(p.x, 1.0 - p.y);
  }

  vec3 applyGoldenEyes(vec3 base, vec2 faceUV, float opening) {
    vec2 p = faceUV * 512.0;

    float x = abs(p.x - 256.0);

    float eyeX = (x - 96.5) / 57.5;

    float lens = max(0.0, 1.0 - eyeX * eyeX);

    float closedY = 243.0 + 17.5 * lens;

    float upper = closedY - 32.0 * lens * opening;
    float lower = closedY + 7.0 * lens * opening;

    float inside =
      smoothstep(upper - 1.6, upper + 1.6, p.y) *
      (1.0 - smoothstep(lower - 1.6, lower + 1.6, p.y)) *
      (1.0 - smoothstep(0.97, 1.0, abs(eyeX)));

    vec2 irisVector = vec2(
      (x - 96.5) / 17.5,
      (p.y - 246.0) / 18.5
    );

    float radius = length(irisVector);

    float iris = 1.0 - smoothstep(0.88, 1.06, radius);

    float pupil = 1.0 - smoothstep(0.33, 0.45, radius);

    float ring = exp(-abs(radius - 0.78) * 15.0);

    float spokes =
      0.87 +
      0.13 * sin(atan(irisVector.y, irisVector.x) * 19.0);

    vec3 eyeColor = mix(
      INK,
      GOLD * (1.55 + ring * 1.35) * spokes,
      iris
    );

    eyeColor = mix(eyeColor, INK * 0.42, pupil);

    float highlight = 1.0 - smoothstep(
      0.07,
      0.18,
      length(irisVector - vec2(-0.20, -0.30))
    );

    eyeColor += MOON * highlight * 1.65;

    float aura = exp(
      -length(vec2(
        (x - 96.5) / 66.0,
        (p.y - 246.0) / 25.0
      )) * 2.1
    );

    base = mix(base, eyeColor, inside * opening);
    base += GOLD * aura * opening * 0.49;

    return base;
  }

  float moltenTears(vec2 faceUV, float amount) {
    vec2 p = faceUV * 512.0;

    float x = abs(p.x - 256.0);

    float downward = p.y - 242.0;

    float trail =
      154.0 -
      downward * 0.105 +
      sin(downward * 0.10) * 1.65 +
      sin(downward * 0.035 + uTime * 0.8) * 1.2;

    float distanceToTrail = abs(x - trail);

    float width = 1.9 +
      sin(downward * 0.18 - uTime * 1.4) * 0.38;

    float core = 1.0 - smoothstep(
      width,
      width + 1.8,
      distanceToTrail
    );

    float glow = exp(-distanceToTrail * 0.26) * 0.46;

    float endY = 125.0 * amount;

    float tearMask =
      smoothstep(-2.0, 5.0, downward) *
      (1.0 - smoothstep(endY - 8.0, endY + 4.0, downward));

    float beadY = mod(uTime * 30.0, 120.0);

    float bead = 1.0 - smoothstep(
      2.5,
      5.5,
      length(vec2(
        distanceToTrail,
        (downward - beadY) * 0.67
      ))
    );

    return (core + glow + bead * 0.78) * tearMask * amount;
  }

  vec3 driftingLeaf(vec3 water, vec2 p) {
    vec2 flow = vec2(uTime * 0.039, -uTime * 0.075);

    vec2 cellUV = (p + flow) / vec2(5.2, 3.9);

    vec2 cell = floor(cellUV);

    vec3 seed = texture2D(
      uNoise,
      (cell + vec2(28.5, 57.5)) / 128.0
    ).rgb;

    vec2 local = fract(cellUV) -
      (0.25 + seed.xy * 0.5);

    local *= vec2(5.2, 3.9);

    float angle =
      seed.z * 6.283185 +
      sin(uTime * 0.36 + seed.y * 8.0) * 0.28;

    float c = cos(angle);
    float s = sin(angle);

    local = mat2(c, -s, s, c) * local;

    float size = mix(0.30, 0.51, seed.x);

    vec2 leafUV = local / size + 0.5;

    vec4 leaf = texture2D(
      uFloatingLeaf,
      clamp(leafUV, 0.0, 1.0)
    );

    leaf.a *= inside01(leafUV);
    leaf.a *= step(0.47, seed.z);

    return mix(
      water,
      leaf.rgb * (0.67 + uBrightness * 0.33),
      leaf.a * 0.91
    );
  }

  void main() {
    vec2 p = vWorld.xz;

    float t = uTime;

    float appear = stageAmount(1.0, 0.84);
    float fracture = stageAmount(2.0, 0.63);
    float tears = stageAmount(3.0, 1.85);
    float eyes = stageAmount(4.0, 1.12);

    float shatter = step(4.5, uStage);

    float breakProgress =
      shatter *
      smoothstep(0.0, 1.48, uStageAge);

    float vanish =
      shatter *
      smoothstep(0.35, 1.75, uStageAge);

    // -----------------------------------------------------------------------
    // Deep jade water.
    // -----------------------------------------------------------------------

    float broad = fbm3(
      p * vec2(0.18, 0.32) +
      vec2(t * 0.012, -t * 0.025)
    );

    float fine = noise2(
      p * vec2(1.45, 5.5) +
      vec2(t * 0.045, -t * 0.15)
    );

    float rings = rain(p, t);

    float wave =
      (fine - 0.5) * 0.021 +
      (broad - 0.5) * 0.030 +
      rings * 0.019;

    vec3 color = mix(WATER, INK, broad);

    color += JADE * broad * 0.24 * uBrightness;

    color += uMist *
      smoothstep(0.58, 0.97, fine) *
      0.095;

    color += MOON * max(rings, 0.0) * 0.082;

    // -----------------------------------------------------------------------
    // Distorted lantern reflection columns.
    // -----------------------------------------------------------------------

    float distortion =
      (fine - 0.5) * 0.36 +
      sin(p.y * 5.5 + t) * 0.034;

    float columns =
      lanternStreak(
        p,
        vec2(-3.6, 11.85),
        0.34,
        3.55,
        distortion
      ) +
      lanternStreak(
        p,
        vec2(3.6, 11.85),
        0.34,
        3.55,
        distortion
      );

    float fragments =
      0.31 +
      0.69 * smoothstep(0.28, 0.86, fine);

    color += GOLD *
      columns *
      fragments *
      (0.46 + uMoodWarmth * 0.09);

    // -----------------------------------------------------------------------
    // Reflected monumental Buddha.
    // -----------------------------------------------------------------------

    vec2 screenUV = vec2(vUv.x, 1.0 - vUv.y);

    float faceWidth = uForegroundBand > 0.0
      ? clamp(vAspect * 1.12, 1.34, 2.85)
      : 2.18;

    vec2 faceUV = vec2(
      (screenUV.x - 0.5) * faceWidth + 0.5,
      0.16 + screenUV.y * 0.62
    );

    // Keep stage zero gently rippled while clearly legible in the obsidian mirror water.
    float distortionStrength = mix(0.72, 0.48, appear);

    faceUV.x += wave * distortionStrength;

    faceUV.y +=
      rings * 0.011 +
      sin(p.y * 8.5 + t * 0.72) * 0.0019;

    vec3 surfaceCracks = vec3(0.0);

    if (uStage > 4.5) {
      surfaceCracks = texture2D(
        uFractures,
        canvasUV(screenUV)
      ).rgb;

      float shard = surfaceCracks.b - 0.5;

      faceUV += vec2(
        shard * 0.115,
        abs(shard) * 0.145
      ) * breakProgress;
    }

    vec2 safeFace = clamp(faceUV, 0.0, 1.0);

    vec4 portrait = texture2D(
      uBuddha,
      canvasUV(safeFace),
      (1.0 - appear) * 0.45
    );

    float faceMask =
      portrait.a *
      inside01(faceUV);

    float reflection =
      mix(0.78, 0.96, appear) *
      (0.84 + broad * 0.16);

    vec3 faceColor = portrait.rgb;

    // Sculpted bronze-gold chiaroscuro clearly readable even at stage 0 calm mirror water
    faceColor *= mix(1.32, 1.58, appear);
    faceColor += GOLD * (portrait.r * 0.24 + 0.05) * faceMask;

    faceColor = mix(
      faceColor,
      JADE * 0.45,
      0.10
    );

    // Stage 2 — 金裂.
    if (uStage >= 2.0) {
      float crack = texture2D(
        uFractures,
        canvasUV(safeFace)
      ).r;

      float reveal =
        1.0 - smoothstep(
          0.35 + fracture * 0.46,
          0.38 + fracture * 0.46,
          faceUV.y
        );

      faceColor += GOLD *
        crack *
        reveal *
        fracture *
        2.18;

      vec2 urna = (faceUV - vec2(0.5, 183.0 / 512.0));

      float urnaGlow = exp(-length(urna) * 57.0);

      faceColor += GOLD *
        urnaGlow *
        (0.62 + 0.12 * sin(t * 2.3)) *
        fracture;
    }

    // Stage 3 — 泣金.
    if (uStage >= 3.0) {
      float tearsMask = moltenTears(faceUV, tears);

      faceColor += GOLD * tearsMask * 1.64;
    }

    // Stage 4 — 开眼.
    if (uStage >= 4.0) {
      faceColor = applyGoldenEyes(faceColor, faceUV, eyes);
    }

    color = mix(
      color,
      faceColor,
      faceMask * reflection * (1.0 - vanish)
    );

    // Red floating maple leaves remain above the reflection.
    color = driftingLeaf(color, p);

    // -----------------------------------------------------------------------
    // Stage 5 — 无相苏醒.
    // -----------------------------------------------------------------------

    if (uStage > 4.5) {
      float radial = length(
        (screenUV - vec2(0.5, 0.455)) *
        vec2(1.28, 1.0)
      );

      float spread =
        1.0 - smoothstep(
          breakProgress * 1.28,
          breakProgress * 1.28 + 0.065,
          radial
        );

      float crack = surfaceCracks.g * spread;

      float flash =
        smoothstep(0.0, 0.14, uStageAge) *
        (1.0 - smoothstep(0.14, 0.94, uStageAge));

      vec3 crackColor = mix(GOLD, MOON, 0.64);

      color += crackColor *
        crack *
        (0.51 + flash * 1.65);

      color += GOLD *
        exp(-radial * 8.0) *
        flash *
        0.32;
    }

    // -----------------------------------------------------------------------
    // Feather the northern edge of the projected pool into the foreground.
    // -----------------------------------------------------------------------

    float alpha = 1.0;

    if (uForegroundBand > 0.0) {
      alpha = smoothstep(0.0, 0.19, screenUV.y);

      // Retain a little underlying wet stone at the transition.
      alpha *= 0.94;
    }

    gl_FragColor = vec4(color, alpha);

    ${GLSL_OUTPUT}
  }
`;

// -----------------------------------------------------------------------------
// Public class
// -----------------------------------------------------------------------------

export class MirrorRainBackdrop {
  constructor(
    scene,
    {
      halfW = 1440 / 46 / 2,
      halfH = 920 / 46 / 2,
      wallX = 16.75,
      southWallZ = 11.4,
    } = {},
  ) {
    if (!scene?.isScene && !scene?.isObject3D) {
      throw new TypeError(
        'MirrorRainBackdrop requires a THREE.Scene or THREE.Object3D.',
      );
    }

    this.scene = scene;

    this.halfW = halfW;
    this.halfH = halfH;
    this.wallX = wallX;
    this.southWallZ = southWallZ;

    this.group = new THREE.Group();
    this.group.name = '镜雨悬刹 · Mirror Rain';

    this._textures = [];
    this._meshes = [];

    this._stage = 0;
    this._stageStart = 0;
    this._lastTime = 0;
    this._mood = null;
    this._disposed = false;

    const noise = this._trackTexture(makeNoiseTexture());

    this.uniforms = {
      uTime: { value: 0 },

      uMoodWarmth: { value: 0.12 },
      uBrightness: { value: 1 },

      uMist: {
        value: new THREE.Color(PALETTE.mist),
      },

      uShadow: {
        value: new THREE.Color(PALETTE.jade),
      },

      uNoise: { value: noise },

      uStage: { value: 0 },
      uStageAge: { value: 0 },

      // Fraction of total viewport height.
      // Zero enables physical world-space placement.
      uForegroundBand: { value: 0.18 },
    };

    this._buildCourtyard();
    this._buildMountains();
    this._buildCloudSea();
    this._buildMaples();

    this.setMood('noon');

    scene.add(this.group);
  }

  _trackTexture(texture) {
    this._textures.push(texture);
    return texture;
  }

  _addMesh({
    name,
    geometry,
    vertexShader,
    fragmentShader,
    uniforms = {},
    renderOrder = 0,
    depthTest = true,
    frustumCulled = true,
    side = THREE.FrontSide,
  }) {
    const material = new THREE.ShaderMaterial({
      name: `${name} Material`,

      uniforms: {
        ...this.uniforms,
        ...uniforms,
      },

      vertexShader,
      fragmentShader,

      transparent: true,

      depthTest,
      depthWrite: false,

      side,

      blending: THREE.NormalBlending,

      fog: false,
      toneMapped: true,
    });

    // Prevent double-sided transparent surfaces from generating two passes.
    material.forceSinglePass = true;

    const mesh = new THREE.Mesh(geometry, material);

    mesh.name = name;
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = frustumCulled;

    mesh.castShadow = false;
    mesh.receiveShadow = false;

    this.group.add(mesh);
    this._meshes.push(mesh);

    return mesh;
  }

  _buildCourtyard() {
    const width =
      Math.min(this.halfW + 1.1, this.wallX - 0.025) * 2;

    const depth =
      Math.min(this.halfH + 1.4, this.southWallZ - 0.025) * 2;

    const lotus = this._trackTexture(makeLotusTexture());

    this.courtyard = this._addMesh({
      name: '残缺莲纹 · Wet Slate',

      geometry: new THREE.PlaneGeometry(width, depth),

      vertexShader: WORLD_VERTEX,
      fragmentShader: COURTYARD_FRAGMENT,

      uniforms: {
        uLotus: { value: lotus },
        uSouthWall: { value: this.southWallZ },
      },

      renderOrder: -24,
    });

    this.courtyard.rotation.x = -Math.PI / 2;
    this.courtyard.position.y = 0.016;
  }

  _buildMountains() {
    const atlas = this._trackTexture(makeMountainAtlas());

    const layers = [
      { z: -57, width: 117, bottom: -13, top: 12 },
      { z: -41, width: 91, bottom: -11, top: 11.5 },
      { z: -25, width: 70, bottom: -9, top: 10 },
    ];

    const quads = layers.map((layer, index) => {
      const w = layer.width * 0.5;

      return {
        layer: index,

        points: [
          [-w, layer.bottom, layer.z],
          [w, layer.bottom, layer.z],
          [w, layer.top, layer.z],
          [-w, layer.top, layer.z],
        ],
      };
    });

    this.mountains = this._addMesh({
      name: '远岫 · Ink Mountains',

      geometry: makeQuads(quads),

      vertexShader: BATCH_VERTEX,
      fragmentShader: MOUNTAIN_FRAGMENT,

      uniforms: {
        uMountains: { value: atlas },
      },

      renderOrder: -40,
    });
  }

  _buildCloudSea() {
    const edge = this.wallX + 1.25;

    const quads = [
      // Rear abyss (widened for 1.5x courtyard).
      horizontalQuad(-108, 108, -82, -17, -2.5, 0),

      // West cliff.
      horizontalQuad(-104, -edge, -17, 30, -1.18, 1),

      // East cliff.
      horizontalQuad(edge, 104, -17, 30, -1.18, 2),
    ];

    this.cloudSea = this._addMesh({
      name: '云海 · Suspended Abyss',

      geometry: makeQuads(quads),

      vertexShader: BATCH_VERTEX,
      fragmentShader: CLOUD_FRAGMENT,

      renderOrder: -36,
    });
  }

  _buildMaples() {
    const atlas = this._trackTexture(makeMapleAtlas());

    // UV-driven camera-edge cards.
    // Position attributes remain valid for geometry bounds and inspection.
    const quads = [
      {
        layer: 0,

        points: [
          [-13.5, 6.2, 11.4],
          [-9.5, 6.2, 11.4],
          [-9.5, 7.8, 11.4],
          [-13.5, 7.8, 11.4],
        ],
      },
      {
        layer: 1,

        points: [
          [9.5, 6.2, 11.4],
          [13.5, 6.2, 11.4],
          [13.5, 7.8, 11.4],
          [9.5, 7.8, 11.4],
        ],
      },
    ];

    this.maples = this._addMesh({
      name: '朱枫 · Foreground Boughs',

      geometry: makeQuads(quads),

      vertexShader: MAPLE_VERTEX,
      fragmentShader: MAPLE_FRAGMENT,

      uniforms: {
        uMaples: { value: atlas },
      },

      renderOrder: 850,

      depthTest: false,
      frustumCulled: false,

      side: THREE.DoubleSide,
    });
  }

  _buildPool() {
    const startZ = this.southWallZ + 0.4;
    const endZ = this.southWallZ + 9.4;

    const width = (this.wallX - 0.25) * 2;
    const depth = endZ - startZ;

    const buddha = this._trackTexture(makeBuddhaTexture());
    const fractures = this._trackTexture(makeFractureTexture());
    const leaf = this._trackTexture(makeFloatingLeafTexture());

    this.pool = this._addMesh({
      name: '镜雨池 · Reflected Buddha',

      geometry: new THREE.PlaneGeometry(width, depth),

      vertexShader: POOL_VERTEX,
      fragmentShader: POOL_FRAGMENT,

      uniforms: {
        uBuddha: { value: buddha },
        uFractures: { value: fractures },
        uFloatingLeaf: { value: leaf },
      },

      renderOrder: -20,

      // Projected foreground can be visible outside physical geometry bounds.
      frustumCulled: false,
    });

    this.pool.rotation.x = -Math.PI / 2;

    this.pool.position.set(
      0,
      0.02,
      (startZ + endZ) * 0.5,
    );
  }

  /**
   * @param {'noon'|'dusk'|'night'} mood
   */
  setMood(mood = 'noon') {
    if (this._disposed) return this;

    const name = Object.prototype.hasOwnProperty.call(MOODS, mood)
      ? mood
      : 'noon';

    if (name === this._mood) return this;

    const config = MOODS[name];

    this._mood = name;

    this.uniforms.uMoodWarmth.value = config.warmth;
    this.uniforms.uBrightness.value = config.brightness;

    this.uniforms.uMist.value.set(config.mist);
    this.uniforms.uShadow.value.set(config.shadow);

    return this;
  }

  /**
   * Set projected foreground height as a fraction of viewport height.
   *
   * Recommended range: 0.15–0.21.
   * Use 0 for a completely physical, world-space mirror pool.
   */
  setForegroundBand(fraction = 0.18) {
    if (!Number.isFinite(fraction)) return this;

    this.uniforms.uForegroundBand.value = THREE.MathUtils.clamp(
      fraction,
      0,
      0.32,
    );

    return this;
  }

  /**
   * @param {number} t Monotonic elapsed time in seconds.
   * @param {number} stage Integer Buddha awakening stage, 0 through 5.
   * @param {'noon'|'dusk'|'night'} [mood]
   */
  update(t, stage = this._stage, mood) {
    if (this._disposed || !Number.isFinite(t)) return;

    if (mood !== undefined && mood !== this._mood) {
      this.setMood(mood);
    }

    const nextStage = Number.isFinite(stage)
      ? THREE.MathUtils.clamp(Math.floor(stage), 0, 5)
      : this._stage;

    if (nextStage !== this._stage || t < this._lastTime) {
      this._stage = nextStage;
      this._stageStart = t;
    }

    this._lastTime = t;

    this.uniforms.uTime.value = t;
    this.uniforms.uStage.value = this._stage;

    this.uniforms.uStageAge.value = Math.max(
      0,
      t - this._stageStart,
    );
  }

  get stage() {
    return this._stage;
  }

  get mood() {
    return this._mood;
  }

  dispose() {
    if (this._disposed) return;

    this._disposed = true;

    this.group.removeFromParent();

    for (const mesh of this._meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }

    for (const texture of this._textures) {
      texture.dispose();
    }

    this.group.clear();

    this._meshes.length = 0;
    this._textures.length = 0;
  }
}

export default MirrorRainBackdrop;
