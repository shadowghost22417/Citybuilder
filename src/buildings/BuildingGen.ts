import * as THREE from 'three';
import { mulberry32 } from '../core/rng';
import { BLOCK_INFO, BlockId, BuildingKind } from '../world/constants';
import type { BuildingStyle } from '../world/World';
import { GeometryBuilder } from '../render/GeometryBuilder';
import type { FacadeStyle } from '../render/Textures';

export interface Proto {
  geometry: THREE.BufferGeometry;
  style: FacadeStyle;
}

const FLOOR = 0.26;
const C = (hex: number) => new THREE.Color(hex);
const pick = <T>(r: () => number, arr: T[]): T => arr[Math.floor(r() * arr.length)];

const HOUSE_WALLS = [0xf2e6d0, 0xe8d3b8, 0xd9e2e6, 0xf5f0e6, 0xe9c9a8, 0xcfd8c4, 0xf0dcc8];
const ROOFS = [0x8a3b2e, 0x5a4a42, 0x3f4650, 0x9c5434, 0x6b3a32];
const APT_WALLS = [0xd6c6b0, 0xc9b49a, 0xe0d8cc, 0xb8a48c, 0xd2d6da, 0xc4a68a];
const SHOP_WALLS = [0xe8dccb, 0xd5c2a8, 0xf0ebe3, 0xc9d3d9, 0xe4cfc0];
const ACCENTS = [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a085];
const OFFICE_TINTS = [0x9fb4c8, 0xb8c4cc, 0x8fa6b8, 0xc9cfd4, 0xa7b9a9, 0xb5a98f];
const IND_WALLS = [0xb9b2a5, 0x9fa6ad, 0xc4b59a, 0xa8b0a0, 0x9a8f86];

function lawn(b: GeometryBuilder, s: number, color = 0x6f9a4e): void {
  b.box(0, 0, 0, s - 0.06, 0.02, s - 0.06, color);
}

function rooftopUnits(b: GeometryBuilder, r: () => number, cx: number, y: number, cz: number, w: number, d: number): void {
  const n = 1 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const uw = 0.08 + r() * 0.12;
    const ud = 0.08 + r() * 0.12;
    b.box(cx + (r() - 0.5) * (w - uw), y, cz + (r() - 0.5) * (d - ud), uw, 0.05 + r() * 0.08, ud, 0x9a9da0);
  }
}

function house(r: () => number, level: number): Proto {
  const b = new GeometryBuilder();
  lawn(b, 1);
  const wall = C(pick(r, HOUSE_WALLS));
  const roof = C(pick(r, ROOFS));
  const floors = level === 1 ? 1 : 2;
  const w = 0.42 + r() * 0.12 + level * 0.05;
  const d = 0.36 + r() * 0.1 + level * 0.03;
  const h = floors * FLOOR + 0.04;
  const zOff = -0.08;
  b.box(0, 0.02, zOff, w, h, d, wall, { mw: 0.14, mh: FLOOR, base: 0.04 });
  const alongZ = r() < 0.35;
  b.gable(0, 0.02 + h, zOff, w + 0.06, 0.16 + r() * 0.06, d + 0.06, roof, alongZ);
  if (level >= 2 && r() < 0.7) {
    // Garage / annex.
    const gx = (w / 2 + 0.1) * (r() < 0.5 ? 1 : -1);
    b.box(gx, 0.02, zOff + 0.04, 0.18, FLOOR * 0.9, 0.26, wall.clone().multiplyScalar(0.92));
  }
  if (level === 3) {
    // Pool in the back garden.
    b.box(0.2, 0.02, -0.38, 0.26, 0.012, 0.14, 0x3fa7d6);
  }
  // Driveway + hedge.
  b.box(0, 0.02, 0.36, 0.1, 0.006, 0.26, 0x9e9a92);
  b.box(-0.32, 0.02, 0.43, 0.3, 0.06, 0.05, 0x3f6e2f);
  return { geometry: b.build(), style: 'house' };
}

