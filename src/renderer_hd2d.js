// ==================== HD-2D OCTOPATH-STYLE WUXIA COURTYARD RENDERER ====================
// 2D paper-cutout Q-version cast casting real 3D diagonal shadows onto a pixel-textured
// 3D Wuxia temple courtyard diorama + Tilt-Shift miniature DOF + crisp 2D calligraphy VFX overlay.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ARENA_W, ARENA_H } from './game.js';
import { WEAPONS } from './data.js';
import {
  Q_HERO_SVGS,
  Q_ENEMY_SVGS,
  Q_WEAPON_SVGS,
  Q_PROJ_SVGS,
  PIXEL_SPRITE_URLS,
  createCalligraphyEnsoCanvas,
} from './q_sprites.js';

const WORLD_SCALE = 1 / 46; // 1480x1040 -> ~32.2 x 22.6 3D courtyard units
const HALF_W = (ARENA_W * WORLD_SCALE) * 0.5;
const HALF_H = (ARENA_H * WORLD_SCALE) * 0.5;

const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null },
    uDir: { value: new THREE.Vector2(1 / 1280, 0) },
    uFocusY: { value: 0.47 },
    uSharpBand: { value: 0.16 },
    uStrength: { value: 3.8 },
    uBokehBoost: { value: 0.65 },
    uVignette: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uDir;
    uniform float uFocusY;
    uniform float uSharpBand;
    uniform float uStrength;
    uniform float uBokehBoost;
    uniform float uVignette;
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    void main() {
      float dist = max(0.0, abs(vUv.y - uFocusY) - uSharpBand);
      float blurNorm = clamp(dist * 3.1, 0.0, 1.0);
      float blur = blurNorm * blurNorm * uStrength;

      // Highlight-weighted photographic bokeh blur: bright lanterns & background orbs bloom into creamy discs!
      float weights[9];
      weights[0] = 0.065; weights[1] = 0.095; weights[2] = 0.120; weights[3] = 0.145;
      weights[4] = 0.150;
      weights[5] = 0.145; weights[6] = 0.120; weights[7] = 0.095; weights[8] = 0.065;

      vec3 accum = vec3(0.0);
      float wSum = 0.0;
      for (int i = -4; i <= 4; i++) {
        vec4 s = texture2D(tDiffuse, vUv + uDir * float(i) * blur);
        float hi = smoothstep(0.62, 1.15, luma(s.rgb));
        float w = weights[i + 4] * (1.0 + hi * blurNorm * uBokehBoost);
        accum += s.rgb * w;
        wSum += w;
      }
      vec3 col = accum / max(0.0001, wSum);

      if (uVignette > 0.001) {
        vec2 dv = (vUv - vec2(0.5, 0.48)) * vec2(1.18, 1.05);
        float vig = smoothstep(0.38, 0.96, length(dv));
        col *= 1.0 - vig * uVignette;
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function makePixelTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export class HD2DRenderer {
  constructor(canvas3d, fxCanvas) {
    this.canvas3d = canvas3d;
    this.fxCanvas = fxCanvas;
    this.fxCtx = fxCanvas.getContext('2d');
    const isMobileLike = window.innerWidth <= 860 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.dpr = Math.min(window.devicePixelRatio || 1, isMobileLike ? 1.5 : 2);
    this.isMobileLike = isMobileLike;
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;

    this.manualMood = null; // null = auto by wave, or 'noon' | 'dusk' | 'night'
    this.activeMood = 'noon';
    this.dofEnabled = true;

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._ndc = new THREE.Vector2();
    this._hitPt = new THREE.Vector3();
    this._projV = new THREE.Vector3();

    this.initWebGL();
    this.initDecalLayer();
    this.buildCourtyardDiorama();
    this.buildCutoutMaterials();
    this.buildEntityPools();
    this.setMood('noon');
    this.resize();
  }

  // ==================== COORDINATE CONVERSIONS ====================
  toWorldX(gx) {
    return (gx - ARENA_W * 0.5) * WORLD_SCALE;
  }

  toWorldZ(gy) {
    return (gy - ARENA_H * 0.5) * WORLD_SCALE;
  }

  toGameX(wx) {
    return wx / WORLD_SCALE + ARENA_W * 0.5;
  }

  toGameY(wz) {
    return wz / WORLD_SCALE + ARENA_H * 0.5;
  }

  projectToScreen(wx, wy, wz) {
    this._projV.set(wx, wy, wz).project(this.camera);
    return {
      x: (this._projV.x * 0.5 + 0.5) * this.viewW,
      y: (-this._projV.y * 0.5 + 0.5) * this.viewH,
      visible: this._projV.z < 1.0,
    };
  }

  screenToWorld(engine, sx, sy) {
    if (!this.viewW || !this.viewH) return { x: ARENA_W * 0.5, y: ARENA_H * 0.5 };
    this._ndc.set((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1);
    this.raycaster.setFromCamera(this._ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this._hitPt);
    if (!hit) return { x: ARENA_W * 0.5, y: ARENA_H * 0.5 };
    return {
      x: Math.max(0, Math.min(ARENA_W, this.toGameX(hit.x))),
      y: Math.max(0, Math.min(ARENA_H, this.toGameY(hit.z))),
    };
  }

  // ==================== WEBGL & POST-PROCESSING ====================
  initWebGL() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas3d,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.viewW, this.viewH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#B8D2EC');
    this.scene.fog = new THREE.Fog('#C9D8E6', 38, 82);

    // Iconic Octopath narrow-FOV telephoto lens (~26 deg, ~28.5 deg diorama pitch)
    this.camera = new THREE.PerspectiveCamera(26, this.viewW / this.viewH, 0.5, 140);
    this.camera.position.set(0, 11.4, 19.6);
    this.camera.lookAt(0, 0.52, -0.55);

    // Directional sunlit shadows + cool hemisphere fill
    this.hemiLight = new THREE.HemisphereLight('#9BC3F2', '#7E6B58', 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF3DC', 2.45);
    this.sunLight.position.set(16, 26, 13);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    this.sunLight.shadow.camera.left = -24;
    this.sunLight.shadow.camera.right = 24;
    this.sunLight.shadow.camera.top = 22;
    this.sunLight.shadow.camera.bottom = -22;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Post-processing Composer: Render -> Subtle Bloom -> 2-Pass Tilt-Shift DOF -> Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.viewW, this.viewH),
      0.18,
      0.58,
      0.76
    );
    this.composer.addPass(this.bloomPass);

    this.hBlur = new ShaderPass(TiltShiftShader);
    this.hBlur.uniforms.uVignette.value = 0.0;
    this.vBlur = new ShaderPass(TiltShiftShader);
    this.vBlur.uniforms.uDir.value.set(0, 1 / Math.max(1, this.viewH));
    this.vBlur.uniforms.uVignette.value = 0.24;
    this.composer.addPass(this.hBlur);
    this.composer.addPass(this.vBlur);
    this.composer.addPass(new OutputPass());
  }

  setMood(mode) {
    this.activeMood = mode;
    if (mode === 'noon') {
      this.scene.background.set('#B8D2EC');
      this.scene.fog.color.set('#C9D8E6');
      this.sunLight.color.set('#FFF2DF');
      this.sunLight.intensity = 2.12;
      this.sunOffset = new THREE.Vector3(15, 25, 12);
      this.hemiLight.color.set('#C0C9D7');
      this.hemiLight.groundColor.set('#968778');
      this.hemiLight.intensity = 1.05;
      if (this.bloomPass) { this.bloomPass.strength = 0.15; this.bloomPass.threshold = 0.84; }
      if (this.vBlur) this.vBlur.uniforms.uVignette.value = 0.22;
      if (this.matWindow) this.matWindow.emissiveIntensity = 0.28;
      if (this.heroLight) this.heroLight.intensity = 0.55;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.12;
      if (this.dustPoints) { this.dustPoints.material.color.set('#FFF4CE'); this.dustPoints.material.opacity = 0.52; this.dustPoints.material.size = 0.22; }
      for (const l of this.lanternLights || []) {
        l.pl.intensity = 1.0;
        l.bulbMat.emissiveIntensity = 1.4;
        if (l.halo) l.halo.material.opacity = 0.16;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.color.set('#FFE9B3');
        sh.baseOpacity = 0.14;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = bk.isForeground ? 0.12 : 0.16;
      }
    } else if (mode === 'dusk') {
      this.scene.background.set('#C97B5E');
      this.scene.fog.color.set('#CC8A6E');
      this.sunLight.color.set('#FFB06E');
      this.sunLight.intensity = 2.5;
      this.sunOffset = new THREE.Vector3(24, 14, 9);
      this.hemiLight.color.set('#8476B8');
      this.hemiLight.groundColor.set('#624438');
      this.hemiLight.intensity = 0.82;
      if (this.bloomPass) { this.bloomPass.strength = 0.28; this.bloomPass.threshold = 0.74; }
      if (this.vBlur) this.vBlur.uniforms.uVignette.value = 0.34;
      if (this.matWindow) this.matWindow.emissiveIntensity = 1.35;
      if (this.heroLight) this.heroLight.intensity = 2.9;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.42;
      if (this.dustPoints) { this.dustPoints.material.color.set('#FFD47A'); this.dustPoints.material.opacity = 0.78; this.dustPoints.material.size = 0.32; }
      for (const l of this.lanternLights || []) {
        l.pl.intensity = 3.8;
        l.bulbMat.emissiveIntensity = 2.6;
        if (l.halo) l.halo.material.opacity = 0.46;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.color.set('#FFB46B');
        sh.baseOpacity = 0.20;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = bk.isForeground ? 0.34 : 0.48;
      }
    } else {
      // Signature Octopath Traveler II Moonlit Night: deep twilight indigo + crisp hero lantern + distinct upper bokeh orbs!
      this.scene.background.set('#0A1326');
      this.scene.fog.color.set('#0F1B33');
      this.sunLight.color.set('#6E9BE8');
      this.sunLight.intensity = 0.96;
      this.sunOffset = new THREE.Vector3(-14, 22, 11);
      this.hemiLight.color.set('#3E63A8');
      this.hemiLight.groundColor.set('#1B1F36');
      this.hemiLight.intensity = 0.62;
      if (this.bloomPass) { this.bloomPass.strength = 0.24; this.bloomPass.threshold = 0.78; }
      if (this.vBlur) this.vBlur.uniforms.uVignette.value = 0.52;
      if (this.matWindow) this.matWindow.emissiveIntensity = 1.12;
      if (this.heroLight) this.heroLight.intensity = 3.8;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.42;
      if (this.dustPoints) { this.dustPoints.material.color.set('#FFDF88'); this.dustPoints.material.opacity = 0.9; this.dustPoints.material.size = 0.34; }
      for (const l of this.lanternLights || []) {
        const isCandle = l.isCandle;
        l.pl.intensity = isCandle ? 2.1 : 3.6;
        l.bulbMat.emissiveIntensity = isCandle ? 2.1 : 2.5;
        if (l.halo) l.halo.material.opacity = isCandle ? 0.32 : 0.44;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.color.set('#84C2FF');
        sh.baseOpacity = 0.30;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = bk.isForeground ? 0.36 : 0.88;
      }
    }
  }

  cycleMood() {
    const order = ['noon', 'dusk', 'night'];
    const next = order[(order.indexOf(this.activeMood) + 1) % order.length];
    this.manualMood = next;
    this.setMood(next);
    return next;
  }

  // ==================== PERSISTENT INK DECAL LAYER ON 3D FLAGSTONES ====================
  initDecalLayer() {
    this.decalScale = 0.36;
    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = Math.round(ARENA_W * this.decalScale);
    this.decalCanvas.height = Math.round(ARENA_H * this.decalScale);
    this.decalCtx = this.decalCanvas.getContext('2d');
    this.decalCtx.imageSmoothingEnabled = false;

    this.decalTex = new THREE.CanvasTexture(this.decalCanvas);
    this.decalTex.colorSpace = THREE.SRGBColorSpace;
    this.decalTex.minFilter = THREE.NearestFilter;
    this.decalTex.magFilter = THREE.NearestFilter;

    const decalMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_W * WORLD_SCALE, ARENA_H * WORLD_SCALE),
      new THREE.MeshBasicMaterial({
        map: this.decalTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      })
    );
    decalMesh.rotation.x = -Math.PI / 2;
    decalMesh.position.y = 0.032;
    this.scene.add(decalMesh);
  }

  clearDecals() {
    this.decalCtx.clearRect(0, 0, this.decalCanvas.width, this.decalCanvas.height);
    this.decalTex.needsUpdate = true;
  }

  paintDecal(d) {
    const c = this.decalCtx;
    const sc = this.decalScale;
    c.save();
    c.scale(sc, sc);
    if (d.type === 'splatter') {
      c.translate(d.x, d.y);
      c.fillStyle = d.vermilion ? 'rgba(214, 51, 36, 0.22)' : 'rgba(18, 16, 15, 0.14)';
      c.beginPath();
      c.arc(0, 0, d.r * 1.1, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = d.color || 'rgba(18, 16, 15, 0.36)';
      const spikes = d.heavy ? 12 : 8;
      c.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + (d.angle || 0);
        const rad = i % 2 === 0 ? d.r * (0.65 + Math.random() * 0.75) : d.r * (0.24 + Math.random() * 0.22);
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();

      const dir = d.angle ?? Math.random() * Math.PI * 2;
      const dropCount = d.heavy ? 8 : 4;
      for (let i = 0; i < dropCount; i++) {
        const a = dir + (Math.random() - 0.5) * 1.4;
        const dd = d.r * (0.7 + Math.random() * 1.4);
        const rx = 2 + Math.random() * 3.8;
        c.save();
        c.translate(Math.cos(a) * dd, Math.sin(a) * dd);
        c.rotate(a);
        c.beginPath();
        c.ellipse(0, 0, rx * 1.7, rx * 0.75, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    } else if (d.type === 'slash') {
      c.translate(d.x, d.y);
      c.rotate(d.angle);
      const half = (d.len || 70) * 0.5;
      const maxW = (d.width || 4.8) * 0.75;
      c.fillStyle = d.color || 'rgba(18, 16, 15, 0.22)';
      c.beginPath();
      c.moveTo(-half, 2);
      c.quadraticCurveTo(0, -10 - maxW, half, 0);
      c.quadraticCurveTo(0, -10 + maxW * 0.6, -half, 2);
      c.closePath();
      c.fill();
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
    this.decalTex.needsUpdate = true;
  }

  // ==================== PIXEL-TEXTURED 3D CRIMSON MAPLE ZEN TEMPLE COURTYARD ====================
  buildCourtyardDiorama() {
    this.lanternLights = [];

    // 2. Outer mossy mountain-temple stone grounds
    const outerStoneTex = makePixelTex(64, 64, (c, w, h) => {
      c.fillStyle = '#C9BFA9';
      c.fillRect(0, 0, w, h);
      const shades = ['#BFB49C', '#D2C8B3', '#B4A990', '#96A083'];
      for (let y = 0; y < h; y += 4) {
        for (let x = 0; x < w; x += 4) {
          const n = ((x * 23 + y * 41) ^ (x * y)) & 15;
          if (n < 4) {
            c.fillStyle = shades[n];
            c.fillRect(x, y, 4, 4);
          }
        }
      }
    }, 20, 16);

    // 3. Weathered Blue-Grey Temple Flagstone Walkway (古寺青石板道)
    const flagstoneTex = makePixelTex(64, 64, (c, w, h) => {
      c.fillStyle = '#A09B8F';
      c.fillRect(0, 0, w, h);
      const stones = ['#A6A297', '#A39F94', '#A8A499', '#A19E94'];
      for (let row = 0; row < 4; row++) {
        const y = row * 16;
        const off = (row % 2) * 16;
        for (let col = -1; col < 3; col++) {
          const x = col * 32 + off;
          c.fillStyle = stones[(row * 3 + col + 8) % stones.length];
          c.fillRect(x + 1, y + 1, 30, 14);
          c.fillStyle = 'rgba(242, 236, 222, 0.12)';
          c.fillRect(x + 1, y + 1, 30, 1);
          c.fillStyle = 'rgba(44, 41, 37, 0.18)';
          c.fillRect(x, y, 32, 1);
          c.fillRect(x, y, 1, 16);
        }
      }
    }, 2.2, 7.5);

    // 4. Whitewashed Jiangnan/Zen Temple Plaster Wall with Ink Weathering (粉墙)
    const plasterWallTex = makePixelTex(64, 48, (c, w, h) => {
      c.fillStyle = '#EFE8D8';
      c.fillRect(0, 0, w, h);
      // Warm weathered paper-plaster mottling
      for (let y = 0; y < h; y += 4) {
        for (let x = 0; x < w; x += 4) {
          const n = ((x * 19 + y * 37) ^ (x + y)) & 15;
          if (n < 3) {
            c.fillStyle = n === 0 ? '#E6DEC9' : '#F5F0E3';
            c.fillRect(x, y, 4, 4);
          }
        }
      }
      // Charcoal stone plinth & rain-ink staining along bottom of wall
      c.fillStyle = '#585652';
      c.fillRect(0, h - 10, w, 10);
      c.fillStyle = '#474542';
      c.fillRect(0, h - 12, w, 2);
      for (let x = 0; x < w; x += 8) {
        c.fillStyle = 'rgba(40, 38, 35, 0.22)';
        c.fillRect(x + 2, h - 16, 4, 4);
      }
    }, 6, 1);

    // 5. Ribbed Dark Charcoal Chinese Clay Roof Tiles (黛瓦)
    const roofTileTex = makePixelTex(32, 32, (c, w, h) => {
      c.fillStyle = '#30333A';
      c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        c.fillStyle = '#42464C';
        c.fillRect(x, 0, 2, h);
        c.fillStyle = '#272A2F';
        c.fillRect(x + 2, 0, 2, h);
      }
      for (let y = 0; y < h; y += 8) {
        c.fillStyle = 'rgba(255, 250, 240, 0.1)';
        c.fillRect(0, y, w, 1);
        c.fillStyle = 'rgba(0, 0, 0, 0.22)';
        c.fillRect(0, y + 7, w, 1);
      }
    }, 10, 3);

    // 6. Warm Glowing Chinese Lattice Temple Window (古刹木格花窗)
    const windowTex = makePixelTex(32, 32, (c, w, h) => {
      c.fillStyle = '#6E1D15';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#FCE6B0';
      c.fillRect(3, 3, w - 6, h - 6);
      c.fillStyle = '#F3C574';
      c.fillRect(3, 18, w - 6, h - 21);
      c.fillStyle = '#5A1912';
      for (let x = 9; x < w - 4; x += 7) c.fillRect(x, 3, 2, h - 6);
      for (let y = 10; y < h - 4; y += 9) c.fillRect(3, y, w - 6, 2);
    }, 1, 1);

    // 7. Lacquered Vermilion Temple Wood & Dark Timber
    const redTimberTex = makePixelTex(32, 64, (c, w, h) => {
      c.fillStyle = '#7D4032';
      c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        c.fillStyle = x % 8 === 0 ? '#8E493A' : '#6C382D';
        c.fillRect(x, 0, 3, h);
      }
      for (let i = 0; i < 25; i++) {
        c.fillStyle = i % 3 === 0 ? '#A66B51' : '#61372E';
        c.fillRect((i * 13) % w, (i * 29) % h, 1, 2 + i % 6);
      }
    }, 1, 2);

    const darkWoodTex = makePixelTex(16, 32, (c, w, h) => {
      c.fillStyle = '#3B2B22';
      c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        c.fillStyle = x % 8 === 0 ? '#46342A' : '#31231B';
        c.fillRect(x, 0, 3, h);
      }
    }, 1, 2);

    // 8. Pixel-Art Autumn Maple & Zen Ink-Pine Leaf Canopies
    const makeFoliageTex = (palette) =>
      makePixelTex(32, 32, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            const dx = (x + 1 - 16) / 14;
            const dy = (y + 1 - 16) / 14;
            const d = dx * dx + dy * dy;
            const j = ((x * 19 + y * 31) % 7) / 20;
            if (d + j < 0.98) {
              const shade = dy < -0.28 ? 0 : dy < 0.2 ? 1 : dy < 0.58 ? 2 : 3;
              const pick = (shade + ((x + y) % 3 === 0 ? 1 : 0)) % palette.length;
              c.fillStyle = palette[Math.min(palette.length - 1, pick)];
              c.fillRect(x, y, 2, 2);
            }
          }
        }
      }, 1, 1);

    const mapleBrightTex = makeFoliageTex(['#BD6B4B', '#A25138', '#884435', '#61322B']);
    const mapleGoldTex = makeFoliageTex(['#C9995A', '#B77B47', '#9C5A3C', '#744235']);
    const pineLeafTex = makeFoliageTex(['#436B46', '#315436', '#223D27', '#16291B']);

    const matOuter = new THREE.MeshStandardMaterial({ map: outerStoneTex, roughness: 0.94 });
    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const texLoader = new THREE.TextureLoader();

    const loadPixelRepeatTex = (relPath, repX, repY, onReady) => {
      const url = new URL(relPath, import.meta.url).href;
      texLoader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repX, repY);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestMipmapLinearFilter;
        tex.anisotropy = maxAniso;
        onReady(tex);
      });
    };

    const matSand = new THREE.MeshStandardMaterial({ color: '#E5D8C2', roughness: 0.96 });
    loadPixelRepeatTex('../assets/karesansui-sand-px.webp', 8, 6, (sand) => {
      matSand.color.set('#FFFFFF');
      matSand.map = sand;
      matSand.needsUpdate = true;
    });

    // Crisp pixel-stepped stone-edge alphaMap so pixel flagstone border stair-steps cleanly into pixel sand!
    const pathAlphaCv = document.createElement('canvas');
    pathAlphaCv.width = 64;
    pathAlphaCv.height = 128;
    const pactx = pathAlphaCv.getContext('2d');
    pactx.imageSmoothingEnabled = false;
    pactx.fillStyle = '#000000';
    pactx.fillRect(0, 0, 64, 128);
    pactx.fillStyle = '#FFFFFF';
    pactx.fillRect(4, 0, 56, 128);
    for (let y = 0; y < 128; y += 3) {
      const nL = ((y * 7) % 3) + (Math.sin(y * 0.45) > 0.1 ? 1 : 0);
      const nR = ((y * 11) % 3) + (Math.cos(y * 0.52) > 0.1 ? 1 : 0);
      pactx.fillStyle = '#FFFFFF';
      pactx.fillRect(4 - nL, y, nL + 1, 3);
      pactx.fillRect(60, y, nR, 3);
    }
    const pathAlphaTex = new THREE.CanvasTexture(pathAlphaCv);
    pathAlphaTex.magFilter = THREE.NearestFilter;
    pathAlphaTex.minFilter = THREE.NearestFilter;

    const matFlagstone = new THREE.MeshStandardMaterial({
      map: flagstoneTex,
      alphaMap: pathAlphaTex,
      transparent: true,
      roughness: 0.88,
    });
    loadPixelRepeatTex('../assets/flagstone-moss-px.webp', 1.35, 6.2, (flag) => {
      matFlagstone.map = flag;
      matFlagstone.bumpMap = flag;
      matFlagstone.bumpScale = 0.055;
      matFlagstone.needsUpdate = true;
    });

    const matPlasterWall = new THREE.MeshStandardMaterial({ map: plasterWallTex, roughness: 0.88 });
    loadPixelRepeatTex('../assets/temple-wall-moss-px.webp', 3.4, 1, (wall) => {
      matPlasterWall.map = wall;
      matPlasterWall.bumpMap = wall;
      matPlasterWall.bumpScale = 0.045;
      matPlasterWall.needsUpdate = true;
    });

    const matRoof = new THREE.MeshStandardMaterial({ map: roofTileTex, roughness: 0.78 });
    loadPixelRepeatTex('../assets/clay-roof-tiles-px.webp', 4.6, 1.35, (roof) => {
      matRoof.map = roof;
      matRoof.bumpMap = roof;
      matRoof.bumpScale = 0.06;
      matRoof.needsUpdate = true;
    });

    const matRedTimber = new THREE.MeshStandardMaterial({ map: redTimberTex, roughness: 0.72 });
    const matDarkWood = new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.84 });
    const matStone = new THREE.MeshStandardMaterial({ color: '#7D7B74', roughness: 0.92 });
    const matStoneDark = new THREE.MeshStandardMaterial({ color: '#585650', roughness: 0.92 });
    const matGold = new THREE.MeshStandardMaterial({ color: '#E4B64B', roughness: 0.4, metalness: 0.55 });
    const matBronze = new THREE.MeshStandardMaterial({ color: '#4A4338', roughness: 0.55, metalness: 0.5 });
    this.matWindow = new THREE.MeshStandardMaterial({
      map: windowTex,
      emissiveMap: windowTex,
      emissive: new THREE.Color('#FFBE64'),
      emissiveIntensity: 0.35,
      roughness: 0.5,
    });

    const addBox = (w, h, d, mat, x, y, z, cast = true, recv = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = recv;
      this.scene.add(m);
      return m;
    };

    // --- GROUND: Outer mossy stone and pale dry-garden sand ---
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(110, 88), matOuter);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_W * WORLD_SCALE, ARENA_H * WORLD_SCALE),
      matSand
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = 0.0;
    arenaFloor.receiveShadow = true;
    this.scene.add(arenaFloor);

    // North-South Mossy Weathered Flagstone Processional Path leading straight up to the Temple Hall!
    const pathV = new THREE.Mesh(new THREE.PlaneGeometry(4.65, ARENA_H * WORLD_SCALE - 0.15), matFlagstone);
    pathV.rotation.x = -Math.PI / 2;
    pathV.position.y = 0.012;
    pathV.receiveShadow = true;
    this.scene.add(pathV);

    // Crisp 16-bit pixel-art moss clusters hugging the flagstone border + north wall foot (matching character texel density!)
    const mossPatchCv = document.createElement('canvas');
    mossPatchCv.width = 20;
    mossPatchCv.height = 20;
    const mpctx = mossPatchCv.getContext('2d');
    mpctx.imageSmoothingEnabled = false;
    const mossGrid = [
      '....................',
      '........mm..........',
      '......mMMm..........',
      '.....mMLLMm....m....',
      '....dMMLLMMm..mMm...',
      '...dMMMLLMMLmmMMm...',
      '...dMMLMMMLLMMMm....',
      '..dMMMMLLMMMMMMd....',
      '..dMLLMMMMMLLMMd....',
      '...dMMMMLLMMMMd.....',
      '....dMMMLMMMMdd.....',
      '.....ddMMMMMdd......',
      '.......ddmmdd.......',
      '....................',
      '....mm..............',
      '...mMMm....mm.......',
      '....dd....mMm.......',
      '...........d........',
      '....................',
      '....................',
    ];
    const mossCol = { d: 'rgba(54, 76, 40, 0.82)', m: 'rgba(78, 102, 54, 0.76)', M: 'rgba(98, 122, 64, 0.84)', L: 'rgba(126, 146, 78, 0.84)' };
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const ch = mossGrid[y][x];
        if (mossCol[ch]) {
          mpctx.fillStyle = mossCol[ch];
          mpctx.fillRect(x, y, 1, 1);
        }
      }
    }
    const mossPatchTex = new THREE.CanvasTexture(mossPatchCv);
    mossPatchTex.colorSpace = THREE.SRGBColorSpace;
    mossPatchTex.magFilter = THREE.NearestFilter;
    mossPatchTex.minFilter = THREE.NearestFilter;
    const mossPatchMat = new THREE.MeshStandardMaterial({
      map: mossPatchTex,
      transparent: true,
      roughness: 0.96,
      depthWrite: false,
    });
    const mossPlacements = [
      // Along left & right edges of the bluestone walkway
      [-2.25, -8.8, 1.35], [2.25, -7.2, 1.25], [-2.28, -4.1, 1.15], [2.22, -2.5, 1.3],
      [-2.24, 1.4, 1.2], [2.28, 3.2, 1.4], [-2.26, 6.4, 1.3], [2.24, 8.2, 1.25],
      // Along north stone wall foot & stairway corners
      [-6.8, -HALF_H + 0.35, 1.85], [-4.2, -HALF_H + 0.3, 1.5], [4.3, -HALF_H + 0.32, 1.65],
      [7.6, -HALF_H + 0.36, 1.9], [11.2, -HALF_H + 0.34, 1.7], [-11.5, -HALF_H + 0.34, 1.65],
    ];
    const mossPlaneGeo = new THREE.PlaneGeometry(1, 1);
    for (const [mx, mz, ms] of mossPlacements) {
      const mm = new THREE.Mesh(mossPlaneGeo, mossPatchMat);
      mm.rotation.set(-Math.PI / 2, 0, mx * 1.3 + mz * 0.7);
      mm.scale.set(ms, ms * 0.82, 1);
      mm.position.set(mx, 0.015, mz);
      mm.receiveShadow = true;
      this.scene.add(mm);
    }

    // Pixel-art dappled maple-branch canopy shadow projected gently onto the white Karesansui sand corners
    const canopyShadowCv = document.createElement('canvas');
    canopyShadowCv.width = 96;
    canopyShadowCv.height = 96;
    const csctx = canopyShadowCv.getContext('2d');
    csctx.imageSmoothingEnabled = false;
    csctx.save();
    csctx.translate(88, 9);
    csctx.fillStyle = 'rgba(26, 32, 46, 0.24)';
    const branches = [
      [[0, 0], [-26, 16], [-54, 27]],
      [[-18, 11], [-36, 35], [-50, 52]],
      [[-8, 6], [-18, 36], [-27, 62]],
      [[-28, 17], [-50, 12], [-70, 18]],
    ];
    for (const br of branches) {
      for (let k = 0; k < 28; k++) {
        const t = k / 27;
        const bx = Math.round((1 - t) * (1 - t) * br[0][0] + 2 * (1 - t) * t * br[1][0] + t * t * br[2][0]);
        const by = Math.round((1 - t) * (1 - t) * br[0][1] + 2 * (1 - t) * t * br[1][1] + t * t * br[2][1]);
        csctx.fillRect(bx, by, 2, 2);
        if (k > 5 && k % 2 === 0) {
          const ox = Math.round(Math.sin(k * 4.7) * 6);
          const oy = Math.round(Math.cos(k * 3.9) * 5);
          const sz = 3 + (k % 3);
          csctx.fillRect(bx + ox, by + oy, sz, sz);
        }
      }
    }
    csctx.restore();
    const canopyShadowTex = new THREE.CanvasTexture(canopyShadowCv);
    canopyShadowTex.magFilter = THREE.NearestFilter;
    canopyShadowTex.minFilter = THREE.NearestFilter;
    const canopyShadowMat = new THREE.MeshBasicMaterial({
      map: canopyShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const neShadow = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 9.5), canopyShadowMat);
    neShadow.rotation.x = -Math.PI / 2;
    neShadow.position.set(10.6, 0.016, -6.2);
    this.scene.add(neShadow);
    const swShadow = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 8.8), canopyShadowMat);
    swShadow.rotation.set(-Math.PI / 2, 0, Math.PI);
    swShadow.position.set(-10.8, 0.016, 6.4);
    this.scene.add(swShadow);

    // Subtle recessed Zen stone circle in the courtyard center (kept pale so it never competes with hero's Enso pickup ring)
    const centerStoneRing = new THREE.Mesh(
      new THREE.RingGeometry(4.45, 4.68, 48),
      new THREE.MeshStandardMaterial({ color: '#D6CEBC', roughness: 0.94, transparent: true, opacity: 0.19 })
    );
    centerStoneRing.rotation.x = -Math.PI / 2;
    centerStoneRing.position.y = 0.015;
    centerStoneRing.receiveShadow = true;
    this.scene.add(centerStoneRing);

    // Carved Stone Curb Border outlining the exact Karesansui arena
    addBox(ARENA_W * WORLD_SCALE + 0.6, 0.24, 0.42, matStone, 0, 0.12, -HALF_H - 0.21);
    addBox(ARENA_W * WORLD_SCALE + 0.6, 0.24, 0.42, matStone, 0, 0.12, HALF_H + 0.21);
    addBox(0.42, 0.24, ARENA_H * WORLD_SCALE + 0.6, matStone, -HALF_W - 0.21, 0.12, 0);
    addBox(0.42, 0.24, ARENA_H * WORLD_SCALE + 0.6, matStone, HALF_W + 0.21, 0.12, 0);

    // --- NORTH: GRAND CRIMSON-PILLAR ZEN TEMPLE HALL ("墨 禅 寺") ---
    const northZ = -HALF_H - 1.1;
    // Whitewashed plaster & mossy stone-base temple walls flanking the central stone stairway
    addBox(12.2, 1.95, 0.55, matPlasterWall, -10.8, 0.98, northZ);
    addBox(12.2, 1.95, 0.55, matPlasterWall, 10.8, 0.98, northZ);
    // Pitched overhanging Kawara clay tile eaves tilted slightly toward camera so tiles shine clearly!
    const addWallEave = (x) => {
      const eave = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.24, 1.38), matRoof);
      eave.position.set(x, 2.08, northZ + 0.14);
      eave.rotation.x = 0.34;
      eave.castShadow = true;
      eave.receiveShadow = true;
      this.scene.add(eave);
      // Dark clay ridge beam along roof crest
      addBox(12.8, 0.18, 0.24, matStoneDark, x, 2.34, northZ - 0.45);
    };
    addWallEave(-10.8);
    addWallEave(10.8);

    // Warm low temple veranda candles flanking the north stairway (casts cozy amber light at dusk/night!)
    const addStepCandle = (x, z) => {
      addBox(0.32, 0.1, 0.32, matStoneDark, x, 0.05, z);
      addBox(0.14, 0.34, 0.14, new THREE.MeshStandardMaterial({ color: '#EFE5CE', roughness: 0.7 }), x, 0.27, z);
      const flameMat = new THREE.MeshStandardMaterial({
        color: '#FFE699',
        emissive: '#FF8C2A',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), flameMat);
      flame.scale.set(0.85, 1.45, 0.85);
      flame.position.set(x, 0.52, z);
      this.scene.add(flame);
      const pl = new THREE.PointLight('#FF9638', 0.9, 6.2, 1.9);
      pl.position.set(x, 0.72, z + 0.18);
      this.scene.add(pl);
      this.lanternLights.push({ pl, bulbMat: flameMat, isCandle: true });
    };
    addStepCandle(-3.45, northZ + 1.05);
    addStepCandle(3.45, northZ + 1.05);
    addStepCandle(-1.75, northZ + 0.15);
    addStepCandle(1.75, northZ + 0.15);

    // 3-Step Carved Stone Temple Staircase + Raised Stone Terrace
    addBox(6.8, 0.28, 1.2, matStone, 0, 0.14, northZ + 0.5);
    addBox(6.4, 0.56, 1.2, matStone, 0, 0.28, northZ - 0.35);
    addBox(17.5, 0.92, 6.4, matStone, 0, 0.46, northZ - 3.9);
    // Staircase stone balustrades
    addBox(0.42, 0.95, 2.2, matStoneDark, -3.45, 0.48, northZ - 0.1);
    addBox(0.42, 0.95, 2.2, matStoneDark, 3.45, 0.48, northZ - 0.1);

    // Main Temple Sanctuary Body (White plaster + Vermilion Pillars + Warm Lattice Windows)
    const hallZ = northZ - 4.4;
    addBox(14.6, 4.4, 4.8, matPlasterWall, 0, 3.1, hallZ);
    // Row of iconic Chinese Vermilion Lacquered Temple Pillars across the porch!
    for (const px of [-6.8, -3.8, -1.5, 1.5, 3.8, 6.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 4.4, 10), matRedTimber);
      col.position.set(px, 3.1, hallZ + 2.85);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);
      // Carved stone column base (柱础)
      addBox(0.68, 0.24, 0.68, matStoneDark, px, 1.02, hallZ + 2.85);
    }
    // Red architrave lintel beam + golden brackets
    addBox(15.2, 0.42, 0.55, matRedTimber, 0, 5.15, hallZ + 2.85);
    addBox(15.6, 0.2, 1.5, matDarkWood, 0, 5.42, hallZ + 2.65);

    // Warm glowing lattice doors & temple windows
    addBox(2.4, 2.9, 0.16, this.matWindow, 0, 2.55, hallZ + 2.42, false, true);
    for (const wx of [-5.2, -2.65, 2.65, 5.2]) {
      addBox(1.55, 1.75, 0.14, this.matWindow, wx, 2.95, hallZ + 2.42, false, true);
    }

    // Gold-Framed Calligraphy Temple Plaque ("墨 禅 古 刹")
    const plaqueTex = makePixelTex(96, 28, (c, w, h) => {
      c.fillStyle = '#181513';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#EAB844';
      c.lineWidth = 2;
      c.strokeRect(2, 2, w - 4, h - 4);
      c.fillStyle = '#EAB844';
      c.font = 'bold 14px serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('墨 禅 古 刹', w / 2, h / 2 + 1);
    });
    addBox(2.9, 0.86, 0.16, new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.45 }), 0, 4.75, hallZ + 3.12, true, false);

    // Double-Tiered Upturned Chinese Temple Roof (重檐黛瓦飞檐 + 鎏金正脊)
    const lowerRoofGeo = new THREE.ConeGeometry(12.2, 2.4, 4);
    lowerRoofGeo.rotateY(Math.PI / 4);
    const lowerRoof = new THREE.Mesh(lowerRoofGeo, matRoof);
    lowerRoof.scale.set(1.24, 1, 0.56);
    lowerRoof.position.set(0, 6.55, hallZ + 0.5);
    lowerRoof.castShadow = true;
    lowerRoof.receiveShadow = true;
    this.scene.add(lowerRoof);

    // Upper pagoda roof tier + Golden Roof Ridge (鎏金脊饰)
    addBox(9.2, 1.35, 3.0, matRedTimber, 0, 7.65, hallZ + 0.2);
    const upperRoofGeo = new THREE.ConeGeometry(8.2, 2.1, 4);
    upperRoofGeo.rotateY(Math.PI / 4);
    const upperRoof = new THREE.Mesh(upperRoofGeo, matRoof);
    upperRoof.scale.set(1.25, 1, 0.54);
    upperRoof.position.set(0, 9.2, hallZ + 0.2);
    upperRoof.castShadow = true;
    this.scene.add(upperRoof);
    addBox(6.4, 0.24, 0.26, matGold, 0, 10.22, hallZ + 0.2);
    addBox(0.32, 0.65, 0.32, matGold, -3.25, 10.45, hallZ + 0.2);
    addBox(0.32, 0.65, 0.32, matGold, 3.25, 10.45, hallZ + 0.2);

    // Hanging Vermilion Temple Lanterns under the eaves
    const addHangingLantern = (x, y, z) => {
      addBox(0.06, 0.55, 0.06, matDarkWood, x, y + 0.45, z, false, false);
      const bMat = new THREE.MeshStandardMaterial({
        color: '#E83A24',
        emissive: '#FF4E24',
        emissiveIntensity: 1.65,
        roughness: 0.3,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), bMat);
      orb.scale.set(1, 1.18, 1);
      orb.position.set(x, y, z);
      this.scene.add(orb);
      addBox(0.32, 0.09, 0.32, matGold, x, y + 0.42, z, false, false);
      addBox(0.28, 0.09, 0.28, matGold, x, y - 0.42, z, false, false);
      const pl = new THREE.PointLight('#FF7A38', 1.3, 12, 1.7);
      pl.position.set(x, y - 0.2, z + 0.3);
      this.scene.add(pl);
      this.lanternLights.push({ pl, bulbMat: bMat });
    };
    addHangingLantern(-2.65, 4.3, hallZ + 3.05);
    addHangingLantern(2.65, 4.3, hallZ + 3.05);
    addHangingLantern(-5.3, 4.3, hallZ + 3.05);
    addHangingLantern(5.3, 4.3, hallZ + 3.05);

    // Ancient Bronze Incense Burner (古铜香炉) on the north terrace landing
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.46, 0.85, 10), matBronze);
    burner.position.set(0, 1.38, northZ - 1.35);
    burner.castShadow = true;
    this.scene.add(burner);
    addBox(1.42, 0.14, 0.2, matGold, 0, 1.75, northZ - 1.35);

    // --- FAR DISTANT MISTY SUMI-INK MOUNTAIN SILHOUETTES (远山墨影) ---
    const addMountain = (x, z, r, h, col) => {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(r, h, 7),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42 })
      );
      m.position.set(x, h * 0.42, z);
      m.scale.set(1.6, 1, 0.5);
      this.scene.add(m);
    };
    addMountain(-18, hallZ - 15, 11, 14, '#5E6C7A');
    addMountain(2, hallZ - 19, 14, 17, '#6F7E8D');
    addMountain(20, hallZ - 14, 12, 13, '#586674');

    // --- WEST & EAST: WHITEWASHED PLASTER & CHARCOAL-TILE TEMPLE CLOISTER WALLS ---
    addBox(0.55, 1.75, ARENA_H * WORLD_SCALE + 2.6, matPlasterWall, -HALF_W - 1.15, 0.88, 0);
    addBox(0.9, 0.28, ARENA_H * WORLD_SCALE + 3.0, matRoof, -HALF_W - 1.15, 1.88, 0);
    addBox(0.55, 1.75, ARENA_H * WORLD_SCALE + 2.6, matPlasterWall, HALF_W + 1.15, 0.88, 0);
    addBox(0.9, 0.28, ARENA_H * WORLD_SCALE + 3.0, matRoof, HALF_W + 1.15, 1.88, 0);

    // --- FOREGROUND SOUTH: VERMILION TEMPLE CLOISTER RAILING + CORNER STONE LANTERN ---
    const southZ = HALF_H + 1.05;
    addBox(12.2, 0.15, 0.15, matRedTimber, -9.4, 0.78, southZ);
    addBox(12.2, 0.1, 0.1, matRedTimber, -9.4, 0.38, southZ);
    addBox(12.2, 0.15, 0.15, matRedTimber, 9.4, 0.78, southZ);
    addBox(12.2, 0.1, 0.1, matRedTimber, 9.4, 0.38, southZ);
    for (let x = -15.2; x <= 15.2; x += 1.9) {
      if (Math.abs(x) < 2.6) continue;
      addBox(0.18, 0.96, 0.18, matRedTimber, x, 0.48, southZ);
      addBox(0.24, 0.1, 0.24, matGold, x, 0.98, southZ);
    }
    // Foreground corner Zen garden rocks & low temple roof corner (creamy blurred depth framing!)
    addBox(4.2, 1.45, 4.2, matPlasterWall, 13.4, 0.72, southZ + 3.2);
    addBox(4.8, 0.35, 4.8, matRoof, 13.4, 1.62, southZ + 3.2);
    const zenRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), matStoneDark);
    zenRock.scale.set(1.4, 0.75, 1.1);
    zenRock.position.set(-12.2, 0.55, southZ + 2.2);
    zenRock.castShadow = true;
    this.scene.add(zenRock);

    // --- CARVED STONE TEMPLE LANTERNS (石灯笼) ---
    const addStoneLantern = (x, z, tall = true) => {
      const h = tall ? 2.1 : 1.35;
      addBox(0.62, 0.24, 0.62, matStone, x, 0.12, z);
      addBox(0.26, h, 0.26, matStone, x, h * 0.5 + 0.1, z);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#FF7036',
        emissive: '#FF5A24',
        emissiveIntensity: 1.55,
        roughness: 0.3,
      });
      addBox(0.44, 0.48, 0.44, bulbMat, x, h + 0.34, z, false, false);
      const capGeo = new THREE.ConeGeometry(0.66, 0.42, 4);
      capGeo.rotateY(Math.PI / 4);
      const cap = new THREE.Mesh(capGeo, matStoneDark);
      cap.position.set(x, h + 0.76, z);
      cap.castShadow = true;
      this.scene.add(cap);
      const pl = new THREE.PointLight('#FF8B44', 1.15, 12, 1.7);
      pl.position.set(x, h + 0.45, z);
      this.scene.add(pl);
      this.lanternLights.push({ pl, bulbMat });
    };
    addStoneLantern(-4.5, northZ + 0.95, true);
    addStoneLantern(4.5, northZ + 0.95, true);
    addStoneLantern(-HALF_W - 0.5, -4.6, true);
    addStoneLantern(HALF_W + 0.5, -4.6, true);
    addStoneLantern(-HALF_W - 0.5, 5.4, true);
    addStoneLantern(HALF_W + 0.5, 5.4, true);
    addStoneLantern(-4.2, southZ + 0.85, false);

    // --- BLAZING AUTUMN CRIMSON MAPLES & ANCIENT INK PINES ---
    const addTree = (x, z, leafTex, scale = 1) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * scale, 0.3 * scale, 2.6 * scale, 6),
        matDarkWood
      );
      trunk.position.y = 1.3 * scale;
      trunk.rotation.z = (x < 0 ? -0.1 : 0.1);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      g.add(trunk);

      const leafMat = new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.44,
        side: THREE.DoubleSide,
        roughness: 0.86,
      });
      const puffs = [
        [0, 3.1, 0, 2.8], [-1.05, 2.45, 0.45, 2.15], [1.05, 2.55, 0.35, 2.15],
        [-0.45, 2.75, -0.55, 2.3], [0.55, 3.55, 0.2, 1.95], [0, 2.2, 0.82, 1.85],
      ];
      for (const [px, py, pz, ps] of puffs) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(ps * scale, ps * scale), leafMat);
        card.position.set(px * scale, py * scale, pz * scale);
        card.rotation.x = -0.24;
        card.castShadow = true;
        card.receiveShadow = true;
        g.add(card);
      }
      this.scene.add(g);
    };
    // Ochre and russet maples frame the courtyard.
    addTree(-HALF_W - 2.1, -6.8, mapleBrightTex, 1.45);
    addTree(HALF_W + 2.1, -6.4, mapleGoldTex, 1.4);
    addTree(-HALF_W - 2.0, 2.6, mapleGoldTex, 1.45);
    addTree(HALF_W + 2.2, 3.4, mapleBrightTex, 1.4);
    addTree(-10.8, northZ - 2.2, mapleBrightTex, 1.3);
    addTree(11.0, northZ - 2.0, pineLeafTex, 1.35);
    addTree(-15.0, southZ + 2.6, mapleBrightTex, 1.25); // Foreground left maple overhang!

    // --- 17x18 PIXEL-ART MAPLE LEAVES (User Reference Style + Wuxia Ink-Vermilion Palettes) ---
    const MAPLE_GRID = [
      '........O........',
      '.......ORO.......',
      '....OO.OMO.OO....',
      '....ORORARORO....',
      '....ORMAARMRO....',
      'OO..OORAYAROO..OO',
      'OROO.ORMYMRO.OORO',
      'ORMROORRYRROORMRO',
      '.ORAMMRRYRRMMARO.',
      '.ORRYAARYRAAYRRO.',
      'ORMMRAYMYMYARMMRO',
      '.OORRRMYYYMRRROO.',
      '...ORMMMYMMMRO...',
      '..ORMMROMORMMRO..',
      '..OOOOO.S.OOOOO..',
      '........B........',
      '.......BS........',
      '......SS.........',
    ];
    const MAPLE_PALS = [
      // 朱砂赤枫 (Wuxia Vermilion)
      { O: '#56362E', R: '#9D4836', M: '#B86040', A: '#C77B4C', Y: '#D19960', S: '#4A3025', B: '#78533A' },
      // 古刹丹枫 (Temple Deep Crimson)
      { O: '#4D302B', R: '#834434', M: '#A25942', A: '#B96D4D', Y: '#CB9164', S: '#423027', B: '#6B4733' },
      // 落日霜金 (Autumn Sunset Amber-Gold)
      { O: '#5C3E2E', R: '#9E623D', M: '#B97A4C', A: '#C89259', Y: '#D7AE70', S: '#503628', B: '#7D5537' },
      // 醉墨绛红 (Dusk Claret-Crimson)
      { O: '#483136', R: '#7B4848', M: '#9B5851', A: '#B37358', Y: '#C58B60', S: '#3B2D2E', B: '#65453B' },
    ];

    const makePixelMapleMat = (pal) => {
      const cols = MAPLE_GRID[0].length;
      const rows = MAPLE_GRID.length;
      const cv = document.createElement('canvas');
      cv.width = cols + 2;
      cv.height = rows + 2;
      const c = cv.getContext('2d');
      c.imageSmoothingEnabled = false;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const ch = MAPLE_GRID[y][x];
          if (ch !== '.' && pal[ch]) {
            c.fillStyle = pal[ch];
            c.fillRect(x + 1, y + 1, 1, 1);
          }
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.needsUpdate = true;
      return new THREE.MeshBasicMaterial({
        map: tex,
        alphaTest: 0.4,
        transparent: true,
        side: THREE.DoubleSide,
      });
    };

    const mapleMats = MAPLE_PALS.map((pal) => makePixelMapleMat(pal));

    // Crisp 17x18 outlined pixel-art maple leaf card (matching aspect ratio 19:20)
    const leafGeo = new THREE.PlaneGeometry(0.56, 0.59);

    this.mapleLeaves = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(leafGeo, mapleMats[i % mapleMats.length]);
      const sc = 0.82 + Math.random() * 0.42;
      m.scale.set(sc, sc, sc);
      m.position.set((Math.random() - 0.5) * 38, 0.6 + Math.random() * 8.5, (Math.random() - 0.5) * 28);
      m.castShadow = true;
      this.scene.add(m);
      this.mapleLeaves.push({
        m,
        vx: 0.42 + Math.random() * 0.52,
        vy: -(0.32 + Math.random() * 0.32),
        vz: 0.14 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
        spinSpd: 1.1 + Math.random() * 1.4,
      });
    }

    // Scattered fallen pixel maple leaves resting peacefully on the Karesansui courtyard edges
    const fallenGeo = new THREE.PlaneGeometry(0.48, 0.50);
    for (let i = 0; i < 30; i++) {
      const edgeSide = i % 4;
      let fx = 0;
      let fz = 0;
      if (edgeSide === 0) { fx = (Math.random() - 0.5) * 28; fz = -HALF_H + 0.5 + Math.random() * 2.2; }
      else if (edgeSide === 1) { fx = -HALF_W + 0.6 + Math.random() * 3.0; fz = (Math.random() - 0.5) * 20; }
      else if (edgeSide === 2) { fx = HALF_W - 0.6 - Math.random() * 3.0; fz = (Math.random() - 0.5) * 20; }
      else { fx = (Math.random() - 0.5) * 26; fz = HALF_H - 0.5 - Math.random() * 2.2; }
      const fm = new THREE.Mesh(fallenGeo, mapleMats[i % mapleMats.length]);
      const sc = 0.78 + Math.random() * 0.42;
      fm.scale.set(sc, sc, 1);
      fm.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      fm.position.set(fx, 0.022, fz);
      this.scene.add(fm);
    }

    // --- OCTOPATH TRAVELER II OPTICAL ATMOSPHERE: BOKEH APERTURE ORBS, VOLUMETRIC LIGHT SHAFTS & FIREFLIES ---
    // 1. Photographic f/1.4 Circular Aperture Bokeh Disc Texture (soft luminous disc + crisp optical rim)
    const bokehCv = document.createElement('canvas');
    bokehCv.width = 128;
    bokehCv.height = 128;
    const bkctx = bokehCv.getContext('2d');
    const bkGrad = bkctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    bkGrad.addColorStop(0.0, 'rgba(255, 248, 224, 0.72)');
    bkGrad.addColorStop(0.68, 'rgba(255, 228, 168, 0.64)');
    bkGrad.addColorStop(0.84, 'rgba(255, 236, 188, 0.86)'); // Authentic lens bokeh outer ring!
    bkGrad.addColorStop(0.93, 'rgba(255, 206, 130, 0.28)');
    bkGrad.addColorStop(1.0, 'rgba(255, 190, 100, 0.0)');
    bkctx.fillStyle = bkGrad;
    bkctx.fillRect(0, 0, 128, 128);
    this.bokehTex = new THREE.CanvasTexture(bokehCv);
    this.bokehTex.colorSpace = THREE.SRGBColorSpace;

    // Soft warm glow halo texture (for lanterns, hero personal lantern & fireflies)
    const haloCv = document.createElement('canvas');
    haloCv.width = 128;
    haloCv.height = 128;
    const hctx = haloCv.getContext('2d');
    const hGrad = hctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    hGrad.addColorStop(0.0, 'rgba(255, 246, 206, 1.0)');
    hGrad.addColorStop(0.28, 'rgba(255, 198, 104, 0.56)');
    hGrad.addColorStop(0.62, 'rgba(255, 148, 56, 0.18)');
    hGrad.addColorStop(1.0, 'rgba(255, 120, 40, 0.0)');
    hctx.fillStyle = hGrad;
    hctx.fillRect(0, 0, 128, 128);
    this.warmHaloTex = new THREE.CanvasTexture(haloCv);
    this.warmHaloTex.colorSpace = THREE.SRGBColorSpace;

    // Attach soft additive lens halos to existing temple lanterns & veranda candles!
    for (const l of this.lanternLights || []) {
      const hm = new THREE.SpriteMaterial({
        map: this.warmHaloTex,
        color: '#FFB85C',
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(hm);
      sp.position.copy(l.pl.position);
      const hs = l.isCandle ? 1.05 : 1.75;
      sp.scale.set(hs, hs, 1);
      this.scene.add(sp);
      l.halo = sp;
    }

    // 2. Background & Foreground 3D Circular Bokeh Orbs (crisp distinct f/1.4 lens circles visible above the north wall eaves!)
    this.bokehGroup = new THREE.Group();
    this.scene.add(this.bokehGroup);
    this.bokehOrbs = [];
    const bokehPalette = ['#FFD486', '#FFA94D', '#FFEBB8', '#FFC06E', '#FFE09E', '#A4CEFF'];
    // Clustered distinct circular aperture bokeh discs sitting right behind the north eaves & distant temple hills!
    const bgBokehSpecs = [
      // Top-right distant temple town window pairs (iconic Octopath Traveler II bokeh silhouette!)
      [5.4, 2.75, northZ - 1.4, 0.62, 0], [6.2, 2.78, northZ - 1.5, 0.58, 2],
      [7.4, 3.35, northZ - 2.0, 0.92, 1], [8.5, 3.28, northZ - 2.1, 0.85, 0],
      [9.6, 2.90, northZ - 1.7, 0.72, 3], [10.4, 2.86, northZ - 1.7, 0.66, 2],
      [6.8, 3.85, northZ - 2.4, 0.88, 4], [11.5, 3.55, northZ - 2.2, 1.05, 1],
      [12.7, 3.10, northZ - 1.9, 0.78, 0], [8.1, 2.48, northZ - 1.2, 0.52, 2],
      [10.9, 2.52, northZ - 1.3, 0.55, 0], [4.5, 3.25, northZ - 1.9, 0.68, 4],
      // Top-left distant village & moonlight bokeh orbs
      [-5.3, 2.82, northZ - 1.5, 0.64, 0], [-6.1, 2.80, northZ - 1.5, 0.58, 2],
      [-7.4, 3.40, northZ - 2.1, 0.94, 1], [-8.6, 3.22, northZ - 2.0, 0.82, 0],
      [-9.8, 2.85, northZ - 1.6, 0.70, 5], [-10.8, 3.50, northZ - 2.2, 0.98, 3],
      [-6.8, 3.80, northZ - 2.4, 0.84, 4], [-12.2, 3.05, northZ - 1.8, 0.74, 0],
      [-4.4, 3.15, northZ - 1.8, 0.60, 2], [-8.0, 2.46, northZ - 1.2, 0.50, 1],
    ];
    for (let i = 0; i < bgBokehSpecs.length; i++) {
      const [bx, by, bz, sc, ci] = bgBokehSpecs[i];
      const mat = new THREE.SpriteMaterial({
        map: this.bokehTex,
        color: bokehPalette[ci % bokehPalette.length],
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(bx, by, bz);
      sp.scale.set(sc, sc, 1);
      this.bokehGroup.add(sp);
      this.bokehOrbs.push({
        sp,
        mat,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        baseScale: sc,
        baseOpacity: 0.2,
        phase: i * 1.17,
        isForeground: false,
      });
    }
    // 4 soft large foreground out-of-focus bokeh orbs framing bottom corners
    const fgBokehSpecs = [
      [-8.2, 0.9, 8.8, 2.6, 1], [-5.8, 0.65, 9.5, 1.9, 0],
      [7.8, 0.85, 8.6, 2.8, 1], [5.4, 0.6, 9.4, 1.8, 2],
    ];
    for (let i = 0; i < fgBokehSpecs.length; i++) {
      const [bx, by, bz, sc, ci] = fgBokehSpecs[i];
      const mat = new THREE.SpriteMaterial({
        map: this.bokehTex,
        color: bokehPalette[ci % bokehPalette.length],
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(bx, by, bz);
      sp.scale.set(sc, sc, 1);
      this.bokehGroup.add(sp);
      this.bokehOrbs.push({
        sp,
        mat,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        baseScale: sc,
        baseOpacity: 0.15,
        phase: 20 + i * 1.9,
        isForeground: true,
      });
    }

    // 3. Diagonal Volumetric Light Shafts (Golden God Rays by Day, Ethereal Misty Blue Moonlight by Night!)
    const shaftCv = document.createElement('canvas');
    shaftCv.width = 256;
    shaftCv.height = 512;
    const shctx = shaftCv.getContext('2d');
    const shGradX = shctx.createLinearGradient(0, 0, 256, 0);
    shGradX.addColorStop(0.0, 'rgba(255,255,255,0)');
    shGradX.addColorStop(0.28, 'rgba(255,255,255,0.45)');
    shGradX.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    shGradX.addColorStop(0.72, 'rgba(255,255,255,0.45)');
    shGradX.addColorStop(1.0, 'rgba(255,255,255,0)');
    shctx.fillStyle = shGradX;
    shctx.fillRect(0, 0, 256, 512);
    shctx.globalCompositeOperation = 'destination-in';
    const shGradY = shctx.createLinearGradient(0, 0, 0, 512);
    shGradY.addColorStop(0.0, 'rgba(255,255,255,0)');
    shGradY.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    shGradY.addColorStop(0.72, 'rgba(255,255,255,0.42)');
    shGradY.addColorStop(1.0, 'rgba(255,255,255,0)');
    shctx.fillStyle = shGradY;
    shctx.fillRect(0, 0, 256, 512);
    const shaftTex = new THREE.CanvasTexture(shaftCv);
    this.lightShafts = [];
    this.shaftGroup = new THREE.Group();
    this.scene.add(this.shaftGroup);
    const shaftConfigs = [
      { x: -5.2, y: 4.8, z: -4.2, w: 5.4, h: 15.5, rotZ: -0.42, phase: 0.2 },
      { x: -0.6, y: 5.2, z: -2.4, w: 6.8, h: 16.5, rotZ: -0.38, phase: 1.7 },
      { x: 4.4, y: 4.6, z: -3.6, w: 5.0, h: 14.8, rotZ: -0.40, phase: 3.1 },
      { x: -9.5, y: 4.5, z: -1.8, w: 4.6, h: 14.2, rotZ: -0.44, phase: 4.6 },
    ];
    for (const sc of shaftConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        color: '#FFE9B3',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sc.w, sc.h), mat);
      m.position.set(sc.x, sc.y, sc.z);
      m.rotation.set(-0.18, 0.08, sc.rotZ);
      this.shaftGroup.add(m);
      this.lightShafts.push({ m, mat, baseOpacity: 0.14, phase: sc.phase });
    }

    // 4. Floating Glowing Dust Motes (Day) / Shimmering Golden Fireflies (Dusk & Night)
    const dustCount = 96;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 38;
      dustPos[i * 3 + 1] = 0.45 + Math.random() * 5.8;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        map: this.warmHaloTex,
        color: '#FFF4CE',
        size: 0.26,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.dustPoints);
  }

  // ==================== 2D PIXEL PAPER-CUTOUT MATERIALS (16-BIT OCTOPATH Q-CHIBI CAST) ====================
  buildCutoutMaterials() {
    this.cutoutMats = {};
    this.flashMats = {};
    this.weaponMats = {};

    const makePixelCutout = (key, imgUrl, needFlash, targetMap, basicUnlit = false, frameCount = 1) => {
      const dummyCv = document.createElement('canvas');
      dummyCv.width = 2;
      dummyCv.height = 2;
      const dummyTex = new THREE.CanvasTexture(dummyCv);
      dummyTex.colorSpace = THREE.SRGBColorSpace;
      dummyTex.magFilter = THREE.NearestFilter;
      dummyTex.minFilter = THREE.NearestFilter;

      const mat = basicUnlit
        ? new THREE.MeshBasicMaterial({
            map: dummyTex,
            alphaTest: 0.38,
            transparent: true,
            side: THREE.DoubleSide,
          })
        : new THREE.MeshStandardMaterial({
            map: dummyTex,
            emissive: new THREE.Color('#FFFFFF'),
            emissiveMap: dummyTex,
            emissiveIntensity: 0.24,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 0.82,
            metalness: 0.04,
          });
      mat.userData.frameCount = frameCount;
      targetMap[key] = mat;

      let flashMat = null;
      if (needFlash) {
        flashMat = new THREE.MeshBasicMaterial({
          map: dummyTex,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        flashMat.userData.frameCount = frameCount;
        this.flashMats[key] = flashMat;
      }

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 128;
        const h = img.naturalHeight || 128;
        const baseCv = document.createElement('canvas');
        baseCv.width = w;
        baseCv.height = h;
        const bctx = baseCv.getContext('2d');
        bctx.imageSmoothingEnabled = false;
        bctx.drawImage(img, 0, 0, w, h);

        // Fresh CanvasTexture avoids WebGL2 texStorage2D immutable-size rejection when loaded after Frame 1!
        const freshTex = new THREE.CanvasTexture(baseCv);
        freshTex.colorSpace = THREE.SRGBColorSpace;
        freshTex.magFilter = THREE.NearestFilter;
        freshTex.minFilter = THREE.NearestFilter;
        freshTex.wrapS = THREE.ClampToEdgeWrapping;
        freshTex.wrapT = THREE.ClampToEdgeWrapping;
        freshTex.needsUpdate = true;

        mat.map = freshTex;
        if (!basicUnlit) mat.emissiveMap = freshTex;
        mat.needsUpdate = true;

        if (needFlash && flashMat) {
          const flashCv = document.createElement('canvas');
          flashCv.width = w;
          flashCv.height = h;
          const fctx = flashCv.getContext('2d');
          fctx.imageSmoothingEnabled = false;
          fctx.drawImage(img, 0, 0, w, h);
          fctx.globalCompositeOperation = 'source-in';
          fctx.fillStyle = key.startsWith('hero_') ? '#D65B45' : '#E6D4B4';
          fctx.fillRect(0, 0, w, h);
          const freshFlashTex = new THREE.CanvasTexture(flashCv);
          freshFlashTex.colorSpace = THREE.SRGBColorSpace;
          freshFlashTex.magFilter = THREE.NearestFilter;
          freshFlashTex.minFilter = THREE.NearestFilter;
          freshFlashTex.wrapS = THREE.ClampToEdgeWrapping;
          freshFlashTex.wrapT = THREE.ClampToEdgeWrapping;
          freshFlashTex.needsUpdate = true;
          flashMat.map = freshFlashTex;
          flashMat.needsUpdate = true;
        }
        dummyTex.dispose();
      };
      img.src = imgUrl;
    };

    for (const id of Object.keys(Q_HERO_SVGS)) {
      const animUrl = PIXEL_SPRITE_URLS[`hero_${id}_anim`] || PIXEL_SPRITE_URLS[`hero_${id}`];
      const frames = PIXEL_SPRITE_URLS[`hero_${id}_anim`] ? 8 : 1;
      makePixelCutout(`hero_${id}`, animUrl, true, this.cutoutMats, false, frames);
      if (PIXEL_SPRITE_URLS[`hero_${id}_idle`]) {
        makePixelCutout(`hero_${id}_idle`, PIXEL_SPRITE_URLS[`hero_${id}_idle`], true, this.cutoutMats, false, 8);
      }
    }
    for (const id of Object.keys(Q_ENEMY_SVGS)) {
      const animUrl = PIXEL_SPRITE_URLS[`${id}_anim`] || PIXEL_SPRITE_URLS[id];
      const frames = PIXEL_SPRITE_URLS[`${id}_anim`] ? 8 : 1;
      makePixelCutout(id, animUrl, true, this.cutoutMats, false, frames);
    }
    // Reuse imp & brute materials cleanly for mini & elite
    this.cutoutMats.mini = this.cutoutMats.imp;
    this.flashMats.mini = this.flashMats.imp;
    this.cutoutMats.elite = this.cutoutMats.brute;
    this.flashMats.elite = this.flashMats.brute;

    for (const id of Object.keys(Q_WEAPON_SVGS)) {
      makePixelCutout(id, PIXEL_SPRITE_URLS[`wp_${id}`], false, this.weaponMats);
    }

    this.projCutoutMats = {};
    // 16-bit pixel pickups (gold coin & jade healing gourd)
    makePixelCutout('pickup_gold', PIXEL_SPRITE_URLS.pk_gold, false, this.projCutoutMats, true);
    makePixelCutout('pickup_heal', PIXEL_SPRITE_URLS.pk_heal, false, this.projCutoutMats, true);

    const projSpec = [
      ['slug', Q_PROJ_SVGS.slug, 180, 88],
      ['needle', Q_PROJ_SVGS.needle, 180, 78],
      ['talisman', Q_PROJ_SVGS.talisman, 164, 88],
      ['chakram', Q_PROJ_SVGS.chakram, 128, 128],
      ['orb', Q_PROJ_SVGS.orb, 160, 98],
      ['crescent', Q_PROJ_SVGS.crescent, 116, 116],
      ['droplet_ink', Q_PROJ_SVGS.droplet_ink, 96, 68],
      ['droplet_purple', Q_PROJ_SVGS.droplet_purple, 96, 68],
      ['enemy_bullet', Q_PROJ_SVGS.enemy_bullet, 140, 82],
      ['orbital_bead', Q_PROJ_SVGS.orbital_bead, 96, 96],
    ];
    for (const [key, svg, w, h] of projSpec) {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const tctx = cv.getContext('2d');
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      // Use MeshBasicMaterial with alphaTest so crisp ink projectiles pop vividly even in night/shadow!
      this.projCutoutMats[key] = new THREE.MeshBasicMaterial({
        map: tex,
        alphaTest: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
      });
      const sized = svg.replace('<svg ', `<svg width="${w}" height="${h}" `);
      const img = new Image();
      img.onload = () => {
        tctx.clearRect(0, 0, w, h);
        tctx.drawImage(img, 0, 0, w, h);
        tex.needsUpdate = true;
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
    }
  }

  // ==================== POOLED 3D SCENE ENTITIES ====================
  buildEntityPools() {
    this.unitPlaneGeo = new THREE.PlaneGeometry(1, 1);

    // Classic Octopath HD-2D sprite geometry trick:
    // 1) Point vertex normals upward + slightly camera-ward (0, 0.92, 0.39) so 2D sprites receive cohesive ground-matched lighting (no flat cardboard glare!).
    // 2) Keep positive triangle winding for BOTH left & right facing via mirrored UVs (unitSpriteGeoL vs unitSpriteGeoR),
    //    so facing left never flips gl_FrontFacing normals!
    const makeOctopathSpriteGeo = (flipU, flipV = false, frameIdx = 0, frameCount = 1) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const normAttr = geo.attributes.normal;
      for (let i = 0; i < normAttr.count; i++) {
        normAttr.setXYZ(i, 0, 0.92, 0.39);
      }
      normAttr.needsUpdate = true;
      if (flipU || flipV || frameCount > 1) {
        const uvAttr = geo.attributes.uv;
        const u0 = frameIdx / frameCount;
        const u1 = (frameIdx + 1) / frameCount;
        for (let i = 0; i < uvAttr.count; i++) {
          const rawU = uvAttr.getX(i);
          uvAttr.setX(i, flipU ? (u1 - rawU * (u1 - u0)) : (u0 + rawU * (u1 - u0)));
          if (flipV) uvAttr.setY(i, 1 - uvAttr.getY(i));
        }
        uvAttr.needsUpdate = true;
      }
      return geo;
    };
    this.unitSpriteGeoR = makeOctopathSpriteGeo(false, false, 0, 1);
    this.unitSpriteGeoL = makeOctopathSpriteGeo(true, false, 0, 1);
    this.unitSpriteGeoFlipV = makeOctopathSpriteGeo(false, true, 0, 1);
    // 4-frame (monsters) & 8-frame (PixelLab heroes) per-entity UV geometries with positive winding + upward normals!
    this.unitAnimGeoR = [0, 1, 2, 3].map((f) => makeOctopathSpriteGeo(false, false, f, 4));
    this.unitAnimGeoL = [0, 1, 2, 3].map((f) => makeOctopathSpriteGeo(true, false, f, 4));
    this.unitAnim8GeoR = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => makeOctopathSpriteGeo(false, false, f, 8));
    this.unitAnim8GeoL = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => makeOctopathSpriteGeo(true, false, f, 8));

    // Soft elliptical Contact AO Shadow puddle grounding every character & monster solidly onto flagstones/sand!
    const aoCv = document.createElement('canvas');
    aoCv.width = 64;
    aoCv.height = 64;
    const aoCtx = aoCv.getContext('2d');
    const aoGrad = aoCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
    aoGrad.addColorStop(0.0, 'rgba(18, 15, 12, 0.64)');
    aoGrad.addColorStop(0.42, 'rgba(18, 15, 12, 0.42)');
    aoGrad.addColorStop(0.75, 'rgba(18, 15, 12, 0.14)');
    aoGrad.addColorStop(1.0, 'rgba(18, 15, 12, 0.0)');
    aoCtx.fillStyle = aoGrad;
    aoCtx.fillRect(0, 0, 64, 64);
    const contactShadowTex = new THREE.CanvasTexture(aoCv);
    contactShadowTex.colorSpace = THREE.SRGBColorSpace;
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.94,
    });
    const makeContactShadow = (sx, sy) => {
      const m = new THREE.Mesh(this.unitPlaneGeo, this.contactShadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.024;
      m.scale.set(sx, sy, 1);
      m.renderOrder = 1;
      return m;
    };

    // 1. Hero Cutout + Contact AO Shadow + Flash + Shield Ring + Enso Dry-Brush Range Ring
    this.heroGroup = new THREE.Group();
    this.scene.add(this.heroGroup);

    this.heroContactShadow = makeContactShadow(1.32, 0.74);
    this.heroGroup.add(this.heroContactShadow);

    this.heroMesh = new THREE.Mesh(this.unitSpriteGeoR, this.cutoutMats.hero_wanderer);
    this.heroMesh.scale.set(1.72, 1.72, 1);
    this.heroMesh.rotation.x = -0.14;
    this.heroMesh.castShadow = true;
    this.heroMesh.receiveShadow = true;
    this.heroGroup.add(this.heroMesh);

    this.heroFlashMesh = new THREE.Mesh(this.unitSpriteGeoR, this.flashMats.hero_wanderer);
    this.heroFlashMesh.scale.set(1.74, 1.74, 1);
    this.heroFlashMesh.rotation.x = -0.14;
    this.heroFlashMesh.position.z = 0.03;
    this.heroFlashMesh.visible = false;
    this.heroGroup.add(this.heroFlashMesh);

    // Octopath Traveler II Personal Warm Hero Lantern Light + Subtle Waist Halo (keeps hero face crisp!)
    this.heroLight = new THREE.PointLight('#FFB65C', 0.55, 9.5, 1.65);
    this.heroLight.position.set(0.32, 0.92, 0.48);
    this.heroGroup.add(this.heroLight);

    this.heroLanternHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.warmHaloTex,
        color: '#FFC670',
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.heroLanternHalo.position.set(0.52, 0.48, -0.06);
    this.heroLanternHalo.scale.set(0.88, 0.88, 1);
    this.heroGroup.add(this.heroLanternHalo);

    // Golden shield ring on ground around hero
    this.heroShieldRing = new THREE.Mesh(
      new THREE.RingGeometry(0.74, 0.86, 32),
      new THREE.MeshBasicMaterial({ color: '#EAB844', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.heroShieldRing.rotation.x = -Math.PI / 2;
    this.heroShieldRing.position.y = 0.06;
    this.heroShieldRing.visible = false;
    this.heroGroup.add(this.heroShieldRing);

    // Approved 款 1 High-Contrast Dry-Brush Enso Ring lying flat on the 3D flagstones!
    this.ensoRingSize = 520;
    this.ensoRingRadius = 186;
    const ensoCanvas = createCalligraphyEnsoCanvas(this.ensoRingSize, this.ensoRingRadius);
    const ensoTex = new THREE.CanvasTexture(ensoCanvas);
    ensoTex.colorSpace = THREE.SRGBColorSpace;
    this.ensoMat = new THREE.MeshBasicMaterial({
      map: ensoTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ensoMesh = new THREE.Mesh(this.unitPlaneGeo, this.ensoMat);
    this.ensoMesh.rotation.x = -Math.PI / 2;
    this.ensoMesh.position.y = 0.052;
    this.ensoMesh.renderOrder = 2;
    this.heroGroup.add(this.ensoMesh);

    // Title Screen decorative showcase allies (visible only while state === 'title' — animated 8-frame idle breeze!)
    this.titleShowcase = new THREE.Group();
    const s1 = new THREE.Mesh(this.unitAnim8GeoR[0], this.cutoutMats.hero_wanderer_idle || this.cutoutMats.hero_wanderer);
    s1.scale.set(2.60, 2.60, 1); s1.position.set(0, 1.24, 0.4); s1.rotation.x = -0.14; s1.castShadow = true; s1.receiveShadow = true;
    const s2 = new THREE.Mesh(this.unitAnim8GeoR[0], this.cutoutMats.hero_mystic_idle || this.cutoutMats.hero_mystic);
    s2.scale.set(2.56, 2.56, 1); s2.position.set(-2.5, 1.22, -0.6); s2.rotation.x = -0.14; s2.castShadow = true; s2.receiveShadow = true;
    const s3 = new THREE.Mesh(this.unitAnim8GeoL[0], this.cutoutMats.hero_zealot_idle || this.cutoutMats.hero_zealot);
    s3.scale.set(2.56, 2.56, 1); s3.position.set(2.5, 1.22, -0.6); s3.rotation.x = -0.14; s3.castShadow = true; s3.receiveShadow = true;
    const sh1 = makeContactShadow(1.36, 0.76); sh1.position.set(0, 0.024, 0.4);
    const sh2 = makeContactShadow(1.26, 0.70); sh2.position.set(-2.5, 0.024, -0.6);
    const sh3 = makeContactShadow(1.34, 0.74); sh3.position.set(2.5, 0.024, -0.6);
    this.titleShowcase.add(s1, s2, s3, sh1, sh2, sh3);
    this.scene.add(this.titleShowcase);

    // 2. Orbiting Wuxia Weapons Pool (6)
    this.weaponPool = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.unitSpriteGeoR, this.weaponMats.katana);
      m.castShadow = true;
      m.rotation.x = -0.14;
      m.visible = false;
      this.scene.add(m);
      this.weaponPool.push(m);
    }

    // 3. Dash Afterimage Pool (14)
    this.afterimagePool = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(this.unitPlaneGeo, mat);
      m.rotation.x = -0.14;
      m.visible = false;
      this.scene.add(m);
      this.afterimagePool.push(m);
    }

    // 4. Enemy Pool (95)
    this.enemyPool = [];
    const ringGeo = new THREE.RingGeometry(0.88, 1.0, 28);
    const eliteRingMat = new THREE.MeshBasicMaterial({ color: '#EAB844', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const bossRingMat = new THREE.MeshBasicMaterial({ color: '#E23728', transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    this._eliteRingMat = eliteRingMat;
    this._bossRingMat = bossRingMat;

    for (let i = 0; i < 95; i++) {
      const g = new THREE.Group();
      const contactShadow = makeContactShadow(1.0, 0.58);

      const body = new THREE.Mesh(this.unitSpriteGeoR, this.cutoutMats.imp);
      body.rotation.x = -0.14;
      body.castShadow = true;
      body.receiveShadow = true;

      const flash = new THREE.Mesh(this.unitSpriteGeoR, this.flashMats.imp);
      flash.rotation.x = -0.14;
      flash.position.z = 0.03;
      flash.visible = false;

      const wrath = new THREE.Mesh(ringGeo, eliteRingMat);
      wrath.rotation.x = -Math.PI / 2;
      wrath.position.y = 0.05;
      wrath.visible = false;

      g.add(contactShadow, body, flash, wrath);
      g.visible = false;
      this.scene.add(g);
      this.enemyPool.push({ g, contactShadow, body, flash, wrath });
    }

    // 5. Blasted Corpses Pool (28)
    this.corpsePool = [];
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(this.unitPlaneGeo, mat);
      m.rotation.x = -0.5;
      m.visible = false;
      this.scene.add(m);
      this.corpsePool.push(m);
    }

    // 6. Pickups Pool (85 — crisp 2D Wuxia Golden Square-Hole Coins & Crimson Healing Gourds!)
    this.pickupPool = [];
    for (let i = 0; i < 85; i++) {
      const m = new THREE.Mesh(this.unitPlaneGeo, this.projCutoutMats.pickup_gold);
      m.rotation.x = -0.14;
      m.castShadow = true;
      m.visible = false;
      this.scene.add(m);
      this.pickupPool.push(m);
    }

    // 7. Player Projectiles Pool (220 — crisp 2D Wuxia crossbow bolts, talismans, chakrams, fireballs!)
    this.projPool = [];
    for (let i = 0; i < 220; i++) {
      const m = new THREE.Mesh(this.unitPlaneGeo, this.projCutoutMats.slug);
      m.castShadow = true;
      m.visible = false;
      this.scene.add(m);
      this.projPool.push(m);
    }

    // 8. Enemy Bullets Pool (110 — high-contrast crimson Demon-Eye Fire Orbs!)
    this.enemyBulletPool = [];
    for (let i = 0; i < 110; i++) {
      const m = new THREE.Mesh(this.unitPlaneGeo, this.projCutoutMats.enemy_bullet);
      m.castShadow = true;
      m.visible = false;
      this.scene.add(m);
      this.enemyBulletPool.push(m);
    }

    // 9. Orbitals (2 golden-vermilion Taiji prayer beads)
    this.orbitalMeshes = [
      new THREE.Mesh(this.unitPlaneGeo, this.projCutoutMats.orbital_bead),
      new THREE.Mesh(this.unitPlaneGeo, this.projCutoutMats.orbital_bead),
    ];
    for (const om of this.orbitalMeshes) {
      om.rotation.x = -0.14;
      om.scale.set(0.68, 0.68, 1);
      om.castShadow = true;
      om.visible = false;
      this.scene.add(om);
    }

    // 10. 3D Bouncing Shards & Particles Pool (180)
    const shardGeo = new THREE.TetrahedronGeometry(0.16, 0);
    this.shardMatInk = new THREE.MeshBasicMaterial({ color: '#161412' });
    this.shardMatRed = new THREE.MeshBasicMaterial({ color: '#E23728' });
    this.shardMatGold = new THREE.MeshBasicMaterial({ color: '#EAB844' });
    this.shardPool = [];
    for (let i = 0; i < 180; i++) {
      const m = new THREE.Mesh(shardGeo, this.shardMatInk);
      m.visible = false;
      this.scene.add(m);
      this.shardPool.push(m);
    }
  }

  resize() {
    const isMobileLike = window.innerWidth <= 860 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.dpr = Math.min(window.devicePixelRatio || 1, isMobileLike ? 1.5 : 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;

    const aspect = this.viewW / Math.max(1, this.viewH);
    this.camera.aspect = aspect;
    // Widen FOV gracefully on narrow portrait phones so the courtyard arena stays comfortably readable!
    this.camera.fov = aspect < 1.0 ? Math.min(44, 26 / Math.pow(aspect, 0.58)) : 26;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.viewW, this.viewH);
    this.composer.setSize(this.viewW, this.viewH);
    this.hBlur.uniforms.uDir.value.set(1 / Math.max(1, this.viewW), 0);
    this.vBlur.uniforms.uDir.value.set(0, 1 / Math.max(1, this.viewH));

    this.fxCanvas.width = Math.floor(this.viewW * this.dpr);
    this.fxCanvas.height = Math.floor(this.viewH * this.dpr);
  }

  // ==================== MAIN RENDER TICK ====================
  render(engine) {
    // Sync auto wave atmosphere unless manually overridden
    if (!this.manualMood && engine.state === 'playing') {
      const desired = engine.wave >= 7 ? 'night' : engine.wave >= 4 ? 'dusk' : 'noon';
      if (desired !== this.activeMood) this.setMood(desired);
    }

    const t = engine.elapsed || performance.now() * 0.001;
    const isTitle = !engine.player || engine.state === 'title';

    // 1. Update Camera & Sun Shadow Frustum
    if (isTitle) {
      this.titleShowcase.visible = true;
      this.heroGroup.visible = false;
      // Smooth 8-frame PixelLab idle breeze on Title Screen diorama heroes (staggered phase!)
      for (let i = 0; i < 3; i++) {
        const mesh = this.titleShowcase.children[i];
        const fi = Math.floor(t * 6.5 + i * 2.7) & 7;
        const targetGeo = i === 2 ? this.unitAnim8GeoL[fi] : this.unitAnim8GeoR[fi];
        if (mesh.geometry !== targetGeo) mesh.geometry = targetGeo;
      }
      const swayX = Math.sin(t * 0.25) * 2.2;
      this.camera.position.set(swayX, 9.8, 18.8);
      this.camera.lookAt(swayX * 0.5, 0.65, -0.8);
      this.sunLight.position.set(this.sunOffset.x, this.sunOffset.y, this.sunOffset.z);
      this.sunLight.target.position.set(0, 0, 0);
      this.hideAllPools();
    } else {
      this.titleShowcase.visible = false;
      this.heroGroup.visible = true;
      const p = engine.player;
      const px = this.toWorldX(engine.camera.x);
      const pz = this.toWorldZ(engine.camera.y);
      const zoom = engine.camera.zoom || 1;
      const shakeX = ((engine.camera.punchX || 0) + (engine.camera.shake > 0 ? (Math.random() - 0.5) * engine.camera.shake * 2 : 0)) * WORLD_SCALE;
      const shakeZ = ((engine.camera.punchY || 0) + (engine.camera.shake > 0 ? (Math.random() - 0.5) * engine.camera.shake * 2 : 0)) * WORLD_SCALE;

      // Softly clamp camera so courtyard framing stays balanced near borders
      const camTargetX = Math.max(-HALF_W + 4.5, Math.min(HALF_W - 4.5, px));
      const camTargetZ = Math.max(-HALF_H + 3.2, Math.min(HALF_H - 2.6, pz));
      const distScale = 1 / Math.max(0.85, zoom);

      // Lower ~28.5 deg Octopath miniature-stage camera angle for dramatic depth while preserving clear dodging readability
      this.camera.position.set(
        camTargetX + shakeX,
        11.4 * distScale,
        camTargetZ + 19.6 * distScale + shakeZ
      );
      this.camera.lookAt(camTargetX + shakeX * 0.5, 0.52, camTargetZ - 0.55);

      // Keep high-res shadow frustum centered around active hero zone!
      this.sunLight.position.set(
        camTargetX + this.sunOffset.x,
        this.sunOffset.y,
        camTargetZ + this.sunOffset.z
      );
      this.sunLight.target.position.set(camTargetX, 0, camTargetZ);

      // Gentle X-only parallax for horizon bokeh orbs (keeping Z anchored cleanly behind north eaves!)
      if (this.bokehGroup) {
        this.bokehGroup.position.set(camTargetX * 0.45, 0, 0);
      }
      if (this.shaftGroup) {
        this.shaftGroup.position.set(camTargetX * 0.65, 0, camTargetZ * 0.65);
      }

      this.syncHero(engine, t);
      this.syncWeapons(engine, t);
      this.syncOrbitals(engine);
      this.syncEnemiesAndCorpses(engine, t);
      this.syncPickupsAndProjectiles(engine, t);
    }

    // Animate Octopath bokeh orbs (gentle breathing & lens twinkle), volumetric light shafts, hero lantern & fireflies!
    for (const bk of this.bokehOrbs || []) {
      const pulse = 0.84 + 0.16 * Math.sin(t * 1.45 + bk.phase);
      bk.mat.opacity = bk.baseOpacity * pulse;
      bk.sp.position.y = bk.baseY + Math.sin(t * 0.7 + bk.phase) * 0.10;
    }
    for (const sh of this.lightShafts || []) {
      sh.mat.opacity = sh.baseOpacity * (0.82 + 0.18 * Math.sin(t * 0.85 + sh.phase));
    }
    if (this.heroLanternHalo && this.heroLight) {
      const flick = 0.92 + 0.08 * Math.sin(t * 7.5) + 0.04 * Math.cos(t * 13.2);
      this.heroLanternHalo.scale.setScalar(0.88 * flick);
    }

    // Gentle floating sunlit dust / night fireflies + fluttering autumn crimson maple leaves!
    this.dustPoints.rotation.y = t * 0.022;
    this.dustPoints.position.y = Math.sin(t * 0.6) * 0.22;
    for (const lf of this.mapleLeaves || []) {
      const sway = Math.sin(t * 2.1 + lf.phase);
      lf.m.position.x += (lf.vx + sway * 0.45) * 0.016;
      lf.m.position.y += (lf.vy + Math.cos(t * 2.1 + lf.phase) * 0.08) * 0.016;
      lf.m.position.z += (lf.vz + Math.cos(t * 1.5 + lf.phase) * 0.22) * 0.016;
      // Natural aerodynamic autumn-leaf glide & gentle flip (not frantic spin!)
      lf.m.rotation.x = -0.9 + Math.sin(t * lf.spinSpd + lf.phase) * 0.75;
      lf.m.rotation.y = t * (lf.spinSpd * 0.65) + lf.phase;
      lf.m.rotation.z = sway * 0.65;
      if (lf.m.position.y < 0.08) {
        lf.m.position.y = 8.2 + Math.random() * 1.5;
        lf.m.position.x = (Math.random() - 0.5) * 38;
        lf.m.position.z = (Math.random() - 0.5) * 28;
      }
    }

    // 2. Render 3D HD-2D Scene with Bloom + Tilt-Shift DOF
    this.composer.render();

    // 3. Render Crisp 2D Projected Calligraphy VFX Overlay (slashes, beams, HP bars, popups, reticle)
    this.renderCalligraphyOverlay(engine, isTitle);
  }

  hideAllPools() {
    for (const m of this.weaponPool) m.visible = false;
    for (const m of this.afterimagePool) m.visible = false;
    for (const e of this.enemyPool) e.g.visible = false;
    for (const c of this.corpsePool) c.visible = false;
    for (const pk of this.pickupPool) pk.visible = false;
    for (const pr of this.projPool) pr.visible = false;
    for (const eb of this.enemyBulletPool) eb.visible = false;
    for (const om of this.orbitalMeshes) om.visible = false;
    for (const sh of this.shardPool) sh.visible = false;
  }

  // ==================== SYNC 3D POOLS WITH ENGINE STATE ====================
  syncHero(engine, t) {
    const p = engine.player;
    const moving = Math.hypot(p.vx, p.vy) > 18;
    const baseKey = `hero_${engine.charDef?.id || engine.selectedCharId || 'wanderer'}`;
    const hKey = (!moving && this.cutoutMats[`${baseKey}_idle`]) ? `${baseKey}_idle` : baseKey;
    const mat = this.cutoutMats[hKey] || this.cutoutMats.hero_wanderer;
    const fmat = this.flashMats[hKey] || this.flashMats.hero_wanderer;
    if (this.heroMesh.material !== mat) this.heroMesh.material = mat;
    if (this.heroFlashMesh.material !== fmat) this.heroFlashMesh.material = fmat;

    const hx = this.toWorldX(p.x);
    const hz = this.toWorldZ(p.y);
    this.heroGroup.position.set(hx, 0, hz);

    const fc = mat.userData.frameCount || 1;
    // Silky-smooth 8-frame PixelLab v3 walk (~11.6 fps) when moving & 8-frame breeze idle (~6.8 fps) when standing!
    const frameIdx = moving
      ? (Math.floor(p.walkPhase / 1.12) & (fc - 1))
      : (hKey.endsWith('_idle') ? (Math.floor(t * 6.8) & (fc - 1)) : 0);

    // PixelLab frames already bake natural vertical walk bob & cloth flow -> keep mesh rock-steady on Contact AO shadow!
    const hop = 0;
    const tilt = 0;
    const faceDir = p.faceDir ?? (Math.cos(p.facing) < -0.1 ? -1 : 1);
    const heroGeo = fc === 8
      ? (faceDir < 0 ? this.unitAnim8GeoL[frameIdx] : this.unitAnim8GeoR[frameIdx])
      : fc === 4
        ? (faceDir < 0 ? this.unitAnimGeoL[frameIdx] : this.unitAnimGeoR[frameIdx])
        : (faceDir < 0 ? this.unitSpriteGeoL : this.unitSpriteGeoR);
    if (this.heroMesh.geometry !== heroGeo) this.heroMesh.geometry = heroGeo;
    if (this.heroFlashMesh.geometry !== heroGeo) this.heroFlashMesh.geometry = heroGeo;
    const heroH = 2.54;
    const sqX = p.squash * heroH;
    const sqY = Math.max(0.62, 2 - p.squash) * heroH;

    const invulnPulse = p.invuln > 0 && Math.floor(t * 20) % 2 === 0 && p.dashTime <= 0;
    this.heroMesh.visible = true;
    this.heroMesh.position.y = 1.21 + hop;
    this.heroMesh.rotation.z = tilt;
    this.heroMesh.scale.set(sqX, sqY, 1);

    // Grounding Contact AO Shadow directly beneath hero's boots
    this.heroContactShadow.scale.set(1.24, 0.68, 1);

    if (p.hitFlash > 0 || invulnPulse) {
      this.heroFlashMesh.visible = true;
      this.heroFlashMesh.position.y = this.heroMesh.position.y;
      this.heroFlashMesh.rotation.z = tilt;
      this.heroFlashMesh.scale.set(sqX * 1.01, sqY * 1.01, 1);
      fmat.opacity = p.hitFlash > 0 ? Math.min(0.85, p.hitFlash * 3.2) : 0.34;
    } else {
      this.heroFlashMesh.visible = false;
    }

    this.heroShieldRing.visible = p.shield > 0;
    if (p.shield > 0) this.heroShieldRing.rotation.z = t * 1.4;

    // Sync Enso Dry-Brush Ring 1:1 with exact coin-pickup magnet range (ALL characters!)
    // Centerline sits at ensoRingRadius (186px of 520px canvas); paired with coin edge (+14px in game.js),
    // coins snap toward the hero the instant their rim touches the ink ring!
    const s = engine.computedStats || {};
    const pickupRange = Math.max(60, s.pickupRange || 95);
    const hasPullingCoin = (engine.pickups || []).some((pk) => pk.magnet);
    const rWorld = pickupRange * WORLD_SCALE;
    const drawW = (this.ensoRingSize / this.ensoRingRadius) * rWorld;
    this.ensoMesh.scale.set(drawW, drawW, 1);
    this.ensoMesh.rotation.z = -t * 0.22;
    this.ensoMat.opacity = hasPullingCoin ? 0.68 : 0.36;

    // Dash afterimages
    const aList = engine.afterimages || [];
    for (let i = 0; i < this.afterimagePool.length; i++) {
      const m = this.afterimagePool[i];
      if (i < aList.length) {
        const ai = aList[i];
        m.visible = true;
        if (m.geometry !== heroGeo) m.geometry = heroGeo;
        m.material.map = mat.map;
        m.material.opacity = ai.alpha * 0.38;
        m.position.set(this.toWorldX(ai.x), 1.20, this.toWorldZ(ai.y));
        m.scale.set(heroH * 0.96, heroH * 0.96, 1);
      } else {
        m.visible = false;
      }
    }
  }

  syncWeapons(engine, t) {
    const sizeTable = {
      katana: [1.18, 1.18],
      flintlock: [1.14, 1.14],
      talisman: [1.10, 1.10],
      chakram: [1.02, 1.02],
      spear: [1.34, 1.34],
      staff: [1.26, 1.26],
    };
    const wList = engine.weapons || [];
    for (let i = 0; i < this.weaponPool.length; i++) {
      const m = this.weaponPool[i];
      if (i < wList.length && wList[i].wx !== undefined) {
        const w = wList[i];
        const mat = this.weaponMats[w.id] || this.weaponMats.katana;
        if (m.material !== mat) m.material = mat;
        m.visible = true;

        const kickX = Math.cos(w.angle) * w.kick;
        const kickY = Math.sin(w.angle) * w.kick;
        const wx = this.toWorldX(w.wx + kickX);
        const wz = this.toWorldZ(w.wy + kickY);
        const bob = Math.sin(t * 4.2 + i * 1.4) * 0.08;
        m.position.set(wx, 0.9 + bob, wz);

        const [sw, sh] = sizeTable[w.id] || [1.18, 1.18];
        if (w.id === 'chakram') {
          if (m.geometry !== this.unitSpriteGeoR) m.geometry = this.unitSpriteGeoR;
          m.rotation.z = -t * 7.5;
          m.scale.set(sw, sh, 1);
        } else if (w.id === 'talisman') {
          if (m.geometry !== this.unitSpriteGeoR) m.geometry = this.unitSpriteGeoR;
          m.rotation.z = Math.sin(t * 5 + w.uid) * 0.14;
          m.scale.set(sw, sh, 1);
        } else {
          // 16-bit pixel weapons are drawn natively at +45 deg (top-right); offset by -/+45 deg to align with aim!
          const flipY = Math.cos(w.angle) < 0 ? -1 : 1;
          const wGeo = flipY < 0 ? this.unitSpriteGeoFlipV : this.unitSpriteGeoR;
          if (m.geometry !== wGeo) m.geometry = wGeo;
          m.rotation.z = -w.angle + (flipY < 0 ? Math.PI * 0.25 : -Math.PI * 0.25);
          m.scale.set(sw, sh, 1);
        }
      } else {
        m.visible = false;
      }
    }
  }

  syncOrbitals(engine) {
    const show = engine.mutations.has('orbitals');
    const p = engine.player;
    for (let i = 0; i < this.orbitalMeshes.length; i++) {
      const om = this.orbitalMeshes[i];
      om.visible = show;
      if (show) {
        const ang = engine.orbitalAngle + (i / 2) * Math.PI * 2;
        om.position.set(
          this.toWorldX(p.x + Math.cos(ang) * 74),
          0.75,
          this.toWorldZ(p.y + Math.sin(ang) * 74)
        );
      }
    }
  }

  syncEnemiesAndCorpses(engine, t) {
    const sizeTable = {
      mini: 1.15,
      imp: 1.54,
      spitter: 1.72,
      dasher: 2.08,
      mitosis: 1.72,
      brute: 2.52,
      elite: 2.90,
      boss: 3.72,
    };

    const eList = engine.enemies || [];
    for (let i = 0; i < this.enemyPool.length; i++) {
      const slot = this.enemyPool[i];
      if (i < eList.length) {
        const e = eList[i];
        slot.g.visible = true;

        const jMag = e.hitJitter > 0 ? Math.min(7.5, e.hitJitter * 68) * WORLD_SCALE : 0;
        const jx = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
        const jz = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
        slot.g.position.set(this.toWorldX(e.x) + jx, 0, this.toWorldZ(e.y) + jz);

        const mat = this.cutoutMats[e.kind] || this.cutoutMats.imp;
        const fmat = this.flashMats[e.kind] || this.flashMats.imp;
        if (slot.body.material !== mat) slot.body.material = mat;
        if (slot.flash.material !== fmat) slot.flash.material = fmat;

        const h = sizeTable[e.kind] || 1.4;
        const faceLeft = engine.player.x < e.x ? -1 : 1;
        const sq = e.squash || 1;
        const isFloat = e.kind === 'spitter' || e.kind === 'mitosis' || e.kind === 'boss';
        const efc = mat.userData.frameCount || 1;
        // Independent per-enemy 8-frame PixelLab v3 animation driven by e.spin (organic staggered swarm motion!)
        const animSpeed = (e.kind === 'dasher' && e.dashTime > 0) ? 6.4 : isFloat ? 3.8 : 4.6;
        const eFrame = Math.floor(Math.abs(e.spin) * animSpeed) & (efc - 1);

        // PixelLab v3 frames already bake natural stride bob/hover -> keep grounded monsters planted cleanly on AO shadow!
        const bob = isFloat ? (0.14 + Math.sin(e.spin * 2.0) * 0.07) : 0;
        const wob = 0;

        const sx = sq * h;
        const sy = Math.max(0.54, 2 - sq) * h;
        const enemyGeo = efc === 8
          ? (faceLeft < 0 ? this.unitAnim8GeoL[eFrame] : this.unitAnim8GeoR[eFrame])
          : efc === 4
            ? (faceLeft < 0 ? this.unitAnimGeoL[eFrame] : this.unitAnimGeoR[eFrame])
            : (faceLeft < 0 ? this.unitSpriteGeoL : this.unitSpriteGeoR);
        if (slot.body.geometry !== enemyGeo) slot.body.geometry = enemyGeo;
        if (slot.flash.geometry !== enemyGeo) slot.flash.geometry = enemyGeo;
        slot.body.position.y = h * 0.46 + bob;
        slot.body.rotation.z = wob;
        slot.body.scale.set(sx, sy, 1);

        // Grounding Contact AO Shadow directly underneath each monster's feet
        const aoFoot = (isFloat ? 0.56 : 0.72) * h * Math.max(0.68, 1 - bob * 0.52);
        slot.contactShadow.scale.set(aoFoot, aoFoot * 0.56, 1);

        if (e.hitFlash > 0) {
          slot.flash.visible = true;
          slot.flash.position.y = slot.body.position.y;
          slot.flash.rotation.z = wob;
          slot.flash.scale.set(sx * 1.01, sy * 1.01, 1);
          slot.flash.material.opacity = e.hitFlash > 0.08 ? 0.52 : 0.24;
        } else {
          slot.flash.visible = false;
        }

        if (e.kind === 'elite' || e.kind === 'boss') {
          slot.wrath.visible = true;
          slot.wrath.material = e.kind === 'boss' ? this._bossRingMat : this._eliteRingMat;
          const wr = e.radius * WORLD_SCALE * 1.45;
          slot.wrath.scale.set(wr, wr, 1);
          slot.wrath.rotation.z = e.spin * 0.7;
        } else {
          slot.wrath.visible = false;
        }
      } else {
        slot.g.visible = false;
      }
    }

    // Blasted tumbling corpses
    const cList = engine.corpses || [];
    for (let i = 0; i < this.corpsePool.length; i++) {
      const m = this.corpsePool[i];
      if (i < cList.length) {
        const c = cList[i];
        const u = Math.max(0, c.life / c.maxLife);
        const mat = this.cutoutMats[c.kind] || this.cutoutMats.imp;
        const cfc = mat.userData.frameCount || 1;
        const cGeo = cfc === 8 ? this.unitAnim8GeoR[0] : cfc === 4 ? this.unitAnimGeoR[0] : this.unitPlaneGeo;
        if (m.geometry !== cGeo) m.geometry = cGeo;
        m.visible = true;
        m.material.map = mat.map;
        m.material.opacity = u * 0.88;
        const sz = (sizeTable[c.kind] || 1.35) * (0.85 + u * 0.2);
        m.position.set(this.toWorldX(c.x), 0.35 * u + 0.1, this.toWorldZ(c.y));
        m.rotation.z = c.rot;
        m.scale.set(sz * (1.2 - u * 0.2), sz * (0.8 + u * 0.2), 1);
      } else {
        m.visible = false;
      }
    }
  }

  syncPickupsAndProjectiles(engine, t) {
    // Pickups (Golden Square-Hole Coins & Crimson Healing Gourds)
    const pkList = engine.pickups || [];
    for (let i = 0; i < this.pickupPool.length; i++) {
      const m = this.pickupPool[i];
      if (i < pkList.length) {
        const pk = pkList[i];
        m.visible = true;
        if (pk.type === 'heal') {
          if (m.material !== this.projCutoutMats.pickup_heal) m.material = this.projCutoutMats.pickup_heal;
          m.scale.set(0.68, 0.76, 1);
          m.rotation.set(-0.14, 0, Math.sin(t * 4 + pk.x) * 0.12);
        } else {
          if (m.material !== this.projCutoutMats.pickup_gold) m.material = this.projCutoutMats.pickup_gold;
          const spinW = 0.35 + Math.abs(Math.cos(t * 3.2 + pk.x)) * 0.27;
          m.scale.set(spinW, 0.62, 1);
          m.rotation.set(-0.14, 0, 0);
        }
        m.position.set(this.toWorldX(pk.x), 0.42 + Math.sin(t * 6 + pk.x) * 0.08, this.toWorldZ(pk.y));
      } else {
        m.visible = false;
      }
    }

    // Player projectiles (Wuxia crossbow bolts, fluttering talismans, spinning chakrams, fireballs!)
    const prList = engine.projectiles || [];
    const projSize = {
      slug: [1.38, 0.68],
      needle: [1.45, 0.62],
      talisman: [1.18, 0.64],
      chakram: [1.05, 1.05],
      orb: [1.28, 0.78],
      crescent: [1.62, 1.72],
      droplet_ink: [0.68, 0.48],
      droplet_purple: [0.74, 0.52],
    };
    for (let i = 0; i < this.projPool.length; i++) {
      const m = this.projPool[i];
      if (i < prList.length) {
        const pr = prList[i];
        m.visible = true;
        const ang = Math.atan2(pr.vy, pr.vx);
        m.position.set(this.toWorldX(pr.x), 0.72, this.toWorldZ(pr.y));

        let key = 'slug';
        if (pr.shape === 'chakram') key = 'chakram';
        else if (pr.shape === 'talisman') key = 'talisman';
        else if (pr.shape === 'orb') key = 'orb';
        else if (pr.shape === 'crescent') key = 'crescent';
        else if (pr.shape === 'needle') key = 'needle';
        else if (pr.isSplit || pr.shape === 'droplet') key = pr.color === '#6D3B8E' ? 'droplet_purple' : 'droplet_ink';

        const mat = this.projCutoutMats[key] || this.projCutoutMats.slug;
        if (m.material !== mat) m.material = mat;
        const [sw, sh] = projSize[key] || [1.2, 0.65];

        if (key === 'chakram') {
          m.rotation.set(-Math.PI * 0.45, 0, -pr.age * 16);
          m.scale.set(sw, sh, 1);
        } else {
          // Flat-angled along exact flight vector (cos ang, 0, sin ang) casting crisp ground shadow!
          m.rotation.set(-Math.PI * 0.44, 0, -ang);
          m.scale.set(sw, sh, 1);
        }
      } else {
        m.visible = false;
      }
    }

    // Enemy Demon-Eye Fire Bullets (high-visibility ink-outlined crimson orbs!)
    const ebList = engine.enemyBullets || [];
    for (let i = 0; i < this.enemyBulletPool.length; i++) {
      const m = this.enemyBulletPool[i];
      if (i < ebList.length) {
        const b = ebList[i];
        m.visible = true;
        const ang = Math.atan2(b.vy || 0, b.vx || 1);
        const sc = Math.max(0.78, (b.radius || 7.5) / 7.2);
        m.position.set(this.toWorldX(b.x), 0.72, this.toWorldZ(b.y));
        m.rotation.set(-Math.PI * 0.44, 0, -ang);
        m.scale.set(1.12 * sc, 0.66 * sc, 1);
      } else {
        m.visible = false;
      }
    }

    // 3D bouncing shards + ink splatter particles
    let idx = 0;
    for (const sh of engine.shards || []) {
      if (idx >= this.shardPool.length) break;
      const m = this.shardPool[idx++];
      m.visible = true;
      m.material = sh.color === '#D63324' ? this.shardMatRed : this.shardMatInk;
      const sc = Math.max(0.4, (sh.size || 7) / 7);
      m.position.set(this.toWorldX(sh.x), 0.14 + (sh.z || 0) * WORLD_SCALE * 1.4, this.toWorldZ(sh.y));
      m.rotation.set(sh.rot, sh.rot * 0.7, 0);
      m.scale.set(sc, sc, sc);
    }
    for (const pt of engine.particles || []) {
      if (idx >= this.shardPool.length) break;
      const m = this.shardPool[idx++];
      m.visible = true;
      m.material = pt.color === '#D63324' ? this.shardMatRed : pt.color === '#EAB844' || pt.color === '#F7C12D' ? this.shardMatGold : this.shardMatInk;
      const u = Math.max(0.15, pt.life / pt.maxLife);
      const sc = ((pt.r || 3.5) / 5.5) * u;
      m.position.set(this.toWorldX(pt.x), 0.55 + u * 0.35, this.toWorldZ(pt.y));
      m.scale.set(pt.streak ? sc * 2.0 : sc, sc * 0.7, sc * 0.7);
      m.rotation.set(0, -Math.atan2(pt.vy, pt.vx), 0);
    }
    for (; idx < this.shardPool.length; idx++) {
      this.shardPool[idx].visible = false;
    }
  }

  // ==================== CRISP 2D PROJECTED CALLIGRAPHY VFX OVERLAY ====================
  fillProjectedBrushArc(ctx, cx, cz, rWorld, a0, a1, maxScreenW, seed, rFlare = 0.12, wobbleAmp = 0.14, steps = 24) {
    const outer = [];
    const inner = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const ang = a0 + (a1 - a0) * u;
      const profile = Math.pow(u, 0.78) * Math.pow(1 - u, 0.36) * 2.05;
      const wobble = wobbleAmp > 0
        ? 1 + Math.sin(u * 14 + seed) * wobbleAmp + Math.cos(u * 25 + seed * 1.7) * (wobbleAmp * 0.5)
        : 1;
      const halfW = Math.max(0, maxScreenW * 0.5 * profile * wobble);
      const r = rWorld * (1 - rFlare * 0.45 + u * rFlare);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const pMid = this.projectToScreen(cx + ca * r, 0.72, cz + sa * r);
      const pOut = this.projectToScreen(cx + ca * (r + 0.3), 0.72, cz + sa * (r + 0.3));
      const nx = pOut.x - pMid.x;
      const ny = pOut.y - pMid.y;
      const nLen = Math.hypot(nx, ny) || 1;
      const ux = nx / nLen;
      const uy = ny / nLen;
      outer.push([pMid.x + ux * halfW, pMid.y + uy * halfW]);
      inner.push([pMid.x - ux * halfW, pMid.y - uy * halfW]);
    }
    ctx.beginPath();
    ctx.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  fillScreenBrushLine(ctx, x1, y1, x2, y2, maxW, seed, steps = 14) {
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
      const hw = Math.max(0, maxW * 0.5 * profile * wobble);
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

  renderCalligraphyOverlay(engine, isTitle) {
    const ctx = this.fxCtx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    if (isTitle) {
      ctx.restore();
      return;
    }

    // 1. Spawn Warning Runes ('X') projected on ground
    for (const m of engine.spawnMarkers || []) {
      const pt = this.projectToScreen(this.toWorldX(m.x), 0.1, this.toWorldZ(m.y));
      if (!pt.visible) continue;
      const progress = 1 - m.timer / m.maxTimer;
      const r = (m.kind === 'boss' ? 32 : m.kind === 'elite' ? 24 : 15) * (0.75 + progress * 0.35);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(1, 0.65);
      ctx.strokeStyle = '#E23728';
      ctx.lineWidth = m.kind === 'boss' ? 4.5 : 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r, -r); ctx.lineTo(r, r);
      ctx.moveTo(r, -r); ctx.lineTo(-r, r);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2 * progress);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Anti-AFK Crimson Hazard Circles ('咒')
    for (const h of engine.hazards || []) {
      const pt = this.projectToScreen(this.toWorldX(h.x), 0.1, this.toWorldZ(h.y));
      const edge = this.projectToScreen(this.toWorldX(h.x + h.r), 0.1, this.toWorldZ(h.y));
      const sr = Math.max(16, Math.abs(edge.x - pt.x));
      const progress = 1 - h.timer / h.maxTimer;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.save();
      ctx.scale(1, 0.66);
      ctx.fillStyle = `rgba(214, 51, 36, ${0.12 + progress * 0.24})`;
      ctx.beginPath(); ctx.arc(0, 0, sr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#D63324';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, 0, sr * progress, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#141210';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(0, 0, sr, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      ctx.fillStyle = '#E23728';
      ctx.font = '900 18px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('咒', 0, 0);
      ctx.restore();
    }

    // 3. Dasher / Elite / Boss Charge Telegraph Lines
    for (const e of engine.enemies || []) {
      if ((e.kind === 'dasher' || e.kind === 'elite' || e.kind === 'boss') && e.telegraph > 0) {
        const p1 = this.projectToScreen(this.toWorldX(e.x), 0.2, this.toWorldZ(e.y));
        const p2 = this.projectToScreen(
          this.toWorldX(e.x + Math.cos(e.telegraphAngle) * 290),
          0.2,
          this.toWorldZ(e.y + Math.sin(e.telegraphAngle) * 290)
        );
        ctx.save();
        ctx.strokeStyle = '#F33326';
        ctx.lineWidth = e.kind === 'boss' ? 4.5 : e.kind === 'elite' ? 3.8 : 3;
        ctx.setLineDash([10, 7]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Grand Wild Calligraphic Sword-Qi (狂草剑气 · 破空斩), Piercing Gale Thrusts & Cleaves!
    const isNightish = this.activeMood === 'night' || this.activeMood === 'dusk';
    for (const s of engine.slashes || []) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.alpha);
      if (s.type === 'arc') {
        const progress = 1 - Math.max(0, Math.min(1, s.alpha));
        const dir = s.swingDir || 1;
        const fromA = dir > 0 ? s.startAngle : s.endAngle;
        const toA = dir > 0 ? s.endAngle : s.startAngle;
        // Explosive whip-out in first 19% of lifetime so the sword-qi explodes across the courtyard!
        const rawHead = Math.min(1, progress / 0.19);
        const headT = 1 - Math.pow(1 - rawHead, 3.4);
        const rawTail = Math.max(0, (progress - 0.14) / 0.86);
        const tailT = Math.pow(rawTail, 1.85);
        const a0 = fromA + (toA - fromA) * tailT;
        const a1 = fromA + (toA - fromA) * headT;

        if (Math.abs(a1 - a0) > 0.03) {
          const cx = this.toWorldX(s.x);
          const cz = this.toWorldZ(s.y);
          // Expand outward slightly over lifetime like real rushing sword-qi shockwave!
          const surgeExpand = 1.0 + progress * 0.12;
          const rW = s.radius * 1.02 * surgeExpand * WORLD_SCALE;
          const seed = s.seed || 1.7;
          const fade = Math.min(1, s.alpha * 1.55);
          const tierBoost = 1 + Math.max(0, (s.tier || 1) - 1) * 0.16;
          const bladeGlow = s.isFlame ? '#FF9C46' : (s.tier >= 3 ? '#F4C968' : (isNightish ? '#D8ECFF' : '#FFF4DC'));
          const bladeAccent = s.isFlame ? '#E24528' : (s.tier >= 3 ? '#D6A146' : '#F3E8D0');

          // 1. Massive sweeping sumi-ink storm wash halo (64px grand aura!)
          ctx.globalAlpha = fade * (isNightish ? 0.34 : 0.24);
          ctx.fillStyle = isNightish ? '#090D18' : '#141210';
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 0.96, a0, a1, 62 * tierBoost * (0.55 + s.alpha * 0.45), seed + 1.2, 0.18, 0.16, 22);

          // 2. Leading kinetic pressure-wave outer crescent (races ahead of the ink blade!)
          ctx.globalAlpha = fade * (isNightish ? 0.58 : 0.40);
          ctx.fillStyle = bladeGlow;
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.18, a0 + (a1 - a0) * 0.24, a1, 9.5 * tierBoost * s.alpha, seed + 6.4, 0.16, 0.12, 20);

          // 3. Bold wild-grass (狂草) heavy wolf-hair sumi-ink body (ferocious jagged wobble!)
          ctx.globalAlpha = fade * 0.96;
          ctx.fillStyle = '#110F0E';
          this.fillProjectedBrushArc(ctx, cx, cz, rW, a0, a1, 40 * tierBoost * (0.52 + s.alpha * 0.48), seed, 0.16, 0.26, 28);

          // 4. Secondary wild split-bristle whips tearing off outer & inner flanks (炸毛狂草飞白!)
          ctx.globalAlpha = fade * 0.85;
          ctx.fillStyle = '#181513';
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.13, a0 + (a1 - a0) * 0.10, a1, 9.0 * tierBoost * s.alpha, seed + 9.2, 0.20, 0.30, 20);
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 0.80, a0 + (a1 - a0) * 0.04, a0 + (a1 - a0) * 0.82, 7.2 * tierBoost * s.alpha, seed + 13.7, 0.14, 0.28, 18);

          // 5. Stark dry-brush '飞白' (Feibai) ivory streaks ripping through the heavy black ink!
          ctx.globalAlpha = fade * 0.88;
          ctx.fillStyle = '#FBF5E8';
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 0.94, a0 + (a1 - a0) * 0.06, a0 + (a1 - a0) * 0.88, 6.2 * tierBoost * s.alpha, seed + 4.1, 0.15, 0.28, 20);
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.03, a0 + (a1 - a0) * 0.14, a0 + (a1 - a0) * 0.78, 3.6 * tierBoost * s.alpha, seed + 7.9, 0.15, 0.30, 16);

          // 6. Blazing luminous sword-qi razor edge (pops fiercely in BOTH Day & Moonlit Night!)
          ctx.save();
          if (isNightish || s.isFlame || s.tier >= 3) {
            ctx.shadowColor = bladeGlow;
            ctx.shadowBlur = isNightish ? 18 : 11;
          }
          ctx.globalAlpha = fade * 0.96;
          ctx.fillStyle = bladeAccent;
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.07, a0 + (a1 - a0) * 0.20, a1, (s.isFlame ? 15.5 : 12.0) * tierBoost * s.alpha, seed + 2.8, 0.17, 0.12, 22);

          // 7. Pure white razor-hot leading edge gleam slicing through the air!
          ctx.globalAlpha = fade * 0.98;
          ctx.fillStyle = '#FFFFFF';
          this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.10, a0 + (a1 - a0) * 0.42, a1, 5.4 * tierBoost * s.alpha, seed + 5.5, 0.16, 0.06, 16);
          ctx.restore();

          // 8. Wild tangential flying ink & vermilion/gold splatter streaks bursting off the arc!
          for (const dr of s.drops || []) {
            if (dr.u < tailT || dr.u > headT + 0.06) continue;
            const dAng = fromA + (toA - fromA) * dr.u;
            const dR = rW * (1.03 + (dr.rOff * WORLD_SCALE) * (0.45 + progress * 0.95));
            const p0 = this.projectToScreen(cx + Math.cos(dAng) * dR, 0.76, cz + Math.sin(dAng) * dR);
            const tAng = dAng + dir * 0.18;
            const p1 = this.projectToScreen(cx + Math.cos(tAng) * (dR + 0.45), 0.76, cz + Math.sin(tAng) * (dR + 0.45));
            const rot = Math.atan2(p1.y - p0.y, p1.x - p0.x);
            ctx.save();
            ctx.translate(p0.x, p0.y);
            ctx.rotate(rot);
            ctx.globalAlpha = fade * 0.88;
            ctx.fillStyle = dr.gold ? '#F2C864' : dr.vermilion ? '#E23728' : '#141210';
            ctx.beginPath();
            ctx.ellipse(0, 0, dr.rx * (1.0 + progress * 0.65), dr.ry * s.alpha, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      } else if (s.type === 'thrust' || s.type === 'thunder_dash') {
        const p1 = this.projectToScreen(this.toWorldX(s.x1), 0.74, this.toWorldZ(s.y1));
        const p2 = this.projectToScreen(this.toWorldX(s.x2), 0.74, this.toWorldZ(s.y2));
        const seed = s.seed || 2.5;
        const isThunder = s.type === 'thunder_dash';
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const ang = Math.atan2(dy, dx);
        const fade = Math.min(1, s.alpha * 1.45);

        // Grand dark-ink roaring spear-lance body + wild wind cone!
        ctx.globalAlpha = fade * 0.30;
        ctx.fillStyle = '#141210';
        this.fillScreenBrushLine(ctx, p1.x, p1.y, p2.x, p2.y, 44 * s.alpha, seed + 1.1);
        ctx.globalAlpha = fade * 0.96;
        ctx.fillStyle = '#12100E';
        this.fillScreenBrushLine(ctx, p1.x, p1.y, p2.x, p2.y, (isThunder ? 22 : 28) * s.alpha, seed);

        // Blazing sword-qi core + luminous tip
        ctx.save();
        if (isNightish || isThunder) {
          ctx.shadowColor = isThunder ? '#F4C968' : '#FFF4DC';
          ctx.shadowBlur = 14;
        }
        ctx.globalAlpha = fade * 0.95;
        ctx.fillStyle = isThunder ? '#E8B84B' : (s.tier >= 3 ? '#F2C14E' : '#F8EFE0');
        this.fillScreenBrushLine(ctx, p1.x + dx * 0.16, p1.y + dy * 0.16, p2.x, p2.y, 10.5 * s.alpha, seed + 4);
        ctx.fillStyle = '#FFFFFF';
        this.fillScreenBrushLine(ctx, p1.x + dx * 0.42, p1.y + dy * 0.42, p2.x, p2.y, 4.4 * s.alpha, seed + 7);
        ctx.restore();

        // Piercing sonic shockwave rings slicing around the thrust shaft!
        if (!isThunder) {
          for (const frac of [0.38, 0.72]) {
            const rx = p1.x + dx * frac;
            const ry = p1.y + dy * frac;
            const rad = (frac === 0.38 ? 22 : 14) * (1.35 - s.alpha * 0.45);
            ctx.save();
            ctx.translate(rx, ry);
            ctx.rotate(ang);
            ctx.scale(0.36, 1.0);
            ctx.globalAlpha = fade * 0.78;
            ctx.strokeStyle = '#141210';
            ctx.lineWidth = 4.5 * s.alpha;
            ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = '#FFFDF6';
            ctx.lineWidth = 2.0 * s.alpha;
            ctx.beginPath(); ctx.arc(0, 0, rad * 0.88, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
          }
        }
      } else if (s.type === 'ring') {
        const pt = this.projectToScreen(this.toWorldX(s.x), 0.35, this.toWorldZ(s.y));
        const edge = this.projectToScreen(this.toWorldX(s.x + s.maxRadius), 0.35, this.toWorldZ(s.y));
        const sr = Math.max(12, Math.abs(edge.x - pt.x)) * (1.28 - s.alpha * 0.65);
        ctx.translate(pt.x, pt.y);
        ctx.scale(1, 0.66);
        ctx.strokeStyle = '#141210';
        ctx.lineWidth = 9 * s.alpha;
        ctx.beginPath(); ctx.arc(0, 0, sr, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = s.color || '#E23728';
        ctx.lineWidth = 4.5 * s.alpha;
        ctx.beginPath(); ctx.arc(0, 0, sr, 0, Math.PI * 2); ctx.stroke();
      } else if (s.type === 'impact_cut') {
        const pt = this.projectToScreen(this.toWorldX(s.x), 0.78, this.toWorldZ(s.y));
        ctx.translate(pt.x, pt.y);
        const expand = 1.25 - s.alpha * 0.5;
        ctx.strokeStyle = s.isCrit ? '#D6A146' : '#141210';
        ctx.lineWidth = (s.isCrit ? 5.6 : 3.4) * s.alpha;
        ctx.beginPath(); ctx.arc(0, 0, (s.ringR || 26) * 0.92 * expand, 0, Math.PI * 2); ctx.stroke();

        ctx.rotate(s.angle || 0);
        const halfL = (s.len || 56) * 0.58 * (0.85 + (1 - s.alpha) * 0.52);
        const halfW = (s.isCrit ? 8.8 : 5.4) * s.alpha;
        ctx.fillStyle = '#141210';
        ctx.beginPath();
        ctx.moveTo(halfL + 6, 0); ctx.lineTo(0, -(halfW + 2.6));
        ctx.lineTo(-(halfL + 6), 0); ctx.lineTo(0, halfW + 2.6);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = s.isCrit ? '#F4C968' : '#FFFDF6';
        ctx.beginPath();
        ctx.moveTo(halfL, 0); ctx.lineTo(0, -halfW);
        ctx.lineTo(-halfL, 0); ctx.lineTo(0, halfW);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // 5. Brimstone Vermilion Laser Beams
    for (const b of engine.beams || []) {
      const p1 = this.projectToScreen(this.toWorldX(b.x1), 0.78, this.toWorldZ(b.y1));
      const p2 = this.projectToScreen(this.toWorldX(b.x2), 0.78, this.toWorldZ(b.y2));
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.alpha);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#141210';
      ctx.lineWidth = b.width * b.alpha + 10;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = '#E23728';
      ctx.lineWidth = b.width * b.alpha;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = '#FFF7D6';
      ctx.lineWidth = Math.max(3, b.width * 0.35 * b.alpha);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.restore();
    }

    // 6. Crisp Enemy Floating HP Bars
    for (const e of engine.enemies || []) {
      if (e.hp < e.maxHp && e.kind !== 'boss' && e.kind !== 'elite') {
        const topY = (e.kind === 'brute' ? 2.1 : 1.55);
        const pt = this.projectToScreen(this.toWorldX(e.x), topY, this.toWorldZ(e.y));
        if (!pt.visible) continue;
        const bw = Math.max(30, e.radius * 1.85);
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = '#141210';
        ctx.fillRect(pt.x - bw / 2 - 1, pt.y - 4, bw + 2, 6);
        ctx.fillStyle = '#E23728';
        ctx.fillRect(pt.x - bw / 2, pt.y - 3, bw * ratio, 4);
      }
    }

    // 7. Rare Boss/Elite Kanji Stamp ('诛')
    for (const k of engine.kanjiBursts || []) {
      const pt = this.projectToScreen(this.toWorldX(k.x), 2.1, this.toWorldZ(k.y));
      const u = Math.max(0, k.life / k.maxLife);
      const age = k.maxLife - k.life;
      const pop = age < 0.08 ? 0.6 + (age / 0.08) * 0.8 : 1.4 - (1 - u) * 0.35;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(k.rot);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, u * 2.2);
      ctx.font = `900 ${Math.round(k.size * 1.1)}px "Noto Serif SC", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#F5EFE1';
      ctx.lineWidth = 7;
      ctx.strokeText(k.text, 0, 0);
      ctx.fillStyle = k.color;
      ctx.fillText(k.text, 0, 0);
      ctx.restore();
    }

    // 8. Clean Elastic Damage Popups
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of engine.popups || []) {
      const pt = this.projectToScreen(this.toWorldX(pop.x), 1.55, this.toWorldZ(pop.y));
      if (!pt.visible) continue;
      ctx.globalAlpha = Math.min(1, pop.life * 2.6);
      const age = pop.age || 0;
      const popEase = age < 0.08 ? 1 + (1 - age / 0.08) * 0.48 : 1;
      const sz = Math.round(18 * pop.scale * popEase);
      ctx.font = `900 ${sz}px "Noto Serif SC", Georgia, serif`;
      ctx.strokeStyle = '#FAF4E6';
      ctx.lineWidth = 4.4;
      ctx.strokeText(pop.text, pt.x, pt.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pt.x, pt.y);
    }
    ctx.restore();

    // 9. Manual Aim Reticle
    if (engine.state === 'playing' && (engine.manualAim || engine.mouse.down)) {
      const rx = engine.mouse.screenX;
      const ry = engine.mouse.screenY;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.strokeStyle = '#E23728';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.moveTo(-18, 0); ctx.lineTo(-8, 0);
      ctx.moveTo(8, 0); ctx.lineTo(18, 0);
      ctx.moveTo(0, -18); ctx.lineTo(0, -8);
      ctx.moveTo(0, 8); ctx.lineTo(0, 18);
      ctx.stroke();
      ctx.restore();
    }

    // 10. Player Hit Vermilion Edge Vignette
    if (engine.player && engine.player.hitFlash > 0) {
      const a = Math.min(0.42, engine.player.hitFlash * 1.5);
      const g = ctx.createRadialGradient(
        this.viewW / 2, this.viewH / 2, this.viewH * 0.3,
        this.viewW / 2, this.viewH / 2, this.viewW * 0.7
      );
      g.addColorStop(0, 'rgba(214, 51, 36, 0)');
      g.addColorStop(1, `rgba(214, 51, 36, ${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    ctx.restore();
  }
}
