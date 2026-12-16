import * as THREE from 'three';
import { SIZE } from '../world/constants';

/** RTS-style orbit camera: WASD/arrows pan, Q/E rotate, wheel zoom, right-drag rotate, middle-drag pan. */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  target = new THREE.Vector3(SIZE / 2, 0, SIZE / 2);
  distance = 70;
  yaw = Math.PI * 0.25;
  pitch = 0.95;
  private keys = new Set<string>();
  private drag: { button: number; x: number; y: number } | null = null;
  goalDistance = this.distance;

  constructor(dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.3, 2000);
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.goalDistance = THREE.MathUtils.clamp(this.goalDistance * Math.pow(1.0015, e.deltaY), 8, 220);
    }, { passive: false });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 1 || e.button === 2) this.drag = { button: e.button, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      if (this.drag.button === 2) {
        this.yaw -= dx * 0.006;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.25, 1.45);
      } else {
        this.pan(-dx * this.distance * 0.0016, dy * this.distance * 0.0016);
      }
    });
    window.addEventListener('pointerup', () => (this.drag = null));
  }

  setView(v: { x?: number; z?: number; distance?: number; yaw?: number; pitch?: number }): void {
    if (v.x !== undefined) this.target.x = v.x;
    if (v.z !== undefined) this.target.z = v.z;
    if (v.distance !== undefined) this.distance = this.goalDistance = v.distance;
    if (v.yaw !== undefined) this.yaw = v.yaw;
    if (v.pitch !== undefined) this.pitch = v.pitch;
  }

  pan(right: number, forward: number): void {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    this.target.x += Math.cos(this.yaw) * right + fx * forward;
    this.target.z += -Math.sin(this.yaw) * right + fz * forward;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -10, SIZE + 10);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -10, SIZE + 10);
  }

  update(dt: number): void {
    const k = this.keys;
    const speed = this.distance * 0.9 * dt;
    if (k.has('w') || k.has('arrowup')) this.pan(0, speed);
    if (k.has('s') || k.has('arrowdown')) this.pan(0, -speed);
    if (k.has('a') || k.has('arrowleft')) this.pan(-speed, 0);
    if (k.has('d') || k.has('arrowright')) this.pan(speed, 0);
    if (k.has('q')) this.yaw += dt * 1.6;
    if (k.has('e')) this.yaw -= dt * 1.6;
    if (k.has('+') || k.has('=')) this.goalDistance = Math.max(8, this.goalDistance * (1 - dt * 1.5));
    if (k.has('-')) this.goalDistance = Math.min(220, this.goalDistance * (1 + dt * 1.5));
    this.distance += (this.goalDistance - this.distance) * Math.min(1, dt * 10);
    const c = this.camera;
    const horiz = Math.cos(this.pitch) * this.distance;
    c.position.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * horiz,
    );
    c.lookAt(this.target);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
