import './ui/style.css';
import * as THREE from 'three';
import { World } from './world/World';
import { generateMap } from './world/MapGen';
import { START_MONEY } from './world/constants';
import { recomputeRoadAccess } from './roads/Roads';
import { Simulation } from './sim/Simulation';
import { Renderer, Quality } from './render/Renderer';
import { TerrainRenderer } from './render/TerrainRenderer';
import { TreeRenderer } from './render/TreeRenderer';
import { RoadRenderer } from './render/RoadRenderer';
import { BuildingRenderer } from './render/BuildingRenderer';
import { ZoneRenderer } from './render/ZoneRenderer';
import { OverlayRenderer } from './render/OverlayRenderer';
import { PreviewRenderer } from './render/PreviewRenderer';
import { CarRenderer } from './render/CarRenderer';
import { TransitRenderer } from './render/TransitRenderer';
import { FireRenderer } from './render/FireRenderer';
import { DistrictLabels } from './ui/DistrictLabels';
import * as Districts from './sim/Districts';
import { addOutsideConnection } from './sim/Freight';
import * as TransitSim from './sim/Transit';
import { Tools } from './input/Tools';
import { UI } from './ui/UI';
import { deserialize, hasSave, loadFromStorage, saveToStorage, serialize } from './core/SaveLoad';
import * as Actions from './world/Actions';
import { updateUtilities } from './sim/Services';
import { updateLandValue } from './sim/LandValue';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;
// iPads (also those reporting as "Macintosh") get high quality with a lighter setup; phones start on low.
const touchDevice = navigator.maxTouchPoints > 1 || window.matchMedia('(pointer: coarse)').matches;
const shortSide = Math.min(screen.width, screen.height, window.innerWidth, window.innerHeight);
const isPhone = touchDevice && shortSide < 600;
const quality = (params.get('quality') ?? localStorage.getItem('citybuilder.quality') ?? (isPhone ? 'low' : 'high')) as Quality;
const PENDING = 'citybuilder.pendingLoad';
/**
 * Emergency save written when the page reloads itself (quality switch, lost graphics context).
 * Kept in localStorage so it also survives when Safari blocks the tab and the game is reopened in a new one.
 */
const RESCUE = 'citybuilder.rescue';
const VIEW = 'citybuilder.view';

const world = new World();
// A pending load from another map seed must use that seed for terrain.
let pending = sessionStorage.getItem(PENDING);
// Removed only once the game is running, so a failed start keeps it for the next try.
const rescue = localStorage.getItem(RESCUE);
if (!pending && rescue) {
  const { at, json } = JSON.parse(rescue) as { at: number; json: string };
  if (Date.now() - at < 60 * 60 * 1000) pending = json;
}
let pendingSeed = seed;
if (pending) pendingSeed = JSON.parse(pending).seed;
generateMap(world, pendingSeed);
world.money = START_MONEY;
if (params.get('sandbox') === '1') {
  world.sandbox = true;
  world.money = 10_000_000;
  world.doctrineUnlocked = true;
}
recomputeRoadAccess(world);
updateLandValue(world);

const sim = new Simulation(world, pendingSeed * 13 + 1);
const app = document.getElementById('app')!;
const r = new Renderer(app, quality, touchDevice);
const terrain = new TerrainRenderer(world);
const trees = new TreeRenderer(world);
const roads = new RoadRenderer(world);
const buildings = new BuildingRenderer(world);
const zones = new ZoneRenderer(world);
const overlay = new OverlayRenderer(world);
const preview = new PreviewRenderer();
const cars = new CarRenderer(world);
const transit = new TransitRenderer(world);
const fires = new FireRenderer(world, (id) => buildings.heightOf(id));
r.scene.add(terrain.group, trees.group, roads.group, buildings.group, zones.mesh, overlay.mesh, preview.mesh, cars.mesh, transit.group, fires.group);
const districtLabels = new DistrictLabels(world, r.cam.camera);
let overlayKind: string = 'none';

if (pending) {
  sessionStorage.removeItem(PENDING);
  deserialize(world, pending);
  addOutsideConnection(world);
  updateUtilities(world);
  updateLandValue(world);
  const view = sessionStorage.getItem(VIEW);
  sessionStorage.removeItem(VIEW);
  if (view) r.cam.setView(JSON.parse(view));
}

/**
 * Restarts the page with the given quality, keeping the city and the camera.
 * Switching the render pipeline in place needs both pipelines in GPU memory for a moment,
 * which makes iPad Safari drop the WebGL context (black screen) – a fresh start avoids that.
 */
function restartWith(q: Quality): void {
  localStorage.setItem('citybuilder.quality', q);
  localStorage.setItem(RESCUE, JSON.stringify({ at: Date.now(), json: serialize(world) }));
  const c = r.cam;
  sessionStorage.setItem(VIEW, JSON.stringify({ x: c.target.x, z: c.target.z, distance: c.goalDistance, yaw: c.yaw, pitch: c.pitch }));
  const next = new URLSearchParams(location.search);
  next.delete('quality');
  next.set('seed', String(world.seed));
  location.search = next.toString();
}

