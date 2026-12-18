import * as THREE from 'three';
import { SIZE } from '../world/constants';
import type { World } from '../world/World';

export type OverlayKind =
  | 'none' | 'traffic' | 'landValue' | 'pollution' | 'power' | 'water' | 'transit'
  | 'crime' | 'fire' | 'health' | 'education' | 'districts';

/** Heat-map plane over the map, driven by a DataTexture. */
export class OverlayRenderer {
  readonly mesh: THREE.Mesh;
  private data = new Uint8Array(SIZE * SIZE * 4);
  private tex: THREE.DataTexture;
  kind: OverlayKind = 'none';

  constructor(private world: World) {
    this.tex = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).translate(SIZE / 2, 0.6, SIZE / 2);
    // PlaneGeometry UV v runs opposite to +z after rotation; flip so texel (x,z) lands on cell (x,z).
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0.75 }));
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    world.events.on('overlayDataChanged', () => this.refresh());
    world.events.on('districtsChanged', () => this.refresh());
  }

  set(kind: OverlayKind): void {
    this.kind = kind;
    this.mesh.visible = kind !== 'none' && kind !== 'traffic' && kind !== 'transit';
    this.refresh();
  }

  refresh(): void {
    if (!this.mesh.visible) return;
    const w = this.world;
    const c = new THREE.Color();
    const low = new THREE.Color(0xd73027);
    const mid = new THREE.Color(0xfee08b);
    const high = new THREE.Color(0x1a9850);
    const police = new THREE.Color(0x3d7bff);
    const districtColor = new Map(w.districts.map((d) => [d.id, d.color]));
    for (let i = 0; i < SIZE * SIZE; i++) {
      let v = 0;
      let alpha = 150;
      switch (this.kind) {
        case 'landValue':
          v = w.landValue[i];
          break;
        case 'pollution':
          v = 1 - w.pollution[i];
          alpha = w.pollution[i] > 0.02 ? 170 : 40;
          break;
        case 'power':
          v = w.power[i] ? 1 : 0;
          alpha = w.power[i] ? 110 : 150;
          break;
        case 'water':
          v = w.water[i] ? 1 : 0;
          alpha = w.water[i] ? 110 : 150;
          break;
      }
      if (this.kind === 'crime') {
        // Crime hot spots red; quiet areas under police protection blue.
        const v2 = Math.min(1, w.crime[i] * 1.6);
        if (v2 > 0.05) {
          c.copy(mid).lerp(low, v2);
          alpha = 90 + v2 * 100;
          if (w.police[i]) c.lerp(police, 0.45);
        } else if (w.police[i]) {
          c.copy(police);
          alpha = 90;
        } else {
          c.setHex(0x444444);
          alpha = 50;
        }
      } else if (this.kind === 'fire') {
        c.setHex(w.fireCover[i] ? 0xff7a2a : 0x444444);
        alpha = w.fireCover[i] ? 110 : 150;
      } else if (this.kind === 'health') {
        c.setHex(w.health[i] ? 0xff5c7a : 0x444444);
        alpha = w.health[i] ? 110 : 150;
      } else if (this.kind === 'education') {
        const e = w.education[i];
        c.setHex(e & 2 ? (e & 1 ? 0xd4a3ff : 0xffc94a) : e & 1 ? 0x9a6bff : 0x444444);
        alpha = e ? 120 : 150;
      } else if (this.kind === 'districts') {
        const id = w.district[i];
        const col = id ? districtColor.get(id) : undefined;
        if (col === undefined) {
          c.setHex(0x000000);
          alpha = 0;
        } else {
          c.setHex(col);
          // Stronger colour on the border so neighbouring districts stand apart.
          const x = i % SIZE;
          const z = (i / SIZE) | 0;
          const edge = x === 0 || z === 0 || x === SIZE - 1 || z === SIZE - 1 ||
            w.district[i - 1] !== id || w.district[i + 1] !== id || w.district[i - SIZE] !== id || w.district[i + SIZE] !== id;
          alpha = edge ? 235 : 95;
        }
      } else if (this.kind === 'water' && w.water[i]) c.setHex(0x3a8ee6);
      else if (this.kind === 'power' && w.power[i]) c.setHex(0xf5d000);
      else if (this.kind === 'power' || this.kind === 'water') c.setHex(0x444444);
      else if (v < 0.5) c.copy(low).lerp(mid, v * 2);
      else c.copy(mid).lerp(high, (v - 0.5) * 2);
      this.data[i * 4] = c.r * 255;
      this.data[i * 4 + 1] = c.g * 255;
      this.data[i * 4 + 2] = c.b * 255;
      this.data[i * 4 + 3] = alpha;
    }
    this.tex.needsUpdate = true;
  }
}
