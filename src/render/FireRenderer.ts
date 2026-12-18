import * as THREE from 'three';
import type { World } from '../world/World';

const MAX_FIRES = 40;
const FLAMES = 4;
const SMOKE = 6;

interface Fire {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  seed: number;
}

/** Flames and smoke columns over burning buildings. */
export class FireRenderer {
  readonly group = new THREE.Group();
  private flames: THREE.InstancedMesh;
  private cores: THREE.InstancedMesh;
  private smoke: THREE.InstancedMesh;
  private fires: Fire[] = [];
  private scan = 0;
  private time = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private world: World, private heightOf: (id: number) => number) {
    const cone = new THREE.ConeGeometry(0.5, 1, 7).translate(0, 0.5, 0);
    this.flames = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.9, depthWrite: false }), MAX_FIRES * FLAMES);
    this.cores = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.95, depthWrite: false }), MAX_FIRES * FLAMES);
    this.smoke = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.5, 1),
      new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false }),
      MAX_FIRES * SMOKE,
    );
    for (const m of [this.flames, this.cores, this.smoke]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    this.flames.renderOrder = this.cores.renderOrder = 5;
  }

  private rescan(): void {
    this.fires = [];
    for (const b of this.world.buildings.values()) {
      if (!b.fire || this.fires.length >= MAX_FIRES) continue;
      this.fires.push({ x: b.x + b.w / 2, z: b.z + b.d / 2, w: b.w, d: b.d, h: Math.max(0.2, this.heightOf(b.id) * Math.min(1, b.built)), seed: (b.id * 2654435761) % 1000 });
    }
  }

  update(dt: number, speed: number): void {
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = 0.4;
      this.rescan();
    }
    this.time += dt * (speed > 0 ? 1 : 0.3);
    const t = this.time;
    let f = 0;
    let s = 0;
    for (const fire of this.fires) {
      const size = Math.min(fire.w, fire.d);
      for (let k = 0; k < FLAMES; k++) {
        const a = fire.seed + k * 1.7;
        const ox = Math.sin(a * 3.1) * fire.w * 0.28;
        const oz = Math.cos(a * 2.3) * fire.d * 0.28;
        const flick = 0.75 + 0.25 * Math.sin(t * 11 + a * 5) + 0.12 * Math.sin(t * 23 + a);
        const r = 0.22 * size * (0.8 + 0.3 * Math.sin(a));
        const y = fire.h * (0.55 + 0.1 * (k % 2));
        this.set(this.flames, f, fire.x + ox, y, fire.z + oz, r, (0.55 + fire.h * 0.25) * flick, r);
        this.set(this.cores, f, fire.x + ox, y, fire.z + oz, r * 0.55, (0.35 + fire.h * 0.15) * flick, r * 0.55);
        f++;
      }
      for (let k = 0; k < SMOKE; k++) {
        const phase = (t * 0.35 + k / SMOKE + fire.seed * 0.01) % 1;
        const r = (0.2 + phase * 0.6) * Math.max(1, size * 0.7);
        const drift = phase * 1.2;
        this.set(this.smoke, s, fire.x + drift * 0.6 + Math.sin(k + t) * 0.1, fire.h + 0.4 + phase * 3, fire.z + drift * 0.3, r, r, r);
        s++;
      }
    }
    this.flames.count = this.cores.count = f;
    this.smoke.count = s;
    for (const m of [this.flames, this.cores, this.smoke]) m.instanceMatrix.needsUpdate = true;
    this.group.visible = f > 0;
  }

  private set(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.p.set(x, y, z);
    this.s.set(sx, sy, sz);
    mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
  }
}
