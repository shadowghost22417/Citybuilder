import * as THREE from 'three';
import { makeProto } from '../buildings/BuildingGen';
import { hash2 } from '../core/rng';
import { ZONE_INFO } from '../world/constants';
import type { Building, World } from '../world/World';
import { FacadeStyle, facadeTexture } from './Textures';

const VARIANTS = 4;

class Batch {
  mesh: THREE.InstancedMesh;
  ids: number[] = [];
  /** Roof height of the prototype (for flames, labels …). */
  readonly height: number;

  constructor(private geometry: THREE.BufferGeometry, private material: THREE.Material, private parent: THREE.Object3D, capacity = 32) {
    this.mesh = this.create(capacity);
    geometry.computeBoundingBox();
    this.height = geometry.boundingBox?.max.y ?? 0.5;
  }

  private create(capacity: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    m.castShadow = true;
    m.receiveShadow = true;
    m.count = 0;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.parent.add(m);
    return m;
  }

  add(id: number, matrix: THREE.Matrix4, color: THREE.Color): number {
    if (this.ids.length >= this.mesh.instanceMatrix.count) {
      const old = this.mesh;
      this.mesh = this.create(old.instanceMatrix.count * 2);
      const tmp = new THREE.Matrix4();
      const c = new THREE.Color();
      for (let i = 0; i < this.ids.length; i++) {
        old.getMatrixAt(i, tmp);
        this.mesh.setMatrixAt(i, tmp);
        old.getColorAt(i, c);
        this.mesh.setColorAt(i, c);
      }
      this.parent.remove(old);
      old.dispose();
    }
    const index = this.ids.length;
    this.ids.push(id);
    this.mesh.setMatrixAt(index, matrix);
    this.mesh.setColorAt(index, color);
    this.mesh.count = this.ids.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return index;
  }

  /** Removes the instance at index, moving the last one into its slot. Returns the moved id (or -1). */
  remove(index: number): number {
    const last = this.ids.length - 1;
    let moved = -1;
    if (index !== last) {
      const tmp = new THREE.Matrix4();
      const c = new THREE.Color();
      this.mesh.getMatrixAt(last, tmp);
      this.mesh.setMatrixAt(index, tmp);
      this.mesh.getColorAt(last, c);
      this.mesh.setColorAt(index, c);
      moved = this.ids[last];
      this.ids[index] = moved;
    }
    this.ids.pop();
    this.mesh.count = this.ids.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return moved;
  }

  setMatrix(index: number, matrix: THREE.Matrix4): void {
    this.mesh.setMatrixAt(index, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class BuildingRenderer {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  private slots = new Map<number, { batch: Batch; index: number }>();
  private constructing = new Set<number>();
  readonly materials = new Map<FacadeStyle, THREE.MeshStandardMaterial>();
  private tmp = new THREE.Matrix4();

  constructor(private world: World) {
    const styles: [FacadeStyle, number, number][] = [
      ['house', 0.85, 0],
      ['apartment', 0.8, 0],
      ['shop', 0.7, 0.05],
      ['office', 0.28, 0.55],
      ['industrial', 0.75, 0.1],
      ['panel', 0.88, 0],
    ];
    for (const [style, roughness, metalness] of styles) {
      this.materials.set(style, new THREE.MeshStandardMaterial({
        map: facadeTexture(style, false),
        emissiveMap: facadeTexture(style, true),
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0,
        vertexColors: true,
        roughness,
        metalness,
        envMapIntensity: style === 'office' ? 1.2 : 0.5,
      }));
    }
    world.events.on('buildingAdded', (id) => this.add(id));
    world.events.on('buildingRemoved', (id) => this.remove(id));
    world.events.on('buildingChanged', (id) => {
      this.remove(id);
      this.add(id);
    });
    world.events.on('worldReset', () => this.rebuildAll());
  }

  private key(b: Building): string {
    const high = b.zone !== 0 ? ZONE_INFO[b.zone as 1].high : false;
    return `${b.kind}|${high}|${b.level}|${b.w}x${b.d}|${b.variant % VARIANTS}|${b.blueprint ?? ''}|${b.style ?? ''}`;
  }

  private batchFor(b: Building): Batch {
    const key = this.key(b);
    let batch = this.batches.get(key);
    if (!batch) {
      const high = b.zone !== 0 ? ZONE_INFO[b.zone as 1].high : false;
      const proto = makeProto({ kind: b.kind, high, level: b.level, w: Math.max(b.w, b.d), d: Math.min(b.w, b.d), variant: b.variant % VARIANTS, blueprint: b.blueprint, style: b.style });
      batch = new Batch(proto.geometry, this.materials.get(proto.style)!, this.group);
      this.batches.set(key, batch);
    }
    return batch;
  }

  private matrixFor(b: Building, out: THREE.Matrix4): THREE.Matrix4 {
    const t = b.built;
    const ease = t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (b.rot * Math.PI) / 2);
    return out.compose(
      new THREE.Vector3(b.x + b.w / 2, 0, b.z + b.d / 2),
      q,
      new THREE.Vector3(1, Math.max(0.02, ease), 1),
    );
  }

  private add(id: number): void {
    const b = this.world.buildings.get(id);
    if (!b) return;
    const batch = this.batchFor(b);
    const j = 0.88 + hash2(b.x, b.z, 5) * 0.2;
    const index = batch.add(id, this.matrixFor(b, this.tmp), new THREE.Color(j, j, j));
    this.slots.set(id, { batch, index });
    if (b.built < 1) this.constructing.add(id);
  }

  private remove(id: number): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    const moved = slot.batch.remove(slot.index);
    if (moved >= 0) this.slots.get(moved)!.index = slot.index;
    this.slots.delete(id);
    this.constructing.delete(id);
  }

  rebuildAll(): void {
    for (const id of [...this.slots.keys()]) this.remove(id);
    for (const id of this.world.buildings.keys()) this.add(id);
  }

  /** Animate construction and set window glow. */
  update(night: number): void {
    for (const id of this.constructing) {
      const b = this.world.buildings.get(id);
      const slot = this.slots.get(id);
      if (!b || !slot) {
        this.constructing.delete(id);
        continue;
      }
      slot.batch.setMatrix(slot.index, this.matrixFor(b, this.tmp));
      if (b.built >= 1) this.constructing.delete(id);
    }
    for (const m of this.materials.values()) m.emissiveIntensity = night * 1.6;
  }

  /** Height of a building's model (0 if unknown). */
  heightOf(id: number): number {
    return this.slots.get(id)?.batch.height ?? 0;
  }

  /** Raycast helper: building id under the given intersection. */
  idFromHit(obj: THREE.Object3D, instanceId: number | undefined): number {
    if (instanceId === undefined) return -1;
    for (const batch of this.batches.values()) if (batch.mesh === obj) return batch.ids[instanceId] ?? -1;
    return -1;
  }
}
