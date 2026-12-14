// ==================== GHOST OF TSUSHIMA / YOTEI CINEMA ATMOSPHERE MODULE ====================
// Pure lighting, aerial perspective, negative space & unified directional motion (ultra-lightweight on mobile!):
// 1. Overexposed Atmospheric Sky Vista + Sun/Moon Glow Disc (custom ShaderMaterial)
// 2. 3-Layer Aerial-Perspective Mountain Ridges fading into luminous horizon haze
// 3. Distant Flying Bird Flock silhouettes gliding across the bright upper sky
// 4. Single-Draw-Call Instanced Wind-Swept Pampas Grass + subtle out-of-focus foreground silhouette tufts
// 5. Ghost of Tsushima Guiding Wind Ribbons (scrolling feathered ShaderMaterial)
// 6. Slanted Silver Storm Rain Streaks + Wet Flagstone Raindrop Ripple Shader (Night & Boss Kurosawa mode)

import * as THREE from 'three';

const SKY_PALETTES = {
  // 苍山流岚 (Ghost of Yōtei cool pearl-ice overexposed sky + crisp layered ridges)
  noon: {
    zenith: new THREE.Color('#6488AE'),
    horizon: new THREE.Color('#EDF4FC'),
    sunColor: new THREE.Color('#FFFFFF'),
    sunPos: new THREE.Vector2(0.72, 0.50),
    sunSize: 0.24,
    cloudDark: new THREE.Color('#7B97B4'),
    ridgeCols: ['#354A60', '#5E7C98', '#98B4CE'],
    grassBase: new THREE.Color('#27323B'),
    grassTip: new THREE.Color('#BAC9D4'),
    windColor: new THREE.Color('#E8F3FF'),
    windAlpha: 0.11,
    rainAlpha: 0.0,
    rippleAlpha: 0.0,
  },
  // 血枫残阳 (Ghost of Tsushima backlit crimson autumn dusk + luminous amber valley glow)
  dusk: {
    zenith: new THREE.Color('#47333D'),
    horizon: new THREE.Color('#F8CE9B'),
    sunColor: new THREE.Color('#FFF2CE'),
    sunPos: new THREE.Vector2(0.74, 0.44),
    sunSize: 0.26,
    cloudDark: new THREE.Color('#644348'),
    ridgeCols: ['#332224', '#6A463E', '#B78161'],
    grassBase: new THREE.Color('#2A1E1B'),
    grassTip: new THREE.Color('#C7A582'),
    windColor: new THREE.Color('#FFE0B8'),
    windAlpha: 0.13,
    rainAlpha: 0.0,
    rippleAlpha: 0.0,
  },
  // 晦夜银月 (Stormy moonlight silver-slate monochrome with glowing moon break)
  night: {
    zenith: new THREE.Color('#0A1220'),
    horizon: new THREE.Color('#3F5B78'),
    sunColor: new THREE.Color('#E4F1FF'),
    sunPos: new THREE.Vector2(0.70, 0.56),
    sunSize: 0.15,
    cloudDark: new THREE.Color('#111E30'),
    ridgeCols: ['#0E1725', '#1F3147', '#3B5470'],
    grassBase: new THREE.Color('#131D2B'),
    grassTip: new THREE.Color('#9AB4CE'),
    windColor: new THREE.Color('#CBE2FA'),
    windAlpha: 0.14,
    rainAlpha: 0.46,
    rippleAlpha: 0.52,
  },
  // 墨影死斗 (Boss Kurosawa storm sky: blinding silver-white sky break against dark ink storm clouds)
  boss: {
    zenith: new THREE.Color('#1A1E24'),
    horizon: new THREE.Color('#D5DCE4'),
    sunColor: new THREE.Color('#FFFFFF'),
    sunPos: new THREE.Vector2(0.68, 0.52),
    sunSize: 0.24,
    cloudDark: new THREE.Color('#232830'),
    ridgeCols: ['#181C22', '#39404A', '#7A838F'],
    grassBase: new THREE.Color('#171A1F'),
    grassTip: new THREE.Color('#B8C2CC'),
    windColor: new THREE.Color('#E6EEF5'),
    windAlpha: 0.16,
    rainAlpha: 0.68,
    rippleAlpha: 0.72,
  },
};