// The GPU dropped our context (out of memory, app switch …): save, then restart on low quality.
r.onContextLost = () => {
  const losses = Number(sessionStorage.getItem('citybuilder.losses') ?? 0) + 1;
  sessionStorage.setItem('citybuilder.losses', String(losses));
  const box = document.createElement('div');
  box.id = 'boot';
  box.innerHTML = losses > 2
    ? '<h1>Grafik nicht verfügbar</h1><div>Safari hat die 3D-Grafik gesperrt. Dein Spiel ist gesichert: diesen Tab schließen und die Seite in einem neuen Tab öffnen.</div>'
    : quality === 'high'
      ? '<h1>Grafikspeicher voll</h1><div>Grafik „Hoch“ war für dieses Gerät gerade zu viel (oft helfen weniger offene Safari-Tabs). Dein Spiel ist gesichert – es startet gleich mit „Niedrig“ neu …</div>'
      : '<h1>Grafikspeicher voll</h1><div>Dein Spiel ist gesichert – es startet gleich mit Grafik „Niedrig“ neu …</div>';
  document.body.append(box);
  localStorage.setItem(RESCUE, JSON.stringify({ at: Date.now(), json: serialize(world) }));
  if (losses <= 2) setTimeout(() => restartWith('low'), 1200);
};
window.setTimeout(() => sessionStorage.removeItem('citybuilder.losses'), 60_000);

let dayMode: 'cycle' | 'day' | 'night' = 'cycle';
let dayTime = 0.38;

const tools = new Tools(world, r.renderer.domElement, r.cam, preview, document.createElement('div'));
const ui = new UI(world, sim, tools, {
  setOverlay(k) {
    overlay.set(k);
    overlayKind = k;
    roads.setTrafficView(k === 'traffic');
    zones.mesh.visible = k === 'none' || k === 'transit';
  },
  save() {
    saveToStorage(world);
    ui.toast('Spielstand gespeichert.', 'good');
  },
  load() {
    if (!hasSave()) return ui.toast('Kein Spielstand gefunden.', 'warn');
    const json = localStorage.getItem('citybuilder.save.v1')!;
    if (JSON.parse(json).seed !== world.seed) {
      sessionStorage.setItem(PENDING, json);
      location.search = `?seed=${JSON.parse(json).seed}`;
      return;
    }
    loadFromStorage(world);
    addOutsideConnection(world);
    updateUtilities(world);
    updateLandValue(world);
    ui.toast('Spielstand geladen.', 'good');
  },
  newGame() {
    location.search = `?seed=${Math.floor(Math.random() * 100000)}${world.sandbox ? '&sandbox=1' : ''}`;
  },
  setQuality(q) {
    restartWith(q);
  },
  setDayMode(m) {
    dayMode = m;
  },
}, quality);
ui.onDistrictsEdited = () => districtLabels.refresh();
// Tools need the real tooltip element owned by the UI.
tools.tooltip = ui.tooltip;
if (!pending) ui.showHelp();

const timer = new THREE.Timer();
timer.connect(document);
let hudTimer = 0;
let elapsed = 0;
function frame(time: number): void {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.1);
  elapsed += dt;
  sim.update(dt);
  r.cam.update(dt);
  if (dayMode === 'cycle') dayTime = (dayTime + (dt * Math.max(sim.speed, 0.25)) / 300) % 1;
  else dayTime = dayMode === 'day' ? 0.42 : 0.92;
  r.setTimeOfDay(dayTime);
  terrain.update(elapsed);
  buildings.update(r.night);
  roads.setNight(r.night);
  zones.update();
  cars.update(dt, sim.speed);
  transit.update(dt, sim.speed);
  fires.update(dt, sim.speed);
  districtLabels.visible = overlayKind === 'districts' || tools.tool.type === 'district';
  // While painting districts, show their colours even without the district view.
  const paintView = tools.tool.type === 'district' && overlayKind === 'none';
  if (paintView !== (overlay.kind === 'districts' && overlayKind === 'none')) {
    overlay.set(paintView ? 'districts' : 'none');
    zones.mesh.visible = !paintView;
  }
  districtLabels.update();
  const showLines = overlayKind === 'transit' || tools.tool.type === 'line';
  if (showLines !== transit.mapVisible) transit.setMapVisible(showLines);
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.25;
    ui.update();
  }
  r.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.getElementById('boot')?.remove();
localStorage.removeItem(RESCUE);

// Debug / test hook.
(window as unknown as Record<string, unknown>).__game = { world, sim, actions: Actions, renderer: r, cars, serialize, ui, tools, transit: TransitSim, districts: Districts, fires };