function apartment(r: () => number, level: number, size: number): Proto {
  const b = new GeometryBuilder();
  lawn(b, size, 0x7b8c66);
  const wall = C(pick(r, APT_WALLS));
  const floors = (size === 1 ? [4, 7, 11] : [6, 12, 20])[level - 1] + Math.floor(r() * 3);
  const w = size * 0.78;
  const d = size * (0.62 + r() * 0.12);
  const fac = { mw: 0.16, mh: FLOOR, base: 0.08 };
  const plinth = wall.clone().multiplyScalar(0.7);
  b.box(0, 0.02, 0, w + 0.02, 0.08, d + 0.02, plinth);
  if (size === 2 && floors > 9) {
    // Base + setback tower.
    const lower = Math.floor(floors * 0.4);
    b.box(0, 0.1, 0, w, lower * FLOOR, d, wall, fac);
    const tw = w * (0.6 + r() * 0.15);
    const td = d * (0.6 + r() * 0.2);
    b.box(0, 0.1 + lower * FLOOR, 0, tw, (floors - lower) * FLOOR, td, wall, fac);
    rooftopUnits(b, r, 0, 0.1 + floors * FLOOR, 0, tw, td);
  } else {
    b.box(0, 0.1, 0, w, floors * FLOOR, d, wall, fac);
    b.box(0, 0.1 + floors * FLOOR, 0, w + 0.03, 0.04, d + 0.03, plinth);
    rooftopUnits(b, r, 0, 0.14 + floors * FLOOR, 0, w, d);
  }
  // Entrance canopy.
  b.box(0, 0.3, d / 2 + 0.04, 0.2, 0.03, 0.08, 0x555b60);
  return { geometry: b.build(), style: 'apartment' };
}

function shop(r: () => number, level: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 0.94, 0.02, 0.94, 0xa8a49c);
  const wall = C(pick(r, SHOP_WALLS));
  const accent = C(pick(r, ACCENTS));
  const floors = level + (r() < 0.4 ? 1 : 0);
  const w = 0.7 + r() * 0.12;
  const d = 0.55 + r() * 0.15;
  b.box(0, 0.02, -0.05, w, floors * FLOOR + 0.06, d, wall, { mw: 0.2, mh: FLOOR, base: 0.06 });
  // Awning + sign.
  b.box(0, 0.22, -0.05 + d / 2 + 0.05, w * 0.9, 0.025, 0.1, accent);
  b.box(0, 0.02 + floors * FLOOR + 0.06, -0.05 + d / 2 - 0.03, w * 0.5, 0.09, 0.03, accent);
  rooftopUnits(b, r, 0, 0.08 + floors * FLOOR, -0.1, w * 0.7, d * 0.6);
  return { geometry: b.build(), style: 'shop' };
}

function office(r: () => number, level: number, size: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, size - 0.06, 0.02, size - 0.06, 0xa9a59d);
  const tint = C(pick(r, OFFICE_TINTS));
  const floors = (size === 1 ? [6, 10, 16] : [10, 20, 34])[level - 1] + Math.floor(r() * 4);
  const fac = { mw: 0.18, mh: FLOOR * 1.05 };
  let w = size * 0.8;
  let d = size * 0.8;
  let y = 0.02;
  const tiers = size === 2 ? (level === 3 ? 3 : 2) : level === 3 ? 2 : 1;
  let left = floors;
  for (let t = 0; t < tiers; t++) {
    const f = t === tiers - 1 ? left : Math.ceil(floors * (t === 0 ? 0.5 : 0.3));
    left -= f;
    const h = f * FLOOR * 1.05;
    b.box(0, y, 0, w, h, d, tint, fac);
    y += h;
    b.box(0, y, 0, w + 0.02, 0.03, d + 0.02, tint.clone().multiplyScalar(0.75));
    y += 0.03;
    w *= 0.74;
    d *= 0.74;
  }
  if (level === 3 && r() < 0.6) {
    // Crown / spire.
    b.box(0, y, 0, w * 0.8, 0.18, d * 0.8, tint.clone().multiplyScalar(0.8));
    b.cylinder(0, y + 0.18, 0, 0.005, 0.03, 0.6 + r() * 0.6, 0xc8c8c8, 6);
  } else {
    rooftopUnits(b, r, 0, y, 0, w, d);
  }
  return { geometry: b.build(), style: 'office' };
}

function factory(r: () => number, level: number, size: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, size - 0.04, 0.02, size - 0.04, 0x8f8b84);
  const wall = C(pick(r, IND_WALLS));
  const roof = C(0x6d7378);
  const s = size;
  const w = s * (0.62 + level * 0.06);
  const d = s * 0.55;
  const h = 0.32 + level * 0.06 + (s - 1) * 0.12;
  const fac = { mw: 0.2, mh: 0.3 };
  b.box(-s * 0.08, 0.02, -s * 0.08, w, h, d, wall, fac);
  // Saw-tooth roof.
  const teeth = Math.max(2, Math.round(w / 0.22));
  for (let i = 0; i < teeth; i++) {
    const tx = -s * 0.08 - w / 2 + (i + 0.5) * (w / teeth);
    b.gable(tx, 0.02 + h, -s * 0.08, w / teeth, 0.09, d, roof, true);
  }
  // Chimney.
  const chx = s * 0.32;
  const chz = -s * 0.3;
  const chh = 0.6 + level * 0.25 + (s - 1) * 0.4;
  b.cylinder(chx, 0.02, chz, 0.035 * s, 0.05 * s, chh, 0x8c5a48, 10);
  b.cylinder(chx, 0.02 + chh - 0.08, chz, 0.04 * s, 0.04 * s, 0.05, 0xd8d8d8, 10);
  // Tanks / silos.
  if (level >= 2 || s === 2) {
    for (let i = 0; i < (s === 2 ? 3 : 1); i++) b.cylinder(s * 0.3 - i * 0.18, 0.02, s * 0.3, 0.07, 0.07, 0.35 + level * 0.05, 0xc9c6bf, 12);
  }
  // Crates / loading bay.
  b.box(-s * 0.2, 0.02, s * 0.33, 0.14, 0.08, 0.1, 0x8a6a42);
  return { geometry: b.build(), style: 'industrial' };
}

