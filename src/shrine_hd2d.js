import * as THREE from 'three';
import { fractureMap } from './shrine.js';

function makeShrineHaloTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 124);
  grad.addColorStop(0, 'rgba(255, 224, 140, 0.20)');
  grad.addColorStop(0.55, 'rgba(235, 180, 72, 0.14)');
  grad.addColorStop(0.82, 'rgba(235, 180, 72, 0.04)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Outer engraved Buddhist dharma-wheel halo ring + 12 radiant spokes
  ctx.strokeStyle = 'rgba(255, 224, 138, 0.92)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(240, 184, 72, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
    ctx.lineTo(cx + Math.cos(a) * 114, cy + Math.sin(a) * 114);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShrineEyeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 64;

  // Soft outer aura
  const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, 110);
  aura.addColorStop(0, 'rgba(255, 196, 86, 0.85)');
  aura.addColorStop(0.45, 'rgba(218, 66, 36, 0.42)');
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, 256, 128);

  // Almond-shaped awakened Buddha eye silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(22, cy);
  ctx.quadraticCurveTo(cx, 12, 234, cy);
  ctx.quadraticCurveTo(cx, 116, 22, cy);
  ctx.closePath();
  ctx.fillStyle = '#FFF3CC';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#C92B1B';
  ctx.stroke();

  // Golden-vermilion iris + vertical slit pupil
  ctx.clip();
  const iris = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
  iris.addColorStop(0, '#FFF8DC');
  iris.addColorStop(0.45, '#F2AE36');
  iris.addColorStop(1, '#A81D14');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.arc(cx, cy, 32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#140B0A';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 6.5, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// The floor stays unbroken for collision, pathing and cursor projection.
export class ShrineVista {
  constructor(scene, width, depth, stone) {
    this.scene = scene;
    this.width = width;
    this.depth = depth;
    this.stone = stone;
    this.stage = 0;

    this.root = new THREE.Group();
    scene.add(this.root);

    this.floorMesh = null;
    this.floorMat = null;
    this.stones = null;
    this.foils = null;
    this.foilData = null;
    this.haloGroup = null;
    this.haloOuter = null;
    this.haloInner = null;
    this.eyeMesh = null;
    this.dummy = new THREE.Object3D();

    this.sky = new THREE.Color();
    this.mist = new THREE.Color();
    this.tmpColor = new THREE.Color();
  }

  ensureAssets() {
    if (this.floorMesh) return;

    // 1. Progressive golden fracture seams along courtyard edges (Stage 2 -> 5)
    const tex = new THREE.CanvasTexture(fractureMap());
    tex.colorSpace = THREE.SRGBColorSpace;
    this.floorMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(this.width, this.depth), this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = 0.022;
    this.floorMesh.visible = false;
    this.root.add(this.floorMesh);

    // 2. Temple-Gate Radiant Buddhist Halo & Awakened Unbound Eye (Stage 1 -> 5)
    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, 5.15, -this.depth / 2 - 0.85);
    this.haloGroup.visible = false;

    const haloTex = makeShrineHaloTexture();
    const outerMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: '#F5C45A',
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.haloOuter = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), outerMat);
    this.haloGroup.add(this.haloOuter);

    const innerMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: '#FFE08A',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.haloInner = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), innerMat);
    this.haloInner.position.z = 0.08;
    this.haloGroup.add(this.haloInner);

    const eyeMat = new THREE.MeshBasicMaterial({
      map: makeShrineEyeTexture(),
      color: '#FFFFFF',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.eyeMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.9), eyeMat);
    this.eyeMesh.position.z = 0.16;
    this.eyeMesh.visible = false;
    this.haloGroup.add(this.eyeMesh);

    this.root.add(this.haloGroup);

    // 3. Rising 3D Golden Dust & Gold Foil Tears (Stage 1: subtle dust -> Stage 3+: rich weeping gold foils!)
    const foilCount = 96;
    const foilGeo = new THREE.PlaneGeometry(0.24, 0.14);
    const foilMat = new THREE.MeshBasicMaterial({
      color: '#F7C95C',
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.foils = new THREE.InstancedMesh(foilGeo, foilMat, foilCount);
    this.foils.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.foils.frustumCulled = false;
    this.foils.visible = false;
    this.foilData = Array.from({ length: foilCount }, (_, i) => ({
      x: (((i * 73) % 100) / 100 - 0.5) * (this.width + 4),
      z: (((i * 41) % 100) / 100 - 0.5) * (this.depth + 3),
      yOffset: ((i * 29) % 100) / 100 * 8.5,
      speed: 0.55 + ((i * 17) % 10) * 0.11,
      phase: i * 1.37,
      scale: 0.55 + ((i * 19) % 7) * 0.16,
    }));
    this.root.add(this.foils);

    // 4. 38 Levitating Courtyard Stones (Stage 5 full awakening)
    this.stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.52, 0), this.stone, 38);
    this.stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stones.frustumCulled = false;
    this.stones.visible = false;
    this.root.add(this.stones);
  }

  update(stage, mood, t) {
    // setMood supplies the baseline; manual switches and restarts must restore it.
    if (this.mood !== mood) {
      this.sky.copy(this.scene.background);
      this.mist.copy(this.scene.fog.color);
      this.mood = mood;
      this.relight = true;
    }

    if (stage > 0) this.ensureAssets();

    if (stage !== this.stage || this.relight) {
      this.relight = false;
      this.scene.background.copy(this.sky);
      this.scene.fog.color.copy(this.mist);

      if (stage === 1) {
        // Stage 1 (佛影初现): faint warm incense-gold tint in distance fog
        this.scene.fog.color.lerp(this.tmpColor.set('#BFA678'), 0.22);
        this.scene.fog.near = 36;
        this.scene.fog.far = 78;
      } else if (stage === 2) {
        // Stage 2 (金裂): deeper amber-bronze haze
        this.scene.fog.color.lerp(this.tmpColor.set('#9E7C48'), 0.36);
        this.scene.fog.near = 33;
        this.scene.fog.far = 72;
      } else if (stage === 3) {
        // Stage 3 (泣金): uncanny cold-gold mist
        this.scene.fog.color.lerp(this.tmpColor.set('#876B38'), 0.52);
        this.scene.fog.near = 30;
        this.scene.fog.far = 65;
      } else if (stage === 4) {
        // Stage 4 (开眼): crimson-ochre ominous haze closing in
        this.scene.background.set('#351e1b');
        this.scene.fog.color.set('#86412c');
        this.scene.fog.near = 26;
        this.scene.fog.far = 56;
      } else if (stage === 5) {
        // Stage 5 (无相苏醒): eerie ancient-jade spirit fog
        this.scene.background.set('#142630');
        this.scene.fog.color.set('#366163');
        this.scene.fog.near = 24;
        this.scene.fog.far = 54;
      } else {
        this.scene.fog.near = 38;
        this.scene.fog.far = 82;
      }
    }

    this.stage = stage;
    if (!this.floorMesh) return;

    // 1. Progressive Ground Golden Cracks (Stage 2 faint -> Stage 5 full incandescent)
    this.floorMesh.visible = stage >= 2;
    if (this.floorMesh.visible) {
      const crackOpacity = [0, 0, 0.38, 0.62, 0.80, 0.96][stage] || 0.96;
      const pulse = stage >= 4 ? 0.08 * Math.sin(t * 2.4) : 0;
      this.floorMat.opacity = Math.min(1, crackOpacity + pulse);
    }

    // 2. Temple-Gate Radiant Halo & Awakened Eye (Stage 1 subtle halo -> Stage 4 crimson eye -> Stage 5 jade-gold eye)
    this.haloGroup.visible = stage >= 1;
    if (this.haloGroup.visible) {
      const haloScale = 0.78 + stage * 0.11 + 0.03 * Math.sin(t * 1.8);
      this.haloGroup.scale.setScalar(haloScale);
      this.haloOuter.rotation.z = t * (0.14 + stage * 0.05);
      this.haloInner.rotation.z = -t * (0.22 + stage * 0.06);

      const outerColors = ['#F5C45A', '#F5C45A', '#F7BC46', '#FFD258', '#E85334', '#58E5CC'];
      this.haloOuter.material.color.set(outerColors[stage] || '#F5C45A');
      this.haloOuter.material.opacity = [0, 0.34, 0.52, 0.72, 0.86, 0.96][stage] || 0.9;

      this.haloInner.visible = stage >= 2;
      this.haloInner.material.color.set(stage === 4 ? '#FF944D' : stage === 5 ? '#9EFFEC' : '#FFE08A');
      this.haloInner.material.opacity = [0, 0, 0.38, 0.62, 0.78, 0.90][stage] || 0.85;

      this.eyeMesh.visible = stage >= 4;
      if (this.eyeMesh.visible) {
        const openBlink = 0.86 + 0.14 * Math.sin(t * 2.1);
        this.eyeMesh.scale.set(stage === 5 ? 1.24 : 1.0, (stage === 5 ? 1.24 : 1.0) * openBlink, 1);
        this.eyeMesh.material.opacity = stage === 5 ? 0.96 : 0.86;
        this.eyeMesh.material.color.set(stage === 5 ? '#A6FFF0' : '#FFE4B8');
      }
    }

    // 3. Rising 3D Golden Dust & Weeping Gold Foils (Stage 1: 24 specks -> Stage 2: 48 -> Stage 3+: 96 swirling gold foils!)
    this.foils.visible = stage >= 1;
    if (this.foils.visible) {
      const activeCount = [0, 24, 48, 96, 96, 96][stage] || 96;
      const sizeBoost = [0, 0.58, 0.78, 1.25, 1.32, 1.42][stage] || 1.3;
      const speedMult = [0, 0.75, 0.95, 1.35, 1.5, 1.75][stage] || 1.4;
      this.foils.material.color.set(stage === 4 ? '#FFAE52' : stage === 5 ? '#90F5D8' : '#F7C95C');
      this.foils.material.opacity = stage >= 3 ? 0.90 : stage === 2 ? 0.68 : 0.52;

      for (let i = 0; i < this.foilData.length; i++) {
        if (i >= activeCount) {
          this.dummy.scale.setScalar(0);
          this.dummy.updateMatrix();
          this.foils.setMatrixAt(i, this.dummy.matrix);
          continue;
        }
        const f = this.foilData[i];
        const y = (f.yOffset + t * f.speed * speedMult) % 8.8;
        const swayX = Math.sin(t * 1.4 + f.phase) * 0.45;
        const swayZ = Math.cos(t * 1.1 + f.phase) * 0.35;
        this.dummy.position.set(f.x + swayX, 0.25 + y, f.z + swayZ);
        this.dummy.rotation.set(t * 1.8 + f.phase, t * 2.4 + f.phase, t * 1.2);
        const fadeEdge = y < 0.8 ? y / 0.8 : y > 7.8 ? (8.8 - y) : 1;
        const s = f.scale * sizeBoost * Math.max(0.01, fadeEdge);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.foils.setMatrixAt(i, this.dummy.matrix);
      }
      this.foils.instanceMatrix.needsUpdate = true;
    }

    // 4. Levitating Courtyard Stones (Stage 5 full awakening)
    this.stones.visible = stage === 5;
    if (stage === 5) {
      for (let i = 0; i < this.stones.count; i++) {
        const phase = t * 0.64 + i * 2.3;
        const size = 0.12 + (i * 13 % 7) * 0.054;
        const x = i < 16 ? (i % 2 ? -1 : 1) * (4.55 + (i >> 1) * 1.34)
          : (i % 2 ? -1 : 1) * (this.width / 2 + 0.57);
        const z = i < 16 ? -this.depth / 2 - 0.45 : ((i >> 1) - 13) * 1.8;
        this.dummy.position.set(x, 2.2 + 0.6 * Math.sin(phase) + size * 2.3, z);
        this.dummy.rotation.set(phase * 0.3, i, phase * 0.24);
        this.dummy.scale.set(size * 1.5, size, size * 1.2);
        this.dummy.updateMatrix();
        this.stones.setMatrixAt(i, this.dummy.matrix);
      }
      this.stones.instanceMatrix.needsUpdate = true;
    }
  }
}
