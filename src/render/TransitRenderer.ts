import * as THREE from 'three';
import { DIRS } from '../roads/Roads';
import { RoadType, SIZE, idx, inBounds } from '../world/constants';
import type { World } from '../world/World';
import { TRANSIT_INFO, type TransitLine } from '../sim/Transit';
import { GeometryBuilder } from './GeometryBuilder';

const MAX_STOPS = 600;
const MAX_TRACK = SIZE * SIZE;
const MAX_VEHICLES = 300;
const MAX_ROUTE = 12000;

/** Stops, tram tracks, moving buses/trams and the coloured line map (transit view). */
export class TransitRenderer {
  readonly group = new THREE.Group();
  private shelters: THREE.InstancedMesh;
  private entrances: THREE.InstancedMesh;
  private rails: THREE.InstancedMesh;
  private buses: THREE.InstancedMesh;
  private trams: THREE.InstancedMesh;
  private route: THREE.InstancedMesh;
  private tmp = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  /** Distance travelled by the vehicles of each line (in cells). */
  private phase = new Map<number, number>();
  private showMap = false;

  constructor(private world: World) {
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, max: number, shadow = true) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    const vc = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });

    const sh = new GeometryBuilder();
    sh.box(0, 0.06, -0.05, 0.26, 0.012, 0.09, 0x3d4a57); // roof
    sh.box(-0.12, 0, -0.05, 0.012, 0.06, 0.08, 0x9fb3c4); // sides
    sh.box(0.12, 0, -0.05, 0.012, 0.06, 0.08, 0x9fb3c4);
    sh.box(0, 0, -0.09, 0.24, 0.06, 0.008, 0xb7d3e8); // glass back
    sh.box(0.17, 0, -0.06, 0.03, 0.12, 0.03, 0xffffff); // sign pole
    this.shelters = mk(sh.build(), vc(), MAX_STOPS);

    const en = new GeometryBuilder();
    en.box(0, 0, 0, 0.3, 0.07, 0.16, 0x4b5563);
    en.box(0, 0.07, 0, 0.32, 0.02, 0.18, 0x2563eb);
    en.box(0.13, 0.09, 0, 0.05, 0.08, 0.05, 0xdc2626);
    this.entrances = mk(en.build(), vc(), MAX_STOPS);

    this.rails = mk(new THREE.BoxGeometry(1, 0.012, 1).translate(0, 0.048, 0), new THREE.MeshStandardMaterial({ color: 0x8c8f93, metalness: 0.8, roughness: 0.3 }), MAX_TRACK * 4, false);

    const bus = new GeometryBuilder();
    bus.box(0, 0.015, 0, 0.36, 0.1, 0.13, 0xffffff);
    bus.box(0, 0.075, 0, 0.365, 0.03, 0.135, 0x22303c); // window band
    this.buses = mk(bus.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }), MAX_VEHICLES);

    const tram = new GeometryBuilder();
    tram.box(0, 0.02, 0, 0.62, 0.11, 0.13, 0xffffff);
    tram.box(0, 0.08, 0, 0.625, 0.035, 0.135, 0x22303c);
    tram.box(0, 0.13, 0, 0.08, 0.04, 0.02, 0x333333); // pantograph
    this.trams = mk(tram.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }), MAX_VEHICLES);

    this.route = mk(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }), MAX_ROUTE, false);
    this.route.renderOrder = 5;
    this.route.visible = false;

    const rebuild = () => this.rebuild();
    world.events.on('transitChanged', rebuild);
    world.events.on('roadsChanged', rebuild);
    world.events.on('worldReset', rebuild);
    this.rebuild();
  }

  /** Coloured line map on top of everything (transit view / line tool). */
  setMapVisible(on: boolean): void {
    this.showMap = on;
    this.route.visible = on;
  }

  rebuild(): void {
    const w = this.world;
    const m = this.tmp;
    // Stops: bus/tram shelters beside the road, metro entrances.
    let ns = 0;
    let ne = 0;
    const seen = new Set<string>();
    for (const l of w.lines) {
      for (const s of l.stops) {
        const key = `${l.mode === 'metro' ? 'm' : 's'}${s}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const x = s % SIZE;
        const z = (s / SIZE) | 0;
        // Put the shelter on a side without a connecting road.
        let side = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0];
          const nz = z + DIRS[d][1];
          if (!inBounds(nx, nz) || w.road[idx(nx, nz)] === RoadType.None) {
            side = d;
            break;
          }
        }
        const ang = -side * (Math.PI / 2);
        this.q.setFromAxisAngle(this.up, ang);
        const off = 0.4;
        this.p.set(x + 0.5 + DIRS[side][0] * off, 0.06, z + 0.5 + DIRS[side][1] * off);
        m.compose(this.p, this.q, this.s);
        if (l.mode === 'metro') {
          if (ne < MAX_STOPS) this.entrances.setMatrixAt(ne++, m);
        } else if (ns < MAX_STOPS) this.shelters.setMatrixAt(ns++, m);
      }
    }
    this.shelters.count = ns;
    this.entrances.count = ne;

    // Tram rails: two rails per connected half-cell.
    let nr = 0;
    const put = (x: number, z: number, sx: number, sz: number) => {
      if (nr >= MAX_TRACK * 4) return;
      m.makeScale(sx, 1, sz).setPosition(x, 0, z);
      this.rails.setMatrixAt(nr++, m);
    };
    for (let i = 0; i < w.tramTrack.length; i++) {
      if (!w.tramTrack[i] || w.road[i] === RoadType.None) continue;
      const x = i % SIZE;
      const z = (i / SIZE) | 0;
      const cx = x + 0.5;
      const cz = z + 0.5;
      let any = false;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0];
        const nz = z + DIRS[d][1];
        if (!inBounds(nx, nz) || !w.tramTrack[idx(nx, nz)]) continue;
        any = true;
        const hx = cx + DIRS[d][0] * 0.25;
        const hz = cz + DIRS[d][1] * 0.25;
        for (const g of [-0.05, 0.05]) {
          if (DIRS[d][0] !== 0) put(hx, hz + g, 0.5, 0.015);
          else put(hx + g, hz, 0.015, 0.5);
        }
      }
      if (!any) for (const g of [-0.05, 0.05]) put(cx + g, cz, 0.015, 1);
    }
    this.rails.count = nr;

    // Line map.
    let nm = 0;
    const c = new THREE.Color();
    for (const l of w.lines) {
      c.setHex(l.color);
      const y = l.mode === 'metro' ? 0.5 : l.mode === 'tram' ? 0.42 : 0.36;
      const width = l.mode === 'metro' ? 0.3 : 0.2;
      for (let k = 0; k < l.path.length && nm < MAX_ROUTE; k++) {
        const a = l.path[k];
        const b = l.path[(k + 1) % l.path.length];
        const ax = (a % SIZE) + 0.5, az = ((a / SIZE) | 0) + 0.5;
        const bx = (b % SIZE) + 0.5, bz = ((b / SIZE) | 0) + 0.5;
        const len = Math.hypot(bx - ax, bz - az);
        if (len === 0) continue;
        const horizontal = Math.abs(bx - ax) > Math.abs(bz - az);
        m.makeScale(horizontal ? len + width : width, 1, horizontal ? width : len + width).setPosition((ax + bx) / 2, y, (az + bz) / 2);
        this.route.setMatrixAt(nm, m);
        this.route.setColorAt(nm++, c);
      }
      // Stops as white dots.
      for (const s of l.stops) {
        if (nm >= MAX_ROUTE) break;
        m.makeScale(width * 2.2, 1.4, width * 2.2).setPosition((s % SIZE) + 0.5, y + 0.02, ((s / SIZE) | 0) + 0.5);
        this.route.setMatrixAt(nm, m);
        this.route.setColorAt(nm++, c.setHex(0xffffff));
      }
    }
    this.route.count = nm;
    for (const mesh of [this.shelters, this.entrances, this.rails, this.route]) mesh.instanceMatrix.needsUpdate = true;
    if (this.route.instanceColor) this.route.instanceColor.needsUpdate = true;
  }

  /** Moves buses and trams around their loops, evenly spaced. */
  update(dt: number, simSpeed: number): void {
    const w = this.world;
    let nb = 0;
    let nt = 0;
    const c = new THREE.Color();
    for (const l of w.lines) {
      if (l.mode === 'metro' || l.path.length < 2) continue;
      const info = TRANSIT_INFO[l.mode];
      const len = l.path.length;
      const ph = ((this.phase.get(l.id) ?? 0) + dt * Math.max(0, simSpeed) * 1.2 * info.speed) % len;
      this.phase.set(l.id, ph);
      c.setHex(l.color);
      const shown = Math.min(l.vehicles, 12);
      for (let v = 0; v < shown; v++) {
        const pos = (ph + (v * len) / shown) % len;
        const k = Math.floor(pos);
        const t = pos - k;
        const a = l.path[k];
        const b = l.path[(k + 1) % len];
        this.place(l, a, b, t);
        if (l.mode === 'bus' && nb < MAX_VEHICLES) {
          this.buses.setMatrixAt(nb, this.tmp);
          this.buses.setColorAt(nb++, c);
        } else if (l.mode === 'tram' && nt < MAX_VEHICLES) {
          this.trams.setMatrixAt(nt, this.tmp);
          this.trams.setColorAt(nt++, c);
        }
      }
    }
    this.buses.count = nb;
    this.trams.count = nt;
    for (const mesh of [this.buses, this.trams]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private place(l: TransitLine, a: number, b: number, t: number): void {
    const x0 = (a % SIZE) + 0.5;
    const z0 = ((a / SIZE) | 0) + 0.5;
    const dx = (b % SIZE) + 0.5 - x0;
    const dz = ((b / SIZE) | 0) + 0.5 - z0;
    // Buses keep right; trams run in the middle on their rails.
    const off = l.mode === 'bus' ? (this.world.oneway[b] ? 0 : 0.17) : 0;
    this.p.set(x0 + dx * t - dz * off, 0.045, z0 + dz * t + dx * off);
    this.q.setFromAxisAngle(this.up, Math.atan2(-dz, dx));
    this.tmp.compose(this.p, this.q, this.s);
  }

  get mapVisible(): boolean {
    return this.showMap;
  }
}
