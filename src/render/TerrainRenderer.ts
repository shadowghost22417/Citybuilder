import * as THREE from 'three';
import { fbm, hash2 } from '../core/rng';
import { makeShape } from '../world/MapGen';
import { SIZE } from '../world/constants';
import type { World } from '../world/World';

const MARGIN = 96;

function waterNormalMap(): THREE.Texture {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  const h = (x: number, y: number) => fbm(x / 18, y / 18, 77, 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = h((x + 1) % n, y) - h((x - 1 + n) % n, y);
      const dy = h(x, (y + 1) % n) - h(x, (y - 1 + n) % n);
      const v = new THREE.Vector3(-dx * 6, -dy * 6, 1).normalize();
      const i = (y * n + x) * 4;
      img.data[i] = (v.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (v.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (v.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  return t;
}

export class TerrainRenderer {
  readonly group = new THREE.Group();
  readonly ground: THREE.Mesh;
  private water: THREE.Mesh;
  private waterNormals: THREE.Texture;

  constructor(world: World) {
    const shape = makeShape(world.seed);
    const span = SIZE + MARGIN * 2;
    const seg = span;
    const geo = new THREE.PlaneGeometry(span, span, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(SIZE / 2, 0, SIZE / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x6c9a48);
    const grass2 = new THREE.Color(0x8aa851);
    const dry = new THREE.Color(0x9b9a5c);
    const sand = new THREE.Color(0xcdbb8a);
    const mud = new THREE.Color(0x6f6650);
    const rock = new THREE.Color(0x8a8576);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = shape.height(x, z);
      pos.setY(i, y);
      const n = fbm(x / 22, z / 22, world.seed + 5);
      c.copy(grass).lerp(grass2, n);
      if (fbm(x / 9, z / 9, world.seed + 8) > 0.62) c.lerp(dry, 0.45);
      const dRiver = Math.abs(z - shape.riverCenter(x)) - shape.riverHalfWidth(x);
      if (dRiver < 1.2) c.lerp(sand, THREE.MathUtils.clamp(1 - (dRiver + 0.2) / 1.4, 0, 1));
      if (y < -0.15) c.copy(mud);
      if (y > 3) c.lerp(rock, THREE.MathUtils.clamp((y - 3) / 8, 0, 0.7));
      const out = x < 0 || z < 0 || x > SIZE || z > SIZE;
      if (out) c.multiplyScalar(0.9);
      c.multiplyScalar(0.94 + hash2(Math.round(x * 3), Math.round(z * 3)) * 0.08);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    this.ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    // Far ground so the horizon never shows a hard edge.
    const far = new THREE.Mesh(
      new THREE.RingGeometry(span * 0.6, 3000, 64, 1).rotateX(-Math.PI / 2).translate(SIZE / 2, 1.5, SIZE / 2),
      new THREE.MeshStandardMaterial({ color: 0x6b8a4a, roughness: 1 }),
    );
    this.group.add(far);

    this.waterNormals = waterNormalMap();
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2).translate(SIZE / 2, -0.3, SIZE / 2),
      new THREE.MeshStandardMaterial({
        color: 0x2f6f8f,
        roughness: 0.12,
        metalness: 0.2,
        normalMap: this.waterNormals,
        normalScale: new THREE.Vector2(0.35, 0.35),
        envMapIntensity: 1.1,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.water.receiveShadow = true;
    this.group.add(this.water);

    // Map border.
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.05, 0),
        new THREE.Vector3(SIZE, 0.05, 0),
        new THREE.Vector3(SIZE, 0.05, SIZE),
        new THREE.Vector3(0, 0.05, SIZE),
      ]),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }),
    );
    this.group.add(border);
  }

  update(t: number): void {
    this.waterNormals.offset.set(t * 0.004, t * 0.0025);
  }
}
