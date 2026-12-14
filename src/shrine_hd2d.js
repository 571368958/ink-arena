import * as THREE from 'three';
import { fractureMap } from './shrine.js';

// The floor stays unbroken for collision, pathing and cursor projection.
export class ShrineVista {
  constructor(scene, width, depth, stone) {
    this.scene = scene;
    this.width = width;
    this.depth = depth;
    this.stone = stone;
    this.stage = 0;
    this.broken = new THREE.Group();
    scene.add(this.broken);
    this.sky = new THREE.Color();
    this.mist = new THREE.Color();
  }

  buildRifts() {
    const tex = new THREE.CanvasTexture(fractureMap());
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(this.width, this.depth),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = .021;
    this.broken.add(floor);
    this.stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.52, 0), this.stone, 38);
    this.stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stones.frustumCulled = false;
    this.dummy = new THREE.Object3D();
    this.broken.add(this.stones);
  }

  update(stage, mood, t) {
    // setMood supplies the baseline; manual switches and restarts must restore it.
    if (this.mood !== mood) {
      this.sky.copy(this.scene.background);
      this.mist.copy(this.scene.fog.color);
      this.mood = mood;
      this.relight = true;
    }
    if (stage !== this.stage || this.relight) {
      this.relight = false;
      this.scene.background.copy(this.sky);
      this.scene.fog.color.copy(this.mist);
      if (stage) this.scene.background.set(mood === 'noon' ? '#544f45' : '#18262f');
      if (stage >= 4) {
        this.scene.background.set(stage === 5 ? '#142630' : '#351e1b');
        this.scene.fog.color.set(stage === 5 ? '#366163' : '#86412c');
      }
      this.scene.fog.near = stage >= 4 ? 26 : 38;
      this.scene.fog.far = stage >= 4 ? 56 : 82;
    }
    this.broken.visible = stage === 5;
    this.stage = stage;
    if (stage !== 5) return;
    if (!this.stones) this.buildRifts();
    for (let i = 0; i < this.stones.count; i++) {
      const phase = t * .64 + i * 2.3;
      const size = .12 + (i * 13 % 7) * .054;
      const x = i < 16 ? (i % 2 ? -1 : 1) * (4.55 + (i >> 1) * 1.34)
        : (i % 2 ? -1 : 1) * (this.width / 2 + .57);
      const z = i < 16 ? -this.depth / 2 - .45 : ((i >> 1) - 13) * 1.8;
      this.dummy.position.set(x, 2.2 + .6 * Math.sin(phase) + size * 2.3, z);
      this.dummy.rotation.set(phase * .3, i, phase * .24);
      this.dummy.scale.set(size * 1.5, size, size * 1.2);
      this.dummy.updateMatrix();
      this.stones.setMatrixAt(i, this.dummy.matrix);
    }
    this.stones.instanceMatrix.needsUpdate = true;
  }
}