function powerPlant(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 2.94, 0.02, 2.94, 0x77736c);
  b.box(-0.55, 0.02, -0.35, 1.3, 0.9, 1.0, 0xa79f92, { mw: 0.25, mh: 0.3 });
  b.box(-0.55, 0.92, -0.35, 0.7, 0.35, 0.6, 0x8f877b, { mw: 0.25, mh: 0.3 });
  // Cooling towers (hyperboloid).
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const rad = 0.42 - 0.6 * t * (1 - t) * 0.8 + t * t * 0.02;
    prof.push(new THREE.Vector2(rad, t * 1.5));
  }
  for (const [x, z] of [[0.75, -0.6], [0.75, 0.65]] as const) {
    b.geometry(new THREE.LatheGeometry(prof, 20), 0xd9d6cf, new THREE.Matrix4().makeTranslation(x, 0.02, z));
  }
  // Striped chimney.
  for (let i = 0; i < 6; i++) b.cylinder(-1.05, 0.02 + i * 0.35, 0.85, 0.07, 0.08, 0.35, i % 2 ? 0xc0392b : 0xeeeeee, 10);
  // Coal heap.
  b.geometry(new THREE.ConeGeometry(0.35, 0.25, 8), 0x2b2b2b, new THREE.Matrix4().makeTranslation(-0.3, 0.145, 0.95));
  return { geometry: b.build(), style: 'industrial' };
}

function waterPump(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.94, 0.02, 1.94, 0x8f9a8a);
  b.box(-0.35, 0.02, -0.3, 0.8, 0.4, 0.6, 0xd7d2c6, { mw: 0.2, mh: 0.25 });
  b.gable(-0.35, 0.42, -0.3, 0.86, 0.14, 0.66, 0x4a5a6a);
  b.cylinder(0.45, 0.02, -0.35, 0.28, 0.28, 0.5, 0x5d8fb3, 18);
  b.cylinder(0.45, 0.52, -0.35, 0.02, 0.29, 0.08, 0x7da7c7, 18);
  b.cylinder(0.45, 0.02, 0.45, 0.22, 0.22, 0.35, 0x6b9fc0, 18);
  b.box(-0.3, 0.02, 0.5, 0.9, 0.04, 0.5, 0x3fa7d6);
  return { geometry: b.build(), style: 'industrial' };
}

function park(r: () => number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 0.98, 0.03, 0.98, 0x5f9e3f);
  b.box(0, 0.03, 0, 0.98, 0.006, 0.1, 0xd1c19a);
  b.box(0, 0.03, 0, 0.1, 0.006, 0.98, 0xd1c19a);
  b.cylinder(0, 0.03, 0, 0.12, 0.12, 0.012, 0x4aa3d8, 14);
  for (const [x, z] of [[-0.28, -0.28], [0.3, -0.25], [-0.25, 0.3], [0.28, 0.3]] as const) {
    const s = 0.8 + r() * 0.4;
    b.cylinder(x, 0.03, z, 0.015, 0.02, 0.12 * s, 0x5a4030, 6);
    b.geometry(new THREE.IcosahedronGeometry(0.11 * s, 0), r() < 0.5 ? 0x3f7f35 : 0x4d8c3a, new THREE.Matrix4().makeTranslation(x, 0.03 + 0.2 * s, z));
  }
  b.box(0.12, 0.03, 0.2, 0.12, 0.04, 0.03, 0x7a5a3a);
  return { geometry: b.build(), style: 'house' };
}

const PANEL_WALLS = [0xd8cdb5, 0xc4c3bb, 0xaec3cf, 0xe0d29e, 0xd6ad98, 0xc9d4b8, 0xe6e1d6];
const MOSAIC = [0x2f6fae, 0xc0392b, 0xe0a526, 0x2e8b57, 0x8e44ad];
const STONE = 0xe2d6bd;

