import * as THREE from 'three';
import { MODULES } from './Textures';

/** UV pointing at a plain wall pixel of any facade texture (no windows). */
const PLAIN_U = 0.006;
const PLAIN_V = 0.994;

export interface Facade {
  /** World width of one window module. */
  mw: number;
  /** World height of one floor. */
  mh: number;
  /** Height at which windows start (e.g. above a plinth). */
  base?: number;
}

/** Accumulates coloured, textured primitives into one BufferGeometry. */
export class GeometryBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private index: number[] = [];

  private quad(
    a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3,
    n: THREE.Vector3, color: THREE.Color, uvs: [number, number][],
  ): void {
    const start = this.pos.length / 3;
    for (const [i, p] of [a, b, c, d].entries()) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(color.r, color.g, color.b);
    }
    this.index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  /** Axis-aligned box from y0 up to y0+h, centred on (cx, cz). Facade UVs on the sides if given. */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, color: THREE.Color | number, facade?: Facade): this {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color);
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const y1 = y0 + h;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const side = (len: number): [number, number][] => {
      if (!facade) return [[PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V]];
      const base = facade.base ?? 0;
      const u1 = Math.max(1, Math.round(len / facade.mw)) / MODULES;
      const v0 = -base / facade.mh / MODULES;
      const v1 = (h - base) / facade.mh / MODULES;
      return [[0, v0], [u1, v0], [u1, v1], [0, v1]];
    };
    // +z (front)
    this.quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), V(0, 0, 1), col, side(w));
    // -z
    this.quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), V(0, 0, -1), col, side(w));
    // +x
    this.quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(1, 0, 0), col, side(d));
    // -x
    this.quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), V(-1, 0, 0), col, side(d));
    // top
    const plain: [number, number][] = [[PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V]];
    this.quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), V(0, 1, 0), col, plain);
    return this;
  }

  /** Gable roof running along x (or z if alongZ) sitting on y0. */
  gable(cx: number, y0: number, cz: number, w: number, h: number, d: number, color: THREE.Color | number, alongZ = false): this {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color);
    const plain: [number, number][] = [[PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V], [PLAIN_U, PLAIN_V]];
    const m = new THREE.Matrix4().makeTranslation(cx, y0, cz);
    if (alongZ) {
      m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      [w, d] = [d, w];
    }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m);
    const N = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(m);
    const hw = w / 2, hd = d / 2;
    const slope = new THREE.Vector3(0, hd, h).normalize();
    this.quad(V(-hw, 0, hd), V(hw, 0, hd), V(hw, h, 0), V(-hw, h, 0), N(0, slope.y, slope.z), col, plain);
    this.quad(V(hw, 0, -hd), V(-hw, 0, -hd), V(-hw, h, 0), V(hw, h, 0), N(0, slope.y, -slope.z), col, plain);
    // Gable ends (degenerate quads as triangles).
    const darker = col.clone().multiplyScalar(0.85);
    this.quad(V(hw, 0, hd), V(hw, 0, -hd), V(hw, h, 0), V(hw, h, 0), N(1, 0, 0), darker, plain);
    this.quad(V(-hw, 0, -hd), V(-hw, 0, hd), V(-hw, h, 0), V(-hw, h, 0), N(-1, 0, 0), darker, plain);
    return this;
  }

  /** Append any three.js geometry (e.g. cylinder, lathe, sphere) with a flat colour. */
  geometry(geom: THREE.BufferGeometry, color: THREE.Color | number, matrix: THREE.Matrix4): this {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color);
    const g = geom.index ? geom.toNonIndexed() : geom;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const start = this.pos.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.uv.push(PLAIN_U, PLAIN_V);
      this.col.push(col.r, col.g, col.b);
      this.index.push(start + i);
    }
    geom.dispose();
    if (g !== geom) g.dispose();
    return this;
  }

  cylinder(cx: number, y0: number, cz: number, rTop: number, rBottom: number, h: number, color: THREE.Color | number, segments = 12): this {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments, 1, false);
    return this.geometry(g, color, new THREE.Matrix4().makeTranslation(cx, y0 + h / 2, cz));
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
