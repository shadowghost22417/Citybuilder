import * as THREE from 'three';
import { roadMask } from '../roads/Roads';
import { RoadType, SIZE, idx } from '../world/constants';
import type { World } from '../world/World';
import { congestion } from '../sim/Traffic';

const MAX = SIZE * SIZE;
const SW = 0.13; // sidewalk width

function trafficColor(c: number, out: THREE.Color): THREE.Color {
  if (c < 0.5) return out.setRGB(0.2, 0.75, 0.3);
  if (c < 0.85) return out.setRGB(0.95, 0.8, 0.2);
  if (c < 1.1) return out.setRGB(0.95, 0.45, 0.15);
  return out.setRGB(0.9, 0.15, 0.12);
}

export class RoadRenderer {
  readonly group = new THREE.Group();
  private asphalt: THREE.InstancedMesh;
  private sidewalk: THREE.InstancedMesh;
  private marking: THREE.InstancedMesh;
  private median: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private lampGlow: THREE.InstancedMesh;
  private rail: THREE.InstancedMesh;
  private arrows: THREE.InstancedMesh;
  private roadCells: number[] = [];
  showTraffic = false;
  private asphaltLit = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  private asphaltFlat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  constructor(private world: World) {
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, max: number, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.receiveShadow = true;
      m.castShadow = shadow;
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.asphalt = mk(new THREE.BoxGeometry(1, 0.04, 1).translate(0, 0.02, 0), this.asphaltLit, MAX);
    this.sidewalk = mk(new THREE.BoxGeometry(1, 0.07, 1).translate(0, 0.035, 0), new THREE.MeshStandardMaterial({ color: 0xb4b0a8, roughness: 0.9 }), MAX * 4);
    this.marking = mk(new THREE.BoxGeometry(1, 0.005, 1).translate(0, 0.0425, 0), new THREE.MeshStandardMaterial({ color: 0xf2f0e6, roughness: 0.6 }), MAX * 6);
    this.median = mk(new THREE.BoxGeometry(1, 0.06, 1).translate(0, 0.03, 0), new THREE.MeshStandardMaterial({ color: 0x5e8f44, roughness: 1 }), MAX);
    this.lamps = mk(new THREE.CylinderGeometry(0.008, 0.012, 0.32, 4).translate(0, 0.16, 0), new THREE.MeshStandardMaterial({ color: 0x4a4e52 }), MAX, true);
    this.lampGlow = mk(new THREE.SphereGeometry(0.025, 6, 4).translate(0, 0.33, 0), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd28a, emissiveIntensity: 0 }), MAX);
    this.rail = mk(new THREE.BoxGeometry(1, 0.09, 1).translate(0, 0.075, 0), new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.7 }), MAX * 4, true);
    // Flat arrow pointing to -z (north), drawn on one-way streets.
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.2);
    shape.lineTo(0.11, -0.06);
    shape.lineTo(0.035, -0.06);
    shape.lineTo(0.035, 0.2);
    shape.lineTo(-0.035, 0.2);
    shape.lineTo(-0.035, -0.06);
    shape.lineTo(-0.11, -0.06);
    shape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, 0.046, 0);
    this.arrows = mk(arrowGeo, new THREE.MeshStandardMaterial({ color: 0xf2f0e6, roughness: 0.6, side: THREE.DoubleSide }), MAX);
    world.events.on('roadsChanged', () => this.rebuild());
    world.events.on('worldReset', () => this.rebuild());
    world.events.on('monthPassed', () => this.showTraffic && this.recolor());
    this.rebuild();
  }

  setNight(n: number): void {
    (this.lampGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = n * 6;
  }

  setTrafficView(on: boolean): void {
    this.showTraffic = on;
    this.asphalt.material = on ? this.asphaltFlat : this.asphaltLit;
    this.recolor();
  }

  recolor(): void {
    const c = new THREE.Color();
    for (let k = 0; k < this.roadCells.length; k++) {
      const i = this.roadCells[k];
      const type = this.world.road[i];
      if (this.showTraffic) trafficColor(congestion(this.world, i), c);
      else if (type === RoadType.Avenue) c.setHex(0x3c3f43);
      else if (type === RoadType.Highway) c.setHex(0x34373b);
      else c.setHex(0x46494d);
      this.asphalt.setColorAt(k, c);
    }
    if (this.asphalt.instanceColor) this.asphalt.instanceColor.needsUpdate = true;
  }

  rebuild(): void {
    const w = this.world;
    const m = new THREE.Matrix4();
    let na = 0, ns = 0, nm = 0, nmed = 0, nl = 0, nr = 0, nar = 0;
    const rot = new THREE.Matrix4();
    this.roadCells = [];
    const put = (mesh: THREE.InstancedMesh, n: number, x: number, z: number, sx: number, sz: number) => {
      m.makeScale(sx, 1, sz).setPosition(x, 0, z);
      mesh.setMatrixAt(n, m);
    };
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const i = idx(x, z);
        const type = w.road[i] as RoadType;
        if (type === RoadType.None) continue;
        this.roadCells.push(i);
        const cx = x + 0.5;
        const cz = z + 0.5;
        put(this.asphalt, na++, cx, cz, 1, 1);
        const mask = roadMask(w, x, z);
        const N = mask & 1, E = mask & 2, S = mask & 4, Wd = mask & 8;
        const count = (N ? 1 : 0) + (E ? 1 : 0) + (S ? 1 : 0) + (Wd ? 1 : 0);
        const straightNS = (N || S) && !E && !Wd;
        const straightEW = (E || Wd) && !N && !S;
        if (type === RoadType.Highway) {
          // Guard rails instead of sidewalks, concrete barrier in the middle, four lanes.
          if (!N) put(this.rail, nr++, cx, z + 0.03, 1, 0.04);
          if (!S) put(this.rail, nr++, cx, z + 0.97, 1, 0.04);
          if (!Wd) put(this.rail, nr++, x + 0.03, cz, 0.04, 1);
          if (!E) put(this.rail, nr++, x + 0.97, cz, 0.04, 1);
          if (straightNS || straightEW) {
            if (straightNS) put(this.rail, nr++, cx, cz, 0.05, 1);
            else put(this.rail, nr++, cx, cz, 1, 0.05);
            for (const off of [-0.25, 0.25]) {
              if (straightNS) put(this.marking, nm++, cx + off, cz, 0.02, 0.35);
              else put(this.marking, nm++, cx, cz + off, 0.35, 0.02);
            }
          }
          continue;
        }
        // Sidewalks on unconnected edges.
        if (!N) put(this.sidewalk, ns++, cx, z + SW / 2, 1, SW);
        if (!S) put(this.sidewalk, ns++, cx, z + 1 - SW / 2, 1, SW);
        if (!Wd) put(this.sidewalk, ns++, x + SW / 2, cz, SW, 1);
        if (!E) put(this.sidewalk, ns++, x + 1 - SW / 2, cz, SW, 1);
        // Corner pieces where two connected sides meet.
        if (N && E) put(this.sidewalk, ns++, x + 1 - SW / 2, z + SW / 2, SW, SW);
        if (N && Wd) put(this.sidewalk, ns++, x + SW / 2, z + SW / 2, SW, SW);
        if (S && E) put(this.sidewalk, ns++, x + 1 - SW / 2, z + 1 - SW / 2, SW, SW);
        if (S && Wd) put(this.sidewalk, ns++, x + SW / 2, z + 1 - SW / 2, SW, SW);
        const one = w.oneway[i];
        if (one) {
          // Arrow in driving direction instead of a centre line.
          rot.makeRotationY(-(one - 1) * (Math.PI / 2)).setPosition(cx, 0, cz);
          this.arrows.setMatrixAt(nar++, rot);
        } else if (type === RoadType.Avenue && (straightNS || straightEW)) {
          if (straightNS) put(this.median, nmed++, cx, cz, 0.12, 1);
          else put(this.median, nmed++, cx, cz, 1, 0.12);
          // Lane dashes.
          for (const off of [-0.22, 0.22]) {
            if (straightNS) put(this.marking, nm++, cx + off, cz, 0.025, 0.3);
            else put(this.marking, nm++, cx, cz + off, 0.3, 0.025);
          }
        } else if (straightNS) {
          put(this.marking, nm++, cx, cz, 0.03, 0.35);
        } else if (straightEW) {
          put(this.marking, nm++, cx, cz, 0.35, 0.03);
        } else if (count >= 3) {
          // Zebra crossings on connected sides.
          const zebra = (dx: number, dz: number, alongX: boolean) => {
            for (let k = -2; k <= 2; k++) {
              if (alongX) put(this.marking, nm++, cx + k * 0.14, cz + dz * 0.36, 0.07, 0.16);
              else put(this.marking, nm++, cx + dx * 0.36, cz + k * 0.14, 0.16, 0.07);
            }
          };
          if (N) zebra(0, -1, true);
          if (S) zebra(0, 1, true);
          if (E) zebra(1, 0, false);
          if (Wd) zebra(-1, 0, false);
        }
        // Street lamps along straight roads.
        if ((straightNS || straightEW) && (x + z) % 3 === 0) {
          const lx = straightNS ? x + SW / 2 : cx;
          const lz = straightNS ? cz : z + SW / 2;
          put(this.lamps, nl, lx, lz, 1, 1);
          put(this.lampGlow, nl++, lx, lz, 1, 1);
        }
      }
    }
    for (const [mesh, n] of [[this.asphalt, na], [this.sidewalk, ns], [this.marking, nm], [this.median, nmed], [this.lamps, nl], [this.lampGlow, nl], [this.rail, nr], [this.arrows, nar]] as const) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.recolor();
  }
}