/** Prefabricated panel slab (Plattenbau), length along x, front facing +z. */
function panelSlab(r: () => number, len: number, depth: number, floors: number, lotW: number, lotD: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, lotW - 0.04, 0.02, lotD - 0.04, 0x7f9068);
  const base = C(pick(r, PANEL_WALLS));
  const accent = C(pick(r, MOSAIC));
  const h = floors * FLOOR;
  const fac = { mw: 0.15, mh: FLOOR, base: 0.12 };
  const sections = Math.max(1, Math.round(len / 1.05));
  const secLen = len / sections;
  for (let i = 0; i < sections; i++) {
    const cx = -len / 2 + secLen * (i + 0.5);
    // Alternating section tint, like repainted entrances.
    const tint = base.clone().multiplyScalar(i % 2 === 0 ? 1 : 0.94);
    b.box(cx, 0.02, 0, secLen + 0.002, 0.1, depth + 0.02, base.clone().multiplyScalar(0.62));
    b.box(cx, 0.12, 0, secLen, h, depth, tint, fac);
    // Entrance canopy + stair-core on the back + machine room on the roof.
    b.box(cx, 0.3, depth / 2 + 0.05, 0.16, 0.025, 0.1, 0x5d6166);
    b.box(cx, 0.12, -depth / 2 - 0.05, 0.16, h, 0.1, tint.clone().multiplyScalar(0.9), fac);
    b.box(cx, 0.12 + h, -0.04, 0.22, 0.12, 0.2, 0x9a9a94);
  }
  // Roof edge.
  b.box(0, 0.12 + h, 0, len + 0.02, 0.035, depth + 0.02, base.clone().multiplyScalar(0.7));
  // Mosaic bands on the gable ends.
  for (const sx of [-1, 1]) {
    b.box(sx * (len / 2 + 0.006), 0.4, 0, 0.012, h * 0.75, depth * 0.35, accent);
    b.box(sx * (len / 2 + 0.008), 0.4 + h * 0.3, 0, 0.012, h * 0.12, depth * 0.7, accent.clone().lerp(new THREE.Color(0xffffff), 0.4));
  }
  // Courtyard details: playground + benches.
  if (lotD >= 1 && r() < 0.6) b.box(len * 0.2, 0.02, lotD / 2 - 0.12, 0.18, 0.02, 0.12, 0xc9b27a);
  return { geometry: b.build(), style: 'panel' };
}

/** Cross-shaped point tower (Punkthochhaus). */
function panelTower(r: () => number, floors: number, size: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, size - 0.04, 0.02, size - 0.04, 0x7f9068);
  const wall = C(pick(r, PANEL_WALLS));
  const accent = C(pick(r, MOSAIC));
  const h = floors * FLOOR;
  const fac = { mw: 0.15, mh: FLOOR, base: 0.12 };
  const a = size * 0.62;
  const t = size * 0.32;
  b.box(0, 0.02, 0, a, 0.1, t + 0.02, wall.clone().multiplyScalar(0.62));
  b.box(0, 0.12, 0, a, h, t, wall, fac);
  b.box(0, 0.12, 0, t, h, a, wall.clone().multiplyScalar(0.95), fac);
  b.box(0, 0.12 + h, 0, t * 0.8, 0.22, t * 0.8, 0x9a9a94);
  // Vertical mosaic strip on the front.
  b.box(0, 0.3, a / 2 + 0.006, t * 0.25, h * 0.8, 0.012, accent);
  return { geometry: b.build(), style: 'panel' };
}

/** State shop (Kaufhalle). */
function kaufhalle(r: () => number, size: number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, size - 0.04, 0.02, size - 0.04, 0x8d8b86);
  const w = size * 0.78;
  const d = size * 0.5;
  b.box(0, 0.02, -size * 0.2, w, 0.36, d, 0xd8d4ca, { mw: 0.22, mh: 0.3, base: 0.03 });
  b.box(0, 0.38, -size * 0.2, w + 0.04, 0.03, d + 0.04, 0x6f6f6a);
  b.box(0, 0.33, -size * 0.2 + d / 2 + 0.01, w * 0.7, 0.07, 0.015, pick(r, [0xc0392b, 0x2f6fae, 0xe0a526]));
  // Parking with stripes.
  for (let i = 0; i < Math.round(size * 4); i++) b.box(-w / 2 + 0.1 + i * 0.22, 0.02, size * 0.32, 0.015, 0.004, 0.18, 0xeeeeee);
  return { geometry: b.build(), style: 'shop' };
}

