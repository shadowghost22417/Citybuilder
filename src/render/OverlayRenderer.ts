import * as THREE from 'three';
import { SIZE } from '../world/constants';
import type { World } from '../world/World';

export type OverlayKind = 'none' | 'traffic' | 'landValue' | 'pollution' | 'power' | 'water' | 'transit';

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
      if (this.kind === 'water' && w.water[i]) c.setHex(0x3a8ee6);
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
