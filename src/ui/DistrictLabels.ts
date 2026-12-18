import * as THREE from 'three';
import { districtStats } from '../sim/Districts';
import type { World } from '../world/World';

/** District names floating over the map (district view and district tools). */
export class DistrictLabels {
  private root = document.createElement('div');
  private labels = new Map<number, HTMLDivElement>();
  private centres = new Map<number, THREE.Vector3>();
  private dirty = true;
  private v = new THREE.Vector3();
  visible = false;

  constructor(private world: World, private camera: THREE.Camera) {
    this.root.id = 'district-labels';
    document.body.prepend(this.root); // below all panels and windows
    const mark = () => (this.dirty = true);
    world.events.on('districtsChanged', mark);
    world.events.on('worldReset', mark);
    world.events.on('monthPassed', mark);
  }

  /** Call after renaming a district. */
  refresh(): void {
    this.dirty = true;
  }

  private rebuild(): void {
    this.dirty = false;
    const stats = districtStats(this.world);
    this.centres.clear();
    for (const d of this.world.districts) {
      const s = stats.get(d.id);
      if (!s || !s.cells) continue;
      this.centres.set(d.id, new THREE.Vector3(s.cx, 1.5, s.cz));
      let el = this.labels.get(d.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'district-label';
        this.root.append(el);
        this.labels.set(d.id, el);
      }
      el.style.borderColor = `#${d.color.toString(16).padStart(6, '0')}`;
      el.innerHTML = `<b></b><small></small>`;
      (el.firstChild as HTMLElement).textContent = d.name;
      (el.lastChild as HTMLElement).textContent = s.population > 0 ? `${Math.round(s.population).toLocaleString('de-DE')} Einw.` : '';
    }
    for (const [id, el] of this.labels) {
      if (!this.centres.has(id)) {
        el.remove();
        this.labels.delete(id);
      }
    }
  }

  update(): void {
    this.root.style.display = this.visible ? '' : 'none';
    if (!this.visible) return;
    if (this.dirty) this.rebuild();
    const wdt = window.innerWidth;
    const hgt = window.innerHeight;
    for (const [id, el] of this.labels) {
      const c = this.centres.get(id)!;
      this.v.copy(c).project(this.camera);
      const on = this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      el.style.display = on ? '' : 'none';
      if (on) el.style.transform = `translate(${((this.v.x + 1) / 2) * wdt}px, ${((1 - this.v.y) / 2) * hgt}px) translate(-50%, -50%)`;
    }
  }
}