function skyscraper(r: () => number, residential: boolean): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.96, 0.02, 1.96, 0xb5b0a6);
  const tint = residential ? C(pick(r, [0xc8b89a, 0xb9c4cc, 0xd4cfc4])) : C(pick(r, [0x7f9fbf, 0x8fa9b8, 0x6f8faa, 0xa0aab2]));
  const fac = { mw: 0.16, mh: FLOOR * 1.05 };
  const floors = 48 + Math.floor(r() * 24);
  const deco = r() < 0.5;
  // Podium.
  b.box(0, 0.02, 0, 1.8, 5 * FLOOR, 1.8, tint.clone().multiplyScalar(0.85), fac);
  let y = 0.02 + 5 * FLOOR;
  let w = 1.35;
  const tiers = deco ? 4 : 2;
  let left = floors - 5;
  for (let t = 0; t < tiers; t++) {
    const f = t === tiers - 1 ? left : Math.round((floors - 5) * (deco ? 0.38 - t * 0.07 : 0.62));
    left -= f;
    const h = f * FLOOR * 1.05;
    b.box(0, y, 0, w, h, w, tint, fac);
    if (deco) {
      // Art-déco vertical piers on the corners.
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box((sx * w) / 2, y, (sz * w) / 2, 0.06, h + 0.05, 0.06, tint.clone().multiplyScalar(0.7));
    }
    y += h;
    b.box(0, y, 0, w + 0.03, 0.04, w + 0.03, tint.clone().multiplyScalar(0.7));
    y += 0.04;
    w *= deco ? 0.8 : 0.72;
  }
  if (deco) {
    b.box(0, y, 0, w * 0.8, 0.4, w * 0.8, 0xd8c79a);
    b.cylinder(0, y + 0.4, 0, 0.01, 0.09, 2.2, 0xe0d4b0, 8);
  } else {
    b.box(0, y, 0, w, 0.25, w, 0x9aa3aa);
    b.cylinder(w * 0.25, y + 0.25, 0, 0.008, 0.02, 1.2, 0xcccccc, 6);
  }
  return { geometry: b.build(), style: residential ? 'apartment' : 'office' };
}

function kombinat(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 3.96, 0.02, 3.96, 0x76726b);
  const fac = { mw: 0.25, mh: 0.32 };
  // Two halls with saw-tooth roofs.
  for (const [hx, hz, hw, hd] of [[-0.8, -0.8, 2.2, 1.6], [0.9, 0.9, 1.8, 1.4]] as const) {
    b.box(hx, 0.02, hz, hw, 0.7, hd, 0xb3a898, fac);
    const teeth = Math.round(hw / 0.25);
    for (let i = 0; i < teeth; i++) b.gable(hx - hw / 2 + (i + 0.5) * (hw / teeth), 0.72, hz, hw / teeth, 0.12, hd, 0x6a7177, true);
  }
  // Administration block with sign.
  b.box(1.1, 0.02, -1.3, 1.4, 0.9, 0.5, 0xd5cfc2, { mw: 0.16, mh: 0.26 });
  b.box(1.1, 0.95, -1.3 + 0.26, 1.2, 0.14, 0.02, 0xb8322a);
  // Three tall chimneys.
  for (let c = 0; c < 3; c++) {
    const x = -1.6 + c * 0.45;
    for (let i = 0; i < 6; i++) b.cylinder(x, 0.02 + i * 0.42, 1.4, 0.07, 0.085, 0.42, i % 2 ? 0xb8322a : 0xe8e8e8, 10);
  }
  // Silos + conveyor.
  for (let i = 0; i < 4; i++) b.cylinder(-0.2 + i * 0.32, 0.02, 1.55, 0.13, 0.13, 0.9, 0xc5c1b8, 14);
  b.box(-0.6, 0.85, 1.1, 1.5, 0.08, 0.1, 0x55595e);
  b.geometry(new THREE.ConeGeometry(0.4, 0.3, 8), 0x3a3530, new THREE.Matrix4().makeTranslation(1.5, 0.17, 0.0));
  return { geometry: b.build(), style: 'industrial' };
}

function kulturpalast(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 2.96, 0.03, 2.96, 0xcfc8b8);
  const fac = { mw: 0.14, mh: 0.3, base: 0.05 };
  b.box(0, 0.03, -0.2, 2.4, 0.55, 1.8, STONE, fac);
  for (let i = 0; i < 9; i++) b.cylinder(-1.0 + i * 0.25, 0.03, 0.74, 0.04, 0.04, 0.5, 0xf2ece0, 10);
  b.box(0, 0.53, 0.72, 2.3, 0.06, 0.1, 0xd9cfb6);
  b.box(0, 0.58, -0.25, 1.6, 0.75, 1.2, STONE, fac);
  b.box(0, 1.33, -0.25, 0.95, 0.85, 0.75, STONE, fac);
  b.box(0, 2.18, -0.25, 0.5, 0.6, 0.45, STONE, fac);
  b.cylinder(0, 2.78, -0.25, 0.02, 0.18, 0.9, 0xd4b45a, 8);
  // Plaza with fountain.
  b.cylinder(0, 0.03, 1.15, 0.28, 0.3, 0.05, 0xb9b2a2, 18);
  b.cylinder(0, 0.05, 1.15, 0.24, 0.24, 0.02, 0x4aa3d8, 18);
  return { geometry: b.build(), style: 'apartment' };
}

