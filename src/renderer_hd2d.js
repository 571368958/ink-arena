// ==================== HD-2D OCTOPATH-STYLE WUXIA COURTYARD RENDERER ====================
// 2D paper-cutout Q-version cast casting real 3D diagonal shadows onto a pixel-textured
// 3D Wuxia temple courtyard diorama + Tilt-Shift miniature DOF + crisp 2D calligraphy VFX overlay.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ARENA_W, ARENA_H, clampToCourtyard } from './game.js';
import { WEAPONS } from './data.js';
import { drawChargeLine } from './courtyard.js';
import { drawPrecisionAura } from './precision_vfx.js';
import { shrineStage } from './shrine.js';
import { ShrineVista } from './shrine_hd2d.js';
import { MirrorRainBackdrop } from './mirror_pool.js';
import { CinemaAtmosphere } from './cinema_atmosphere.js';
import {
  Q_HERO_SVGS,
  Q_ENEMY_SVGS,
  Q_WEAPON_SVGS,
  Q_PROJ_SVGS,
  PIXEL_SPRITE_URLS,
  createCalligraphyEnsoCanvas,
  shouldFlipEnemySpriteX,
} from './q_sprites.js';

const WORLD_SCALE = 1 / 46; // 1480x1040 -> ~32.2 x 22.6 3D courtyard units
const HALF_W = (ARENA_W * WORLD_SCALE) * 0.5;
const HALF_H = (ARENA_H * WORLD_SCALE) * 0.5;

const TiltShiftPreShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.43 },
    uSharpBand: { value: 0.16 },
    uMaxRadius: { value: 11.5 },
    uUpperBoost: { value: 1.18 },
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
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uSharpBand;
    uniform float uMaxRadius;
    uniform float uUpperBoost;
    varying vec2 vUv;

    float ignNoise(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    // 7-zone Octopath HD-2D miniature Depth-of-Field curve:
    // Far peaks/sky (0.88..1.0) > Main roof (0.62..0.88) > Corridors/lanterns (0.24..0.62)
    // > Sanctuary/steps (0.0..0.24) > Combat plane (0.0) < Parapet (0.0..0.45) < Macro pool/leaves (0.45..0.85)
    float computeSevenZoneBlur(vec2 uv) {
      float y = uv.y;
      float vb = 0.0;
      if (y > 0.52) {
        float z1 = smoothstep(0.52, 0.63, y) * 0.24;
        float z2 = smoothstep(0.63, 0.77, y) * 0.38;
        float z3 = smoothstep(0.77, 0.89, y) * 0.26;
        float z4 = smoothstep(0.89, 1.00, y) * 0.12;
        vb = clamp((z1 + z2 + z3 + z4) * clamp(uUpperBoost, 0.85, 1.25), 0.0, 1.0);
      } else if (y < 0.36) {
        float f1 = smoothstep(0.36, 0.22, y) * 0.45;
        float f2 = smoothstep(0.22, 0.00, y) * 0.40;
        vb = clamp(f1 + f2, 0.0, 0.88);
      }
      vec2 cornerDv = (uv - vec2(0.5, uFocusY)) * vec2(1.0, 1.15);
      float cornerBlur = clamp((length(cornerDv) - 0.52) * 2.1, 0.0, 1.0) * 0.38;
      return clamp(max(vb, cornerBlur), 0.0, 1.0);
    }

    void main() {
      float blurNorm = computeSevenZoneBlur(vUv);
      float radiusPx = blurNorm * blurNorm * uMaxRadius;

      if (radiusPx < 0.35) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      // Dual-ring IGN-jittered radial pre-soften (melts 1px sparkles & lattice bars before bokeh disc)
      vec2 texel = 1.0 / max(vec2(1.0), uResolution);
      float baseAng = ignNoise(gl_FragCoord.xy) * 6.2831853;
      vec3 accum = texture2D(tDiffuse, vUv).rgb * 1.4;
      float wSum = 1.4;
      float r1 = radiusPx * 0.36;
      float r2 = radiusPx * 0.68;
      for (int i = 0; i < 6; i++) {
        float a1 = baseAng + float(i) * 1.04719755;
        float a2 = a1 + 0.52359877;
        vec2 uv1 = clamp(vUv + vec2(cos(a1), sin(a1)) * r1 * texel, vec2(0.001), vec2(0.999));
        vec2 uv2 = clamp(vUv + vec2(cos(a2), sin(a2)) * r2 * texel, vec2(0.001), vec2(0.999));
        accum += texture2D(tDiffuse, uv1).rgb * 1.0;
        accum += texture2D(tDiffuse, uv2).rgb * 0.65;
        wSum += 1.65;
      }
      gl_FragColor = vec4(accum / max(0.0001, wSum), 1.0);
    }
  `,
};

const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.43 },
    uSharpBand: { value: 0.16 },
    uMaxRadius: { value: 11.5 },
    uUpperBoost: { value: 1.18 },
    uBokehBoost: { value: 3.4 },
    uTaps: { value: 24.0 },
    uVignette: { value: 0.24 },
    uInk: { value: 0 },
    uKurosawa: { value: 0 },
    uCinemaContrast: { value: 0.68 },
    uFilmGrain: { value: 0.014 },
    uTime: { value: 0.0 },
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
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uSharpBand;
    uniform float uMaxRadius;
    uniform float uUpperBoost;
    uniform float uBokehBoost;
    uniform float uTaps;
    uniform float uVignette;
    uniform float uInk;
    uniform float uKurosawa;
    uniform float uCinemaContrast;
    uniform float uFilmGrain;
    uniform float uTime;
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    float filmNoise(vec2 p, float t) {
      return fract(sin(dot(p + fract(t * 23.7), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    }

    float ignNoise(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float computeSevenZoneBlur(vec2 uv) {
      float y = uv.y;
      float vb = 0.0;
      if (y > 0.52) {
        float z1 = smoothstep(0.52, 0.63, y) * 0.24;
        float z2 = smoothstep(0.63, 0.77, y) * 0.38;
        float z3 = smoothstep(0.77, 0.89, y) * 0.26;
        float z4 = smoothstep(0.89, 1.00, y) * 0.12;
        vb = clamp((z1 + z2 + z3 + z4) * clamp(uUpperBoost, 0.85, 1.25), 0.0, 1.0);
      } else if (y < 0.36) {
        float f1 = smoothstep(0.36, 0.22, y) * 0.45;
        float f2 = smoothstep(0.22, 0.00, y) * 0.40;
        vb = clamp(f1 + f2, 0.0, 0.88);
      }
      vec2 cornerDv = (uv - vec2(0.5, uFocusY)) * vec2(1.0, 1.15);
      float cornerBlur = clamp((length(cornerDv) - 0.52) * 2.1, 0.0, 1.0) * 0.38;
      return clamp(max(vb, cornerBlur), 0.0, 1.0);
    }

    void main() {
      // 7-zone Octopath HD-2D miniature Tilt-Shift Depth of Field
      float blurNorm = computeSevenZoneBlur(vUv);
      float radiusPx = blurNorm * blurNorm * uMaxRadius;

      vec3 col;
      if (radiusPx < 0.35) {
        // Zero-cost early-out inside the crisp center combat band!
        col = texture2D(tDiffuse, vUv).rgb;
      } else {
        // Creamy Octopath Circular-Aperture Bokeh Gather (IGN-jittered feathered disc on pre-softened input)
        vec2 texel = 1.0 / max(vec2(1.0), uResolution);
        vec3 accum = texture2D(tDiffuse, vUv).rgb * 1.1;
        float wSum = 1.1;
        const float GOLDEN_ANGLE = 2.39996323;
        float tapCount = max(12.0, min(28.0, uTaps + 4.0));
        float rotOffset = ignNoise(gl_FragCoord.xy + vec2(17.3, 9.1)) * 6.2831853;
        float discRadius = radiusPx * 1.18;

        for (int i = 1; i <= 28; i++) {
          if (float(i) > tapCount) break;
          float fi = float(i);
          float rNorm = sqrt((fi - 0.35) / tapCount);
          float ang = fi * GOLDEN_ANGLE + rotOffset;
          vec2 offset = vec2(cos(ang), sin(ang)) * (rNorm * discRadius) * texel;
          vec3 s = texture2D(tDiffuse, clamp(vUv + offset, vec2(0.001), vec2(0.999))).rgb;

          float l = luma(s);
          float hi = smoothstep(0.54, 1.15, l);
          float warm = smoothstep(0.06, 0.36, s.r - s.b * 0.72);
          float feather = smoothstep(1.06, 0.62, rNorm);
          float w = feather * (1.0 + hi * hi * (1.0 + warm * 0.45) * blurNorm * (uBokehBoost * 0.38));
          accum += s * w;
          wSum += w;
        }
        col = accum / max(0.0001, wSum);
      }

      // 1. Filmic S-Curve Chiaroscuro Value Separation (rich shadows without burying playable characters!)
      if (uCinemaContrast > 0.001) {
        vec3 clamped = clamp(col, 0.0, 1.0);
        vec3 scurve = clamped * clamped * (3.0 - 2.0 * clamped);
        vec3 graded = mix(col, scurve * 1.06, uCinemaContrast * 0.28);
        float lv = luma(graded);
        graded *= mix(0.95, 1.05, smoothstep(0.05, 0.42, lv));
        col = graded;
      }

      // 2. Boss Battle Kurosawa Selective-Crimson Cinema Mode (黑白水墨高反差 + 唯留刺眼朱红!)
      if (uKurosawa > 0.001) {
        float lum = max(0.0, luma(col));
        float lifted = pow(clamp(lum * 1.48 + 0.012, 0.0, 1.0), 0.84);
        float kLum = mix(lifted, smoothstep(0.015, 0.95, lifted), 0.62);
        vec3 mono = vec3(kLum * 0.98, kLum * 0.99, kLum * 1.03);

        float maxGB = max(col.g, col.b);
        float redEx = col.r - maxGB;
        float redRatio = col.r / (0.025 + maxGB);
        float crimsonMask = smoothstep(0.08, 0.25, redEx) * smoothstep(1.48, 2.25, redRatio);
        vec3 vividCrimson = vec3(
          min(1.0, col.r * 1.42 + 0.08),
          col.g * 0.36,
          col.b * 0.32
        );
        vec3 kurosawaCol = mix(mono, vividCrimson, crimsonMask);
        col = mix(col, kurosawaCol, uKurosawa);
      }

      // 3. Precision-Dodge Xuan-Paper Ink Slow-Mo
      if (uInk > 0.001) {
        float l = max(0.0, luma(col));
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5;
        float tone = smoothstep(0.018, 0.29, sqrt(l) + grain * 0.028);
        float stroke = smoothstep(0.12, 0.8, length(vec2(dFdx(l), dFdy(l))) / (0.03 + l));
        vec3 paper = mix(vec3(0.008, 0.006, 0.005), vec3(0.77, 0.64, 0.44), tone * (1.0 - stroke * 0.72));
        float red = smoothstep(0.075, 0.32, col.r) * smoothstep(1.8, 4.3, col.r / (0.012 + max(col.g, col.b)));
        col = mix(col, paper, uInk * 0.92 * (1.0 - red));
      }

      // 4. Organic 35mm Cinema Film Grain + Soft Lens Vignette
      if (uFilmGrain > 0.001) {
        float g = filmNoise(gl_FragCoord.xy * 0.75, uTime);
        col += g * uFilmGrain;
      }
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
    this.dpr = Math.min(window.devicePixelRatio || 1, isMobileLike ? 1.15 : 2);
    this.fxDpr = isMobileLike ? 1.0 : this.dpr;
    this.isMobileLike = isMobileLike;
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;

    this.manualMood = null; // null = auto by wave, or 'noon' | 'dusk' | 'night'
    this.activeMood = 'noon';
    this.dofEnabled = true;
    this.kurosawaOverride = 'auto'; // 'auto' (active during Boss fights) | 'on' | 'off'
    this.bossCinemaMix = 0;
    this._lastBossKey = null;
    this._bossIntroTimer = 0;
    this._bossStampEl = document.getElementById('boss-kurosawa-stamp');
    this._cinemaBarsEl = document.getElementById('cinema-bars');

    this.baseFov = 30;
    try {
      const savedFov = Number(localStorage.getItem('ink-sanctum-fov-v1'));
      if (Number.isFinite(savedFov) && savedFov >= 22 && savedFov <= 46) {
        this.baseFov = Math.round(savedFov);
      }
    } catch (_) {}

    this.tiltShiftScale = 1.0;
    try {
      const savedTilt = Number(localStorage.getItem('ink-sanctum-tilt-v1'));
      if (Number.isFinite(savedTilt) && savedTilt >= 0 && savedTilt <= 1.5) {
        this.tiltShiftScale = Math.round(savedTilt * 20) / 20;
      }
    } catch (_) {}

    this.qualityTier = isMobileLike ? 'low' : 'high';
    try {
      const savedQ = localStorage.getItem('ink-sanctum-quality-v1');
      if (savedQ === 'low' || savedQ === 'medium' || savedQ === 'high') {
        this.qualityTier = savedQ;
      }
    } catch (_) {}
    this.dpr = this._computeDprForQuality(this.qualityTier);
    this.fxDpr = this.qualityTier === 'low' ? 1.0 : this.dpr;
    this._cachedCalligFont = '"InkNumBrush", "InkNumLatin", "InkBrushKai", "STKaiti", serif';
    this._cachedDmgFont = '"InkNumBrush", "InkNumLatin", "InkBrushKai", serif';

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
    this.setQuality(this.qualityTier, false);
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
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas3d,
        antialias: !this.isMobileLike,
        powerPreference: this.isMobileLike ? 'default' : 'high-performance',
      });
    } catch (_) {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas3d,
        antialias: false,
      });
    }
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.viewW, this.viewH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7B9ABA');
    this.scene.fog = new THREE.Fog('#9DB4C9', 28, 72);

    // Sweeping Ghost of Tsushima / Octopath HD-2D lens: opens top ~18% for luminous sky & layered mountain ridges
    // while keeping 100% crisp tactical courtyard readability!
    this.camera = new THREE.PerspectiveCamera(30, this.viewW / this.viewH, 0.5, 165);
    this.camera.position.set(0, 9.2, 21.5);
    this.camera.lookAt(0, 1.85, -1.85);

    // Directional sunlit shadows + cool hemisphere fill
    this.hemiLight = new THREE.HemisphereLight('#9BC3F2', '#7E6B58', 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF3DC', 2.45);
    this.sunLight.position.set(16, 26, 13);
    this.sunLight.castShadow = true;
    const shadowRes = this.isMobileLike ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    this.sunLight.shadow.camera.left = -36;
    this.sunLight.shadow.camera.right = 36;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -24;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 2.6;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Post-processing Composer: Render -> Luminous Temple Bloom -> Single-Pass Circular-Bokeh Tilt-Shift DOF -> Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const bloomW = this.isMobileLike ? Math.max(192, Math.floor(this.viewW * 0.75)) : this.viewW;
    const bloomH = this.isMobileLike ? Math.max(192, Math.floor(this.viewH * 0.75)) : this.viewH;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomW, bloomH),
      0.34,
      0.66,
      0.66
    );
    this.composer.addPass(this.bloomPass);

    this.vBlurPre = new ShaderPass(TiltShiftPreShader);
    this.vBlurPre.uniforms.uResolution.value.set(this.viewW, this.viewH);
    this.composer.addPass(this.vBlurPre);

    this.vBlur = new ShaderPass(TiltShiftShader);
    this.vBlur.uniforms.uResolution.value.set(this.viewW, this.viewH);
    this.vBlur.uniforms.uTaps.value = this.isMobileLike ? 18.0 : 24.0;
    this.vBlur.uniforms.uVignette.value = 0.26;
    this.vBlur.uniforms.uCinemaContrast.value = 0.68;
    this.vBlur.uniforms.uFilmGrain.value = 0.014;
    this.composer.addPass(this.vBlur);
    this.composer.addPass(new OutputPass());
    this._applyTiltShift();
  }

  setMood(mode) {
    this.activeMood = mode;
    if (mode === 'noon') {
      // 秋岚通透 · 昼：明朗清脆微暖秋阳（3:1 立体光比）+ 清晰青石凹凸 + 柔和金白丁达尔光束与古灯暖意
      this.scene.background.set('#92B4C6');
      this.scene.fog.color.set('#80A3B6');
      this.sunLight.color.set('#FFF0D4');
      this.sunLight.intensity = 3.90;
      this.sunOffset = new THREE.Vector3(28, 19.5, -5);
      this.hemiLight.color.set('#A2C8DE');
      this.hemiLight.groundColor.set('#4C6778');
      this.hemiLight.intensity = 1.30;
      if (this.renderer) this.renderer.toneMappingExposure = 1.07;
      if (this.bloomPass) {
        this.bloomPass.strength = this.isMobileLike ? 0.24 : 0.31;
        this.bloomPass.radius = 0.40;
        this.bloomPass.threshold = this.isMobileLike ? 0.78 : 0.72;
      }
      if (this.vBlur) {
        this.vBlur.uniforms.uVignette.value = 0.21;
        this.vBlur.uniforms.uCinemaContrast.value = 0.65;
        this.vBlur.uniforms.uBokehBoost.value = this.isMobileLike ? 2.0 : 3.2;
      }
      if (this.matWindow) this.matWindow.emissiveIntensity = 1.12;
      if (this.matGatePaper) this.matGatePaper.emissiveIntensity = 0.88;
      if (this.matGateSilk) this.matGateSilk.emissiveIntensity = 1.18;
      if (this.heroLight) this.heroLight.intensity = 2.15;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.22;
      if (this.dustPoints) { this.dustPoints.material.color.set('#FFF4DC'); this.dustPoints.material.opacity = 0.56; this.dustPoints.material.size = 0.22; }
      for (const l of this.lanternLights || []) {
        if (l.pl) { l.pl.color.set('#F5BC62'); l.pl.intensity = l.isCandle ? 1.8 : (l.isPorch ? 3.5 : 2.8); l.pl.distance = l.isCandle ? 8 : (l.isPorch ? 23 : 19); }
        l.bulbMat.emissiveIntensity = 2.10;
        if (l.halo) l.halo.material.opacity = 0.32;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.uniforms.uColor.value.set('#FFF0CE');
        sh.baseOpacity = 0.36;
        sh.m.rotation.z = -0.46;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = 0.09;
      }
    } else if (mode === 'dusk') {
      // 血枫残阳 · 昏：明朗琥珀余晖 + 全场暖灯与窗格光晕大幅强化
      this.scene.background.set('#7C6B72');
      this.scene.fog.color.set('#6C626E');
      this.sunLight.color.set('#FFCE8C');
      this.sunLight.intensity = 2.70;
      this.sunOffset = new THREE.Vector3(28, 19.5, -5);
      this.hemiLight.color.set('#DABCB6');
      this.hemiLight.groundColor.set('#6A7480');
      this.hemiLight.intensity = 1.60;
      if (this.renderer) this.renderer.toneMappingExposure = 1.07;
      if (this.bloomPass) {
        this.bloomPass.strength = this.isMobileLike ? 0.30 : 0.40;
        this.bloomPass.radius = 0.44;
        this.bloomPass.threshold = this.isMobileLike ? 0.72 : 0.64;
      }
      if (this.vBlur) {
        this.vBlur.uniforms.uVignette.value = 0.26;
        this.vBlur.uniforms.uCinemaContrast.value = 0.64;
        this.vBlur.uniforms.uBokehBoost.value = this.isMobileLike ? 2.2 : 3.9;
      }
      if (this.matWindow) this.matWindow.emissiveIntensity = 1.55;
      if (this.matGatePaper) this.matGatePaper.emissiveIntensity = 1.12;
      if (this.matGateSilk) this.matGateSilk.emissiveIntensity = 1.48;
      if (this.heroLight) this.heroLight.intensity = 3.4;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.36;
      if (this.dustPoints) { this.dustPoints.material.color.set('#FFD894'); this.dustPoints.material.opacity = 0.66; this.dustPoints.material.size = 0.24; }
      for (const l of this.lanternLights || []) {
        if (l.pl) {
          l.pl.color.set('#FFB85C');
          l.pl.intensity = l.isCandle ? 2.6 : (l.isPorch ? 5.2 : 4.2);
          l.pl.distance = l.isCandle ? 9 : (l.isPorch ? 26 : 22);
        }
        l.bulbMat.emissiveIntensity = 2.75;
        if (l.halo) l.halo.material.opacity = 0.48;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.uniforms.uColor.value.set('#FFC986');
        sh.baseOpacity = 0.26;
        sh.m.rotation.z = -0.46;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = 0.14;
      }
    } else {
      // 晦夜骤雨 · 夜：银蓝月光映湿青石（比黄昏略暗有夜色层次，绝不死黑！）+ 万灯通明暖金光晕
      this.scene.background.set('#142336');
      this.scene.fog.color.set('#1F3349');
      this.sunLight.color.set('#C4DFFF');
      this.sunLight.intensity = 1.85;
      this.sunOffset = new THREE.Vector3(24, 23, -4);
      this.hemiLight.color.set('#7DA8D2');
      this.hemiLight.groundColor.set('#4A657E');
      this.hemiLight.intensity = 1.28;
      if (this.renderer) this.renderer.toneMappingExposure = 1.01;
      if (this.bloomPass) {
        this.bloomPass.strength = this.isMobileLike ? 0.36 : 0.50;
        this.bloomPass.radius = 0.50;
        this.bloomPass.threshold = this.isMobileLike ? 0.68 : 0.56;
      }
      if (this.vBlur) {
        this.vBlur.uniforms.uVignette.value = 0.28;
        this.vBlur.uniforms.uCinemaContrast.value = 0.64;
        this.vBlur.uniforms.uBokehBoost.value = this.isMobileLike ? 2.4 : 4.6;
      }
      if (this.matWindow) this.matWindow.emissiveIntensity = 1.85;
      if (this.matGatePaper) this.matGatePaper.emissiveIntensity = 1.45;
      if (this.matGateSilk) this.matGateSilk.emissiveIntensity = 1.85;
      if (this.heroLight) this.heroLight.intensity = 4.6;
      if (this.heroLanternHalo) this.heroLanternHalo.material.opacity = 0.46;
      if (this.dustPoints) { this.dustPoints.material.color.set('#E2F2FF'); this.dustPoints.material.opacity = 0.66; this.dustPoints.material.size = 0.24; }
      for (const l of this.lanternLights || []) {
        const isCandle = l.isCandle;
        if (l.pl) {
          l.pl.color.set('#FFB658');
          l.pl.intensity = isCandle ? 3.2 : (l.isPorch ? 6.4 : 5.2);
          l.pl.distance = isCandle ? 10 : (l.isPorch ? 28 : 24);
        }
        l.bulbMat.emissiveIntensity = isCandle ? 2.8 : 3.3;
        if (l.halo) l.halo.material.opacity = isCandle ? 0.42 : 0.58;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.uniforms.uColor.value.set('#A8D2FC');
        sh.baseOpacity = 0.22;
        sh.m.rotation.z = -0.38;
      }
      for (const bk of this.bokehOrbs || []) {
        bk.baseOpacity = 0.20;
      }
    }
    if (this.qualityTier === 'medium' && this.renderer?.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    const basicTint = mode === 'night' ? '#C6D6EC' : mode === 'dusk' ? '#F6E2CC' : '#FFFFFF';
    for (const bm of Object.values(this.cutoutBasicMats || {})) {
      bm.color.set(basicTint);
    }
    this.mirrorBackdrop?.setMood(mode);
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
    this.decalScale = this.isMobileLike ? 0.24 : 0.36;
    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = Math.round(ARENA_W * this.decalScale);
    this.decalCanvas.height = Math.round(ARENA_H * this.decalScale);
    this.decalCtx = this.decalCanvas.getContext('2d');
    this.decalCtx.imageSmoothingEnabled = false;

    this.decalTex = new THREE.CanvasTexture(this.decalCanvas);
    this.decalTex.colorSpace = THREE.SRGBColorSpace;
    this.decalTex.generateMipmaps = false;
    this.decalTex.minFilter = THREE.NearestFilter;
    this.decalTex.magFilter = THREE.NearestFilter;
    this._decalDirty = false;
    this._lastDecalUploadMs = 0;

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
    decalMesh.renderOrder = -20;
    this.scene.add(decalMesh);
  }

  clearDecals() {
    this.decalCtx.clearRect(0, 0, this.decalCanvas.width, this.decalCanvas.height);
    this._decalDirty = false;
    this.decalTex.needsUpdate = true;
    this._lastDecalUploadMs = performance.now();
  }

  paintDecal(d) {
    if (this.qualityTier === 'low' && d.type === 'slash') return;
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
    this._decalDirty = true;
  }

  // ==================== REALISTIC PBR + 3D GLB AUTUMN MOUNTAIN TEMPLE DIORAMA (HD-2D) ====================
  buildCourtyardDiorama() {
    this.lanternLights = [];
    this.lanternAnchors = [];
    const maxAniso = Math.min(this.isMobileLike ? 4 : 8, this.renderer.capabilities.getMaxAnisotropy());
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();

    // Each surface needs independent UV tiling, not a second copy of the same image.
    const pbrSources = new Map();
    const loadPbrTexture = (url, apply) => {
      if (!pbrSources.has(url)) pbrSources.set(url, texLoader.loadAsync(url));
      pbrSources.get(url).then((texture) => apply(texture.clone()))
        .catch((err) => console.warn('Courtyard texture unavailable:', url, err));
    };

    // Helper: create authentic photogrammetry PBR MeshStandardMaterial (Diffuse + NormalGL + ARM [AO/Rough/Metal])
    const makePbrMat = (prefix, repX, repY, opts = {}) => {
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: !!opts.vertexColors,
        color: opts.color || '#FFFFFF',
        roughness: opts.roughness ?? 0.92,
        metalness: opts.metalness ?? 0.0,
        normalScale: new THREE.Vector2(opts.normalScale ?? 1.15, opts.normalScale ?? 1.15),
        transparent: Boolean(opts.alphaMap),
        alphaMap: opts.alphaMap || null,
        depthWrite: opts.depthWrite ?? true,
      });
      const setupTex = (tex, isColor) => {
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repX, repY);
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = maxAniso;
      };
      const base = `../assets/pbr/${prefix}`;
      loadPbrTexture(new URL(`${base}_diff.webp`, import.meta.url).href, (t) => {
        setupTex(t, true);
        mat.map = t;
        mat.needsUpdate = true;
      });
      loadPbrTexture(new URL(`${base}_nor.webp`, import.meta.url).href, (t) => {
        setupTex(t, false);
        mat.normalMap = t;
        mat.needsUpdate = true;
      });
      loadPbrTexture(new URL(`${base}_arm.webp`, import.meta.url).href, (t) => {
        setupTex(t, false);
        mat.roughnessMap = t;
        mat.aoMap = t;
        mat.aoMapIntensity = opts.aoIntensity ?? 0.85;
        mat.needsUpdate = true;
      });
      return mat;
    };

    // 镜雨悬刹 · Bright, clear rain-wet blue-slate flagstones (1.5x widened UVs kept 1:1 square, never crushed pitch-black!)
    const matCobble = makePbrMat('mossy_cobblestone', 14.25, 7.0, { color: '#94AAB6', roughness: 0.48, metalness: 0.04, normalScale: 1.32, aoIntensity: 0.72 });
    const matForestFloor = makePbrMat('forest_leaves_02', 28, 20, { color: '#344752', roughness: 0.80, normalScale: 1.05 });
    const matHillFloor = makePbrMat('forest_leaves_02', 3.4, 4.8, { color: '#3E5460', roughness: 0.84, normalScale: 1.05 });
    const matStoneWall = makePbrMat('japanese_stone_wall', 4.0, 0.72, { color: '#8C9FA9', roughness: 0.62, normalScale: 1.35 });
    const matStoneWallZ = makePbrMat('japanese_stone_wall', 7.2, 0.58, { color: '#8C9FA9', roughness: 0.62, normalScale: 1.35 });
    const matCopingX = makePbrMat('japanese_stone_wall', 4.2, 0.42, { color: '#8397A2', roughness: 0.56, normalScale: 1.25 });
    const matCopingZ = makePbrMat('japanese_stone_wall', 0.42, 7.6, { color: '#8397A2', roughness: 0.56, normalScale: 1.25 });
    const matStoneUnit = makePbrMat('japanese_stone_wall', 1.2, 1.2, { color: '#889BA5', roughness: 0.60, normalScale: 1.30 });
    const matRoof = makePbrMat('clay_roof_tiles_02', 2.6, 1.8, { color: '#8A8D96', roughness: 0.78, normalScale: 1.35 });
    const matWood = makePbrMat('oak_wood_planks', 1.6, 1.6, { color: '#8F7158', roughness: 0.86, normalScale: 1.15 });
    const matRedWood = makePbrMat('oak_wood_planks', 1.2, 2.0, { color: '#7D3025', roughness: 0.72, normalScale: 1.05 });
    const matPlaster = makePbrMat('damaged_plaster', 2.4, 1.2, { color: '#CFC2AD', roughness: 0.90, normalScale: 1.20 });
    const matBark = makePbrMat('chinese_cedar_bark', 1.2, 2.8, { color: '#866D58', roughness: 0.95, normalScale: 1.30 });
    const matGold = new THREE.MeshStandardMaterial({ color: '#DFAF46', roughness: 0.34, metalness: 0.72 });
    this.matWindow = new THREE.MeshStandardMaterial({
      color: '#FFE09E',
      emissive: new THREE.Color('#FF9E3D'),
      emissiveIntensity: 1.15,
      roughness: 0.42,
    });
    const matHearth = new THREE.MeshStandardMaterial({
      color: '#FFE8A6',
      emissive: new THREE.Color('#FF8C2A'),
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });

    // Slim rectangular wall-foot moss/leaf trim ONLY hugging the outer retaining walls (~0.7m wide -> crisp cobblestones across the entire 1.5x courtyard!)
    const edgeCv = document.createElement('canvas');
    edgeCv.width = 256;
    edgeCv.height = 256;
    const ectx = edgeCv.getContext('2d');
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 256, 256);
    const drawEdgeGrad = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const g = ectx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0.0, 'rgba(135, 135, 135, 1.0)');
      g.addColorStop(0.55, 'rgba(65, 65, 65, 0.55)');
      g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ectx.fillStyle = g;
      ectx.fillRect(rx, ry, rw, rh);
    };
    // Thin wall-foot fade strips along West, East, North & South walls only
    drawEdgeGrad(0, 0, 14, 0, 0, 0, 14, 256);
    drawEdgeGrad(256, 0, 242, 0, 242, 0, 14, 256);
    drawEdgeGrad(0, 0, 0, 16, 0, 0, 256, 16);
    drawEdgeGrad(0, 256, 0, 240, 0, 240, 256, 16);
    const edgeAlphaTex = new THREE.CanvasTexture(edgeCv);
    const matLeafDrift = makePbrMat('forest_leaves_02', 10.0, 5.0, {
      color: '#667B86',
      roughness: 0.58,
      metalness: 0.02,
      normalScale: 0.95,
      alphaMap: edgeAlphaTex,
      depthWrite: false,
    });

    // Subtle processional flagstone path leading straight to the north temple steps!
    const pathAlphaCv = document.createElement('canvas');
    pathAlphaCv.width = 64;
    pathAlphaCv.height = 128;
    const pactx = pathAlphaCv.getContext('2d');
    const pGrad = pactx.createLinearGradient(0, 0, 64, 0);
    pGrad.addColorStop(0.0, '#000000');
    pGrad.addColorStop(0.14, '#FFFFFF');
    pGrad.addColorStop(0.86, '#FFFFFF');
    pGrad.addColorStop(1.0, '#000000');
    pactx.fillStyle = pGrad;
    pactx.fillRect(0, 0, 64, 128);
    const pathAlphaTex = new THREE.CanvasTexture(pathAlphaCv);
    const matPathStone = makePbrMat('mossy_cobblestone', 1.6, 6.2, {
      color: '#849BA6',
      roughness: 0.42,
      metalness: 0.045,
      normalScale: 1.30,
      alphaMap: pathAlphaTex,
      depthWrite: false,
    });

    const addBox = (w, h, d, mat, x, y, z, cast = true, recv = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = recv;
      this.scene.add(m);
      return m;
    };

    // --- 1. REALISTIC PBR GROUND: AUTUMN WOODLAND FLOOR + MOSSY COBBLESTONE COURTYARD + FALLEN LEAF DRIFTS ---
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(210, 160), matForestFloor);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.05;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_W * WORLD_SCALE + 2.2, ARENA_H * WORLD_SCALE + 2.2),
      matCobble
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = 0.0;
    arenaFloor.receiveShadow = true;
    this.scene.add(arenaFloor);

    // Processional stone runner toward the north temple stairway (negative renderOrder so floor overlays NEVER overdraw transparent weapon halos in north half z < 0!)
    const pathV = new THREE.Mesh(new THREE.PlaneGeometry(5.2, ARENA_H * WORLD_SCALE + 1.0), matPathStone);
    pathV.rotation.x = -Math.PI / 2;
    pathV.position.y = 0.008;
    pathV.renderOrder = -26;
    pathV.receiveShadow = true;
    this.scene.add(pathV);

    // Organic fallen-leaf & earth perimeter blending into the cobblestone courtyard edges!
    const leafBorder = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_W * WORLD_SCALE + 3.0, ARENA_H * WORLD_SCALE + 3.0),
      matLeafDrift
    );
    leafBorder.rotation.x = -Math.PI / 2;
    leafBorder.position.y = 0.014;
    leafBorder.renderOrder = -25;
    leafBorder.receiveShadow = true;
    this.scene.add(leafBorder);

    // --- 2. MULTI-TIERED MOSSY JAPANESE STONE RETAINING WALLS (SEAMLESS CORNERS & TERRACES!) ---
    const northZ = -HALF_H - 1.0;
    const southZ = HALF_H + 1.0;
    const wallX = HALF_W + 1.1;       // Exact East/West retaining wall centerline (~17.19)
    const southWallZ = southZ + 0.4;  // Exact South parapet centerline (~12.70)
    // East & West weathered stone retaining walls joining cleanly from the Phoenix Hall wing flanks to the south bastion!
    const ewStartZ = -11.4;
    const ewSpanZ = southWallZ - ewStartZ;
    const ewMidZ = (southWallZ + ewStartZ) * 0.5;
    addBox(1.15, 1.15, ewSpanZ, matStoneWallZ, -wallX, 0.56, ewMidZ);
    addBox(1.38, 0.22, ewSpanZ + 0.2, matCopingZ, -wallX, 1.20, ewMidZ);
    addBox(1.15, 1.15, ewSpanZ, matStoneWallZ, wallX, 0.56, ewMidZ);
    addBox(1.38, 0.22, ewSpanZ + 0.2, matCopingZ, wallX, 1.20, ewMidZ);

    // Continuous stone retaining wing walls capping the south face of the outer E/W embankments (flush with valley_hills.glb!)
    addBox(16.5, 1.02, 1.05, matStoneWall, -wallX - 8.6, 0.50, southWallZ);
    addBox(16.8, 0.22, 1.28, matCopingX, -wallX - 8.6, 1.08, southWallZ);
    addBox(16.5, 1.02, 1.05, matStoneWall, wallX + 8.6, 0.50, southWallZ);
    addBox(16.8, 0.22, 1.28, matCopingX, wallX + 8.6, 1.08, southWallZ);

    // Foreground south low mossy stone retaining parapet + exact-junction corner bastions!
    const southSegW = wallX - 3.6;
    const southSegMidX = (wallX + 3.6) * 0.5;
    addBox(southSegW, 0.72, 0.82, matStoneWall, -southSegMidX, 0.36, southWallZ);
    addBox(southSegW + 0.2, 0.18, 0.98, matCopingX, -southSegMidX, 0.78, southWallZ);
    addBox(southSegW, 0.72, 0.82, matStoneWall, southSegMidX, 0.36, southWallZ);
    addBox(southSegW + 0.2, 0.18, 0.98, matCopingX, southSegMidX, 0.78, southWallZ);
    for (const px of [-3.6, 3.6, -wallX, wallX]) {
      const isCorner = Math.abs(px) > 10;
      const pw = isCorner ? 1.48 : 0.95;
      const ph = isCorner ? 1.28 : 1.12;
      addBox(pw, ph, pw, matStoneUnit, px, ph * 0.5, southWallZ);
      addBox(pw + 0.20, 0.22, pw + 0.20, matStoneUnit, px, ph + 0.08, southWallZ);
    }

    // Exact mirrored height function of widened assets/models/valley_hills.glb (max Python/JS diff <= 3.55e-15 m) -> ZERO floating props & ZERO horizon seam!
    const smooth = (t) => {
      const u = Math.max(0, Math.min(1, t));
      return u * u * (3 - 2 * u);
    };
    const sampleValleyHeight = (x, z) => {
      const a = Math.abs(x);
      const dx = Math.max(0, a - 24.9);
      const dz = Math.max(0, -12.4 - z);
      const d = Math.hypot(dx, dz);
      const ramp = 1 - Math.exp(-Math.pow(d / 3, 1.6));
      const base = 0.92 + 0.44 * (1 - Math.exp(-Math.pow(dz / 3.8, 1.4)));
      const n = Math.max(0, (-19.5 - z) / 36);
      const f = Math.max(0, (a - 28.5) / 44);
      const wave = 1.15 * Math.sin(0.095 * x + 0.6) * Math.cos(0.085 * z - 0.4)
        + 0.55 * Math.sin(0.21 * x - 0.17 * z + 1.1);
      const rise = (8.2 + 1.6 * Math.sin(0.15 * x) + 0.9 * Math.cos(0.26 * x)) * Math.pow(n, 1.45)
        + 5.8 * Math.pow(f, 1.55);
      const fade = (1 - smooth((-z - 60) / 23)) * (1 - smooth((a - 78) / 25));
      const raw = -0.14 + ramp * (base + fade * (rise + wave * Math.min(1, d / 8.5)));
      const pad = 0.92 * ramp * Math.exp(-Math.pow(x / 28.5, 4)) * Math.exp(-Math.pow((z + 15.8) / 4.8, 2));
      const y = raw + (1.24 - raw) * pad;
      const south = -0.09 + 0.6 * Math.min(1, dx / 7.5) * Math.max(0, 1 - (z - 12.2) / 6)
        + 0.06 * Math.sin(0.18 * x) * Math.cos(0.22 * z);
      return y + (south - y) * smooth((z - 12.2) / 2);
    };
    const groundY = (x, z, sink = 0.16) => sampleValleyHeight(x, z) - sink;

    // Sculpted mossy temple garden boulders strictly grounded on the valley terrain (zero floating!)
    const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const boulderSpots = [
      // Outer South-West woodland & wing wall
      { x: -wallX - 3.2, z: 9.2, sx: 1.55, sy: 0.82, sz: 1.25, ry: 0.4 },
      { x: -wallX - 4.6, z: 10.1, sx: 1.05, sy: 0.58, sz: 0.95, ry: 1.9 },
      { x: -wallX - 2.4, z: 4.6, sx: 1.35, sy: 0.74, sz: 1.18, ry: 2.3 },
      { x: -wallX - 5.2, z: southWallZ + 2.4, sx: 1.75, sy: 0.72, sz: 1.35, ry: 0.8, flat: true },
      { x: -13.6, z: southWallZ + 2.6, sx: 1.45, sy: 0.52, sz: 1.12, ry: 1.5, flat: true },
      // Outer South-East woodland & wing wall
      { x:  wallX + 3.2, z: 9.0, sx: 1.55, sy: 0.80, sz: 1.28, ry: 2.7 },
      { x:  wallX + 4.7, z: 10.0, sx: 1.12, sy: 0.62, sz: 0.96, ry: 0.6 },
      { x:  wallX + 2.5, z: 4.8, sx: 1.40, sy: 0.75, sz: 1.15, ry: 1.4 },
      { x:  wallX + 5.2, z: southWallZ + 2.5, sx: 1.70, sy: 0.70, sz: 1.32, ry: 3.1, flat: true },
      { x:  13.6, z: southWallZ + 2.6, sx: 1.45, sy: 0.52, sz: 1.12, ry: 0.3, flat: true },
    ];
    for (const b of boulderSpots) {
      const m = new THREE.Mesh(boulderGeo, matStoneUnit);
      const by = b.flat ? 0.08 : groundY(b.x, b.z, 0.12);
      m.position.set(b.x, by, b.z);
      m.scale.set(b.sx, b.sy, b.sz);
      m.rotation.set(0.15, b.ry, 0.08);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // --- 3. LOAD REAL 3D .GLB ARCHITECTURE, AUTUMN FOREST & PHOTOGRAMMETRY PROPS VIA GLTFLOADER! ---
    this.shrine = new ShrineVista(this.scene, HALF_W * 2, HALF_H * 2, matStoneUnit);
    this.mirrorBackdrop = new MirrorRainBackdrop(this.scene, {
      halfW: HALF_W,
      halfH: HALF_H,
      wallX,
      southWallZ,
    });
    this.mirrorBackdrop.setMood(this.activeMood || 'noon');
    this.gateLamps = [];
    this.windTrees = [];
    const painted = { vertexColors: true, aoIntensity: 0.4, normalScale: 0.74 };
    this.matGatePaper = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: new THREE.Color('#E8C074'),
      emissive: new THREE.Color('#E8B258'),
      emissiveIntensity: 0.56,
      roughness: 0.72,
      metalness: 0,
    });
    this.matGateSilk = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: new THREE.Color('#D63A28'),
      emissive: new THREE.Color('#E24328'),
      emissiveIntensity: 0.72,
      roughness: 0.65,
      metalness: 0,
    });
    const pbrNameMap = {
      gate_granite: makePbrMat('damaged_plaster', 1.1, 1.1, {
        ...painted, color: new THREE.Color(1.02, 1.14, 1.26),
      }),
      gate_lacquer: makePbrMat('oak_wood_planks', 0.85, 0.65, {
        ...painted, roughness: 0.78, color: new THREE.Color(2.05, 1.32, 1.08),
      }),
      gate_plaster: makePbrMat('damaged_plaster', 1.1, 1.1, {
        ...painted, roughness: 0.88, color: new THREE.Color(1.22, 1.24, 1.20),
      }),
      gate_slate: makePbrMat('clay_roof_tiles_02', 1.2, 1.2, {
        ...painted, roughness: 0.46, color: new THREE.Color(0.68, 1.08, 1.52),
      }),
      gate_bronze: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.40, metalness: 0.34 }),
      // Mood-reactive glowing shoji windows & vermilion lanterns (restrained in Noon, luminous in Dusk & Night!)
      gate_paper: this.matGatePaper,
      gate_silk: this.matGateSilk,
      valley_terrain: makePbrMat('forest_leaves_02', 1.0, 1.0, {
        ...painted, color: new THREE.Color(0.76, 0.90, 0.96), roughness: 0.88, normalScale: 1.10,
      }),
      susuki_foliage: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide,
      }),
      mat_stone: matStoneUnit,
      mat_plaster: matPlaster,
      mat_roof: matRoof,
      mat_wood: matWood,
      mat_redwood: matRedWood,
      mat_bark: matBark,
      mat_gold: matGold,
      mat_window: this.matWindow,
      mat_hearth: matHearth,
    };

    const loadGlbInstances = (relPath, instances, onEach = null, castShad = true) => {
      const url = new URL(relPath, import.meta.url).href;
      gltfLoader.load(url, (gltf) => {
        const proto = gltf.scene;
        proto.traverse((node) => {
          if (!node.isMesh) return;
          node.castShadow = castShad;
          node.receiveShadow = true;
          const mName = node.material?.name;
          if (mName && pbrNameMap[mName]) {
            node.material = pbrNameMap[mName];
            if (['gate_lacquer', 'gate_bronze', 'gate_paper', 'gate_plaster', 'gate_slate'].includes(mName)) {
              node.material.side = THREE.DoubleSide;
            }
          } else if (node.material) {
            // Ensure embedded foliage/prop textures render crisp & physically grounded
            if (node.material.map) {
              node.material.map.anisotropy = maxAniso;
            }
            if (node.material.alphaMode === 'MASK' || node.material.alphaTest > 0) {
              node.material.alphaTest = 0.42;
              node.material.side = THREE.DoubleSide;
            }
          }
        });
        for (const inst of instances) {
          const clone = proto.clone(true);
          clone.position.set(inst.x, inst.y ?? 0, inst.z);
          if (inst.ry) clone.rotation.y = inst.ry;
          const s = inst.s ?? 1;
          clone.scale.set(inst.sx ?? s, inst.sy ?? s, inst.sz ?? s);
          clone.updateMatrixWorld(true);
          clone.traverse((n) => { n.matrixAutoUpdate = false; n.updateMatrix(); });
          this.scene.add(clone);
          if (onEach) onEach(clone, inst);
        }
      });
    };

    // A0) Seamless Blender-sculpted surrounding autumn foothills & terrace terrain (eliminates ALL map-edge seams!)
    loadGlbInstances('../assets/models/valley_hills.glb', [{ x: 0, y: 0, z: 0, s: 1.0 }], null, false);

    // A1) Byōdō-in Phoenix Hall Complete Temple Complex (Chūdō + L-Shaped Embracing Wings + Twin Corner Towers + Birō + Swinging SilkLeft/SilkRight Lamps!)
    // Placed at z = -11.4, s = 0.985 -> 1:1 aligned with COURTYARD_BLOCKERS in src/game.js!
    const phoenixZ = -11.4;
    loadGlbInstances('../assets/models/phoenix_hall.glb', [{ x: 0, y: 0, z: phoenixZ, s: 0.985 }], (hall) => {
      for (const name of ['SilkLeft', 'SilkRight']) {
        const lamp = hall.getObjectByName(name);
        if (!lamp) continue;
        lamp.matrixAutoUpdate = true;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.warmHaloTex, color: '#FF5121', opacity: 0.36,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        halo.scale.set(2.5, 2.5, 1);
        halo.position.set(0, -1.13, 0);
        lamp.add(halo);
        this.gateLamps.push(lamp);
      }
    });

    // Performance-engineered PointLight + Stylized Temple Bokeh Beacon Array aligned to Phoenix Hall sanctuary & Twin Corner Towers
    const addVisualHaloSpot = (x, y, z, isCandle = false, scale = 1.75, tint = '#FFB85C') => {
      const pos = new THREE.Vector3(x, y, z);
      this.lanternLights.push({ pl: null, pos, bulbMat: matHearth, isCandle, isPorch: false, haloScale: scale, haloTint: tint });
      return pos;
    };
    const porchLight = new THREE.PointLight('#FF9E3D', 3.6, 26, 1.45);
    porchLight.position.set(0, 3.15, phoenixZ + 5.1);
    this.scene.add(porchLight);
    this.lanternLights.push({ pl: porchLight, pos: porchLight.position, bulbMat: matHearth, isCandle: false, isPorch: true, haloScale: 2.8, haloTint: '#FF9A38' });

    // Dedicated warm amber East Corner Tower (东翼隅楼 + 悬钟) light synced to widened Phoenix Hall (±22.852 m)
    const towerX = 23.2 * 0.985;
    const towerZ = phoenixZ + 0.2 * 0.985;
    if (!this.isMobileLike) {
      const bellLight = new THREE.PointLight('#FFA63E', 3.2, 18, 1.5);
      bellLight.position.set(towerX, 6.4, towerZ);
      this.scene.add(bellLight);
      this.lanternLights.push({ pl: bellLight, pos: bellLight.position, bulbMat: matHearth, isCandle: false, isPorch: true, haloScale: 3.0, haloTint: '#FF9E3A' });
    } else {
      addVisualHaloSpot(towerX, 6.4, towerZ, false, 3.0, '#FF9E3A');
    }

    // West Corner Tower & Widened 8-Bay Wing Gallery warm lantern accents
    for (const [lx, ly, lz, sc, tint] of [
      [-towerX, 6.4, towerZ, 2.8, '#FFB244'],
      [-towerX, 4.4, phoenixZ + 6.2, 2.1, '#FF8A34'],
      [ towerX, 4.4, phoenixZ + 6.2, 2.1, '#FF8A34'],
      [-17.4, 4.4, phoenixZ + 1.1, 1.9, '#FF8E3A'],
      [ 17.4, 4.4, phoenixZ + 1.1, 1.9, '#FF8E3A'],
      [-11.2, 4.4, phoenixZ + 1.1, 1.9, '#FF8E3A'],
      [ 11.2, 4.4, phoenixZ + 1.1, 1.9, '#FF8E3A'],
    ]) {
      addVisualHaloSpot(lx, ly, lz, false, sc, tint);
    }

    // Delicate Stair-Cheek Votive Candle Points flanking the Phoenix Hall central stairs
    const candleGeo = new THREE.SphereGeometry(0.085, 6, 6);
    const candleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.55, 0.72) });
    for (const sx of [-1, 1]) {
      for (const [cy, cz] of [[0.45, phoenixZ + 6.7], [0.85, phoenixZ + 5.95], [1.22, phoenixZ + 5.25]]) {
        const cm = new THREE.Mesh(candleGeo, candleMat);
        cm.position.set(sx * 2.28, cy, cz);
        this.scene.add(cm);
        addVisualHaloSpot(sx * 2.28, cy, cz, true, 1.15, '#FFD06A');
      }
    }

    // B) Sculpted Hexagonal Stone Pagoda Lanterns (古刹石灯笼) — permanent static PointLights scaled by quality tier (ZERO swapping/flickering!)
    const lanternSpots = [
      { x: -3.8, y: 0.0, z: phoenixZ + 6.1, s: 1.08, lit: true, qMin: 'medium' },
      { x:  3.8, y: 0.0, z: phoenixZ + 6.1, s: 1.08, lit: true, qMin: 'medium' },
      { x: -13.2, y: 0.0, z: phoenixZ + 3.8, s: 1.02, lit: true, qMin: 'medium' },
      { x:  13.2, y: 0.0, z: phoenixZ + 3.8, s: 1.02, lit: true, qMin: 'medium' },
      { x: -HALF_W - 0.15, y: 0.0, z: -2.6, s: 1.02, lit: true, qMin: 'high' },
      { x:  HALF_W + 0.15, y: 0.0, z: -2.6, s: 1.02, lit: true, qMin: 'high' },
      { x: -HALF_W - 0.15, y: 0.0, z:  5.2, s: 1.02, lit: true, qMin: 'high' },
      { x:  HALF_W + 0.15, y: 0.0, z:  5.2, s: 1.02, lit: true, qMin: 'high' },
      { x: -3.6, y: 1.25, z: southWallZ, s: 0.88, lit: true, qMin: 'high' },
      { x:  3.6, y: 1.25, z: southWallZ, s: 0.88, lit: true, qMin: 'high' },
      { x: -13.8, y: 0.92, z: southWallZ, s: 0.90, lit: false, qMin: 'none' },
      { x:  13.8, y: 0.92, z: southWallZ, s: 0.90, lit: false, qMin: 'none' },
      { x: -wallX - 4.2, y: 0.92, z: 7.4, s: 1.04, lit: false, qMin: 'none' },
      { x:  wallX + 4.2, y: 0.92, z: 7.4, s: 1.04, lit: false, qMin: 'none' },
    ];
    loadGlbInstances('../assets/models/stone_lantern.glb', lanternSpots);
    for (const ls of lanternSpots) {
      const lp = addVisualHaloSpot(ls.x, (ls.y || 0) + 2.2 * ls.s, ls.z, false);
      this.lanternAnchors.push(lp);
      if (ls.lit) {
        const pl = new THREE.PointLight('#FF9538', 2.4, 15.0, 1.6);
        pl.position.copy(lp);
        this.scene.add(pl);
        this.lanternLights.push({ pl, pos: pl.position, bulbMat: matHearth, isCandle: false, isPorch: false, isPooled: true, qMin: ls.qMin });
      }
    }

    // C) Bronze Temple Urns + Cohesive Blender Autumn Susuki Clumps (EVERY instance strictly grounded via groundY -> ZERO floating!)
    loadGlbInstances('../assets/models/brass_urn.glb', [
      { x: -wallX, y: 1.42, z: southWallZ, s: 3.1, ry: 0.4 },
      { x:  wallX, y: 1.42, z: southWallZ, s: 3.1, ry: 1.1 },
      { x: -wallX - 2.2, y: groundY(-wallX - 2.2, -2.0, 0.06), z: -2.0, s: 3.2, ry: 0.4 },
      { x:  wallX + 2.2, y: groundY( wallX + 2.2,  2.2, 0.06), z:  2.2, s: 3.2, ry: 1.1 },
    ]);
    const registerSusuki = (clump, inst) => {
      clump.matrixAutoUpdate = true;
      clump.rotation.order = 'ZXY';
      this.windTrees.push({ tree: clump, phase: inst.x * 0.43 + inst.z * 0.29, isClump: true });
    };
    loadGlbInstances('../assets/models/susuki_clump.glb', [
      // Grounded along inner stone retaining wall foot (y = 0.0 courtyard floor)
      { x: -6.2,  y: 0.0, z: northZ + 0.56, s: 1.02, ry: 0.4 },
      { x:  6.2,  y: 0.0, z: northZ + 0.56, s: 1.04, ry: 2.3 },
      { x: -14.8, y: 0.0, z: northZ + 0.56, s: 1.00, ry: 1.6 },
      { x:  14.8, y: 0.0, z: northZ + 0.56, s: 1.00, ry: 4.1 },
      // Outer East & West embankments rooted deeply into valley_hills.glb via groundY()
      { x: -wallX - 1.9, y: groundY(-wallX - 1.9, -7.2, 0.14), z: -7.2, s: 1.18, ry: 0.8 },
      { x:  wallX + 1.9, y: groundY( wallX + 1.9, -7.0, 0.14), z: -7.0, s: 1.18, ry: 2.6 },
      { x: -wallX - 2.1, y: groundY(-wallX - 2.1,  2.4, 0.14), z:  2.4, s: 1.24, ry: 1.9 },
      { x:  wallX + 2.1, y: groundY( wallX + 2.1,  3.0, 0.14), z:  3.0, s: 1.22, ry: 3.8 },
      { x: -wallX - 2.5, y: groundY(-wallX - 2.5,  7.8, 0.14), z:  7.8, s: 1.28, ry: 0.5 },
      { x:  wallX + 2.5, y: groundY( wallX + 2.5,  7.6, 0.14), z:  7.6, s: 1.26, ry: 2.9 },
      // South foreground outer corners (grounded on outer leaf floor y = 0.0)
      { x: -13.2, y: 0.0, z: southWallZ + 1.35, s: 1.22, ry: 1.2 },
      { x: -8.6,  y: 0.0, z: southWallZ + 1.45, s: 1.08, ry: 3.1 },
      { x:  8.6,  y: 0.0, z: southWallZ + 1.45, s: 1.10, ry: 0.7 },
      { x:  13.4, y: 0.0, z: southWallZ + 1.35, s: 1.22, ry: 2.4 },
    ], registerSusuki, false);

    // D) Rustic Weathered Timber Temple Fences strictly along outer E/W/S wing walls (grounded via groundY!)
    loadGlbInstances('../assets/models/wooden_fence.glb', [
      { x: -wallX - 2.2, y: groundY(-wallX - 2.2, -8.6, 0.08), z: -8.6, s: 1.05, ry: Math.PI * 0.5 },
      { x:  wallX + 2.2, y: groundY( wallX + 2.2, -8.6, 0.08), z: -8.6, s: 1.05, ry: Math.PI * 0.5 },
      { x: -wallX - 5.2, y: groundY(-wallX - 5.2, southWallZ - 0.9, 0.08), z: southWallZ - 0.9, s: 1.08, ry: 0.05 },
      { x:  wallX + 5.2, y: groundY( wallX + 5.2, southWallZ - 0.9, 0.08), z: southWallZ - 0.9, s: 1.08, ry: -0.05 },
    ]);

    // Rotate the actual shadow-casting maple meshes & Blender susuki clumps gently in the shared wind.
    const registerMaple = (tree, inst) => {
      tree.matrixAutoUpdate = true;
      tree.rotation.order = 'ZXY';
      this.windTrees.push({ tree, phase: inst.x * 0.31 + inst.z * 0.17 });
    };
    // E) Unified 2-Tree Canopy Palette (Widened framing behind Phoenix Hall wings + NE/NW corner ridges)
    loadGlbInstances('../assets/models/autumn_maple_red.glb', [
      { x: -11.4, y: groundY(-11.4, northZ - 5.2, 0.28), z: northZ - 5.2, s: 1.92, ry: 2.4 },
      { x: -19.2, y: groundY(-19.2, northZ - 6.4, 0.28), z: northZ - 6.4, s: 1.76, ry: 0.7 },
      { x:  19.8, y: groundY( 19.8, northZ - 6.6, 0.28), z: northZ - 6.6, s: 1.80, ry: 1.2 },
      { x: -wallX - 3.6, y: groundY(-wallX - 3.6, -7.2, 0.25), z: -7.2, s: 1.68, ry: 0.3 },
      { x:  wallX + 3.8, y: groundY( wallX + 3.8, -6.8, 0.25), z: -6.8, s: 1.68, ry: 2.1 },
      { x:  wallX + 4.4, y: groundY( wallX + 4.4, -1.0, 0.25), z: -1.0, s: 1.56, ry: 1.8 },
      { x: -wallX - 7.4, y: groundY(-wallX - 7.4,  5.4, 0.25), z:  5.4, s: 1.55, ry: 1.1 },
      { x:  wallX + 7.4, y: groundY( wallX + 7.4,  5.8, 0.25), z:  5.8, s: 1.55, ry: 2.9 },
    ], registerMaple, true);
    loadGlbInstances('../assets/models/ancient_pine.glb', [
      { x: -26.5, y: groundY(-26.5, northZ - 9.4, 0.38), z: northZ - 9.4,  s: 1.95, ry: 2.1 },
      { x: -14.8, y: groundY(-14.8, northZ - 10.4, 0.38), z: northZ - 10.4, s: 1.90, ry: 0.8 },
      { x:  -5.6, y: groundY( -5.6, northZ - 10.8, 0.38), z: northZ - 10.8, s: 1.92, ry: 1.6 },
      { x:   6.4, y: groundY(  6.4, northZ - 10.8, 0.38), z: northZ - 10.8, s: 1.88, ry: 3.1 },
      { x:  15.6, y: groundY( 15.6, northZ - 10.2, 0.38), z: northZ - 10.2, s: 1.90, ry: 0.4 },
      { x:  26.8, y: groundY( 26.8, northZ - 9.2, 0.38), z: northZ - 9.2,  s: 1.96, ry: 1.4 },
      { x: -wallX - 6.8, y: groundY(-wallX - 6.8, -2.2, 0.30), z: -2.2, s: 1.68, ry: 2.9 },
      { x:  wallX + 6.8, y: groundY( wallX + 6.8, -2.4, 0.30), z: -2.4, s: 1.68, ry: 1.7 },
    ], null, true);

    // --- 4. GHOST OF TSUSHIMA / YOTEI CINEMA ATMOSPHERE (SKY VISTA, 3-LAYER MOUNTAINS, BIRDS, PAMPAS GRASS, WIND & RAIN) ---
    this.cinemaAtmo = new CinemaAtmosphere(this.scene, {
      halfW: HALF_W,
      halfH: HALF_H,
      northZ,
      southWallZ,
      wallX,
      isMobile: this.isMobileLike,
    });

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
      // 朱砂赤枫 (Vivid Vermilion — pops fiercely in BOTH normal & Boss Kurosawa Selective-Red mode!)
      { O: '#3B1110', R: '#D9261C', M: '#EE3B28', A: '#F55A38', Y: '#F78A4A', S: '#3A1A14', B: '#6E2A1E' },
      // 古刹丹枫 (Temple Deep Crimson)
      { O: '#340F10', R: '#BC1E19', M: '#D82E22', A: '#EB4C34', Y: '#F27C44', S: '#351814', B: '#5E241C' },
      // 落日血枫 (Deep Blood Maple)
      { O: '#2E0D12', R: '#B21B1B', M: '#CE2A24', A: '#E54434', Y: '#F06A42', S: '#331515', B: '#5A201E' },
      // 醉墨绛红 (Dusk Claret-Vermilion)
      { O: '#360F16', R: '#C42228', M: '#DC322A', A: '#EC523C', Y: '#F4824E', S: '#36161A', B: '#622224' },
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
      const atGate = i < 7;
      const sc = (atGate ? 0.38 : 0.66) + Math.random() * 0.36;
      m.scale.set(sc, sc, sc);
      m.position.set((Math.random() - 0.5) * 38, 0.6 + Math.random() * 8.5, (Math.random() - 0.5) * 28);
      if (atGate) m.position.set(-7 + Math.random() * 12, Math.random() * 6, northZ + 1.2);
      m.castShadow = false;
      this.scene.add(m);
      this.mapleLeaves.push({
        atGate,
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
    // 1. Silky-Soft Feathered Bokeh & Lantern Glow Textures (zero hard outer ring!)
    const bokehCv = document.createElement('canvas');
    bokehCv.width = 128;
    bokehCv.height = 128;
    const bkctx = bokehCv.getContext('2d');
    const bkGrad = bkctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    bkGrad.addColorStop(0.0, 'rgba(255, 246, 218, 0.52)');
    bkGrad.addColorStop(0.32, 'rgba(255, 224, 162, 0.30)');
    bkGrad.addColorStop(0.64, 'rgba(255, 204, 130, 0.10)');
    bkGrad.addColorStop(0.86, 'rgba(255, 190, 108, 0.02)');
    bkGrad.addColorStop(1.0, 'rgba(255, 180, 96, 0.0)');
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
    hGrad.addColorStop(0.0, 'rgba(255, 242, 198, 0.72)');
    hGrad.addColorStop(0.24, 'rgba(255, 194, 102, 0.34)');
    hGrad.addColorStop(0.56, 'rgba(255, 148, 56, 0.09)');
    hGrad.addColorStop(0.82, 'rgba(255, 124, 42, 0.02)');
    hGrad.addColorStop(1.0, 'rgba(255, 116, 36, 0.0)');
    hctx.fillStyle = hGrad;
    hctx.fillRect(0, 0, 128, 128);
    this.warmHaloTex = new THREE.CanvasTexture(haloCv);
    this.warmHaloTex.colorSpace = THREE.SRGBColorSpace;

    // Attach soft additive lens halos to existing temple lanterns & veranda candles!
    for (const l of this.lanternLights || []) {
      if (l.isPooled) continue;
      const hm = new THREE.SpriteMaterial({
        map: this.warmHaloTex,
        color: l.haloTint || '#FFB85C',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(hm);
      sp.position.copy(l.pos || l.pl.position);
      const hs = l.haloScale || (l.isCandle ? 1.05 : 1.85);
      sp.scale.set(hs, hs, 1);
      this.scene.add(sp);
      l.halo = sp;
    }

    // 2. Distant Horizon 3D Circular Bokeh Orbs (anchored far behind temple & mountains -> NEVER clips into walls or doors!)
    this.bokehGroup = new THREE.Group();
    this.scene.add(this.bokehGroup);
    this.bokehOrbs = [];
    const bokehPalette = ['#FFD486', '#FFA94D', '#FFEBB8', '#FFC06E', '#FFE09E', '#A4CEFF'];
    const bgBokehSpecs = [
      // Distant upper mountain-town lantern bokeh strictly behind the north temple & treetops
      [8.5,  5.6, northZ - 14.0, 0.85, 0], [10.4, 5.9, northZ - 14.5, 0.75, 2],
      [13.2, 6.2, northZ - 15.0, 1.05, 1], [15.4, 5.4, northZ - 14.2, 0.82, 3],
      [17.8, 6.6, northZ - 15.5, 0.96, 4], [11.8, 6.8, northZ - 16.0, 0.90, 0],
      [-8.8,  5.7, northZ - 14.0, 0.84, 0], [-10.8, 6.1, northZ - 14.6, 0.78, 2],
      [-13.8, 6.4, northZ - 15.2, 1.02, 1], [-16.2, 5.5, northZ - 14.4, 0.82, 5],
      [-18.4, 6.7, northZ - 15.6, 0.92, 3], [-12.0, 7.0, northZ - 16.2, 0.88, 4],
    ];
    for (let i = 0; i < bgBokehSpecs.length; i++) {
      const [bx, by, bz, sc, ci] = bgBokehSpecs[i];
      const mat = new THREE.SpriteMaterial({
        map: this.bokehTex,
        color: bokehPalette[ci % bokehPalette.length],
        transparent: true,
        opacity: 0.18,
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
        baseOpacity: 0.18,
        phase: i * 1.17,
        isForeground: false,
      });
    }

    // 3. World-Locked Volumetric Tyndall God Rays (ShaderMaterial with smooth world-Y ground fade -> ZERO hard floor cut!)
    this.lightShafts = [];
    this.shaftGroup = new THREE.Group();
    this.scene.add(this.shaftGroup);
    const tyndallVert = `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `;
    const tyndallFrag = `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        // Soft Gaussian horizontal envelope across beam width (zero hard left/right rectangle edges!)
        float dx = (vUv.x - 0.5) * 2.0;
        float horiz = exp(-dx * dx * 3.6) * smoothstep(1.0, 0.72, abs(dx));

        // Delicate crepuscular multi-ray streaks filtering through autumn maple canopy!
        float ray1 = 0.55 + 0.45 * sin(vUv.x * 16.0 + uSeed + uTime * 0.22);
        float ray2 = 0.65 + 0.35 * sin(vUv.x * 29.0 - uSeed * 1.7 + uTime * 0.14);
        float streaks = mix(0.62, 1.0, ray1 * ray2);

        // Soft vertical fade near top & bottom of quad
        float vertQuad = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.70, vUv.y);

        // CRITICAL: World-space Y height fade so beams dissolve seamlessly into misty air ABOVE the cobblestones (ZERO z-buffer seam!)
        float groundSoft = smoothstep(0.35, 3.4, vWorldPos.y);

        float alpha = horiz * streaks * vertQuad * groundSoft * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `;
    // 6 world-locked Tyndall shafts draped naturally across north temple court & mid-courtyard (never follow player!)
    const shaftConfigs = [
      { x: -10.5, y: 4.4, z: -7.5, w: 6.2, h: 11.5, phase: 0.4 },
      { x: -4.2,  y: 4.8, z: -8.6, w: 7.4, h: 12.2, phase: 1.8 },
      { x:  2.6,  y: 4.6, z: -7.2, w: 6.8, h: 11.8, phase: 3.1 },
      { x:  9.4,  y: 4.5, z: -6.8, w: 6.4, h: 11.4, phase: 4.7 },
      { x: -5.8,  y: 4.2, z:  0.8, w: 6.6, h: 10.8, phase: 2.3 },
      { x:  5.4,  y: 4.3, z:  1.4, w: 6.8, h: 11.0, phase: 5.4 },
    ];
    for (const sc of shaftConfigs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color('#FFE09A') },
          uOpacity: { value: 0.24 },
          uTime: { value: 0 },
          uSeed: { value: sc.phase },
        },
        vertexShader: tyndallVert,
        fragmentShader: tyndallFrag,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sc.w, sc.h), mat);
      m.position.set(sc.x, sc.y, sc.z);
      m.rotation.set(0.0, 0.0, -0.42);
      this.shaftGroup.add(m);
      this.lightShafts.push({ m, mat, baseOpacity: 0.24, phase: sc.phase });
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
    this.cutoutBasicMats = {};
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
            emissiveIntensity: 0.38,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 0.82,
            metalness: 0.04,
          });
      mat.userData.frameCount = frameCount;
      targetMap[key] = mat;

      // Lightweight unlit MeshBasicMaterial mirror for 'low' quality (shares exact same texture, 0 extra VRAM, avoids PBR ALU on 60+ late-wave sprites!)
      let basicMat = null;
      if (targetMap === this.cutoutMats && !basicUnlit) {
        basicMat = new THREE.MeshBasicMaterial({
          map: dummyTex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
        });
        basicMat.userData.frameCount = frameCount;
        this.cutoutBasicMats[key] = basicMat;
      }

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
        if (basicMat) {
          basicMat.map = freshTex;
          basicMat.needsUpdate = true;
        }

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
    makePixelCutout('shrine_avatar', PIXEL_SPRITE_URLS.shrine_avatar, true, this.cutoutMats, false, 1);
    this.cutoutMats.shrine_avatar.emissiveIntensity = .39;
    // 4-frame hand-painted Octopath-style attack strips for Red Oni General & Faceless Ink Lord Boss
    makePixelCutout('elite_slam_4f', PIXEL_SPRITE_URLS.elite_slam_4f, true, this.cutoutMats, false, 4);
    makePixelCutout('boss_iaido_4f', PIXEL_SPRITE_URLS.boss_iaido_4f, true, this.cutoutMats, false, 4);
    // Reuse imp & brute materials cleanly for mini & elite
    this.cutoutMats.mini = this.cutoutMats.imp;
    this.flashMats.mini = this.flashMats.imp;
    this.cutoutMats.elite = this.cutoutMats.brute;
    this.flashMats.elite = this.flashMats.brute;

    for (const id of Object.keys(Q_WEAPON_SVGS)) {
      makePixelCutout(id, PIXEL_SPRITE_URLS[`wp_${id}`], false, this.weaponMats);
    }
    makePixelCutout('kanabo', PIXEL_SPRITE_URLS.wp_kanabo, false, this.weaponMats, true);

    this.projCutoutMats = {};
    // 16-bit pixel pickups (gold coin & jade healing gourd)
    makePixelCutout('pickup_gold', PIXEL_SPRITE_URLS.pk_gold, false, this.projCutoutMats, true);
    makePixelCutout('pickup_heal', PIXEL_SPRITE_URLS.pk_heal, false, this.projCutoutMats, true);

    // Crisp 16-bit Pixel-Art Wuxia Projectiles (matches Octopath pixel sprites + PBR cobblestones seamlessly!)
    const makePixelGridMat = (grid, pal, extraOpts = {}) => {
      const rows = grid.length;
      const cols = grid[0].length;
      const cv = document.createElement('canvas');
      cv.width = cols + 2;
      cv.height = rows + 2;
      const c = cv.getContext('2d');
      c.imageSmoothingEnabled = false;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const ch = grid[y][x];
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
        alphaTest: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
        ...extraOpts,
      });
    };

    // 1. Enemy Cinnabar Ghost-Flame Orb (赤鬼火 / 妖炎弹 — 16-bit flickering spirit fireball!)
    this.projCutoutMats.enemy_bullet = makePixelGridMat([
      '.............OOOO.....',
      '..........OOORRRROO...',
      '.......OORRRROOORROO..',
      '....OORRRROOYYYYOORRO.',
      '..OORRRROOYYWWWWYYRRO.',
      '.ORRRROOYYWWWWWYYYRRO.',
      'ORRRROOYYWWWWWWYYYRRO.',
      'ORRRROOYYWWWWWWYYYRRO.',
      '.ORRRROOYYWWWWWYYYRRO.',
      '..OORRRROOYYWWWWYYRRO.',
      '....OORRRROOYYYYOORRO.',
      '.......OORRRROOORROO..',
      '..........OOORRRROO...',
      '.............OOOO.....',
    ], {
      O: '#2B080A', // deep charred crimson outline
      R: '#D82E1F', // vivid vermilion demon flame
      Y: '#FF9D2E', // incandescent amber ring
      W: '#FFF5CC', // blazing white-gold core
    });

    // 2. Player Crossbow Bolt (赤炎弩箭 — steel broadhead + oak shaft + crimson fletching)
    this.projCutoutMats.slug = makePixelGridMat([
      '..OO..............OO....',
      '.ORRO............OSSO...',
      '..ORROOOOOOOOOOOOSWSSO..',
      '.ORRRRRBBBBBBBBBBSSWWSSO',
      '..ORROOOOOOOOOOOOSWSSO..',
      '.ORRO............OSSO...',
      '..OO..............OO....',
    ], {
      O: '#1A1310',
      R: '#D93824',
      B: '#8C5B36',
      S: '#9EAAB8',
      W: '#F0F5FA',
    });

    // 3. Throwing Steel Needle (透骨金针)
    this.projCutoutMats.needle = makePixelGridMat([
      '................OO......',
      '..GGGGGOOOOOOOOSSWWO....',
      '.GGYYYGGGGGGGGSSWWWWWO..',
      '..GGGGGOOOOOOOOSSWWO....',
      '................OO......',
    ], {
      O: '#1C1A1E',
      G: '#D69F34',
      Y: '#FFE794',
      S: '#A8B6C8',
      W: '#F6FAFF',
    });

    // 4. Daoist Paper Talisman (镇妖朱砂符)
    this.projCutoutMats.talisman = makePixelGridMat([
      '....OOOOOOOOOOOOOOOOO...',
      '..OOPPPPPPPPPPPPPPPPPO..',
      '.OPPPRRPPPRPPPRRRPPPPO..',
      'OYPPPRPPPRRRPPRPRPPPPO..',
      '.OPPPRRPPPRPPPRRRPPPPO..',
      '..OOPPPPPPPPPPPPPPPPPO..',
      '....OOOOOOOOOOOOOOOOO...',
    ], {
      O: '#261C14',
      P: '#F4E4BC',
      R: '#D42B1E',
      Y: '#FFBE42',
    });

    // 5. Blazing Spirit Orb (赤莲真火球)
    this.projCutoutMats.orb = makePixelGridMat([
      '..........OOOOO.........',
      '.......OORRRRRROO.......',
      '....OORRRYYYYYYRROO.....',
      '..OORRYYWWWWWWWWYRRO....',
      '.ORRYYWWWWWWWWWWWYRRO...',
      'ORRYYWWWWWWWWWWWWYYRRO..',
      '.ORRYYWWWWWWWWWWWYRRO...',
      '..OORRYYWWWWWWWWYRRO....',
      '....OORRRYYYYYYRROO.....',
      '.......OORRRRRROO.......',
      '..........OOOOO.........',
    ], {
      O: '#36100C',
      R: '#E04224',
      Y: '#FFB43B',
      W: '#FFF7D6',
    });

    // 6. Split Ink & Mystic Violet Homing Droplets
    this.projCutoutMats.droplet_ink = makePixelGridMat([
      '.......OOOO....',
      '....OOOBBBBOO..',
      '..OOBBBBGGGBBO.',
      '.OBBBBBGGGGGBBO',
      '..OOBBBBGGGBBO.',
      '....OOOBBBBOO..',
      '.......OOOO....',
    ], {
      O: '#100E0D',
      B: '#2A2524',
      G: '#8A8078',
    });
    this.projCutoutMats.droplet_purple = makePixelGridMat([
      '.......OOOO....',
      '....OOOPPPPOO..',
      '..OOPPPPLLLPPO.',
      '.OPPPPPLWWLPPO.',
      '..OOPPPPLLLPPO.',
      '....OOOPPPPOO..',
      '.......OOOO....',
    ], {
      O: '#220E36',
      P: '#8446BD',
      L: '#CE8CFF',
      W: '#F8ECFF',
    });

    // 7. Spinning Golden Taiji Chakram & Orbital Prayer Bead
    this.projCutoutMats.chakram = makePixelGridMat([
      '....OOOOOO....',
      '..OOGGGGGGOO..',
      '.OGGYYYYYYGGO.',
      '.OGYOOYYOOYGO.',
      'OGYOOY..YOOYGO',
      'OGYOY....YOYGO',
      'OGYY......YYGO',
      'OGYY......YYGO',
      'OGYOY....YOYGO',
      'OGYOOY..YOOYGO',
      '.OGYOOYYOOYGO.',
      '.OGGYYYYYYGGO.',
      '..OOGGGGGGOO..',
      '....OOOOOO....',
    ], {
      O: '#2A1D0C',
      G: '#C88D2A',
      Y: '#FFE278',
    });
    this.projCutoutMats.orbital_bead = makePixelGridMat([
      '...OOOOOO...',
      '..OGGGGGGO..',
      '.OGYYWWYYGO.',
      'OGYWWYYRRYGO',
      'OGYWWYYRRYGO',
      'OGYYYYRRRYGO',
      'OGGYYRRRGGGO',
      '.OGGGRRRGGO.',
      '..OOGGGGOO..',
      '...OOOOOO...',
    ], {
      O: '#24140B',
      G: '#C78A28',
      Y: '#FFE27A',
      W: '#FFF8DE',
      R: '#D63222',
    });

    // Keep wild calligraphy crescent slash as high-res ink brushwork
    const projSpec = [
      ['crescent', Q_PROJ_SVGS.crescent, 116, 116],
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

    // 2. Orbiting Wuxia Weapons Pool (6 slots with Tier I~IV progressive qi aura, sacred ring & orbiting spirit wisps!)
    const makeWeaponRingTex = () => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 128;
      const c = cv.getContext('2d');
      const g = c.createRadialGradient(64, 64, 24, 64, 64, 60);
      g.addColorStop(0.0, 'rgba(255, 220, 120, 0.0)');
      g.addColorStop(0.68, 'rgba(255, 180, 72, 0.14)');
      g.addColorStop(0.84, 'rgba(255, 118, 52, 0.72)');
      g.addColorStop(0.92, 'rgba(255, 232, 148, 0.92)');
      g.addColorStop(1.0, 'rgba(255, 180, 72, 0.0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(64, 64, 60, 0, Math.PI * 2);
      c.fill();
      // 8 tiny ancient gold rune notches around the sacred Tier IV halo
      c.strokeStyle = 'rgba(255, 238, 170, 0.92)';
      c.lineWidth = 3;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        c.beginPath();
        c.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
        c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
        c.stroke();
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    this.weaponRingTex = makeWeaponRingTex();
    const wpRingGeo = new THREE.PlaneGeometry(1, 1);

    this.weaponPool = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(this.unitSpriteGeoR, this.weaponMats.katana);
      mesh.castShadow = true;
      mesh.rotation.x = -0.14;
      g.add(mesh);

      // Tier II~IV soft qi aura glow behind the weapon
      const auraMat = new THREE.SpriteMaterial({
        map: this.warmHaloTex,
        color: '#52E5C6',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const aura = new THREE.Sprite(auraMat);
      aura.position.set(0, 0, -0.05);
      aura.renderOrder = 6;
      aura.visible = false;
      g.add(aura);

      // Tier IV rotating sacred golden-cinnabar talisman ring
      const ringMat = new THREE.MeshBasicMaterial({
        map: this.weaponRingTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(wpRingGeo, ringMat);
      ring.position.set(0, 0, -0.07);
      ring.rotation.x = -0.14;
      ring.renderOrder = 7;
      ring.visible = false;
      g.add(ring);

      // Tier III (1 wisp) & Tier IV (2 counter-orbiting spirit flames)
      const wisps = [];
      for (let k = 0; k < 2; k++) {
        const wm = new THREE.SpriteMaterial({
          map: this.warmHaloTex,
          color: k === 0 ? '#FFE278' : '#FF5A32',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ws = new THREE.Sprite(wm);
        ws.renderOrder = 8;
        ws.visible = false;
        g.add(ws);
        wisps.push({ sp: ws, mat: wm });
      }

      g.visible = false;
      this.scene.add(g);
      this.weaponPool.push({ g, mesh, aura, auraMat, ring, ringMat, wisps });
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

    // Shared scratch transform helper & colors for InstancedMesh batching (collapses ~690 late-wave draw calls -> ~8!)
    this._instObj = new THREE.Object3D();
    this._instColorInk = new THREE.Color('#161412');
    this._instColorRed = new THREE.Color('#E23728');
    this._instColorGold = new THREE.Color('#EAB844');

    // 4. Enemy Pool (95) + Batched Enemy Contact Shadows (1 InstancedMesh draw call instead of 95!)
    this.enemyShadowInst = new THREE.InstancedMesh(this.unitPlaneGeo, this.contactShadowMat, 95);
    this.enemyShadowInst.count = 0;
    this.enemyShadowInst.frustumCulled = false;
    this.enemyShadowInst.renderOrder = 1;
    this.scene.add(this.enemyShadowInst);

    this.enemyPool = [];
    const ringGeo = new THREE.RingGeometry(0.88, 1.0, 28);
    const eliteRingMat = new THREE.MeshBasicMaterial({ color: '#EAB844', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const bossRingMat = new THREE.MeshBasicMaterial({ color: '#E23728', transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    this._eliteRingMat = eliteRingMat;
    this._bossRingMat = bossRingMat;

    for (let i = 0; i < 95; i++) {
      const g = new THREE.Group();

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

      g.add(body, flash, wrath);
      g.visible = false;
      this.scene.add(g);
      this.enemyPool.push({ g, body, flash, wrath });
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

    // 6. Pickups InstancedMeshes (2 draw calls instead of 85 individual meshes!)
    this.pickupGoldInst = new THREE.InstancedMesh(this.unitPlaneGeo, this.projCutoutMats.pickup_gold, 85);
    this.pickupGoldInst.count = 0;
    this.pickupGoldInst.frustumCulled = false;
    this.scene.add(this.pickupGoldInst);

    this.pickupHealInst = new THREE.InstancedMesh(this.unitPlaneGeo, this.projCutoutMats.pickup_heal, 40);
    this.pickupHealInst.count = 0;
    this.pickupHealInst.frustumCulled = false;
    this.scene.add(this.pickupHealInst);

    // 7. Player Projectiles InstancedMeshes by sprite key (~1-4 draw calls instead of 220 individual meshes!)
    this.projInstKeys = ['slug', 'needle', 'talisman', 'chakram', 'orb', 'crescent', 'droplet_ink', 'droplet_purple'];
    this.projInstMap = {};
    this._projInstCounts = {};
    for (const k of this.projInstKeys) {
      const inst = new THREE.InstancedMesh(this.unitPlaneGeo, this.projCutoutMats[k] || this.projCutoutMats.slug, 220);
      inst.count = 0;
      inst.frustumCulled = false;
      this.scene.add(inst);
      this.projInstMap[k] = inst;
      this._projInstCounts[k] = 0;
    }

    // 8. Enemy Bullets InstancedMesh (1 draw call instead of 110 individual meshes!)
    this.enemyBulletInst = new THREE.InstancedMesh(this.unitPlaneGeo, this.projCutoutMats.enemy_bullet, 110);
    this.enemyBulletInst.count = 0;
    this.enemyBulletInst.frustumCulled = false;
    this.scene.add(this.enemyBulletInst);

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

    // 10. 3D Bouncing Shards & Particles InstancedMesh (1 draw call instead of 180 individual meshes!)
    const shardGeo = new THREE.TetrahedronGeometry(0.16, 0);
    this.shardInst = new THREE.InstancedMesh(shardGeo, new THREE.MeshBasicMaterial({ color: '#FFFFFF' }), 180);
    this.shardInst.setColorAt(0, this._instColorInk);
    this.shardInst.count = 0;
    this.shardInst.frustumCulled = false;
    this.scene.add(this.shardInst);

    // 11. True 3D Ground Curse Sealing Circles ('咒') — lies flat on PBR cobblestones UNDERNEATH all characters & bullets!
    const hzBaseCv = document.createElement('canvas');
    hzBaseCv.width = 256;
    hzBaseCv.height = 256;
    const hbc = hzBaseCv.getContext('2d');
    const hbg = hbc.createRadialGradient(128, 128, 12, 128, 128, 122);
    hbg.addColorStop(0.0, 'rgba(178, 28, 20, 0.22)');
    hbg.addColorStop(0.74, 'rgba(154, 22, 16, 0.14)');
    hbg.addColorStop(0.95, 'rgba(218, 46, 32, 0.36)');
    hbg.addColorStop(1.0, 'rgba(218, 46, 32, 0.0)');
    hbc.fillStyle = hbg;
    hbc.beginPath();
    hbc.arc(128, 128, 122, 0, Math.PI * 2);
    hbc.fill();
    // Outer ancient dashed cinnabar + sumi-ink sealing circle
    hbc.strokeStyle = 'rgba(26, 12, 10, 0.72)';
    hbc.lineWidth = 6.5;
    hbc.setLineDash([16, 10]);
    hbc.beginPath();
    hbc.arc(128, 128, 116, 0, Math.PI * 2);
    hbc.stroke();
    hbc.strokeStyle = 'rgba(226, 56, 38, 0.88)';
    hbc.lineWidth = 3.2;
    hbc.setLineDash([14, 12]);
    hbc.beginPath();
    hbc.arc(128, 128, 111, 0, Math.PI * 2);
    hbc.stroke();
    hbc.setLineDash([]);
    // 8 subtle Bagua ticks etched onto the ground seal
    hbc.strokeStyle = 'rgba(235, 86, 52, 0.74)';
    hbc.lineWidth = 2.6;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      hbc.beginPath();
      hbc.moveTo(128 + Math.cos(a) * 95, 128 + Math.sin(a) * 95);
      hbc.lineTo(128 + Math.cos(a) * 107, 128 + Math.sin(a) * 107);
      hbc.stroke();
    }
    // Carved cinnabar '咒' rune lying flat in true 3D ground perspective
    hbc.fillStyle = 'rgba(232, 62, 42, 0.80)';
    hbc.font = '900 64px "STKaiti", "KaiTi", "Noto Serif SC", serif';
    hbc.textAlign = 'center';
    hbc.textBaseline = 'middle';
    hbc.fillText('咒', 128, 130);
    const hzBaseTex = new THREE.CanvasTexture(hzBaseCv);
    hzBaseTex.colorSpace = THREE.SRGBColorSpace;

    // Inner expanding detonation-warning ring texture
    const hzRingCv = document.createElement('canvas');
    hzRingCv.width = 256;
    hzRingCv.height = 256;
    const hrc = hzRingCv.getContext('2d');
    const hrg = hrc.createRadialGradient(128, 128, 72, 128, 128, 122);
    hrg.addColorStop(0.0, 'rgba(228, 46, 32, 0.04)');
    hrg.addColorStop(0.76, 'rgba(228, 46, 32, 0.24)');
    hrg.addColorStop(0.94, 'rgba(255, 112, 58, 0.86)');
    hrg.addColorStop(1.0, 'rgba(255, 112, 58, 0.0)');
    hrc.fillStyle = hrg;
    hrc.beginPath();
    hrc.arc(128, 128, 122, 0, Math.PI * 2);
    hrc.fill();
    const hzRingTex = new THREE.CanvasTexture(hzRingCv);
    hzRingTex.colorSpace = THREE.SRGBColorSpace;

    const hzGeo = new THREE.PlaneGeometry(2, 2);
    hzGeo.rotateX(-Math.PI / 2);
    this.hazardPool = [];
    for (let i = 0; i < 20; i++) {
      const g = new THREE.Group();
      const baseMat = new THREE.MeshBasicMaterial({
        map: hzBaseTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const baseMesh = new THREE.Mesh(hzGeo, baseMat);
      baseMesh.position.y = 0.042;
      g.add(baseMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        map: hzRingTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(hzGeo, ringMat);
      ringMesh.position.y = 0.048;
      g.add(ringMesh);

      g.visible = false;
      this.scene.add(g);
      this.hazardPool.push({ g, baseMesh, baseMat, ringMesh, ringMat });
    }

    // ==================== TRUE 3D DEPTH-SORTED BOSS & ELITE SKILL VFX POOLS ====================
    // All ground circles, shockwaves, whirlwinds, cross-slash lines, charge lines & solar beams
    // live as real 3D meshes with hardware Z-buffer depth testing (depthTest: true, depthWrite: false),
    // so characters, foreground stone lanterns, pillars & walls naturally occlude them!
    const makeCanvasTex = (w, h, drawFn) => {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      drawFn(cv.getContext('2d'), w, h);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    // 1. Stylized Sumi-Ink & Cracked-Earth Shockwave Ring (震地环波 — wild dry-brush bristles + fissure spurs!)
    const shockTex = makeCanvasTex(320, 320, (c) => {
      const cx = 160; const cy = 160;
      c.lineCap = 'round';
      // Jagged outer dark sumi-ink brush splash ring
      for (let pass = 0; pass < 3; pass++) {
        c.beginPath();
        const steps = 72;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const wob = Math.sin(a * 11 + pass * 2.1) * 5.5 + Math.cos(a * 19 + pass * 1.4) * 3.5;
          const r = 132 + wob + (pass - 1) * 4.5;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.closePath();
        c.strokeStyle = pass === 0 ? 'rgba(16, 12, 10, 0.90)' : pass === 1 ? '#FFFFFF' : 'rgba(255, 244, 210, 0.95)';
        c.lineWidth = pass === 0 ? 22 : pass === 1 ? 9.5 : 3.2;
        c.stroke();
      }
      // Flying radial ink/earth shatter spikes bursting outward along the shockwave rim
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2 + Math.sin(k * 3.7) * 0.08;
        const r0 = 122 + (k % 3) * 4;
        const r1 = 148 + (k % 4) * 4.5;
        c.strokeStyle = k % 3 === 0 ? '#FFFFFF' : 'rgba(18, 14, 12, 0.85)';
        c.lineWidth = k % 3 === 0 ? 3.2 : 4.2;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c.lineTo(cx + Math.cos(a + 0.06) * r1, cy + Math.sin(a + 0.06) * r1);
        c.stroke();
      }
    });

    // 2. Stylized Cracked-Earth & Sumi-Ink Warning Seal (蓄力裂地/旋风警戒阵)
    const warnDiscTex = makeCanvasTex(320, 320, (c) => {
      const cx = 160; const cy = 160;
      const g = c.createRadialGradient(cx, cy, 10, cx, cy, 144);
      g.addColorStop(0, 'rgba(20, 12, 10, 0.30)');
      g.addColorStop(0.55, 'rgba(218, 42, 26, 0.16)');
      g.addColorStop(0.86, 'rgba(218, 42, 26, 0.28)');
      g.addColorStop(1, 'rgba(218, 42, 26, 0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(cx, cy, 144, 0, Math.PI * 2); c.fill();
      // Jagged radial ground-fissure cracks radiating from impact center
      c.lineCap = 'round';
      for (let k = 0; k < 9; k++) {
        let a = (k / 9) * Math.PI * 2 + 0.2;
        let x = cx + Math.cos(a) * 18;
        let y = cy + Math.sin(a) * 18;
        c.beginPath();
        c.moveTo(x, y);
        for (let s = 1; s <= 4; s++) {
          a += (s % 2 === 0 ? 0.16 : -0.14);
          x += Math.cos(a) * 28;
          y += Math.sin(a) * 28;
          c.lineTo(x, y);
        }
        c.strokeStyle = 'rgba(18, 12, 10, 0.72)';
        c.lineWidth = 5.2;
        c.stroke();
        c.strokeStyle = 'rgba(255, 224, 180, 0.85)';
        c.lineWidth = 1.8;
        c.stroke();
      }
      // Hand-brushed uneven dry-brush ink outer circle
      c.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = 140 + Math.sin(a * 7) * 3.5 + Math.cos(a * 15) * 2.2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.strokeStyle = 'rgba(255, 255, 255, 0.90)';
      c.lineWidth = 5.5;
      c.setLineDash([24, 12, 10, 10]);
      c.stroke();
      c.setLineDash([]);
    });

    // 3. Wild Wolf-Hair Sumi-Ink & Crimson Gale Whirlwind Vortex (鬼将旋风斩 — 狂草暗红墨风旋涡!)
    const whirlBladeTex = makeCanvasTex(320, 320, (c) => {
      const cx = 160; const cy = 160;
      c.lineCap = 'round';
      // Dark swirling sumi-ink tornado wash
      const wash = c.createRadialGradient(cx, cy, 42, cx, cy, 152);
      wash.addColorStop(0, 'rgba(16, 10, 10, 0.02)');
      wash.addColorStop(0.55, 'rgba(22, 12, 12, 0.42)');
      wash.addColorStop(0.84, 'rgba(180, 28, 20, 0.34)');
      wash.addColorStop(1, 'rgba(180, 28, 20, 0)');
      c.fillStyle = wash;
      c.beginPath(); c.arc(cx, cy, 152, 0, Math.PI * 2); c.fill();

      // 3 tapered wild calligraphic spiral brush arms (heavy black ink + crimson blaze + fly-white razor streaks!)
      for (let arm = 0; arm < 3; arm++) {
        const baseA = (arm / 3) * Math.PI * 2;
        const steps = 34;
        for (let s = 0; s < steps; s++) {
          const u0 = s / steps;
          const u1 = (s + 1) / steps;
          const a0 = baseA + u0 * 2.15;
          const a1 = baseA + u1 * 2.15;
          const r0 = 72 + u0 * 68 + Math.sin(u0 * 14 + arm) * 4.5;
          const r1 = 72 + u1 * 68 + Math.sin(u1 * 14 + arm) * 4.5;
          const taper = Math.pow(u1, 0.85) * Math.pow(1 - u1 * 0.25, 0.5);

          // Heavy black wolf-hair ink tail
          c.strokeStyle = 'rgba(14, 11, 10, 0.90)';
          c.lineWidth = Math.max(2, 26 * taper);
          c.beginPath();
          c.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
          c.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
          c.stroke();

          // Blazing crimson slash trail
          c.strokeStyle = arm === 0 ? '#FF523B' : '#D62418';
          c.lineWidth = Math.max(1.5, 13 * taper);
          c.beginPath();
          c.moveTo(cx + Math.cos(a0) * (r0 + 3), cy + Math.sin(a0) * (r0 + 3));
          c.lineTo(cx + Math.cos(a1) * (r1 + 3), cy + Math.sin(a1) * (r1 + 3));
          c.stroke();

          // Dry-brush white '飞白' leading razor edge
          if (u0 > 0.35) {
            c.strokeStyle = '#FFF5DC';
            c.lineWidth = Math.max(1, 4.2 * taper);
            c.beginPath();
            c.moveTo(cx + Math.cos(a0) * (r0 + 7), cy + Math.sin(a0) * (r0 + 7));
            c.lineTo(cx + Math.cos(a1) * (r1 + 7), cy + Math.sin(a1) * (r1 + 7));
            c.stroke();
          }
        }
        // Tangential ink-droplet scatter flying off the club tip
        for (let d = 0; d < 6; d++) {
          const da = baseA + 1.55 + d * 0.12;
          const dr = 136 + (d % 3) * 7;
          c.fillStyle = d % 2 === 0 ? '#141210' : '#FF5A40';
          c.beginPath();
          c.ellipse(cx + Math.cos(da) * dr, cy + Math.sin(da) * dr, 6.5, 2.2, da + Math.PI * 0.5, 0, Math.PI * 2);
          c.fill();
        }
      }
    });

    // 4. Stylized Kurosawa Razor Calligraphy Blade-Line Textures (一闪十字斩界细刀线 + 白虹刀光)
    const ribbonDashTex = makeCanvasTex(512, 64, (c) => {
      // Soft dark-crimson aura gutter
      const g = c.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0.0, 'rgba(18, 10, 10, 0)');
      g.addColorStop(0.32, 'rgba(218, 32, 22, 0.24)');
      g.addColorStop(0.50, 'rgba(255, 80, 56, 0.48)');
      g.addColorStop(0.68, 'rgba(218, 32, 22, 0.24)');
      g.addColorStop(1.0, 'rgba(18, 10, 10, 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 64);
      // Razor-fine jagged calligraphy crimson ink thread (like Sekiro / Tsushima death-line!)
      c.strokeStyle = '#FFFFFF';
      c.lineWidth = 3.2;
      c.beginPath();
      for (let x = 0; x <= 512; x += 8) {
        const y = 32 + Math.sin(x * 0.09) * 1.4 + Math.cos(x * 0.23) * 0.9;
        if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
      // Dry-brush bristle flecks along the blade line
      for (let x = 14; x < 500; x += 26) {
        c.fillStyle = x % 52 === 0 ? '#FFFFFF' : 'rgba(20, 12, 10, 0.72)';
        c.fillRect(x, 26 + (x % 11), 10, 2);
      }
    });
    ribbonDashTex.wrapS = THREE.RepeatWrapping;

    const ribbonFlashTex = makeCanvasTex(256, 64, (c) => {
      // Explosive Kurosawa steel gash: jagged sumi-ink tear flanks + blinding white-crimson core!
      const g = c.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0.0, 'rgba(14, 10, 10, 0)');
      g.addColorStop(0.16, 'rgba(14, 10, 10, 0.92)');
      g.addColorStop(0.30, 'rgba(232, 38, 28, 0.96)');
      g.addColorStop(0.46, 'rgba(255, 255, 255, 1.0)');
      g.addColorStop(0.54, 'rgba(255, 255, 255, 1.0)');
      g.addColorStop(0.70, 'rgba(232, 38, 28, 0.96)');
      g.addColorStop(0.84, 'rgba(14, 10, 10, 0.92)');
      g.addColorStop(1.0, 'rgba(14, 10, 10, 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 64);
      // Jagged dry-brush streaks ripping along the cleave
      c.strokeStyle = 'rgba(255, 250, 232, 0.85)';
      c.lineWidth = 2;
      for (let row = 0; row < 3; row++) {
        const y0 = 20 + row * 12;
        c.beginPath();
        c.moveTo(0, y0);
        for (let x = 16; x <= 256; x += 16) c.lineTo(x, y0 + Math.sin(x * 0.17 + row * 2) * 3.5);
        c.stroke();
      }
    });

    // 5. Sacred Buddhist Molten-Gold Solar Beam Texture (古佛·大日转轮 — 金墨圣光柱+梵轮光环)
    const solarBeamTex = makeCanvasTex(512, 96, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 96);
      g.addColorStop(0.0, 'rgba(20, 12, 8, 0)');
      g.addColorStop(0.14, 'rgba(20, 12, 8, 0.84)');
      g.addColorStop(0.24, 'rgba(218, 126, 24, 0.92)');
      g.addColorStop(0.38, 'rgba(255, 212, 92, 0.98)');
      g.addColorStop(0.50, 'rgba(255, 252, 232, 1.0)');
      g.addColorStop(0.62, 'rgba(255, 212, 92, 0.98)');
      g.addColorStop(0.76, 'rgba(218, 126, 24, 0.92)');
      g.addColorStop(0.86, 'rgba(20, 12, 8, 0.84)');
      g.addColorStop(1.0, 'rgba(20, 12, 8, 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 96);
      // Glowing sacred seal-rings & lotus chevrons streaming down the pillar!
      c.strokeStyle = 'rgba(255, 248, 212, 0.88)';
      c.lineWidth = 2.6;
      for (let x = 28; x < 512; x += 64) {
        c.beginPath();
        c.ellipse(x, 48, 10, 26, 0, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.moveTo(x + 14, 30); c.lineTo(x + 28, 48); c.lineTo(x + 14, 66);
        c.stroke();
      }
    });
    solarBeamTex.wrapS = THREE.RepeatWrapping;

    // 6. Awakened Buddha Dharma-Wheel Halo behind 古佛·无相 during 大日转轮
    const dharmaHaloTex = makeCanvasTex(256, 256, (c) => {
      const cx = 128; const cy = 128;
      const g = c.createRadialGradient(cx, cy, 24, cx, cy, 124);
      g.addColorStop(0, 'rgba(255, 236, 160, 0.55)');
      g.addColorStop(0.55, 'rgba(242, 174, 48, 0.34)');
      g.addColorStop(1, 'rgba(242, 174, 48, 0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(cx, cy, 124, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#FFF0B8';
      c.lineWidth = 5;
      c.beginPath(); c.arc(cx, cy, 98, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = '#E89B24';
      c.lineWidth = 2.6;
      c.beginPath(); c.arc(cx, cy, 78, 0, Math.PI * 2); c.stroke();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * 78, cy + Math.sin(a) * 78);
        c.lineTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
        c.stroke();
      }
    });

    // Unit horizontal ribbon along +X centered at origin (width 1 along X, thickness 1 along Z)
    const ribbonGeo = new THREE.PlaneGeometry(1, 1);
    ribbonGeo.rotateX(-Math.PI / 2);

    this.whirlPool = [];
    const kanaboPlaneGeo = new THREE.PlaneGeometry(2.35, 1.18);
    kanaboPlaneGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const zoneMat = new THREE.MeshBasicMaterial({ map: warnDiscTex, color: '#E23728', transparent: true, opacity: 0.80, depthWrite: false });
      const zoneMesh = new THREE.Mesh(hzGeo, zoneMat);
      zoneMesh.position.y = 0.046;
      g.add(zoneMesh);

      const bladeMat = new THREE.MeshBasicMaterial({ map: whirlBladeTex, transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide });
      const bladeMesh = new THREE.Mesh(hzGeo, bladeMat);
      bladeMesh.position.y = 0.68; // Mid-waist height: back half passes BEHIND Oni, front half wraps around waist!
      g.add(bladeMesh);

      // Independent orbiting heavy iron spiked Kanabo club whipping around at full arm's reach!
      const clubPivot = new THREE.Group();
      clubPivot.position.y = 0.74;
      const clubMesh = new THREE.Mesh(kanaboPlaneGeo, this.weaponMats.kanabo);
      clubMesh.position.set(2.15, 0, 0);
      clubPivot.add(clubMesh);
      g.add(clubPivot);

      g.visible = false;
      this.scene.add(g);
      this.whirlPool.push({ g, zoneMesh, zoneMat, bladeMesh, bladeMat, clubPivot, clubMesh });
    }

    this.shockwavePool = [];
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: shockTex, color: '#E23728', transparent: true, opacity: 0.92, depthWrite: false });
      const mesh = new THREE.Mesh(hzGeo, mat);
      mesh.position.y = 0.056;
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwavePool.push({ mesh, mat });
    }

    this.slashLinePool = [];
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: ribbonDashTex, color: '#E8261C', transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ribbonGeo, mat);
      mesh.position.y = 0.062;
      mesh.visible = false;
      this.scene.add(mesh);
      this.slashLinePool.push({ mesh, mat, dashTex: ribbonDashTex, flashTex: ribbonFlashTex });
    }

    // Spectral Ink-Crimson Hovering Blades for Boss 墨狱剑阵 (true 3D depth!)
    const swordPlaneGeo = new THREE.PlaneGeometry(1.75, 0.82);
    swordPlaneGeo.rotateX(-Math.PI / 2);
    this.swordNodePool = [];
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.weaponMats.katana.map,
        color: '#FF4638',
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(swordPlaneGeo, mat);
      mesh.position.y = 0.82;
      mesh.visible = false;
      this.scene.add(mesh);
      this.swordNodePool.push({ mesh, mat });
    }

    this.rotBeamPool = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: solarBeamTex, color: '#FFFFFF', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ribbonGeo, mat);
      mesh.position.y = 0.56;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rotBeamPool.push({ mesh, mat, dashTex: ribbonDashTex, solarTex: solarBeamTex });
    }

    // Awakened Buddha Upright Dharma-Wheel Halo (parallel -0.14 tilt & cleanly behind 古佛·无相!)
    this.shrineBeamHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({ map: dharmaHaloTex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.shrineBeamHalo.rotation.x = -0.14;
    this.shrineBeamHalo.visible = false;
    this.scene.add(this.shrineBeamHalo);

    // 3D Enemy Spin / Teleport Afterimages Pool (Oni Whirlwind crimson ghosts + Boss Cross-Slash ink trails!)
    this.enemyAfterimagePool = [];
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#D6281A', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(this.unitSpriteGeoR, mat);
      m.visible = false;
      this.scene.add(m);
      this.enemyAfterimagePool.push(m);
    }
  }

  _applyCameraFov() {
    if (!this.camera) return;
    const aspect = this.viewW / Math.max(1, this.viewH);
    this.camera.aspect = aspect;
    // Widen FOV gracefully on narrow portrait phones proportionally to user baseFov
    this.camera.fov = aspect < 1.0
      ? Math.min(54, this.baseFov / Math.pow(aspect, 0.54))
      : this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  setFov(deg, persist = true) {
    const clamped = Math.max(22, Math.min(46, Math.round(Number(deg) || 30)));
    this.baseFov = clamped;
    this._applyCameraFov();
    if (persist) {
      try {
        localStorage.setItem('ink-sanctum-fov-v1', String(clamped));
      } catch (_) {}
    }
    return clamped;
  }

  cycleFov() {
    const presets = [24, 30, 38, 44];
    const next = presets.find((p) => p > this.baseFov + 0.5) ?? presets[0];
    return this.setFov(next, true);
  }

  _computeDprForQuality(tier) {
    const raw = window.devicePixelRatio || 1;
    if (tier === 'low') return Math.min(raw, 0.85);
    if (tier === 'medium') return Math.min(raw, 1.15);
    return Math.min(raw, this.isMobileLike ? 1.35 : 2.0);
  }

  setQuality(tier, persist = true) {
    const q = (tier === 'low' || tier === 'medium' || tier === 'high') ? tier : (this.isMobileLike ? 'low' : 'high');
    this.qualityTier = q;
    this.dpr = this._computeDprForQuality(q);
    this.fxDpr = q === 'low' ? 1.0 : this.dpr;

    if (this.renderer) {
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.shadowMap.enabled = q !== 'low';
      this.renderer.shadowMap.autoUpdate = q === 'high';
      if (q === 'medium') this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = q !== 'low';
    }
    if (this.vBlurPre) {
      this.vBlurPre.enabled = q === 'high';
    }
    if (this.vBlur) {
      this.vBlur.uniforms.uTaps.value = q === 'high' ? 24.0 : q === 'medium' ? 12.0 : 4.0;
    }
    for (const l of this.lanternLights || []) {
      if (!l.pl || !l.qMin) continue;
      if (l.qMin === 'medium') l.pl.visible = q !== 'low';
      else if (l.qMin === 'high') l.pl.visible = q === 'high';
    }
    const isLow = q === 'low';
    this.mirrorBackdrop?.setLowQuality(isLow);
    this.cinemaAtmo?.setLowQuality(isLow);
    if (this.dustPoints) this.dustPoints.visible = !isLow;
    for (const bk of this.bokehOrbs || []) bk.sp.visible = !isLow;
    for (const sh of this.lightShafts || []) sh.m.visible = !isLow;
    for (const lf of this.mapleLeaves || []) lf.m.visible = !isLow;
    this._applyTiltShift();
    if (this.composer) {
      this.composer.setPixelRatio?.(this.dpr);
      this.composer.setSize(this.viewW || window.innerWidth, this.viewH || window.innerHeight);
    }
    if (persist) {
      try { localStorage.setItem('ink-sanctum-quality-v1', q); } catch (_) {}
    }
    return q;
  }

  cycleQuality() {
    const order = ['low', 'medium', 'high'];
    const next = order[(order.indexOf(this.qualityTier || 'high') + 1) % order.length];
    return this.setQuality(next, true);
  }

  _applyTiltShift() {
    const radiusScale = Math.max(0.85, Math.min(1.4, (this.viewW || 1280) / 1200));
    const qMult = this.qualityTier === 'low' ? 0.0 : this.qualityTier === 'medium' ? 0.72 : 1.0;
    const maxR = 11.5 * radiusScale * (this.tiltShiftScale ?? 1.0) * qMult;
    if (this.vBlurPre) this.vBlurPre.uniforms.uMaxRadius.value = maxR;
    if (this.vBlur) this.vBlur.uniforms.uMaxRadius.value = maxR;
  }

  setTiltShift(scale, persist = true) {
    const num = Number(scale);
    const clamped = Math.max(0, Math.min(1.5, Number.isFinite(num) ? Math.round(num * 20) / 20 : 1.0));
    this.tiltShiftScale = clamped;
    this._applyTiltShift();
    if (persist) {
      try {
        localStorage.setItem('ink-sanctum-tilt-v1', String(clamped));
      } catch (_) {}
    }
    return this.tiltShiftScale;
  }

  resize() {
    const isMobileLike = window.innerWidth <= 860 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.isMobileLike = isMobileLike;
    this.dpr = this._computeDprForQuality(this.qualityTier || (isMobileLike ? 'low' : 'high'));
    this.fxDpr = this.qualityTier === 'low' ? 1.0 : this.dpr;
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;

    this._applyCameraFov();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.viewW, this.viewH);
    this.composer.setSize(this.viewW, this.viewH);
    if (this.bloomPass) {
      const bScale = this.qualityTier === 'high' ? 1.0 : 0.55;
      const bw = Math.max(128, Math.floor(this.viewW * bScale));
      const bh = Math.max(128, Math.floor(this.viewH * bScale));
      this.bloomPass.setSize(bw, bh);
    }
    if (this.vBlurPre) {
      this.vBlurPre.uniforms.uResolution.value.set(Math.max(1, this.viewW), Math.max(1, this.viewH));
    }
    if (this.vBlur) {
      this.vBlur.uniforms.uResolution.value.set(Math.max(1, this.viewW), Math.max(1, this.viewH));
      this.vBlur.uniforms.uTaps.value = this.qualityTier === 'high' ? 24.0 : this.qualityTier === 'medium' ? 12.0 : 4.0;
    }
    this._applyTiltShift();
    if (this.qualityTier === 'medium' && this.renderer?.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.fxCanvas.width = Math.floor(this.viewW * this.fxDpr);
    this.fxCanvas.height = Math.floor(this.viewH * this.fxDpr);
  }

  setKurosawaOverride(mode) {
    this.kurosawaOverride = mode;
    if (mode === 'off') {
      this._bossIntroTimer = 0;
      this.syncCinemaDom(0, false);
    }
  }

  triggerBossEntrance(bossName = '无面墨尊', isShrineBoss = false) {
    this._bossIntroTimer = 2.8;
    const stampEl = this._bossStampEl || document.getElementById('boss-kurosawa-stamp');
    this._bossStampEl = stampEl;
    if (!stampEl) return;
    const titleEl = stampEl.querySelector('.boss-stamp-name');
    const subEl = stampEl.querySelector('.boss-stamp-sub');
    if (titleEl) titleEl.textContent = bossName;
    if (subEl) subEl.textContent = isShrineBoss ? '古刹试炼' : '山门对决';
    stampEl.classList.remove('hidden', 'stamp-play');
    // Force reflow so repeat Boss triggers cleanly replay the elastic ink-stamp punch!
    void stampEl.offsetWidth;
    stampEl.classList.add('stamp-play');
  }

  syncCinemaDom(bossMix, isIntro) {
    const active = bossMix > 0.08;
    const introActive = isIntro && active;
    if (active === this._lastCinemaActive && introActive === this._lastCinemaIntro && isIntro === this._lastCinemaRawIntro) {
      return;
    }
    this._lastCinemaActive = active;
    this._lastCinemaIntro = introActive;
    this._lastCinemaRawIntro = isIntro;
    const bars = this._cinemaBarsEl || document.getElementById('cinema-bars');
    this._cinemaBarsEl = bars;
    if (bars) {
      bars.classList.toggle('is-active', active);
      bars.classList.toggle('is-intro', introActive);
    }
    if (this._bossStampEl && !isIntro) {
      this._bossStampEl.classList.remove('stamp-play');
      this._bossStampEl.classList.add('hidden');
    }
  }

  // ==================== MAIN RENDER TICK ====================
  render(engine, precisionStrength = 0) {
    // Sync auto wave atmosphere unless manually overridden
    if (!this.manualMood && engine.state === 'playing') {
      const desired = engine.wave >= 7 ? 'night' : engine.wave >= 4 ? 'dusk' : 'noon';
      if (desired !== this.activeMood) {
        this.setMood(desired);
        this.onMoodChanged?.(desired);
      }
    }

    const t = engine.elapsed || performance.now() * 0.001;
    const realDt = Math.min(0.08, Math.max(0.001, (performance.now() - (this._lastRealMs || performance.now())) * 0.001));
    this._lastRealMs = performance.now();
    const isTitle = !engine.player || engine.state === 'title';

    // Detect Boss Battle -> smoothly engage Akira Kurosawa Selective-Crimson Cinema Mode + Vermilion Stamp!
    const liveBoss = (!isTitle && engine.bossRef && engine.bossRef.kind === 'boss') ? engine.bossRef : null;
    const pendingBoss = !isTitle && (engine.spawnMarkers || []).some((m) => m.kind === 'boss');
    const bossEncounterActive = Boolean(liveBoss || pendingBoss);

    if (liveBoss) {
      const key = `${liveBoss.uid || liveBoss.name}_${engine.wave}_${liveBoss.shrineBoss ? 1 : 0}`;
      if (key !== this._lastBossKey) {
        this._lastBossKey = key;
        if (this.kurosawaOverride !== 'off') {
          this.triggerBossEntrance(liveBoss.name || '无面墨尊', Boolean(liveBoss.shrineBoss));
        }
      }
    } else if (!pendingBoss) {
      this._lastBossKey = null;
    }

    if (this._bossIntroTimer > 0) {
      this._bossIntroTimer = Math.max(0, this._bossIntroTimer - realDt);
    }

    const wantKurosawa = !isTitle && (
      this.kurosawaOverride === 'on' ||
      (this.kurosawaOverride === 'auto' && bossEncounterActive)
    );
    const targetBossMix = wantKurosawa ? 1.0 : 0.0;
    const mixSpeed = wantKurosawa ? 1.65 : 1.15;
    this.bossCinemaMix += (targetBossMix - this.bossCinemaMix) * Math.min(1, realDt * mixSpeed);
    if (Math.abs(this.bossCinemaMix - targetBossMix) < 0.004) this.bossCinemaMix = targetBossMix;

    this.syncCinemaDom(this.bossCinemaMix, this._bossIntroTimer > 0);

    const stage = shrineStage(engine);
    this.shrine.update(stage, this.activeMood, t);
    this.vBlur.uniforms.uInk.value = precisionStrength;
    this.vBlur.uniforms.uKurosawa.value = this.bossCinemaMix;
    this.vBlur.uniforms.uFilmGrain.value = 0.014 + this.bossCinemaMix * 0.024;
    this.vBlur.uniforms.uTime.value = t;
    let camAnchorX = 0;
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
      camAnchorX = swayX;
      this.camera.position.set(swayX, 8.4, 19.8);
      this.camera.lookAt(swayX * 0.5, 1.92, -1.6);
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
      camAnchorX = camTargetX;
      const distScale = 1 / Math.max(0.85, zoom);
      const gateLift = 0.85 * THREE.MathUtils.smoothstep(-camTargetZ, 0, HALF_H - 3.2);

      // Sweeping Ghost of Tsushima / HD-2D camera angle: reveals luminous sky, layered mountains & birds at top ~18%
      // while maintaining razor-sharp tactical combat clarity across the entire stone arena!
      this.camera.position.set(
        camTargetX + shakeX,
        9.2 * distScale,
        camTargetZ + 21.5 * distScale + shakeZ
      );
      this.camera.lookAt(camTargetX + shakeX * 0.5, 1.85 + gateLift, camTargetZ - 1.85);

      // World-locked sun/moon directional lighting & shadow frustum (NEVER shifts or slides when player moves!)
      this.sunLight.position.set(this.sunOffset.x, this.sunOffset.y, this.sunOffset.z);
      this.sunLight.target.position.set(0, 0, 0);

      this.syncHero(engine, t);
      this.syncWeapons(engine, t);
      this.syncOrbitals(engine);
      this.syncEnemiesAndCorpses(engine, t);
      this.syncPickupsAndProjectiles(engine, t);
      this.syncBossSkillVfx3D(engine, t);
    }

    // Animate Octopath bokeh orbs, volumetric light shafts, hero lantern, dust, trees & maple leaves
    const isLowQ = this.qualityTier === 'low';
    const dt = Math.min(0.08, Math.max(0, t - (this.lastWindTime ?? t)));
    this.lastWindTime = t;
    this.cinemaAtmo?.update(t, dt, this.activeMood, this.bossCinemaMix, camAnchorX, this.scene.fog.color);
    this.mirrorBackdrop?.update(t, stage, this.activeMood);

    if (!isLowQ) {
      for (const bk of this.bokehOrbs || []) {
        const pulse = 0.84 + 0.16 * Math.sin(t * 1.45 + bk.phase);
        bk.mat.opacity = bk.baseOpacity * pulse;
        bk.sp.position.y = bk.baseY + Math.sin(t * 0.7 + bk.phase) * 0.10;
      }
      for (const sh of this.lightShafts || []) {
        sh.mat.uniforms.uOpacity.value = sh.baseOpacity * (0.37 + 0.09 * Math.sin(t * 0.72 + sh.phase));
        sh.mat.uniforms.uTime.value = t;
      }
      if (this.heroLanternHalo && this.heroLight) {
        const flick = 0.97 + 0.03 * Math.sin(t * 2.4);
        this.heroLanternHalo.scale.setScalar(0.88 * flick);
      }

      // Gentle floating sunlit dust / night fireflies + fluttering autumn crimson maple leaves!
      this.dustPoints.rotation.y = t * 0.022;
      this.dustPoints.position.y = Math.sin(t * 0.6) * 0.22;
      const windBoost = 1.0 + this.bossCinemaMix * 0.85;
      const breeze = (Math.sin(t * 0.82) + 0.42 * Math.sin(t * 1.71)) * windBoost;
      for (const { tree, phase, isClump } of this.windTrees) {
        const swayMult = isClump ? 2.4 : 1.0;
        tree.rotation.z = (-0.024 * windBoost + 0.016 * breeze + 0.009 * Math.sin(t * 1.3 + phase)) * swayMult;
        tree.rotation.x = 0.007 * swayMult * Math.sin(t * 0.85 + phase);
      }
      for (const lamp of this.gateLamps) {
        lamp.rotation.z = 0.085 * breeze + 0.04 * Math.sin(t * 2.34 + lamp.position.x);
        lamp.rotation.x = 0.028 * Math.cos(t * 1.4 + lamp.position.x);
      }
      const rising = stage >= 3;
      for (const lf of this.mapleLeaves || []) {
        const sway = Math.sin(t * 2.1 + lf.phase);
        // Unified Ghost of Tsushima wind sweeping crimson maple leaves briskly left -> right!
        lf.m.position.x += ((lf.vx * 1.85 + 0.85) * windBoost + sway * 0.45) * dt;
        lf.m.position.y += (lf.vy + Math.cos(t * 2.1 + lf.phase) * 0.08) * dt * (rising ? -1 : 1);
        lf.m.position.z += (lf.vz + Math.cos(t * 1.5 + lf.phase) * 0.22) * dt;
        lf.m.rotation.x = -0.9 + Math.sin(t * lf.spinSpd + lf.phase) * 0.75;
        lf.m.rotation.y = t * (lf.spinSpd * 0.65) + lf.phase;
        lf.m.rotation.z = sway * 0.65;
        if ((rising ? lf.m.position.y > 8.5 : lf.m.position.y < 0.08) || lf.m.position.x > 22) {
          if (lf.atGate) {
            lf.m.position.set(-14 + Math.random() * 14, rising ? 0.16 : 6 + Math.random(), -HALF_H + Math.random());
            continue;
          }
          lf.m.position.y = rising ? 0.16 : 7.8 + Math.random() * 1.8;
          lf.m.position.x = -21 + Math.random() * 24;
          lf.m.position.z = (Math.random() - 0.5) * 28;
        }
      }
    }

    // Batch GPU texture upload for combat floor decals (eliminates per-hit gl.texImage2D stalls on mobile!)
    if (this._decalDirty) {
      const nowMs = performance.now();
      const uploadInterval = isLowQ ? 260 : this.qualityTier === 'medium' ? 120 : 50;
      if (nowMs - (this._lastDecalUploadMs || 0) >= uploadInterval) {
        this._decalDirty = false;
        this._lastDecalUploadMs = nowMs;
        this.decalTex.needsUpdate = true;
      }
    }

    // 2. Render 3D HD-2D Scene: direct render on 'low' bypasses 64-bit HalfFloat EffectComposer FBO bandwidth stalls!
    if (isLowQ && precisionStrength <= 0.01 && this.bossCinemaMix <= 0.01) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // 3. Render Crisp 2D Projected Calligraphy VFX Overlay (slashes, beams, HP bars, popups, reticle)
    this.renderCalligraphyOverlay(engine, isTitle, precisionStrength);
  }

  hideAllPools() {
    for (const slot of this.weaponPool) slot.g.visible = false;
    for (const m of this.afterimagePool) m.visible = false;
    for (const e of this.enemyPool) e.g.visible = false;
    if (this.enemyShadowInst) this.enemyShadowInst.count = 0;
    for (const c of this.corpsePool) c.visible = false;
    if (this.pickupGoldInst) this.pickupGoldInst.count = 0;
    if (this.pickupHealInst) this.pickupHealInst.count = 0;
    for (const k of this.projInstKeys || []) {
      if (this.projInstMap[k]) this.projInstMap[k].count = 0;
    }
    if (this.enemyBulletInst) this.enemyBulletInst.count = 0;
    for (const hz of this.hazardPool || []) hz.g.visible = false;
    for (const wh of this.whirlPool || []) wh.g.visible = false;
    for (const sw of this.shockwavePool || []) sw.mesh.visible = false;
    for (const sl of this.slashLinePool || []) sl.mesh.visible = false;
    for (const sn of this.swordNodePool || []) sn.mesh.visible = false;
    for (const rb of this.rotBeamPool || []) rb.mesh.visible = false;
    if (this.shrineBeamHalo) this.shrineBeamHalo.visible = false;
    for (const ea of this.enemyAfterimagePool || []) ea.visible = false;
    for (const om of this.orbitalMeshes) om.visible = false;
    if (this.shardInst) this.shardInst.count = 0;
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

    const furyOn = (p.bloodFuryTimer || 0) > 0;
    const wardOn = (p.wardPulseTimer || 0) > 0;
    const stanceOn = (p.dashBuffTimer || 0) > 0;
    const showHeroRing = p.shield > 0 || furyOn || wardOn || stanceOn;
    this.heroShieldRing.visible = showHeroRing;
    if (showHeroRing) {
      if (furyOn) {
        this.heroShieldRing.material.color.set('#E23728');
        this.heroShieldRing.material.opacity = 0.85 + 0.14 * Math.sin(t * 18);
        const pulse = 1.15 + 0.08 * Math.sin(t * 16);
        this.heroShieldRing.scale.set(pulse, pulse, 1);
        this.heroShieldRing.rotation.z = -t * 3.2;
      } else if (wardOn) {
        this.heroShieldRing.material.color.set('#4AC7B2');
        this.heroShieldRing.material.opacity = 0.9;
        this.heroShieldRing.scale.set(1.25, 1.25, 1);
        this.heroShieldRing.rotation.z = t * 2.6;
      } else if (stanceOn) {
        this.heroShieldRing.material.color.set('#F5D68E');
        this.heroShieldRing.material.opacity = 0.78;
        this.heroShieldRing.scale.set(1.06, 1.06, 1);
        this.heroShieldRing.rotation.z = t * 2.8;
      } else {
        this.heroShieldRing.material.color.set('#EAB844');
        this.heroShieldRing.material.opacity = 0.82;
        this.heroShieldRing.scale.set(1, 1, 1);
        this.heroShieldRing.rotation.z = t * 1.4;
      }
    }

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
      katana: [0.94, 0.94],
      flintlock: [0.90, 0.90],
      talisman: [0.88, 0.88],
      chakram: [0.82, 0.82],
      spear: [1.06, 1.06],
      staff: [1.00, 1.00],
    };
    const tierVisuals = [
      null,
      { scale: 1.00, auraColor: null,      auraOp: 0.00, ring: false, wispCount: 0 }, // Tier 1 凡品
      { scale: 1.06, auraColor: '#52E5C6', auraOp: 0.34, ring: false, wispCount: 0 }, // Tier 2 精工 · 青玉剑气
      { scale: 1.13, auraColor: '#FFD25C', auraOp: 0.44, ring: false, wispCount: 1 }, // Tier 3 传世 · 鎏金灵韵
      { scale: 1.20, auraColor: '#FF562E', auraOp: 0.56, ring: true,  wispCount: 2 }, // Tier 4 绝世 · 朱炎神威
    ];
    const wList = engine.weapons || [];
    for (let i = 0; i < this.weaponPool.length; i++) {
      const slot = this.weaponPool[i];
      if (i < wList.length && wList[i].wx !== undefined) {
        const w = wList[i];
        const m = slot.mesh;
        const tier = Math.max(1, Math.min(4, w.tier || 1));
        const tv = tierVisuals[tier] || tierVisuals[1];
        const mat = this.weaponMats[w.id] || this.weaponMats.katana;
        if (m.material !== mat) m.material = mat;
        slot.g.visible = true;

        const kickMag = Math.abs(w.kick || 0);
        const kickX = Math.cos(w.angle) * (w.kick || 0);
        const kickY = Math.sin(w.angle) * (w.kick || 0);
        // Clamp visual weapon orbit strictly outside stairs, podiums & courtyard walls so weapons/halos NEVER clip into 3D architecture!
        const rawX = w.wx + kickX;
        const rawY = w.wy + kickY;
        const safePos = clampToCourtyard(rawX, rawY, 40);
        const pushedDist = Math.hypot(safePos.x - rawX, safePos.y - rawY);
        const wx = this.toWorldX(safePos.x);
        const wz = this.toWorldZ(safePos.y);
        const bob = Math.sin(t * (4.2 + tier * 0.45) + i * 1.4) * (0.05 + tier * 0.006);
        // Hover cleanly at chest/shoulder height (1.06m+) + gentle extra lift near stairs/walls so Tier IV rune halos NEVER sink into floor or steps!
        const edgeLift = Math.min(0.24, pushedDist * 0.004);
        slot.g.position.set(wx, 1.06 + edgeLift + bob, wz);

        const [bw, bh] = sizeTable[w.id] || [0.92, 0.92];
        const sw = bw * tv.scale;
        const sh = bh * tv.scale;
        if (w.id === 'chakram') {
          if (m.geometry !== this.unitSpriteGeoR) m.geometry = this.unitSpriteGeoR;
          m.rotation.z = -t * (7.5 + tier * 1.8);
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

        // Progressive Tier II~IV Aura Glow (flares crisply on every strike recoil!)
        if (tv.auraColor) {
          const strikeBoost = kickMag > 1.2 ? 0.24 : 0;
          const breath = 0.85 + 0.15 * Math.sin(t * (5.2 + tier) + i * 1.7);
          slot.aura.visible = true;
          slot.auraMat.color.set(tv.auraColor);
          slot.auraMat.opacity = Math.min(0.88, (tv.auraOp + strikeBoost) * breath);
          const auraSc = (sw * (1.25 + tier * 0.12)) * (kickMag > 1.2 ? 1.18 : breath);
          slot.aura.scale.set(auraSc, auraSc, 1);
        } else {
          slot.aura.visible = false;
        }

        // Tier IV Mythic Rotating Sacred Rune Halo
        if (tv.ring) {
          slot.ring.visible = true;
          slot.ring.rotation.z = t * 2.2 + i * 0.9;
          const ringSc = sw * (1.06 + 0.06 * Math.sin(t * 6 + i));
          slot.ring.scale.set(ringSc, ringSc, 1);
          slot.ringMat.opacity = 0.56 + (kickMag > 1.2 ? 0.26 : 0.10 * Math.sin(t * 6 + i));
        } else {
          slot.ring.visible = false;
        }

        // Tier III (1 gold wisp) & Tier IV (2 counter-orbiting gold & crimson spirit flames)
        for (let k = 0; k < slot.wisps.length; k++) {
          const ws = slot.wisps[k];
          if (k < tv.wispCount) {
            ws.sp.visible = true;
            const spd = (k === 0 ? 4.4 : -3.8);
            const orbA = t * spd + i * 2.1 + k * Math.PI;
            const orbR = sw * (0.46 + k * 0.08);
            ws.sp.position.set(
              Math.cos(orbA) * orbR,
              Math.sin(orbA) * orbR * 0.72,
              0.04
            );
            const wsSc = (0.34 + 0.08 * Math.sin(t * 11 + k * 2)) * (tier === 4 ? 1.18 : 0.95);
            ws.sp.scale.set(wsSc, wsSc, 1);
            ws.mat.color.set(tier === 4 && k === 1 ? '#FF4E2A' : '#FFE482');
            ws.mat.opacity = 0.85;
          } else {
            ws.sp.visible = false;
          }
        }
      } else {
        slot.g.visible = false;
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
        const safeOrb = clampToCourtyard(p.x + Math.cos(ang) * 74, p.y + Math.sin(ang) * 74, 38);
        om.position.set(
          this.toWorldX(safeOrb.x),
          1.02,
          this.toWorldZ(safeOrb.y)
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
    const isLowQ = this.qualityTier === 'low';
    const matMap = isLowQ ? this.cutoutBasicMats : this.cutoutMats;
    const dummy = this._instObj;
    let shadowCount = 0;

    for (let i = 0; i < this.enemyPool.length; i++) {
      const slot = this.enemyPool[i];
      if (i < eList.length) {
        const e = eList[i];
        // Hide Boss completely while vanished into ink shadows during 一闪十字斩界!
        if (e.stealthAlpha !== undefined && e.stealthAlpha <= 0.01) {
          slot.g.visible = false;
          continue;
        }
        slot.g.visible = true;

        const jMag = e.hitJitter > 0 ? Math.min(7.5, e.hitJitter * 68) * WORLD_SCALE : 0;
        const jx = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
        const jz = jMag > 0 ? (Math.random() - 0.5) * 2 * jMag : 0;
        const wx = this.toWorldX(e.x) + jx;
        const wz = this.toWorldZ(e.y) + jz;
        slot.g.position.set(wx, 0, wz);

        const awakened = e.shrineBoss && this.cutoutMats.shrine_avatar.map.image.width > 2;
        // 4-frame Octopath attack progression:
        // Red Oni Slam: windup (F0 coiled crouch -> F1 overhead roar), recover (F2 downward cleave -> F3 ground slam!)
        // Boss Iaido:   windup (F0 ready -> F1 deep crouch), vanish -> recover (F2 horizontal crimson slash -> F3 tall follow-through!)
        let poseKey = e.kind;
        let forcedFrame = -1;
        if (!awakened && e.kind === 'elite' && this.cutoutMats.elite_slam_4f?.map?.image?.width > 2) {
          if (e.skillState === 'slam_windup') {
            const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
            poseKey = 'elite_slam_4f';
            forcedFrame = u < 0.34 ? 0 : 1;
          } else if (e.skillState === 'slam_recover') {
            const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
            poseKey = 'elite_slam_4f';
            forcedFrame = u < 0.28 ? 2 : 3;
          }
        } else if (!awakened && e.kind === 'boss' && this.cutoutMats.boss_iaido_4f?.map?.image?.width > 2) {
          if (e.skillState === 'iaido_windup') {
            const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
            poseKey = 'boss_iaido_4f';
            forcedFrame = u < 0.36 ? 0 : 1;
          } else if (e.skillState === 'iaido_recover') {
            const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
            poseKey = 'boss_iaido_4f';
            forcedFrame = u < 0.34 ? 2 : 3;
          }
        }
        const mat = awakened
          ? (matMap.shrine_avatar || this.cutoutMats.shrine_avatar)
          : (matMap[poseKey] || matMap[e.kind] || this.cutoutMats[poseKey] || this.cutoutMats[e.kind] || this.cutoutMats.imp);
        const fmat = awakened ? this.flashMats.shrine_avatar : this.flashMats[poseKey] || this.flashMats[e.kind] || this.flashMats.imp;
        if (slot.body.material !== mat) slot.body.material = mat;
        if (slot.flash.material !== fmat) slot.flash.material = fmat;

        const h = awakened ? 3.03 : sizeTable[e.kind] || 1.4;
        const isWhirling = e.skillState === 'whirl_active';
        const flipX = !awakened && (isWhirling ? (Math.floor(e.spin * 1.4) % 2 === 0) : shouldFlipEnemySpriteX(e.kind, e.faceDir));
        const sq = e.squash || 1;
        const isFloat = e.kind === 'spitter' || e.kind === 'mitosis' || e.kind === 'boss';
        const efc = mat.userData.frameCount || 1;
        const framePhase = isFloat ? e.spin * 3.8 : e.walkFrame;
        const eFrame = forcedFrame >= 0 ? (forcedFrame % efc) : (Math.floor(framePhase) % efc);

        // Keyframe skill poses: Elite seismic leap & slam, Whirlwind lean, Boss shadow-crouch iaido!
        let skillJump = 0;
        let skillTilt = 0;
        if (e.skillState === 'slam_windup') {
          const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          skillJump = Math.sin(u * Math.PI * 0.82) * 1.45;
          skillTilt = (flipX ? 1 : -1) * (0.22 * u);
        } else if (e.skillState === 'slam_recover') {
          const u = Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          skillTilt = (flipX ? -1 : 1) * (0.24 * u);
        } else if (e.skillState === 'whirl_windup') {
          const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          skillTilt = Math.sin(u * 26) * 0.14;
        } else if (e.skillState === 'whirl_active') {
          skillJump = 0.22 + 0.08 * Math.sin(t * 22);
          skillTilt = Math.sin(e.spin * 1.8) * 0.20;
        } else if (e.skillState === 'iaido_windup') {
          const u = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          skillJump = -0.18 * u;
          skillTilt = (flipX ? 1 : -1) * 0.16 * u;
        } else if (e.skillState === 'iaido_recover') {
          const u = Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          skillTilt = (flipX ? -1 : 1) * 0.20 * u;
        } else if (e.skillState === 'buddha_pulse') {
          // Solemn floating Buddha ascends slightly while releasing triple golden lotus shockwaves
          skillJump = 0.58 + 0.14 * Math.sin(t * 9);
        }

        // PixelLab v3 frames already bake natural stride bob/hover -> keep grounded monsters planted cleanly on AO shadow!
        const bob = (awakened ? .26 + .14 * Math.sin(t * 2.6) : isFloat ? (0.14 + Math.sin(e.spin * 2.0) * 0.07) : 0) + skillJump;
        const wob = skillTilt;

        const sx = sq * h;
        const sy = Math.max(0.54, 2 - sq) * h;
        const enemyGeo = efc === 8
          ? (flipX ? this.unitAnim8GeoL[eFrame] : this.unitAnim8GeoR[eFrame])
          : efc === 4
            ? (flipX ? this.unitAnimGeoL[eFrame] : this.unitAnimGeoR[eFrame])
            : (flipX ? this.unitSpriteGeoL : this.unitSpriteGeoR);
        if (slot.body.geometry !== enemyGeo) slot.body.geometry = enemyGeo;
        if (slot.flash.geometry !== enemyGeo) slot.flash.geometry = enemyGeo;
        slot.body.position.y = h * 0.46 + bob;
        slot.body.rotation.z = wob;
        slot.body.scale.set(sx, sy, 1);

        // Batched Grounding Contact AO Shadow directly underneath each monster's feet (1 draw call total!)
        const aoFoot = (isFloat ? 0.56 : 0.72) * h * Math.max(0.55, 1 - Math.max(0, bob) * 0.34);
        dummy.position.set(wx, 0.024, wz);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(aoFoot, aoFoot * 0.56, 1);
        dummy.updateMatrix();
        this.enemyShadowInst.setMatrixAt(shadowCount++, dummy.matrix);

        const skillGlow = e.skillState === 'slam_windup' || e.skillState === 'whirl_windup' || e.skillState === 'iaido_windup';
        if (e.hitFlash > 0 || skillGlow) {
          slot.flash.visible = true;
          slot.flash.position.y = slot.body.position.y;
          slot.flash.rotation.z = wob;
          slot.flash.scale.set(sx * 1.02, sy * 1.02, 1);
          slot.flash.material.opacity = e.hitFlash > 0 ? (e.hitFlash > 0.08 ? 0.52 : 0.24) : (0.18 + 0.14 * Math.sin(t * 24));
        } else {
          slot.flash.visible = false;
        }

        if (e.kind === 'elite' || e.kind === 'boss') {
          slot.wrath.visible = true;
          slot.wrath.material = !awakened && e.kind === 'boss' ? this._bossRingMat : this._eliteRingMat;
          const p2Boost = e.phase2Triggered ? (1.18 + 0.08 * Math.sin(t * 9)) : 1;
          const wr = e.radius * WORLD_SCALE * 1.45 * p2Boost;
          slot.wrath.scale.set(wr, wr, 1);
          slot.wrath.rotation.z = e.spin * (e.phase2Triggered ? 1.6 : 0.7);
        } else {
          slot.wrath.visible = false;
        }
      } else {
        slot.g.visible = false;
      }
    }
    this.enemyShadowInst.count = shadowCount;
    if (shadowCount > 0) this.enemyShadowInst.instanceMatrix.needsUpdate = true;

    // Blasted tumbling corpses (capped at 10 on 'low' quality to trim late-wave draw calls!)
    const cList = engine.corpses || [];
    const maxCorpses = isLowQ ? Math.min(10, this.corpsePool.length) : this.corpsePool.length;
    for (let i = 0; i < this.corpsePool.length; i++) {
      const m = this.corpsePool[i];
      if (i < cList.length && i < maxCorpses) {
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
    const dummy = this._instObj;
    const isLowQ = this.qualityTier === 'low';

    // Pickups (Instanced: 2 draw calls total instead of 85!)
    const pkList = engine.pickups || [];
    let goldCount = 0;
    let healCount = 0;
    for (let i = 0; i < pkList.length; i++) {
      const pk = pkList[i];
      const py = 0.42 + Math.sin(t * 6 + pk.x) * 0.08;
      if (pk.type === 'heal') {
        if (healCount >= 40) continue;
        dummy.position.set(this.toWorldX(pk.x), py, this.toWorldZ(pk.y));
        dummy.rotation.set(-0.14, 0, Math.sin(t * 4 + pk.x) * 0.12);
        dummy.scale.set(0.68, 0.76, 1);
        dummy.updateMatrix();
        this.pickupHealInst.setMatrixAt(healCount++, dummy.matrix);
      } else {
        if (goldCount >= 85) continue;
        const spinW = 0.35 + Math.abs(Math.cos(t * 3.2 + pk.x)) * 0.27;
        dummy.position.set(this.toWorldX(pk.x), py, this.toWorldZ(pk.y));
        dummy.rotation.set(-0.14, 0, 0);
        dummy.scale.set(spinW, 0.62, 1);
        dummy.updateMatrix();
        this.pickupGoldInst.setMatrixAt(goldCount++, dummy.matrix);
      }
    }
    this.pickupGoldInst.count = goldCount;
    if (goldCount > 0) this.pickupGoldInst.instanceMatrix.needsUpdate = true;
    this.pickupHealInst.count = healCount;
    if (healCount > 0) this.pickupHealInst.instanceMatrix.needsUpdate = true;

    // Player projectiles (Instanced by sprite key: ~1-4 draw calls instead of 220!)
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
    for (const k of this.projInstKeys) this._projInstCounts[k] = 0;
    for (let i = 0; i < prList.length; i++) {
      const pr = prList[i];
      let key = 'slug';
      if (pr.shape === 'chakram') key = 'chakram';
      else if (pr.shape === 'talisman') key = 'talisman';
      else if (pr.shape === 'orb') key = 'orb';
      else if (pr.shape === 'crescent') key = 'crescent';
      else if (pr.shape === 'needle') key = 'needle';
      else if (pr.isSplit || pr.shape === 'droplet') key = pr.color === '#6D3B8E' ? 'droplet_purple' : 'droplet_ink';

      const inst = this.projInstMap[key];
      const cnt = this._projInstCounts[key];
      if (!inst || cnt >= 220) continue;

      const [sw, sh] = projSize[key] || [1.2, 0.65];
      const evoSc = pr.evoScale || 1;
      dummy.position.set(this.toWorldX(pr.x), 0.72, this.toWorldZ(pr.y));
      if (key === 'chakram') {
        const spinRate = pr.hoverSpin && pr.age >= 0.42 && pr.age < 1.62 ? 32 : 16;
        dummy.rotation.set(-Math.PI * 0.45, 0, -pr.age * spinRate);
      } else {
        const ang = Math.atan2(pr.vy, pr.vx);
        dummy.rotation.set(-Math.PI * 0.44, 0, -ang);
      }
      dummy.scale.set(sw * evoSc, sh * evoSc, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(cnt, dummy.matrix);
      this._projInstCounts[key] = cnt + 1;
    }
    for (const k of this.projInstKeys) {
      const inst = this.projInstMap[k];
      const cnt = this._projInstCounts[k];
      inst.count = cnt;
      if (cnt > 0) inst.instanceMatrix.needsUpdate = true;
    }

    // Enemy 16-bit Cinnabar Ghost-Flame Orbs (Instanced: 1 draw call instead of 110!)
    const ebList = engine.enemyBullets || [];
    const ebCount = Math.min(110, ebList.length);
    for (let i = 0; i < ebCount; i++) {
      const b = ebList[i];
      const ang = Math.atan2(b.vy || 0, b.vx || 1);
      const sc = Math.max(0.78, (b.radius || 7.5) / 7.2);
      const pulse = 0.92 + 0.12 * Math.sin(t * 18 + i * 1.9);
      dummy.position.set(this.toWorldX(b.x), 0.68, this.toWorldZ(b.y));
      dummy.rotation.set(-Math.PI * 0.36, 0, -ang);
      dummy.scale.set(0.98 * sc * pulse, 0.62 * sc * pulse, 1);
      dummy.updateMatrix();
      this.enemyBulletInst.setMatrixAt(i, dummy.matrix);
    }
    this.enemyBulletInst.count = ebCount;
    if (ebCount > 0) this.enemyBulletInst.instanceMatrix.needsUpdate = true;

    // True 3D Ground Curse Sealing Circles ('咒') resting flat on cobblestones UNDERNEATH all characters!
    const hzList = engine.hazards || [];
    for (let i = 0; i < (this.hazardPool || []).length; i++) {
      const slot = this.hazardPool[i];
      if (i < hzList.length) {
        const h = hzList[i];
        const progress = Math.max(0, Math.min(1, 1 - h.timer / Math.max(0.01, h.maxTimer)));
        const wr = Math.max(0.4, h.r * WORLD_SCALE);
        slot.g.visible = true;
        slot.g.position.set(this.toWorldX(h.x), 0, this.toWorldZ(h.y));
        slot.baseMesh.scale.set(wr, 1, wr);
        slot.baseMat.opacity = 0.72 + progress * 0.28;
        const innerR = wr * Math.max(0.14, progress);
        slot.ringMesh.scale.set(innerR, 1, innerR);
        slot.ringMat.opacity = 0.45 + progress * 0.55;
      } else {
        slot.g.visible = false;
      }
    }

    // 3D bouncing shards + ink splatter particles (Instanced: 1 draw call instead of 180!)
    const maxShards = isLowQ ? 72 : 180;
    let idx = 0;
    for (const sh of engine.shards || []) {
      if (idx >= maxShards) break;
      const sc = Math.max(0.4, (sh.size || 7) / 7);
      dummy.position.set(this.toWorldX(sh.x), 0.14 + (sh.z || 0) * WORLD_SCALE * 1.4, this.toWorldZ(sh.y));
      dummy.rotation.set(sh.rot, sh.rot * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.shardInst.setMatrixAt(idx, dummy.matrix);
      this.shardInst.setColorAt(idx, sh.color === '#D63324' ? this._instColorRed : this._instColorInk);
      idx++;
    }
    for (const pt of engine.particles || []) {
      if (idx >= maxShards) break;
      const u = Math.max(0.15, pt.life / pt.maxLife);
      const sc = ((pt.r || 3.5) / 5.5) * u;
      dummy.position.set(this.toWorldX(pt.x), 0.55 + u * 0.35, this.toWorldZ(pt.y));
      dummy.rotation.set(0, -Math.atan2(pt.vy, pt.vx), 0);
      dummy.scale.set(pt.streak ? sc * 2.0 : sc, sc * 0.7, sc * 0.7);
      dummy.updateMatrix();
      this.shardInst.setMatrixAt(idx, dummy.matrix);
      this.shardInst.setColorAt(
        idx,
        pt.color === '#D63324' ? this._instColorRed : (pt.color === '#EAB844' || pt.color === '#F7C12D') ? this._instColorGold : this._instColorInk
      );
      idx++;
    }
    this.shardInst.count = idx;
    if (idx > 0) {
      this.shardInst.instanceMatrix.needsUpdate = true;
      if (this.shardInst.instanceColor) this.shardInst.instanceColor.needsUpdate = true;
    }
  }

  // ==================== TRUE 3D DEPTH-TESTED BOSS & ELITE SKILL VFX ====================
  syncBossSkillVfx3D(engine, t) {
    let wIdx = 0;
    let swIdx = 0;
    let slIdx = 0;

    for (const e of engine.enemies || []) {
      if (e.skillState === 'whirl_windup' || e.skillState === 'whirl_active') {
        if (wIdx < this.whirlPool.length) {
          const slot = this.whirlPool[wIdx++];
          const isAct = e.skillState === 'whirl_active';
          const wr = 122 * WORLD_SCALE;
          slot.g.visible = true;
          slot.g.position.set(this.toWorldX(e.x), 0, this.toWorldZ(e.y));
          slot.zoneMesh.scale.set(wr, 1, wr);
          slot.zoneMesh.rotation.y = -t * (isAct ? 2.4 : 0.8);
          slot.zoneMat.color.set(isAct ? '#FF4536' : '#E23728');
          slot.zoneMat.opacity = isAct ? 0.72 : 0.56;
          slot.bladeMesh.visible = isAct;
          slot.clubPivot.visible = isAct;
          if (isAct) {
            slot.bladeMesh.scale.set(wr * 1.06, 1, wr * 1.06);
            slot.bladeMesh.rotation.y = -e.spin * 1.05;
            slot.bladeMat.opacity = 0.96;
            // Independent heavy spiked iron Kanabo club whipping around at full arm's reach!
            slot.clubPivot.rotation.y = -e.spin * 1.05 + 0.65;
            slot.clubMesh.position.set(wr * 0.84, 0, 0);
          }
        }
      } else if (e.skillState === 'slam_windup') {
        if (wIdx < this.whirlPool.length) {
          const slot = this.whirlPool[wIdx++];
          const prog = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          const wr = 128 * (0.45 + 0.55 * prog) * WORLD_SCALE;
          slot.g.visible = true;
          slot.g.position.set(this.toWorldX(e.x), 0, this.toWorldZ(e.y));
          slot.zoneMesh.scale.set(wr, 1, wr);
          slot.zoneMesh.rotation.y = t * 1.1;
          slot.zoneMat.color.set(e.bountyElite ? '#F7C12D' : '#E23728');
          slot.zoneMat.opacity = 0.45 + prog * 0.45;
          slot.bladeMesh.visible = false;
          slot.clubPivot.visible = false;
        }
      }

      // 3D Ground Charge Telegraph Ribbon (replaces 2D overlay line so characters & lanterns occlude it!)
      if (e.telegraph > 0 && slIdx < this.slashLinePool.length) {
        const slot = this.slashLinePool[slIdx++];
        const x1 = this.toWorldX(e.x);
        const z1 = this.toWorldZ(e.y);
        const x2 = this.toWorldX(e.x + e.dashVx * e.dashDuration);
        const z2 = this.toWorldZ(e.y + e.dashVy * e.dashDuration);
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.max(0.2, Math.hypot(dx, dz));
        slot.mesh.visible = true;
        slot.mesh.position.set((x1 + x2) * 0.5, 0.058, (z1 + z2) * 0.5);
        slot.mesh.rotation.y = -Math.atan2(dz, dx);
        slot.mesh.scale.set(len, 1, (e.kind === 'boss' ? 0.58 : 0.42));
        if (slot.mat.map !== slot.dashTex) {
          slot.mat.map = slot.dashTex;
          slot.mat.needsUpdate = true;
        }
        slot.mat.color.set('#E8261C');
        slot.mat.opacity = 0.78;
      }
    }
    for (let i = wIdx; i < this.whirlPool.length; i++) this.whirlPool[i].g.visible = false;

    // 2. Expanding Ground Shockwave Rings (赤甲大鬼将 · 震地环波) + Ground Explosion Rings (s.type === 'ring')
    for (const sw of engine.enemyShockwaves || []) {
      if (swIdx >= this.shockwavePool.length) break;
      const slot = this.shockwavePool[swIdx++];
      const wr = Math.max(0.3, sw.r * WORLD_SCALE);
      const fade = Math.max(0.25, 1 - (sw.r / Math.max(1, sw.maxR)) * 0.65);
      slot.mesh.visible = true;
      slot.mesh.position.set(this.toWorldX(sw.x), 0.062, this.toWorldZ(sw.y));
      slot.mesh.scale.set(wr, 1, wr);
      slot.mat.color.set(sw.color || '#E23728');
      slot.mat.opacity = fade;
    }
    for (const s of engine.slashes || []) {
      if (s.type !== 'ring' || swIdx >= this.shockwavePool.length) continue;
      const slot = this.shockwavePool[swIdx++];
      const grow = s.fromCenter ? (1 - s.alpha * 0.94) : (1.28 - s.alpha * 0.65);
      const wr = Math.max(0.25, (s.maxRadius || 60) * grow * WORLD_SCALE);
      slot.mesh.visible = true;
      slot.mesh.position.set(this.toWorldX(s.x), 0.056, this.toWorldZ(s.y));
      slot.mesh.scale.set(wr, 1, wr);
      slot.mat.color.set(s.color || '#E23728');
      slot.mat.opacity = Math.max(0, Math.min(1, s.alpha));
    }
    for (let i = swIdx; i < this.shockwavePool.length; i++) this.shockwavePool[i].mesh.visible = false;

    // 3. Boss Full-Arena Cross-Slash Ground Ribbons (无面墨尊 · 一闪十字斩界)
    for (const sl of engine.enemySlashLines || []) {
      if (slIdx >= this.slashLinePool.length) break;
      const slot = this.slashLinePool[slIdx++];
      const x1 = this.toWorldX(sl.x1);
      const z1 = this.toWorldZ(sl.y1);
      const x2 = this.toWorldX(sl.x2);
      const z2 = this.toWorldZ(sl.y2);
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(0.5, Math.hypot(dx, dz));
      slot.mesh.visible = true;
      slot.mesh.rotation.y = -Math.atan2(dz, dx);
      if (!sl.triggered) {
        const prog = 1 - Math.max(0, sl.timer / Math.max(0.01, sl.maxTimer));
        slot.mesh.position.set((x1 + x2) * 0.5, 0.066, (z1 + z2) * 0.5);
        slot.mesh.scale.set(len, 1, 0.68 - prog * 0.24);
        if (slot.mat.map !== slot.dashTex) {
          slot.mat.map = slot.dashTex;
          slot.mat.needsUpdate = true;
        }
        slot.mat.color.set(prog > 0.78 ? '#FFF0D4' : '#E8261C');
        slot.mat.opacity = 0.35 + prog * 0.60;
      } else {
        const alpha = Math.max(0, sl.flashTimer / 0.28);
        slot.mesh.position.set((x1 + x2) * 0.5, 0.14, (z1 + z2) * 0.5);
        slot.mesh.scale.set(len, 1, 1.35 * alpha);
        if (slot.mat.map !== slot.flashTex) {
          slot.mat.map = slot.flashTex;
          slot.mat.needsUpdate = true;
        }
        slot.mat.color.set('#FF4636');
        slot.mat.opacity = alpha;
      }
    }
    for (let i = slIdx; i < this.slashLinePool.length; i++) this.slashLinePool[i].mesh.visible = false;

    // 4. Hidden Shrine Boss Rotating Solar Buddha Beams (古佛·无相 · 大日转轮) + Awakened Dharma-Wheel Halo
    let rbIdx = 0;
    let activeSolarOwner = null;
    for (const rb of engine.enemyRotBeams || []) {
      if (!rb.owner || rb.owner.hp <= 0) continue;
      activeSolarOwner = rb;
      const ox = this.toWorldX(rb.owner.x);
      const oz = this.toWorldZ(rb.owner.y);
      const worldLen = rb.length * WORLD_SCALE;
      const isWindup = rb.windup > 0;
      const prog = isWindup ? (1 - Math.max(0, rb.windup / Math.max(0.01, rb.maxWindup))) : 1;
      for (let k = 0; k < rb.count; k++) {
        if (rbIdx >= this.rotBeamPool.length) break;
        const slot = this.rotBeamPool[rbIdx++];
        const a = rb.angle + (k / rb.count) * Math.PI * 2;
        const ex = ox + Math.cos(a) * worldLen;
        const ez = oz + Math.sin(a) * worldLen;
        slot.mesh.visible = true;
        slot.mesh.position.set((ox + ex) * 0.5, isWindup ? 0.08 : 0.62, (oz + ez) * 0.5);
        slot.mesh.rotation.y = -a;
        slot.mesh.scale.set(worldLen, 1, isWindup ? (0.28 + prog * 0.24) : 1.18);
        const wantTex = isWindup ? slot.dashTex : slot.solarTex;
        if (slot.mat.map !== wantTex) {
          slot.mat.map = wantTex;
          slot.mat.needsUpdate = true;
        }
        if (!isWindup && slot.solarTex) {
          slot.solarTex.offset.x = -t * 1.65;
        }
        slot.mat.color.set(isWindup ? '#F7C12D' : '#FFFFFF');
        slot.mat.opacity = isWindup ? (0.42 + prog * 0.52) : 0.96;
      }
    }
    for (let i = rbIdx; i < this.rotBeamPool.length; i++) this.rotBeamPool[i].mesh.visible = false;

    if (this.shrineBeamHalo) {
      const pulseBoss = (engine.enemies || []).find((e) => e.shrineBoss && e.skillState === 'buddha_pulse');
      const haloOwner = activeSolarOwner?.owner || pulseBoss;
      if (haloOwner) {
        const bob = 0.26 + 0.14 * Math.sin(t * 2.6) + (pulseBoss ? 0.58 : 0);
        const fast = activeSolarOwner ? (activeSolarOwner.windup > 0 ? 0.9 : 2.1) : 2.6;
        this.shrineBeamHalo.visible = true;
        this.shrineBeamHalo.position.set(this.toWorldX(haloOwner.x), 3.03 * 0.48 + bob, this.toWorldZ(haloOwner.y) - 0.38);
        this.shrineBeamHalo.rotation.set(-0.14, 0, -t * fast);
        const sc = activeSolarOwner?.windup > 0 ? 0.85 : 1.18 + 0.09 * Math.sin(t * 14);
        this.shrineBeamHalo.scale.setScalar(sc);
      } else {
        this.shrineBeamHalo.visible = false;
      }
    }

    // 4B. Spectral Ink-Crimson Hovering Swords for Boss 墨狱剑阵
    const snList = engine.enemySwordNodes || [];
    for (let i = 0; i < (this.swordNodePool || []).length; i++) {
      const slot = this.swordNodePool[i];
      if (i < snList.length) {
        const sn = snList[i];
        const firing = sn.timer <= 0;
        const prog = 1 - Math.max(0, sn.timer / Math.max(0.01, sn.maxTimer));
        const katanaMap = this.weaponMats.katana?.map;
        if (katanaMap && slot.mat.map !== katanaMap) {
          slot.mat.map = katanaMap;
          slot.mat.needsUpdate = true;
        }
        const shake = !firing && prog > 0.65 ? Math.sin(t * 58 + i * 3) * 0.12 : 0;
        const pullback = firing ? 1.4 : -prog * 0.45;
        slot.mesh.visible = true;
        slot.mesh.position.set(
          this.toWorldX(sn.x) + Math.cos(sn.angle) * pullback,
          0.86 + Math.sin(t * 7 + i) * 0.08,
          this.toWorldZ(sn.y) + Math.sin(sn.angle) * pullback
        );
        slot.mesh.rotation.set(0, -sn.angle + shake, 0);
        slot.mesh.scale.setScalar(firing ? 1.35 : 0.95 + prog * 0.25);
        slot.mat.color.set(firing ? '#FFFFFF' : prog > 0.72 ? '#FF8066' : '#E8261C');
        slot.mat.opacity = firing ? Math.max(0, sn.life / 0.28) : (0.55 + prog * 0.42);
      } else {
        slot.mesh.visible = false;
      }
    }

    // 5. 3D Enemy Spin & Teleport Afterimages (Oni Whirlwind crimson ghosts + Boss Cross-Slash ink trail!)
    const eaList = engine.enemyAfterimages || [];
    const eaSizes = { elite: 2.90, boss: 3.72 };
    for (let i = 0; i < (this.enemyAfterimagePool || []).length; i++) {
      const m = this.enemyAfterimagePool[i];
      if (i < eaList.length) {
        const g = eaList[i];
        const srcMat = this.cutoutMats[g.kind] || this.cutoutMats.elite;
        const fc = srcMat?.userData?.frameCount || 1;
        const flipX = shouldFlipEnemySpriteX(g.kind, g.faceDir || 1);
        const geo = fc === 8 ? (flipX ? this.unitAnim8GeoL[0] : this.unitAnim8GeoR[0])
          : (flipX ? this.unitSpriteGeoL : this.unitSpriteGeoR);
        if (m.geometry !== geo) m.geometry = geo;
        if (m.material.map !== srcMat.map) {
          m.material.map = srcMat.map;
          m.material.needsUpdate = true;
        }
        const h = eaSizes[g.kind] || 2.8;
        m.visible = true;
        m.position.set(this.toWorldX(g.x), h * 0.46 + 0.06, this.toWorldZ(g.y));
        m.scale.set(h, h, 1);
        m.material.color.set(g.color || '#C92418');
        m.material.opacity = Math.max(0, g.alpha);
      } else {
        m.visible = false;
      }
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

  projectGroundEllipse(gameX, gameY, gameRadius) {
    const x = this.toWorldX(gameX);
    const z = this.toWorldZ(gameY);
    const r = gameRadius * WORLD_SCALE;
    const center = this.projectToScreen(x, 0.05, z);
    if (!center.visible) return null;

    const right = this.projectToScreen(x + r, 0.05, z);
    const near = this.projectToScreen(x, 0.05, z + r);
    return { x: center.x, y: center.y, rx: Math.abs(right.x - center.x), ry: Math.abs(near.y - center.y) };
  }

  renderCalligraphyOverlay(engine, isTitle, precisionStrength) {
    const ctx = this.fxCtx;
    ctx.save();
    const fxDpr = this.fxDpr || this.dpr;
    ctx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    if (isTitle) {
      ctx.restore();
      return;
    }

    if (precisionStrength > 0 && engine.player) {
      const p = engine.player;
      const ellipse = this.projectGroundEllipse(p.x, p.y, p.radius * 2.75);
      if (ellipse) drawPrecisionAura(ctx, ellipse.x, ellipse.y, ellipse.rx, ellipse.ry, precisionStrength);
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

    // Airborne Boss Katana Hilt Glint Star (all ground/spatial VFX live in true 3D depth!)
    for (const e of engine.enemies || []) {
      if (e.skillState === 'iaido_windup') {
        const pt = this.projectToScreen(this.toWorldX(e.x), 1.35, this.toWorldZ(e.y));
        if (pt.visible) {
          const prog = 1 - Math.max(0, e.skillTimer / Math.max(0.01, e.skillMaxTimer));
          const sz = 18 + prog * 34;
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.globalAlpha = 0.92;
          ctx.strokeStyle = '#E8261C';
          ctx.lineWidth = 4.5;
          ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.lineTo(sz, 0); ctx.moveTo(0, -sz * 0.72); ctx.lineTo(0, sz * 0.72); ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(-sz * 0.78, 0); ctx.lineTo(sz * 0.78, 0); ctx.moveTo(0, -sz * 0.52); ctx.lineTo(0, sz * 0.52); ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 4. Grand Wild Calligraphic Sword-Qi (狂草剑气 · 破空斩) — Hades-style Build-Style Coloring + Boss Kurosawa White/Crimson!
    const isLowQ = this.qualityTier === 'low';
    const isNightish = this.activeMood === 'night' || this.activeMood === 'dusk';
    const isBossKurosawa = this.bossCinemaMix > 0.35;
    const buildStyle = engine.getBuildStyle ? engine.getBuildStyle() : 'ink';
    const styleColors = {
      bleed: { glow: '#FF6A5C', accent: '#E42C20' }, // 血刃主修 · 猩红干笔
      burn:  { glow: '#FFB84D', accent: '#E84D22' }, // 业火主修 · 琥珀赤炎
      bind:  { glow: '#78F5DC', accent: '#2BC2A3' }, // 符缚主修 · 幽青灵墨
      crit:  { glow: '#FFE28A', accent: '#E0AC3E' }, // 会心剑修 · 鎏金破锋
      ink:   { glow: isNightish ? '#D8ECFF' : '#FFF4DC', accent: '#F3E8D0' },
    }[buildStyle] || { glow: '#FFF4DC', accent: '#F3E8D0' };

    const slashList = engine.slashes || [];
    const slashStart = isLowQ && slashList.length > 14 ? slashList.length - 14 : 0;
    for (let si = slashStart; si < slashList.length; si++) {
      const s = slashList[si];
      if (isLowQ && s.type === 'impact_cut' && slashList.length > 8) continue;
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
          const bladeGlow = isBossKurosawa
            ? '#FFFFFF'
            : (s.isFlame ? '#FF9C46' : (buildStyle !== 'ink' ? styleColors.glow : (s.tier >= 3 ? '#F4C968' : styleColors.glow)));
          const bladeAccent = isBossKurosawa
            ? (s.tier >= 3 || s.isFlame || buildStyle === 'bleed' ? '#E8261C' : '#F4F8FF')
            : (s.isFlame ? '#E24528' : (buildStyle !== 'ink' ? styleColors.accent : (s.tier >= 3 ? '#D6A146' : styleColors.accent)));

          if (isLowQ) {
            // Fast 4-layer calligraphic arc on 'low' (zero shadowBlur, ~70% fewer 3D projections, crisp ink contrast!)
            ctx.globalAlpha = fade * 0.94;
            ctx.fillStyle = '#110F0E';
            this.fillProjectedBrushArc(ctx, cx, cz, rW, a0, a1, 40 * tierBoost * (0.52 + s.alpha * 0.48), seed, 0.16, 0.24, 14);
            ctx.globalAlpha = fade * 0.85;
            ctx.fillStyle = '#FBF5E8';
            this.fillProjectedBrushArc(ctx, cx, cz, rW * 0.94, a0 + (a1 - a0) * 0.08, a0 + (a1 - a0) * 0.86, 6.0 * tierBoost * s.alpha, seed + 4.1, 0.15, 0.26, 11);
            ctx.globalAlpha = fade * 0.95;
            ctx.fillStyle = bladeAccent;
            this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.07, a0 + (a1 - a0) * 0.20, a1, (s.isFlame ? 14.5 : 11.5) * tierBoost * s.alpha, seed + 2.8, 0.17, 0.12, 12);
            ctx.globalAlpha = fade * 0.96;
            ctx.fillStyle = '#FFFFFF';
            this.fillProjectedBrushArc(ctx, cx, cz, rW * 1.10, a0 + (a1 - a0) * 0.44, a1, 5.0 * tierBoost * s.alpha, seed + 5.5, 0.16, 0.06, 9);
          } else {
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
        }
      } else if (s.type === 'iaido_flash') {
        // Razor-sharp Katana ZERO / Sekiro Pure-White Straight-Line Iaido Counter-Slash (白虹一闪!)
        const p1 = this.projectToScreen(this.toWorldX(s.x1), 0.78, this.toWorldZ(s.y1));
        const p2 = this.projectToScreen(this.toWorldX(s.x2), 0.78, this.toWorldZ(s.y2));
        const fade = Math.min(1, s.alpha * 1.65);
        ctx.save();
        ctx.lineCap = 'round';
        // Deep ink split shadow
        ctx.globalAlpha = fade * 0.65;
        ctx.strokeStyle = '#0D0B0A';
        ctx.lineWidth = 14 * s.alpha;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        // Vermilion-gold kinetic aura edge
        if (!isLowQ) {
          ctx.shadowColor = '#FFFFFF';
          ctx.shadowBlur = 18;
        }
        ctx.globalAlpha = fade * 0.92;
        ctx.strokeStyle = isBossKurosawa ? '#E8261C' : '#F2CB72';
        ctx.lineWidth = 6.5 * s.alpha;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        // Blinding razor-white steel flash core
        ctx.globalAlpha = fade;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3.2 * (0.4 + s.alpha * 0.6);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.restore();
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
        if (!isLowQ && (isNightish || isThunder)) {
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
        // Rendered in true 3D depth via shockwavePool so characters & foreground lanterns occlude cleanly!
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

    // 7. Rare Boss/Elite Kanji Stamp ('诛') — cached font strings (ZERO per-frame getComputedStyle layout thrash!)
    const calligFont = this._cachedCalligFont;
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
      ctx.font = `400 ${Math.round(k.size * 1.28)}px ${calligFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#F5EFE1';
      ctx.lineWidth = 7;
      ctx.strokeText(k.text, 0, 0);
      ctx.fillStyle = k.color;
      ctx.fillText(k.text, 0, 0);
      ctx.restore();
    }

    // 8. 墨书伤害飘字 · Calligraphy damage typography (月白 regular / 浓墨古金 crit, zero bulky circle backdrop!)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    const dmgFont = this._cachedDmgFont;
    const popList = engine.popups || [];
    const popStart = isLowQ && popList.length > 22 ? popList.length - 22 : 0;
    for (let pi = popStart; pi < popList.length; pi++) {
      const pop = popList[pi];
      const pt = this.projectToScreen(this.toWorldX(pop.x), 1.55, this.toWorldZ(pop.y));
      if (!pt.visible) continue;
      const text = String(pop.text ?? '');
      if (!text) continue;
      const alpha = Math.min(1, pop.life * 2.6);
      if (alpha <= 0) continue;
      const age = pop.age || 0;
      const popEase = age < 0.08 ? 1 + (1 - age / 0.08) * 0.26 : 1;
      const rawColor = String(pop.color || '').toLowerCase();
      const isCrit = pop.crit === true || Number(pop.scale) >= 1.15 || text.includes('!') || text.includes('！')
        || rawColor === '#d5aa60' || rawColor === '#f5d68e' || rawColor === '#c9963b'
        || rawColor === '#d9a441' || rawColor === '#d63324' || rawColor === '#e53935' || rawColor === '#f7c12d';
      const baseSz = isCrit ? 28 : 21;
      const rawSz = Math.round(baseSz * Math.min(1.22, Math.max(0.75, (pop.scale || 1) * popEase)));
      const sz = isLowQ ? ((rawSz + 1) & ~1) : rawSz;
      const px = Math.round(pt.x);
      const py = Math.round(pt.y);

      ctx.globalAlpha = alpha;
      ctx.font = `${isCrit ? 700 : 600} ${sz}px ${dmgFont}`;
      if (isCrit) {
        if (!isLowQ) {
          ctx.shadowColor = 'rgba(213, 170, 96, 0.34)';
          ctx.shadowBlur = 4.5;
        }
        ctx.strokeStyle = '#151B22';
        ctx.lineWidth = 3.8;
        ctx.strokeText(text, px, py);
        if (!isLowQ) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0)';
          ctx.shadowBlur = 0;
          const gold = ctx.createLinearGradient(px, py - sz * 0.5, px, py + sz * 0.5);
          gold.addColorStop(0, '#F5D68E');
          gold.addColorStop(0.35, '#F5D68E');
          gold.addColorStop(1, '#D5AA60');
          ctx.fillStyle = gold;
        } else {
          ctx.fillStyle = '#F5D68E';
        }
        ctx.fillText(text, px, py);
      } else {
        ctx.strokeStyle = '#151B22';
        ctx.lineWidth = 2.6;
        ctx.strokeText(text, px, py);
        ctx.fillStyle = '#F0E9D8';
        ctx.fillText(text, px, py);
      }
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
