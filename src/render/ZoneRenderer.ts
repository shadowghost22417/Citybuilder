import * as THREE from 'three';
import { SIZE, ZONE_INFO, Zone, idx } from '../world/constants';
import type { World } from '../world/World';

/** Coloured tiles on zoned cells that have no building yet. */
export class ZoneRenderer {
  readonly mesh: THREE.InstancedMesh;

  constructor(private world: World) {
    const geo = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, SIZE * SIZE);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    for (const e of ['zonesChanged', 'buildingAdded', 'buildingRemoved', 'roadsChanged', 'worldReset'] as const) world.events.on(e, () => (this.dirty = true));
  }

  dirty = true;

  update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const w = this.world;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let n = 0;
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const i = idx(x, z);
        const zone = w.zone[i] as Zone;
        if (zone === Zone.None || w.bld[i] >= 0) continue;
        m.makeTranslation(x + 0.5, 0.03, z + 0.5);
        this.mesh.setMatrixAt(n, m);
        const unserved = !w.power[i] || !w.water[i];
        c.setHex(ZONE_INFO[zone as 1].color);
        if (unserved) c.multiplyScalar(0.55);
        this.mesh.setColorAt(n++, c);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