function boerse(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 2.96, 0.03, 1.96, 0xc9c2b2);
  b.box(0, 0.03, 0.1, 2.4, 0.12, 1.5, 0xd9d1c0);
  b.box(0, 0.15, -0.2, 2.2, 0.9, 1.0, STONE, { mw: 0.2, mh: 0.45, base: 0.1 });
  for (let i = 0; i < 8; i++) b.cylinder(-0.98 + i * 0.28, 0.15, 0.55, 0.055, 0.06, 0.78, 0xf4efe4, 12);
  b.box(0, 0.93, 0.4, 2.3, 0.1, 0.45, 0xeae3d3);
  b.gable(0, 1.03, 0.4, 2.3, 0.32, 0.45, 0xeae3d3, false);
  b.box(0, 1.05, -0.3, 1.2, 0.3, 0.7, STONE);
  b.geometry(new THREE.SphereGeometry(0.35, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x6f9a8c, new THREE.Matrix4().makeTranslation(0, 1.35, -0.3));
  for (const sx of [-1, 1]) {
    b.cylinder(sx * 1.25, 0.03, 0.85, 0.008, 0.008, 0.9, 0xdddddd, 5);
    b.box(sx * 1.25 + 0.1, 0.75, 0.85, 0.18, 0.12, 0.005, sx < 0 ? 0x2f6fae : 0xc0392b);
  }
  return { geometry: b.build(), style: 'house' };
}

function bigPark(r: () => number): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 2.98, 0.03, 2.98, 0x5c9b3c);
  b.cylinder(0.5, 0.03, 0.4, 0.75, 0.75, 0.012, 0x3f97c9, 24);
  b.box(-0.6, 0.03, 0, 0.12, 0.006, 2.98, 0xd1c19a);
  b.box(0, 0.03, -0.9, 2.98, 0.006, 0.12, 0xd1c19a);
  b.cylinder(-0.6, 0.03, -0.9, 0.22, 0.22, 0.2, 0xeee8da, 8);
  b.geometry(new THREE.ConeGeometry(0.3, 0.18, 8), 0x7b4a3a, new THREE.Matrix4().makeTranslation(-0.6, 0.32, -0.9));
  for (let i = 0; i < 26; i++) {
    const x = (r() - 0.5) * 2.7;
    const z = (r() - 0.5) * 2.7;
    if (Math.hypot(x - 0.5, z - 0.4) < 0.85 || Math.abs(x + 0.6) < 0.15 || Math.abs(z + 0.9) < 0.15) continue;
    const s = 0.8 + r() * 0.6;
    b.cylinder(x, 0.03, z, 0.015, 0.02, 0.12 * s, 0x5a4030, 6);
    b.geometry(new THREE.IcosahedronGeometry(0.13 * s, 0), r() < 0.5 ? 0x3f7f35 : 0x2f6a2c, new THREE.Matrix4().makeTranslation(x, 0.03 + 0.22 * s, z));
  }
  return { geometry: b.build(), style: 'house' };
}

function school(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.96, 0.02, 1.96, 0x9a978e);
  const brick = 0xb5654a;
  b.box(-0.35, 0.02, -0.55, 1.2, 0.8, 0.5, brick, { mw: 0.15, mh: 0.26, base: 0.02 });
  b.box(-0.75, 0.02, 0.0, 0.4, 0.8, 0.7, brick, { mw: 0.15, mh: 0.26, base: 0.02 });
  b.box(-0.35, 0.82, -0.55, 1.24, 0.04, 0.54, 0x6a6a66);
  b.box(-0.75, 0.82, 0.0, 0.44, 0.04, 0.74, 0x6a6a66);
  // Sports field with track.
  b.box(0.45, 0.02, 0.35, 0.95, 0.01, 1.15, 0xa8553e);
  b.box(0.45, 0.025, 0.35, 0.75, 0.01, 0.95, 0x4f9a3c);
  b.box(0.45, 0.03, 0.35, 0.75, 0.004, 0.015, 0xffffff);
  return { geometry: b.build(), style: 'apartment' };
}

export interface ProtoSpec {
  kind: BuildingKind;
  high: boolean;
  level: number;
  w: number;
  d: number;
  variant: number;
  blueprint?: BlockId;
  style?: BuildingStyle;
}

function vehicle(b: GeometryBuilder, x: number, z: number, len: number, body: number, stripe?: number, alongZ = true): void {
  const w = 0.09;
  const [sx, sz] = alongZ ? [w, len] : [len, w];
  b.box(x, 0.03, z, sx, 0.07, sz, body);
  if (stripe !== undefined) b.box(x, 0.06, z, sx + 0.004, 0.015, sz + 0.004, stripe);
  b.box(x, 0.1, z, alongZ ? w * 0.9 : len * 0.5, 0.035, alongZ ? len * 0.5 : w * 0.9, 0x2a3440);
}

