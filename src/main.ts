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

const world = new World();
// A pending load from another map seed must use that seed for terrain.
const pending = sessionStorage.getItem(PENDING);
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
r.scene.add(terrain.group, trees.group, roads.group, buildings.group, zones.mesh, overlay.mesh, preview.mesh, cars.mesh, transit.group);
let overlayKind: string = 'none';

if (pending) {
  sessionStorage.removeItem(PENDING);
  deserialize(world, pending);
  addOutsideConnection(world);
  updateUtilities(world);
  updateLandValue(world);
}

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
    localStorage.setItem('citybuilder.quality', q);
    r.setQuality(q);
  },
  setDayMode(m) {
    dayMode = m;
  },
}, quality);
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

// Debug / test hook.
(window as unknown as Record<string, unknown>).__game = { world, sim, actions: Actions, renderer: r, cars, serialize, ui, tools, transit: TransitSim };
