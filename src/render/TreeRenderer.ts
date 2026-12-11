import * as THREE from 'three';
import { hash2 } from '../core/rng';
import { makeShape } from '../world/MapGen';
import { SIZE, idx } from '../world/constants';
import type { World } from '../world/World';

const MAX = 24000;

export class TreeRenderer {
  readonly group = new THREE.Group();
  private trunks: THREE.InstancedMesh;
  private crowns: THREE.InstancedMesh;
  private pines: THREE.InstancedMesh;
  private decor: { x: number; y: number; z: number; s: number; pine: boolean; seed: number }[] = [];

  constructor(private world: World) {
    const trunkGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.2, 5).translate(0, 0.1, 0);
    const crownGeo = new THREE.IcosahedronGeometry(0.17, 1).translate(0, 0.3, 0);
    const pineGeo = new THREE.ConeGeometry(0.15, 0.45, 7).translate(0, 0.38, 0);
    this.trunks = this.make(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5b4332, roughness: 1 }));
    this.crowns = this.make(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }));
    this.pines = this.make(pineGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }));
    // Decorative forest on the hills outside the buildable area.
    const shape = makeShape(world.seed);
    for (let z = -80; z < SIZE + 80; z += 1) {
      for (let x = -80; x < SIZE + 80; x += 1) {
        if (x >= -2 && z >= -2 && x < SIZE + 2 && z < SIZE + 2) continue;
        const h = hash2(x, z, 99);
        if (h > 0.22) continue;
        const px = x + hash2(x, z, 1);
        const pz = z + hash2(x, z, 2);
        const y = shape.height(px, pz);
        if (y < 0.05) continue;
        this.decor.push({ x: px, y, z: pz, s: 0.9 + hash2(x, z, 3) * 0.9, pine: y > 3 || hash2(x, z, 4) < 0.4, seed: x * 31 + z });
      }
    }
    world.events.on('treesChanged', () => this.rebuild());
    world.events.on('worldReset', () => this.rebuild());
    this.rebuild();
  }

  private make(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, MAX);
    m.castShadow = true;
    m.receiveShadow = true;
    m.count = 0;
    m.frustumCulled = false;
    this.group.add(m);
    return m;
  }

  rebuild(): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    let nt = 0;
    let nc = 0;
    let np = 0;
    const place = (x: number, y: number, z: number, scale: number, pine: boolean, seed: number) => {
      if (nt >= MAX) return;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(seed, 7) * 6.28);
      s.set(scale, scale * (0.85 + hash2(seed, 8) * 0.4), scale);
      p.set(x, y, z);
      m.compose(p, q, s);
      this.trunks.setMatrixAt(nt++, m);
      const g = hash2(seed, 9);
      if (pine) {
        c.setRGB(0.03 + g * 0.02, 0.09 + g * 0.04, 0.05);
        this.pines.setMatrixAt(np, m);
        this.pines.setColorAt(np++, c);
      } else {
        c.setRGB(0.06 + g * 0.08, 0.16 + g * 0.1, 0.03 + g * 0.02);
        this.crowns.setMatrixAt(nc, m);
        this.crowns.setColorAt(nc++, c);
      }
    };
    const w = this.world;
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const n = w.tree[idx(x, z)];
        for (let k = 0; k < n; k++) {
          const seed = (z * SIZE + x) * 4 + k;
          place(x + 0.15 + hash2(seed, 1) * 0.7, 0, z + 0.15 + hash2(seed, 2) * 0.7, 0.8 + hash2(seed, 3) * 0.6, hash2(seed, 4) < 0.3, seed);
        }
      }
    }
    for (const d of this.decor) place(d.x, d.y, d.z, d.s, d.pine, d.seed);
    for (const [mesh, n] of [[this.trunks, nt], [this.crowns, nc], [this.pines, np]] as const) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