function policeStation(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.96, 0.02, 1.96, 0x8d8f92);
  const fac = { mw: 0.14, mh: 0.24, base: 0.02 };
  b.box(-0.2, 0.02, -0.35, 1.4, 0.56, 0.8, 0xd8dde2, fac);
  b.box(-0.2, 0.36, 0.06, 1.42, 0.06, 0.02, 0x2a5caa);
  b.box(0.55, 0.02, -0.35, 0.5, 0.85, 0.6, 0xc9d0d8, fac);
  b.box(-0.2, 0.58, -0.35, 1.44, 0.04, 0.84, 0x55606a);
  b.box(0.55, 0.87, -0.35, 0.54, 0.04, 0.64, 0x55606a);
  // Blue lamp over the entrance, antenna on the tower.
  b.box(-0.2, 0.02, 0.12, 0.3, 0.3, 0.12, 0xe9eef2);
  b.box(-0.2, 0.33, 0.14, 0.16, 0.06, 0.06, 0x3d7bff);
  b.cylinder(0.65, 0.89, -0.45, 0.006, 0.01, 0.45, 0xb0b4b8, 5);
  // Flagpole and parking with patrol cars.
  b.cylinder(-0.85, 0.02, 0.35, 0.008, 0.01, 0.7, 0xdddddd, 5);
  b.box(-0.77, 0.6, 0.35, 0.16, 0.1, 0.005, 0x2a5caa);
  b.box(0.35, 0.02, 0.55, 1.1, 0.006, 0.7, 0x5c5f63);
  for (let i = 0; i < 3; i++) vehicle(b, 0.0 + i * 0.3, 0.55, 0.26, 0xf2f4f6, 0x2a5caa);
  return { geometry: b.build(), style: 'apartment' };
}

function fireStation(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.96, 0.02, 1.96, 0x8a8682);
  const brick = 0xa9483a;
  b.box(-0.15, 0.02, -0.35, 1.5, 0.5, 0.9, brick, { mw: 0.16, mh: 0.24, base: 0.02 });
  b.box(-0.15, 0.52, -0.35, 1.54, 0.04, 0.94, 0x4d4744);
  // Garage doors facing the street.
  for (let i = 0; i < 3; i++) b.box(-0.65 + i * 0.42, 0.02, 0.105, 0.32, 0.34, 0.02, 0xd8d2c8);
  // Drill tower.
  b.box(0.78, 0.02, -0.55, 0.32, 1.45, 0.32, brick, { mw: 0.16, mh: 0.26 });
  b.gable(0.78, 1.47, -0.55, 0.38, 0.18, 0.38, 0x4d4744);
  // Fire engines on the apron.
  b.box(-0.15, 0.02, 0.55, 1.5, 0.006, 0.8, 0x6a6764);
  for (let i = 0; i < 3; i++) vehicle(b, -0.65 + i * 0.42, 0.5, 0.42, 0xd32f2f, 0xf2f2f2);
  return { geometry: b.build(), style: 'industrial' };
}

function hospital(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 2.96, 0.02, 2.96, 0x9b9a96);
  const white = 0xeef0f0;
  const fac = { mw: 0.13, mh: 0.22, base: 0.03 };
  b.box(-0.3, 0.02, -0.55, 1.9, 1.1, 0.8, white, fac);
  b.box(0.85, 0.02, 0.1, 0.8, 0.66, 1.3, 0xdfe6e8, fac);
  b.box(-0.3, 1.12, -0.55, 1.94, 0.04, 0.84, 0x7b8388);
  b.box(0.85, 0.68, 0.1, 0.84, 0.04, 1.34, 0x7b8388);
  // Red cross on the façade and helipad on the roof.
  b.box(-0.3, 0.8, -0.14, 0.31, 0.09, 0.02, 0xd32f2f);
  b.box(-0.3, 0.69, -0.14, 0.09, 0.31, 0.02, 0xd32f2f);
  b.cylinder(-0.7, 1.16, -0.55, 0.3, 0.3, 0.02, 0x4b5257, 20);
  b.box(-0.79, 1.185, -0.55, 0.035, 0.005, 0.24, 0xffffff);
  b.box(-0.61, 1.185, -0.55, 0.035, 0.005, 0.24, 0xffffff);
  b.box(-0.7, 1.185, -0.55, 0.16, 0.005, 0.035, 0xffffff);
  // Entrance canopy, ambulances, small garden.
  b.box(-0.3, 0.3, 0.05, 0.7, 0.04, 0.4, 0xdadada);
  b.box(-0.3, 0.02, 0.6, 1.9, 0.006, 0.9, 0x5c5f63);
  for (let i = 0; i < 2; i++) vehicle(b, -0.65 + i * 0.3, 0.75, 0.28, 0xf5f5f0, 0xd32f2f);
  b.box(0.85, 0.02, 1.1, 0.9, 0.02, 0.5, 0x5f9e3f);
  return { geometry: b.build(), style: 'office' };
}

