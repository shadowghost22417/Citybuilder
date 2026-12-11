import * as THREE from 'three';

const MAX = 4096;

/** Transparent tiles that preview the current tool action under the cursor. */
export class PreviewRenderer {
  readonly mesh: THREE.InstancedMesh;

  constructor() {
    const geo = new THREE.BoxGeometry(0.96, 0.08, 0.96).translate(0, 0.06, 0);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }), MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  show(cells: { x: number; z: number; ok: boolean; color?: number }[]): void {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let n = 0;
    for (const cell of cells) {
      if (n >= MAX) break;
      m.makeTranslation(cell.x + 0.5, 0, cell.z + 0.5);
      this.mesh.setMatrixAt(n, m);
      this.mesh.setColorAt(n++, c.setHex(cell.ok ? cell.color ?? 0x7cf2a0 : 0xff4a4a));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
