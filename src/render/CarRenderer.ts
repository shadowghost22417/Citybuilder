import * as THREE from 'three';
import { RoadType, SIZE } from '../world/constants';
import type { Building, World } from '../world/World';
import { congestion } from '../sim/Traffic';
import { GeometryBuilder } from './GeometryBuilder';

const MAX_CARS = 900;
const COLORS = [0xd8d8d8, 0x202326, 0x9b1c1c, 0x1f4e8c, 0xe0c341, 0x6f7a80, 0xf2f2f2, 0x2f6b3a, 0x8a5a2b, 0x3a3a6a];

interface Car {
  path: number[];
  seg: number;
  t: number;
  lane: number;
  speed: number;
}

export class CarRenderer {
  readonly mesh: THREE.InstancedMesh;
  private cars: Car[] = [];
  private homes: Building[] = [];
  private homesDirty = true;
  private tmp = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);

  constructor(private world: World) {
    const b = new GeometryBuilder();
    b.box(0, 0.02, 0, 0.24, 0.06, 0.12, 0xffffff);
    b.box(-0.02, 0.08, 0, 0.13, 0.05, 0.105, 0xcfd6dc);
    b.box(0.122, 0.035, 0.035, 0.004, 0.02, 0.025, 0xfff2c0);
    b.box(0.122, 0.035, -0.035, 0.004, 0.02, 0.025, 0xfff2c0);
    this.mesh = new THREE.InstancedMesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), MAX_CARS);
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < MAX_CARS; i++) this.mesh.setColorAt(i, c.setHex(COLORS[i % COLORS.length]));
    world.events.on('monthPassed', () => (this.homesDirty = true));
    world.events.on('roadsChanged', () => {
      this.cars = [];
      this.homesDirty = true;
    });
    world.events.on('worldReset', () => {
      this.cars = [];
      this.homesDirty = true;
    });
  }

  private refreshHomes(): void {
    this.homes = [];
    for (const b of this.world.buildings.values()) if (b.kind === 'res' && b.commute && b.commute.length > 1) this.homes.push(b);
    this.homesDirty = false;
  }

  private targetCount(): number {
    let trips = 0;
    for (const h of this.homes) trips += h.occupants;
    return Math.min(MAX_CARS, Math.round(trips * 0.09));
  }

  private spawn(): void {
    if (this.homes.length === 0) return;
    for (let tries = 0; tries < 4; tries++) {
      const h = this.homes[Math.floor(Math.random() * this.homes.length)];
      if (!h.commute || Math.random() > h.occupants / Math.max(1, h.capacity)) continue;
      const path = Math.random() < 0.5 ? h.commute : [...h.commute].reverse();
      this.cars.push({ path, seg: 0, t: Math.random() * 0.5, lane: Math.random() < 0.5 ? 0 : 1, speed: 0.85 + Math.random() * 0.3 });
      return;
    }
  }

  update(dt: number, simSpeed: number): void {
    if (this.homesDirty) this.refreshHomes();
    const target = this.targetCount();
    if (simSpeed > 0) {
      let spawns = 0;
      while (this.cars.length < target && spawns++ < 6) this.spawn();
    }
    const w = this.world;
    let n = 0;
    const move = dt * Math.max(simSpeed, 0) * 1.5;
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const car = this.cars[k];
      const a = car.path[car.seg];
      const b = car.path[car.seg + 1];
      if (b === undefined || w.road[a] === RoadType.None || w.road[b] === RoadType.None) {
        this.cars[k] = this.cars[this.cars.length - 1];
        this.cars.pop();
        continue;
      }
      const c = congestion(w, b);
      const roadSpeed = w.road[b] === RoadType.Avenue ? 1.35 : 1;
      car.t += (move * car.speed * roadSpeed) / (1 + Math.max(0, c - 0.5) * 2.5);
      while (car.t >= 1 && car.seg < car.path.length - 2) {
        car.t -= 1;
        car.seg++;
      }
      if (car.t >= 1) {
        this.cars[k] = this.cars[this.cars.length - 1];
        this.cars.pop();
        continue;
      }
      if (n >= MAX_CARS) continue;
      const i0 = car.path[car.seg];
      const i1 = car.path[car.seg + 1];
      const x0 = (i0 % SIZE) + 0.5;
      const z0 = ((i0 / SIZE) | 0) + 0.5;
      const dx = (i1 % SIZE) + 0.5 - x0;
      const dz = ((i1 / SIZE) | 0) + 0.5 - z0;
      const avenue = w.road[i1] === RoadType.Avenue;
      const off = avenue ? (car.lane ? 0.34 : 0.17) : 0.17;
      this.p.set(x0 + dx * car.t - dz * off, 0.045, z0 + dz * car.t + dx * off);
      this.q.setFromAxisAngle(this.up, Math.atan2(-dz, dx));
      this.tmp.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.tmp);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get count(): number {
    return this.cars.length;
  }
}