function university(): Proto {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 3.96, 0.02, 2.96, 0x5f9e3f);
  const stone = 0xd9cdb4;
  const fac = { mw: 0.14, mh: 0.26, base: 0.04 };
  // Main hall with portico and clock tower.
  b.box(0, 0.02, -1.0, 2.2, 0.75, 0.75, stone, fac);
  b.gable(0, 0.77, -1.0, 2.24, 0.3, 0.79, 0x6b4a3a);
  for (let i = 0; i < 6; i++) b.cylinder(-0.5 + i * 0.2, 0.02, -0.56, 0.035, 0.04, 0.6, 0xf2ece0, 10);
  b.box(0, 0.62, -0.56, 1.2, 0.08, 0.14, 0xeae3d3);
  b.box(0, 0.77, -1.0, 0.36, 0.95, 0.36, stone, fac);
  b.box(0, 1.5, -0.81, 0.16, 0.16, 0.01, 0xf5f0e0);
  b.gable(0, 1.72, -1.0, 0.4, 0.35, 0.4, 0x3d6e5a);
  // Side wings enclose the quad.
  b.box(-1.55, 0.02, -0.1, 0.65, 0.6, 1.8, 0xb5654a, fac);
  b.gable(-1.55, 0.62, -0.1, 0.69, 0.22, 1.84, 0x6b4a3a, true);
  b.box(1.55, 0.02, 0.05, 0.6, 1.05, 1.4, 0xa8bccb, { mw: 0.12, mh: 0.2, base: 0.02 });
  b.box(1.55, 1.07, 0.05, 0.64, 0.04, 1.44, 0x5a6670);
  // Quad paths and a library rotunda.
  b.box(0, 0.025, 0.3, 0.16, 0.006, 2.2, 0xd1c19a);
  b.box(0, 0.025, 0.35, 2.4, 0.006, 0.14, 0xd1c19a);
  b.cylinder(0.65, 0.02, 0.85, 0.32, 0.34, 0.45, stone, 18);
  b.geometry(new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x6f9a8c, new THREE.Matrix4().makeTranslation(0.65, 0.47, 0.85));
  for (const [x, z] of [[-0.6, 0.9], [-0.9, 0.4], [-0.5, -0.2], [0.5, -0.2], [1.0, 1.2]] as const) {
    b.cylinder(x, 0.02, z, 0.015, 0.02, 0.12, 0x5a4030, 6);
    b.geometry(new THREE.IcosahedronGeometry(0.14, 0), 0x3f7f35, new THREE.Matrix4().makeTranslation(x, 0.26, z));
  }
  return { geometry: b.build(), style: 'apartment' };
}

export function makeProto(spec: ProtoSpec): Proto {
  const { kind, high, level, variant, blueprint, style } = spec;
  const size = spec.w;
  const r = mulberry32(variant * 7919 + level * 101 + size * 13 + kind.length + (style?.length ?? 0) * 3);
  if (blueprint) {
    const info = BLOCK_INFO[blueprint];
    if (blueprint === 'p16') return panelTower(r, info.floors, 2);
    return panelSlab(r, info.w - 0.2, 0.6, info.floors, info.w, info.d);
  }
  switch (kind) {
    case 'res':
      if (high && level >= 4) return skyscraper(r, true);
      if (high && style === 'plan') return size === 2 ? panelSlab(r, 1.7, 0.7, 9 + level * 2, 2, 2) : panelTower(r, 6 + level * 2, 1);
      if (high && style === 'markt') return office(r, level, size);
      return high ? apartment(r, level, size) : house(r, level);
    case 'com':
      if (high && level >= 4) return skyscraper(r, false);
      if (style === 'plan') return high ? panelSlab(r, size * 0.8, size * 0.5, 4 + level * 2, size, size) : kaufhalle(r, size);
      return high ? office(r, level, size) : shop(r, level);
    case 'ind':
      return factory(r, level, size);
    case 'power':
      return powerPlant();
    case 'water':
      return waterPump();
    case 'park':
      return park(r);
    case 'school':
      return school();
    case 'store':
      return kaufhalle(r, 2);
    case 'kombinat':
      return kombinat();
    case 'kulturpalast':
      return kulturpalast();
    case 'boerse':
      return boerse();
    case 'bigpark':
      return bigPark(r);
    case 'police':
      return policeStation();
    case 'fire':
      return fireStation();
    case 'hospital':
      return hospital();
    case 'university':
      return university();
  }
}