function makeRidgeTexture(seed, jaggedness, baseHeight, amp) {
  const w = 512;
  const h = 192;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Smooth multi-octave mountain skyline silhouette
  const heights = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = x / w;
    // Open dramatic valley dip slightly right-of-center so overexposed sun/moon shines straight through!
    const valleyDip = 1.0 - 0.34 * Math.exp(-Math.pow((u - 0.54) / 0.18, 2));
    const n1 = Math.sin(u * Math.PI * 3.1 + seed) * 0.48;
    const n2 = Math.sin(u * Math.PI * 7.4 + seed * 2.1) * 0.24;
    const n3 = Math.sin(u * Math.PI * 16.3 - seed * 1.4) * 0.12 * jaggedness;
    const n4 = Math.cos(u * Math.PI * 31.0 + seed * 3.7) * 0.05 * jaggedness;
    const norm = Math.max(0.08, Math.min(0.95, (baseHeight + (n1 + n2 + n3 + n4) * amp) * valleyDip));
    heights[x] = h * (1.0 - norm);
  }

  // Vertical gradient inside mountain silhouette: crisp solid top ridge -> mist-dissolved base
  const grad = ctx.createLinearGradient(0, h * 0.12, 0, h);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
  grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.86)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x < w; x++) ctx.lineTo(x, heights[x]);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export class CinemaAtmosphere {
  constructor(scene, { halfW, halfH, northZ, southWallZ, wallX, isMobile }) {
    this.scene = scene;
    this.halfW = halfW;
    this.halfH = halfH;
    this.northZ = northZ;
    this.southWallZ = southWallZ;
    this.wallX = wallX;
    this.isMobile = isMobile;
    this.bossMix = 0;
    this.activeMood = 'noon';

    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();

    this.buildSkyBackdrop();
    this.buildLayeredMountains();
    this.buildDistantBirds();
    this.buildPampasGrass();
    this.buildWindRibbons();
    this.buildStormRain();
    this.buildPuddleRipples();
  }

  // 1. Overexposed Atmospheric Sky Vista (Ghost of Yōtei / Tsushima glowing horizon + storm clouds)
  buildSkyBackdrop() {
    this.skyUniforms = {
      uZenith: { value: SKY_PALETTES.noon.zenith.clone() },
      uHorizon: { value: SKY_PALETTES.noon.horizon.clone() },
      uSunColor: { value: SKY_PALETTES.noon.sunColor.clone() },
      uSunPos: { value: SKY_PALETTES.noon.sunPos.clone() },
      uSunSize: { value: SKY_PALETTES.noon.sunSize },
      uCloudDark: { value: SKY_PALETTES.noon.cloudDark.clone() },
      uTime: { value: 0 },
      uBossMix: { value: 0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec2 uSunPos;
        uniform float uSunSize;
        uniform vec3 uCloudDark;
        uniform float uTime;
        uniform float uBossMix;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float h = clamp(vUv.y, 0.0, 1.0);
          // Luminous overexposed horizon gradient
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.72));

          // Sweeping wind-driven Kurosawa storm clouds
          vec2 cloudUv = vec2(vUv.x * 3.8 - uTime * 0.018, vUv.y * 2.4 + uTime * 0.004);
          float cl = fbm(cloudUv);
          float cloudMask = smoothstep(0.42 - uBossMix * 0.12, 0.78, cl) * smoothstep(0.14, 0.65, h);
          col = mix(col, uCloudDark, cloudMask * (0.48 + uBossMix * 0.36));

          // Blinding overexposed sun / moon sky break (pushes above 1.0 so UnrealBloom softly bleeds!)
          vec2 d = (vUv - uSunPos) * vec2(1.78, 1.0);
          float r = length(d);
          float disc = smoothstep(uSunSize * 0.38, uSunSize * 0.08, r);
          float halo = exp(-r * r / max(0.008, uSunSize * uSunSize * 1.15));
          float wideGlow = exp(-r * 2.6) * 0.52;

          // Subtle diagonal crepuscular sky break rays radiating from sun/moon opening
          float ang = atan(d.y, d.x);
          float rays = 0.5 + 0.5 * sin(ang * 9.0 + uTime * 0.15);
          col += uSunColor * (disc * 0.85 + halo * 0.75 + wideGlow * (0.7 + 0.3 * rays));

          // Ground-hugging pale mist veil near bottom of backdrop
          float lowMist = smoothstep(0.32, 0.0, h);
          col = mix(col, uHorizon * 1.06, lowMist * 0.75);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthWrite: false,
      fog: false,
    });

    this.skyBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(186, 60), skyMat);
    this.skyBackdrop.position.set(0, 14.5, this.northZ - 64);
    this.skyBackdrop.renderOrder = -10;
    this.scene.add(this.skyBackdrop);
  }

  // 2. 3-Layer Aerial-Perspective Mountain Ridges (Far -> Mid -> Near misty silhouettes grounded right on the horizon!)
  buildLayeredMountains() {
    this.mountainLayers = [];
    const specs = [
      // Far pale misty range (closest to sky color)
      { z: this.northZ - 54, y: 8.8, w: 152, h: 24, seed: 1.2, jag: 0.75, base: 0.52, amp: 0.34, opacity: 0.80 },
      // Mid atmospheric ridge
      { z: this.northZ - 40, y: 6.4, w: 126, h: 19, seed: 3.9, jag: 1.05, base: 0.46, amp: 0.36, opacity: 0.90 },
      // Closer crisp dark forested ridge dissolving the distant floor seam
      { z: this.northZ - 26, y: 4.1, w: 104, h: 14, seed: 6.4, jag: 1.25, base: 0.40, amp: 0.32, opacity: 0.96 },
    ];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const tex = makeRidgeTexture(sp.seed, sp.jag, sp.base, sp.amp);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color(SKY_PALETTES.noon.ridgeCols[2 - i]),
        transparent: true,
        opacity: sp.opacity,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, sp.h), mat);
      mesh.position.set(0, sp.y, sp.z);
      mesh.renderOrder = -9 + i;
      this.scene.add(mesh);
      this.mountainLayers.push({ mesh, mat, baseX: 0, parallax: 0.08 + i * 0.06, idx: 2 - i });
    }

    // Soft valley ground-mist veil dissolving the far woodland rim seamlessly into the layered mountain ridges
    const mistCv = document.createElement('canvas');
    mistCv.width = 64;
    mistCv.height = 128;
    const mctx = mistCv.getContext('2d');
    const mg = mctx.createLinearGradient(0, 0, 0, 128);
    mg.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    mg.addColorStop(0.46, 'rgba(255,255,255,0.42)');
    mg.addColorStop(0.76, 'rgba(255,255,255,0.62)');
    mg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 64, 128);
    const mistTex = new THREE.CanvasTexture(mistCv);
    this.valleyMistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: SKY_PALETTES.noon.horizon.clone(),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      fog: false,
    });
    this.valleyMist = new THREE.Mesh(new THREE.PlaneGeometry(118, 9.5), this.valleyMistMat);
    this.valleyMist.position.set(0, 2.2, this.northZ - 16);
    this.valleyMist.renderOrder = -4;
    this.scene.add(this.valleyMist);
  }

  // 3. Distant Flying Bird Flock Silhouettes (Ghost of Yōtei sky scale cue!)
  buildDistantBirds() {
    const birdGeo = new THREE.BufferGeometry();
    // Minimal V-wing bird (2 triangles = 6 vertices)
    const verts = new Float32Array([
      0.0, 0.0, 0.0,   -0.42, 0.14, 0.0,   -0.14, -0.05, 0.0,
      0.0, 0.0, 0.0,    0.14, -0.05, 0.0,   0.42, 0.14, 0.0,
    ]);
    birdGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    this.birdMat = new THREE.MeshBasicMaterial({
      color: '#18202A',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      fog: false,
      depthWrite: false,
    });
    this.birds = [];
    this.birdGroup = new THREE.Group();
    this.scene.add(this.birdGroup);

    const count = 9;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(birdGeo, this.birdMat);
      const bx = -22 + i * 2.1 + (Math.random() - 0.5) * 2.2;
      const by = 11.2 + Math.sin(i * 0.9) * 1.4 + Math.random() * 1.1;
      const bz = this.northZ - 42 - (i % 3) * 3.5;
      const sc = 0.65 + (i % 3) * 0.22;
      m.position.set(bx, by, bz);
      m.scale.set(sc, sc, 1);
      m.renderOrder = -5;
      this.birdGroup.add(m);
      this.birds.push({
        m,
        baseY: by,
        speed: 1.35 + (i % 4) * 0.14,
        phase: i * 1.43,
        scale: sc,
      });
    }
  }

  // 4. Single-Draw-Call Instanced Wind-Swept Pampas Grass (纤细自然芒草浪 — delicate arching plumes!)
  buildPampasGrass() {
    // Graceful slender arching reed blade + soft wispy plume (naturally curved, never spiky triangles!)
    const segs = 6;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const v = i / segs;
      const y = v * 1.38;
      // Slender stem widening gently into a soft tapered plume tip
      const halfW = v < 0.58
        ? (0.024 * (1.0 - v * 0.25))
        : (0.056 * Math.sin(((v - 0.52) / 0.48) * Math.PI));
      const archX = v * v * 0.42;
      const curveZ = v * v * 0.14;
      positions.push(archX - halfW, y, curveZ, archX + halfW, y, curveZ);
      uvs.push(0, v, 1, v);
      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.grassUniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 1.0 },
      uBaseColor: { value: SKY_PALETTES.noon.grassBase.clone() },
      uTipColor: { value: SKY_PALETTES.noon.grassTip.clone() },
      uFogColor: { value: new THREE.Color('#8BA4BD') },
      uFogNear: { value: 34.0 },
      uFogFar: { value: 84.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.grassUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uWindStrength;
        varying vec2 vUv;
        varying float vFogDepth;
        varying float vPlumeGlow;
        void main() {
          vUv = uv;
          vec3 pos = position;
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float bendFactor = uv.y * uv.y;
          float gust = sin(uTime * 2.15 - instOrigin.x * 0.28 - instOrigin.z * 0.15)
                     + 0.42 * sin(uTime * 3.8 - instOrigin.x * 0.54 + instOrigin.z * 0.22);
          float leanX = (0.34 + 0.28 * gust) * uWindStrength * bendFactor;
          float leanZ = (0.08 + 0.09 * cos(uTime * 1.9 + instOrigin.x * 0.3)) * uWindStrength * bendFactor;
          pos.x += leanX;
          pos.z += leanZ;
          pos.y -= abs(leanX) * 0.26;

          vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vec4 mv = viewMatrix * wp;
          vFogDepth = -mv.z;
          vPlumeGlow = smoothstep(0.55, 0.96, uv.y) * (0.72 + 0.20 * gust);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uBaseColor;
        uniform vec3 uTipColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec2 vUv;
        varying float vFogDepth;
        varying float vPlumeGlow;
        void main() {
          float edge = abs(vUv.x - 0.5) * 2.0;
          // Feathered translucent edges so plumes look organic & painterly
          float feather = smoothstep(1.0, 0.12, edge) * smoothstep(1.0, 0.88, vUv.y);
          if (feather < 0.08) discard;
          vec3 col = mix(uBaseColor, uTipColor, vPlumeGlow * 0.82);
          float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
          col = mix(col, uFogColor, fogFactor * 0.84);
          gl_FragColor = vec4(col, feather * 0.78);
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });

    // Place pampas grass clusters purely along OUTER courtyard perimeter, broken north ridge & foreground blur edge!
    // ZERO blades inside the playable combat flagstones!
    const spots = [];
    const addClump = (cx, cz, baseY, blades, spread, scaleMin, scaleMax, isFgSilhouette = false) => {
      for (let i = 0; i < blades; i++) {
        const ang = (i / blades) * Math.PI * 2 + (i * 1.7);
        const rad = Math.sqrt((i + 0.5) / blades) * spread;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad * 0.85;
        const sc = scaleMin + ((i * 37 % 100) / 100) * (scaleMax - scaleMin);
        const ry = ((i * 73 % 100) / 100) * Math.PI * 2;
        spots.push({ x, y: baseY, z, sc, ry, isFgSilhouette });
      }
    };

    const dense = this.isMobile ? 0.65 : 1.0;
    const n = (v) => Math.max(3, Math.round(v * dense));

    // North-Right open misty valley ridge (sweeping Ghost of Tsushima horizon grass!)
    addClump(7.8, this.northZ - 0.6, 1.15, n(12), 2.0, 0.85, 1.35);
    addClump(11.6, this.northZ - 0.8, 0.92, n(14), 2.4, 0.95, 1.48);
    addClump(15.2, this.northZ - 1.2, 0.88, n(12), 2.2, 0.90, 1.45);
    addClump(5.4, this.northZ + 0.55, 0.0, n(8), 1.3, 0.70, 1.08);
    // North-Left beside temple wall & old crimson maple
    addClump(-6.4, this.northZ + 0.55, 0.0, n(8), 1.4, 0.72, 1.12);
    addClump(-10.8, this.northZ - 0.9, 1.45, n(10), 2.0, 0.85, 1.32);
    addClump(-15.0, this.northZ + 0.55, 0.0, n(8), 1.4, 0.74, 1.12);
    // East & West outer stone wall terraces
    for (const zPos of [-7.8, -3.2, 2.2, 7.6, 10.6]) {
      addClump(-this.wallX - 1.8, zPos, 0.90, n(9), 1.8, 0.82, 1.36);
      addClump(this.wallX + 1.8, zPos, 0.90, n(9), 1.8, 0.82, 1.36);
    }
    // South outer parapet & subtle out-of-focus foreground silhouette blades (Image 1 depth sandwich, zero combat block!)
    addClump(-14.2, this.southWallZ + 1.4, 0.0, n(10), 2.2, 1.05, 1.55, true);
    addClump(-9.2, this.southWallZ + 1.5, 0.0, n(9), 1.9, 0.95, 1.45, true);
    addClump(-4.8, this.southWallZ + 1.6, 0.0, n(7), 1.5, 0.88, 1.28, true);
    addClump(4.8, this.southWallZ + 1.6, 0.0, n(7), 1.5, 0.88, 1.28, true);
    addClump(9.6, this.southWallZ + 1.5, 0.0, n(9), 1.9, 0.95, 1.45, true);
    addClump(14.6, this.southWallZ + 1.4, 0.0, n(10), 2.2, 1.05, 1.55, true);

    this.pampasMesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(s.sc * 0.92, s.sc, s.sc * 0.92);
      dummy.updateMatrix();
      this.pampasMesh.setMatrixAt(i, dummy.matrix);
    }
    this.pampasMesh.instanceMatrix.needsUpdate = true;
    this.pampasMesh.frustumCulled = false;
    this.scene.add(this.pampasMesh);
  }

  // 5. Ghost of Tsushima "Guiding Wind" Luminous Ribbons (流风丝带)
  buildWindRibbons() {
    this.windRibbons = [];
    this.windGroup = new THREE.Group();
    this.scene.add(this.windGroup);

    const ribbonVert = `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Graceful S-wave undulation along the streaming wind ribbon
        float wave = sin(uv.x * 9.5 - uTime * 3.1 + uSeed) * 0.38
                   + cos(uv.x * 16.0 - uTime * 4.4 + uSeed * 1.7) * 0.14;
        pos.y += wave;
        pos.z += sin(uv.x * 6.5 - uTime * 2.2 + uSeed) * 0.45;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `;
    const ribbonFrag = `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        // Delicate tapered wispy wind streak gliding smoothly left -> right
        float streakPos = fract(uTime * 0.22 + uSeed * 0.23);
        float d = vUv.x - streakPos;
        if (d < -0.5) d += 1.0;
        if (d > 0.5) d -= 1.0;
        float pulse = exp(-d * d * 54.0);
        // Hair-fine gossamer wind filament (never thick white stripe!)
        float core = exp(-pow((vUv.y - 0.5) * 2.0, 2.0) * 9.0);
        float endFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float alpha = pulse * core * endFade * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `;

    const ribbonConfigs = [
      { y: 1.95, z: -7.5, len: 32, h: 0.16, seed: 0.7 },
      { y: 2.65, z: -2.0, len: 34, h: 0.18, seed: 2.4 },
      { y: 1.45, z:  3.6, len: 30, h: 0.14, seed: 4.1 },
      { y: 3.15, z: -11.0, len: 36, h: 0.18, seed: 5.8 },
    ];
    for (const rc of ribbonConfigs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: SKY_PALETTES.noon.windColor.clone() },
          uOpacity: { value: SKY_PALETTES.noon.windAlpha },
          uTime: { value: 0 },
          uSeed: { value: rc.seed },
        },
        vertexShader: ribbonVert,
        fragmentShader: ribbonFrag,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rc.len, rc.h, 28, 1), mat);
      mesh.position.set(0, rc.y, rc.z);
      mesh.rotation.y = 0.06;
      mesh.frustumCulled = false;
      this.windGroup.add(mesh);
      this.windRibbons.push({ mesh, mat });
    }
  }

  // 6. Slanted Silver Storm Rain Streaks (Night & Boss Kurosawa mode — single LineSegments draw call!)
  buildStormRain() {
    const count = this.isMobile ? 90 : 165;
    this.rainCount = count;
    const pos = new Float32Array(count * 6);
    this.rainDrops = [];
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 44;
      const y = Math.random() * 14.5;
      const z = (Math.random() - 0.5) * 32;
      const len = 1.15 + Math.random() * 0.95;
      const speed = 17.5 + Math.random() * 6.5;
      this.rainDrops.push({ x, y, z, len, speed });
      const idx = i * 6;
      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
      pos[idx + 3] = x + len * 0.28;
      pos[idx + 4] = y - len;
      pos[idx + 5] = z + len * 0.06;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#E8F2FF',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(geo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  // 7. Procedural Wet Flagstone Raindrop Ripples (pure GPU ShaderMaterial on 1 quad!)
  buildPuddleRipples() {
    this.rippleUniforms = {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uColor: { value: new THREE.Color('#DCEBFF') },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.rippleUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          if (uAlpha < 0.01) discard;
          // Tile courtyard into subtle raindrop puddle cells
          vec2 gv = vUv * vec2(13.0, 9.0);
          vec2 id = floor(gv);
          vec2 f = fract(gv) - 0.5;
          float rnd = hash21(id);
          // Only ~55% of flagstone pockets hold thin wet puddles
          if (rnd < 0.42) discard;

          vec2 center = (vec2(hash21(id + 7.1), hash21(id + 19.3)) - 0.5) * 0.42;
          float dist = length(f - center);
          float cycle = fract(uTime * (0.72 + rnd * 0.45) + rnd * 6.28);
          float radius = cycle * 0.42;
          float ring1 = smoothstep(0.032, 0.0, abs(dist - radius));
          float ring2 = smoothstep(0.026, 0.0, abs(dist - max(0.0, radius - 0.095))) * 0.55;
          float fade = (1.0 - cycle) * (1.0 - cycle);
          float sheen = exp(-dist * dist * 16.0) * 0.14;
          float a = ((ring1 + ring2) * fade * 0.52 + sheen) * uAlpha;
          if (a < 0.008) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ripplePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(this.halfW * 2 + 1.4, this.halfH * 2 + 1.4),
      mat
    );
    this.ripplePlane.rotation.x = -Math.PI / 2;
    this.ripplePlane.position.y = 0.019;
    this.ripplePlane.visible = false;
    this.scene.add(this.ripplePlane);
  }

  update(t, dt, mood, bossMix, camX, fogColor) {
    this.activeMood = mood;
    this.bossMix = bossMix;
    const base = SKY_PALETTES[mood] || SKY_PALETTES.noon;
    const boss = SKY_PALETTES.boss;

    // 1. Update Sky Vista (blending smoothly toward dramatic Kurosawa Boss sky when bossMix > 0)
    this.skyUniforms.uZenith.value.copy(base.zenith).lerp(boss.zenith, bossMix);
    this.skyUniforms.uHorizon.value.copy(base.horizon).lerp(boss.horizon, bossMix);
    this.skyUniforms.uSunColor.value.copy(base.sunColor).lerp(boss.sunColor, bossMix);
    this.skyUniforms.uCloudDark.value.copy(base.cloudDark).lerp(boss.cloudDark, bossMix);
    this.skyUniforms.uSunPos.value.lerpVectors(base.sunPos, boss.sunPos, bossMix);
    this.skyUniforms.uSunSize.value = THREE.MathUtils.lerp(base.sunSize, boss.sunSize, bossMix);
    this.skyUniforms.uTime.value = t;
    this.skyUniforms.uBossMix.value = bossMix;
    this.skyBackdrop.position.x = camX * 0.65;

    // 2. Update Layered Aerial-Perspective Mountains (subtle horizontal parallax!) + Valley Mist Veil
    for (const ml of this.mountainLayers) {
      this._tmpColorA.set(base.ridgeCols[ml.idx]);
      this._tmpColorB.set(boss.ridgeCols[ml.idx]);
      ml.mat.color.copy(this._tmpColorA).lerp(this._tmpColorB, bossMix);
      ml.mesh.position.x = camX * (0.55 - ml.parallax);
    }
    if (this.valleyMistMat) {
      this.valleyMistMat.color.copy(base.horizon).lerp(boss.horizon, bossMix);
      this.valleyMistMat.opacity = mood === 'night' && bossMix < 0.3 ? 0.36 : 0.52;
      this.valleyMist.position.x = camX * 0.45;
    }

    // 3. Update Distant Flying Bird Flock
    this.birdMat.opacity = mood === 'night' && bossMix < 0.3 ? 0.36 : 0.72;
    for (const b of this.birds) {
      b.m.position.x += b.speed * dt;
      if (b.m.position.x > 34) b.m.position.x = -34;
      b.m.position.y = b.baseY + Math.sin(t * 1.4 + b.phase) * 0.35;
      // Gentle wing-flap scale pulse
      const flap = 0.52 + 0.48 * Math.sin(t * 7.2 + b.phase);
      b.m.scale.set(b.scale, b.scale * (0.55 + flap * 0.8), 1);
    }

    // 4. Update Instanced Pampas Grass Wind Waves & Lighting Tint
    this.grassUniforms.uTime.value = t;
    this.grassUniforms.uWindStrength.value = 1.0 + bossMix * 0.65 + (mood === 'night' ? 0.35 : 0.0);
    this.grassUniforms.uBaseColor.value.copy(base.grassBase).lerp(boss.grassBase, bossMix);
    this.grassUniforms.uTipColor.value.copy(base.grassTip).lerp(boss.grassTip, bossMix);
    if (fogColor) this.grassUniforms.uFogColor.value.copy(fogColor);

    // 5. Update Guiding Wind Ribbons
    const windAlpha = THREE.MathUtils.lerp(base.windAlpha, boss.windAlpha, bossMix);
    this._tmpColorA.copy(base.windColor).lerp(boss.windColor, bossMix);
    for (const wr of this.windRibbons) {
      wr.mat.uniforms.uTime.value = t * (1.0 + bossMix * 0.35);
      wr.mat.uniforms.uOpacity.value = windAlpha;
      wr.mat.uniforms.uColor.value.copy(this._tmpColorA);
    }

    // 6. Update Slanted Storm Rain Streaks + Wet Flagstone Puddle Ripples
    const rainAlpha = THREE.MathUtils.lerp(base.rainAlpha, boss.rainAlpha, bossMix);
    if (rainAlpha > 0.015) {
      this.rainLines.visible = true;
      this.rainMat.opacity = rainAlpha;
      const arr = this.rainLines.geometry.attributes.position.array;
      const windX = 5.8 + bossMix * 3.2;
      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.x += windX * dt;
        d.y -= d.speed * dt;
        if (d.y < 0.05) {
          d.y = 13.0 + Math.random() * 2.5;
          d.x = camX + (Math.random() - 0.5) * 44;
          d.z = (Math.random() - 0.5) * 32;
        } else if (d.x > camX + 24) {
          d.x -= 48;
        }
        const idx = i * 6;
        arr[idx] = d.x;
        arr[idx + 1] = d.y;
        arr[idx + 2] = d.z;
        arr[idx + 3] = d.x + d.len * (0.28 + bossMix * 0.12);
        arr[idx + 4] = d.y - d.len;
        arr[idx + 5] = d.z + d.len * 0.05;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    const rippleAlpha = THREE.MathUtils.lerp(base.rippleAlpha, boss.rippleAlpha, bossMix);
    if (rippleAlpha > 0.015) {
      this.ripplePlane.visible = true;
      this.rippleUniforms.uTime.value = t;
      this.rippleUniforms.uAlpha.value = rippleAlpha;
    } else {
      this.ripplePlane.visible = false;
    }
  }
}
