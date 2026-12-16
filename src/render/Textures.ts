import * as THREE from 'three';
import { mulberry32 } from '../core/rng';

export type FacadeStyle = 'house' | 'apartment' | 'shop' | 'office' | 'industrial' | 'panel';

/** Number of window modules per texture in each direction. */
export const MODULES = 8;
const PX = 32; // pixels per module

interface StyleDef {
  wall: string;
  window: string;
  frame?: string;
  /** Window rect inside a module, in 0..1 units: x0, y0, x1, y1 (y from top). */
  rect: [number, number, number, number];
  lit: number;
  balcony?: boolean;
}

const STYLES: Record<FacadeStyle, StyleDef> = {
  house: { wall: '#ffffff', window: '#3d4a5a', frame: '#f4f4f4', rect: [0.3, 0.28, 0.7, 0.72], lit: 0.45 },
  apartment: { wall: '#ffffff', window: '#384656', frame: '#dcdcdc', rect: [0.18, 0.22, 0.82, 0.74], lit: 0.5, balcony: true },
  shop: { wall: '#ffffff', window: '#3a5168', frame: '#cfcfcf', rect: [0.08, 0.15, 0.92, 0.85], lit: 0.65 },
  office: { wall: '#d8dde2', window: '#2c4a66', rect: [0.04, 0.12, 0.96, 0.92], lit: 0.55 },
  industrial: { wall: '#ffffff', window: '#4b5866', frame: '#bbbbbb', rect: [0.12, 0.3, 0.88, 0.55], lit: 0.35 },
  panel: { wall: '#ffffff', window: '#3a4552', frame: '#e6e6e6', rect: [0.22, 0.25, 0.78, 0.7], lit: 0.62 },
};

function draw(style: FacadeStyle, emissive: boolean, seed: number): HTMLCanvasElement {
  const def = STYLES[style];
  const size = MODULES * PX;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rand = mulberry32(seed);
  g.fillStyle = emissive ? '#000000' : def.wall;
  g.fillRect(0, 0, size, size);
  if (!emissive && style === 'industrial') {
    // Corrugated cladding.
    for (let x = 0; x < size; x += 4) {
      g.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
      g.fillRect(x, 0, 2, size);
    }
  }
  if (!emissive && style === 'panel') {
    // Prefab panel joints in both directions + loggia columns.
    g.fillStyle = 'rgba(0,0,0,0.16)';
    for (let m = 0; m < MODULES; m++) {
      g.fillRect(0, m * PX, size, 1.5);
      g.fillRect(m * PX, 0, 1.5, size);
    }
    for (let mx = 2; mx < MODULES; mx += 4) {
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(mx * PX, 0, PX, size);
      for (let my = 0; my < MODULES; my++) {
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.fillRect(mx * PX + 1, my * PX + PX * 0.72, PX - 2, PX * 0.24);
      }
    }
  }
  if (!emissive) {
    // Subtle panel joints / grime.
    g.fillStyle = 'rgba(0,0,0,0.05)';
    for (let m = 0; m < MODULES; m++) g.fillRect(0, m * PX + PX - 1, size, 1);
  }
  const [x0, y0, x1, y1] = def.rect;
  for (let my = 0; my < MODULES; my++) {
    for (let mx = 0; mx < MODULES; mx++) {
      const ox = mx * PX;
      const oy = my * PX;
      const wx = ox + x0 * PX;
      const wy = oy + y0 * PX;
      const ww = (x1 - x0) * PX;
      const wh = (y1 - y0) * PX;
      if (emissive) {
        if (rand() < def.lit) {
          const warm = rand();
          const l = 0.55 + rand() * 0.45;
          g.fillStyle = warm < 0.75 ? `rgba(255,${Math.round(200 * l + 30)},${Math.round(120 * l)},1)` : `rgba(${Math.round(180 * l)},${Math.round(210 * l)},255,1)`;
          g.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        }
        continue;
      }
      if (def.frame) {
        g.fillStyle = def.frame;
        g.fillRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);
      }
      const grad = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      const base = new THREE.Color(def.window);
      const tint = 0.85 + rand() * 0.3;
      const top = base.clone().multiplyScalar(1.5 * tint);
      grad.addColorStop(0, `#${top.getHexString()}`);
      grad.addColorStop(1, `#${base.clone().multiplyScalar(tint).getHexString()}`);
      g.fillStyle = grad;
      g.fillRect(wx, wy, ww, wh);
      if (style === 'office') {
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(wx, wy, ww * 0.35, wh);
      }
      if (def.balcony && my % 2 === 0) {
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(ox + 2, oy + y1 * PX + 1, PX - 4, 3);
      }
    }
  }
  return c;
}

const cache = new Map<string, THREE.Texture>();

export function facadeTexture(style: FacadeStyle, emissive: boolean): THREE.Texture {
  const key = `${style}:${emissive}`;
  let t = cache.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(draw(style, emissive, style.length * 31 + 7));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(key, t);
  }
  return t;
}
