import * as THREE from 'three';
import { mulberry32 } from '../core/rng';
import type { BuildingKind } from '../world/constants';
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

export function makeProto(kind: BuildingKind, high: boolean, level: number, size: number, variant: number): Proto {
  const r = mulberry32(variant * 7919 + level * 101 + size * 13 + kind.length);
  switch (kind) {
    case 'res':
      return high ? apartment(r, level, size) : house(r, level);
    case 'com':
      return high ? office(r, level, size) : shop(r, level);
    case 'ind':
      return factory(r, level, size);
    case 'power':
      return powerPlant();
    case 'water':
      return waterPump();
    case 'park':
      return park(r);
  }
}
