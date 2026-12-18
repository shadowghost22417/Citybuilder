import { formatDate } from '../core/Time';
import { computeBudget, LOAN_MAX, LOAN_STEP, repayLoan, takeLoan } from '../sim/Economy';
import type { Simulation } from '../sim/Simulation';
import { congestion } from '../sim/Traffic';
import { roadCapacity } from '../roads/Roads';
import { BLOCK_INFO, BlockId, DOCTRINE_UNLOCK_POP, HIGHWAY_UNLOCK_POP, UNIVERSITY_UNLOCK_POP, DoctrineReq, ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind, ZONE_INFO, Zone, idx } from '../world/constants';
import { DISTRICT_DOCTRINE, doctrineAvailable, doctrineLabel, marketFactor, monthIndex, planFactor, WEALTH_NAME, wealthOf } from '../sim/Doctrine';
import { TAX_DELTA_MAX, districtById, districtStats, removeDistrict } from '../sim/Districts';
import type { DistrictDoctrine } from '../world/World';
import { blockCost } from '../world/Actions';
import { carShare } from '../sim/Traffic';
import { avgLandValue } from '../zones/Growth';
import type { Building, World } from '../world/World';
import type { OverlayKind } from '../render/OverlayRenderer';
import { ToolId, Tools, toolKey } from '../input/Tools';
import { growCapacity } from '../buildings/Catalog';
import { TRANSIT_INFO, TransitMode, WALK_RADIUS, lineCapacity, lineName, removeLine, setVehicles, transitBudget, transitRiders } from '../sim/Transit';

const eur = (v: number) => `${Math.round(v).toLocaleString('de-DE')} €`;
const pct = (v: number) => `${Math.round(v * 100)} %`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

interface ToolDef { tool: ToolId; icon: string; label: string; title: string; swatch?: number; doctrine?: DoctrineReq; minPop?: number }
interface Category { id: string; icon: string; label: string; tools: ToolDef[] }

export interface UICallbacks {
  setOverlay(k: OverlayKind): void;
  save(): void;
  load(): void;
  newGame(): void;
  setQuality(q: 'high' | 'low'): void;
  setDayMode(m: 'cycle' | 'day' | 'night'): void;
}

export class UI {
  private top = el('div', 'panel');
  private toolbar = el('div', 'panel');
  private side = el('div', 'panel');
  private menu = el('div', 'panel');
  private info = el('div', 'panel window');
  private budget = el('div', 'panel window');
  private doctrineWin = el('div', 'panel window');
  private linesWin = el('div', 'panel window');
  private districtsWin = el('div', 'panel window');
  private flyout = el('div', 'panel');
  private categories: Category[] = [];
  private openCategory: string | null = null;
  private categoryButtons = new Map<string, HTMLButtonElement>();
  private toolDefs = new Map<string, ToolDef>();
  private help = el('div', 'panel window');
  private legend = el('div', 'panel');
  /** Context buttons for touch: rotate, confirm, cancel (keyboard-free play). */
  private actions = el('div', 'panel');
  private actRotate = el('button', 'tool', '↻<small>Drehen</small>');
  private actOk = el('button', 'tool ok', '✓<small>Bauen</small>');
  private actCancel = el('button', 'tool', '✕<small>Abbrechen</small>');
  readonly tooltip = el('div');
  private toasts = el('div');
  private toolButtons = new Map<string, HTMLButtonElement>();
  private overlayButtons = new Map<OverlayKind, HTMLButtonElement>();
  private speedButtons: HTMLButtonElement[] = [];
  private selected: { x: number; z: number } | null = null;
  private overlay: OverlayKind = 'none';
  private quality: 'high' | 'low';
  private dayMode: 'cycle' | 'day' | 'night' = 'cycle';
  private firesButton: HTMLButtonElement | null = null;
  /** Called when a district was renamed or recoloured (map labels). */
  onDistrictsEdited: () => void = () => {};

  constructor(private world: World, private sim: Simulation, private tools: Tools, private cb: UICallbacks, quality: 'high' | 'low') {
    this.quality = quality;
    this.top.id = 'topbar';
    this.toolbar.id = 'toolbar';
    this.side.id = 'side';
    this.menu.id = 'menu';
    this.info.id = 'info';
    this.budget.id = 'budget';
    this.doctrineWin.id = 'doctrine';
    this.linesWin.id = 'lines';
    this.districtsWin.id = 'districts';
    this.flyout.id = 'flyout';
    this.help.id = 'help';
    this.legend.id = 'legend';
    this.tooltip.id = 'tooltip';
    this.toasts.id = 'toasts';
    this.actions.id = 'actions';
    this.actRotate.onclick = () => this.tools.rotate();
    this.actOk.onclick = () => this.tools.confirm();
    this.actCancel.onclick = () => {
      this.tools.cancel();
      if (this.tools.tool.type === 'select') this.closeFlyout();
    };
    this.actions.append(this.actRotate, this.actOk, this.actCancel);
    document.body.append(this.actions, this.linesWin, this.districtsWin, this.flyout, this.doctrineWin, this.top, this.toolbar, this.side, this.menu, this.info, this.budget, this.help, this.legend, this.tooltip, this.toasts);
    this.buildToolbar();
    this.buildSide();
    this.buildMenu();
    this.buildHelp();
    tools.onChange = () => this.syncTools();
    tools.onSelect = (x, z) => {
      this.selected = { x, z };
      this.renderInfo();
    };
    world.events.on('notify', ({ text, kind }) => this.toast(text, kind));
    window.addEventListener('keydown', (e) => this.key(e));
    this.syncTools();
  }

  private buildToolbar(): void {
    const svc = (k: ServiceKind, icon: string, label: string, minPop?: number): ToolDef => ({
      tool: { type: 'service', service: k },
      icon,
      label,
      title: `${SERVICE_INFO[k].name} – ${eur(SERVICE_INFO[k].cost)}, Unterhalt ${eur(SERVICE_INFO[k].upkeep)}/Monat. ${SERVICE_INFO[k].description}`,
      doctrine: SERVICE_INFO[k].doctrine,
      minPop,
    });
    const blk = (id: BlockId, icon: string, label: string): ToolDef => ({
      tool: { type: 'block', block: id },
      icon,
      label,
      title: `${BLOCK_INFO[id].name}: ${BLOCK_INFO[id].floors} Etagen, ${BLOCK_INFO[id].capacity} Bewohner. ${BLOCK_INFO[id].description} (R = drehen)`,
      doctrine: BLOCK_INFO[id].doctrine,
    });
    this.categories = [
      {
        id: 'roads', icon: '🛣️', label: 'Straßen', tools: [
          { tool: { type: 'road', road: RoadType.Street }, icon: '🛣️', label: 'Straße', title: `Straße – ${ROAD_INFO[1].cost} €/Feld, ziehen zum Bauen` },
          { tool: { type: 'road', road: RoadType.Avenue }, icon: '🌳', label: 'Allee', title: `Allee (4 Spuren, mehr Kapazität) – ${ROAD_INFO[2].cost} €/Feld` },
          { tool: { type: 'road', road: RoadType.Highway }, icon: '🛤️', label: 'Autobahn', minPop: HIGHWAY_UNLOCK_POP, title: `Autobahn – ${ROAD_INFO[3].cost} €/Feld, sehr schnell, Auffahrt nur über Alleen, keine Zonen, laut` },
          { tool: { type: 'oneway' }, icon: '⬆️', label: 'Einbahn', title: 'Einbahnstraße: in Fahrtrichtung über bestehende Straßen ziehen (+50 % Kapazität). Gleiche Richtung nochmal = aufheben.' },
        ],
      },
      {
        id: 'zones', icon: '🟩', label: 'Zonen', tools: [
          ...([Zone.ResLow, Zone.ResHigh, Zone.ComLow, Zone.ComHigh, Zone.Ind] as const).map((z) => ({
            tool: { type: 'zone', zone: z } as ToolId,
            icon: '',
            swatch: ZONE_INFO[z].color,
            label: ['W', 'W+', 'G', 'G+', 'I'][z - 1],
            title: `${ZONE_INFO[z].name} – Rechteck ziehen`,
          })),
          { tool: { type: 'zone', zone: Zone.None }, icon: '⬜', label: 'Entz.', title: 'Zonen entfernen' },
        ],
      },
      { id: 'util', icon: '⚡', label: 'Versorgung', tools: [svc('power', '⚡', 'Strom'), svc('water', '💧', 'Wasser')] },
      {
        id: 'blocks', icon: '🏢', label: 'Plattenbau', tools: [
          blk('p5', '🏢', '5 Etagen'),
          blk('p9', '🏬', '9 Etagen'),
          blk('p16', '🏙️', 'Punkthaus'),
          blk('riegel', '🧱', 'Riegel'),
          { tool: { type: 'mikrorayon' }, icon: '🏘️', label: 'Mikrorayon', title: 'Mikrorayon: ganzes Wohnviertel mit Ringstraße, Plattenbauten, Schule, Kaufhalle und Parks auf einmal planen (Rechteck ziehen).', doctrine: 'plan' },
        ],
      },
      {
        id: 'transit', icon: '🚏', label: 'ÖPNV', tools: (['bus', 'tram', 'metro'] as TransitMode[]).map((m) => ({
          tool: { type: 'line', mode: m } as ToolId,
          icon: TRANSIT_INFO[m].icon,
          label: { bus: 'Bus', tram: 'Tram', metro: 'Metro' }[m],
          minPop: TRANSIT_INFO[m].minPop || undefined,
          title: `${TRANSIT_INFO[m].name}-Linie: Haltestellen nacheinander auf Straßen antippen, ✓ = fertig (Rundkurs). Haltestelle ${eur(TRANSIT_INFO[m].stopCost)}${TRANSIT_INFO[m].cellCost ? `, ${m === 'tram' ? 'Gleise' : 'Tunnel'} ${eur(TRANSIT_INFO[m].cellCost)}/Feld` : ''}, Fahrzeug ${eur(TRANSIT_INFO[m].vehicleCost)}, ${TRANSIT_INFO[m].capacity} Fahrgäste/Monat je Fahrzeug.`,
        })),
      },
      {
        id: 'public', icon: '🏫', label: 'Öffentlich', tools: [
          svc('park', '🌲', 'Park'),
          svc('school', '🏫', 'Schule'),
          svc('university', '🎓', 'Uni', UNIVERSITY_UNLOCK_POP),
          svc('store', '🛒', 'Kaufhalle'),
        ],
      },
      { id: 'safety', icon: '🚒', label: 'Dienste', tools: [svc('police', '🚓', 'Polizei'), svc('fire', '🚒', 'Feuerwehr'), svc('hospital', '🏥', 'Klinik')] },
      {
        id: 'districts', icon: '🗺️', label: 'Bezirke', tools: [
          { tool: { type: 'district', action: 'new' }, icon: '🗺️', label: 'Neu', title: 'Neuer Bezirk: Rechteck über ein Viertel ziehen. Regeln im Menü „Bezirke“.' },
          { tool: { type: 'district', action: 'paint' }, icon: '🖌️', label: 'Erweitern', title: 'Bezirk erweitern: im Bezirk beginnen und ziehen.' },
          { tool: { type: 'district', action: 'erase' }, icon: '🧽', label: 'Entfernen', title: 'Flächen aus Bezirken entfernen.' },
        ],
      },
      {
        id: 'landmarks', icon: '🏛️', label: 'Wahrzeichen', tools: [
          svc('kombinat', '🏭', 'Kombinat'),
          svc('kulturpalast', '🎭', 'Kulturpalast'),
          svc('boerse', '💹', 'Börse'),
          svc('bigpark', '🌳', 'Stadtpark'),
        ],
      },
    ];
    const direct = (d: ToolDef) => {
      const b = el('button', 'tool', `${d.icon}<small>${d.label}</small>`);
      b.title = d.title;
      b.onclick = () => {
        this.closeFlyout();
        this.tools.setTool(d.tool);
      };
      this.toolButtons.set(toolKey(d.tool), b);
      return b;
    };
    const g1 = el('div', 'group');
    g1.append(direct({ tool: { type: 'select' }, icon: '🖱️', label: 'Info', title: 'Auswählen / Infos (Esc)' }));
    this.toolbar.append(g1);
    const g2 = el('div', 'group');
    for (const c of this.categories) {
      const b = el('button', 'tool', `${c.icon}<small>${c.label}</small>`);
      b.title = c.label;
      b.onclick = () => (this.openCategory === c.id ? this.closeFlyout() : this.showFlyout(c.id));
      this.categoryButtons.set(c.id, b);
      g2.append(b);
      for (const t of c.tools) this.toolDefs.set(toolKey(t.tool), t);
    }
    this.toolbar.append(g2);
    const g3 = el('div', 'group');
    g3.append(direct({ tool: { type: 'bulldoze' }, icon: '🚜', label: 'Abriss', title: 'Abriss (B) – Rechteck ziehen' }));
    this.toolbar.append(g3);
  }

  private showFlyout(id: string): void {
    const cat = this.categories.find((c) => c.id === id)!;
    this.openCategory = id;
    this.flyout.innerHTML = '';
    for (const d of cat.tools) {
      const b = el('button', 'tool');
      b.title = d.title;
      b.innerHTML = d.swatch !== undefined ? `<span class="swatch" style="background:#${d.swatch.toString(16).padStart(6, '0')}"></span><small>${d.label}</small>` : `${d.icon}<small>${d.label}</small>`;
      b.dataset.key = toolKey(d.tool);
      b.onclick = () => {
        if (!this.unlocked(d)) {
          if (d.minPop) {
            this.toast(`${d.label}: ab ${d.minPop.toLocaleString('de-DE')} Einwohnern`, 'warn');
            return;
          }
          this.toast(d.doctrine === 'plan' ? `${d.label}: braucht Doktrin „Plan“ (Menü Doktrin)` : `${d.label}: braucht Doktrin „Markt“ (Menü Doktrin)`, 'warn');
          return;
        }
        this.tools.setTool(d.tool);
      };
      this.toolButtons.set(toolKey(d.tool), b);
      this.flyout.append(b);
    }
    this.flyout.style.display = 'flex';
    this.syncTools();
  }

  private closeFlyout(): void {
    this.openCategory = null;
    this.flyout.style.display = 'none';
    this.syncTools();
  }

  private buildSide(): void {
    const defs: [OverlayKind, string, string][] = [
      ['traffic', '🚦', 'Verkehr'],
      ['landValue', '💰', 'Landwert'],
      ['pollution', '🏭', 'Umwelt'],
      ['power', '⚡', 'Strom'],
      ['water', '💧', 'Wasser'],
      ['transit', '🚏', 'ÖPNV'],
      ['crime', '🚓', 'Krimin.'],
      ['fire', '🚒', 'Feuer'],
      ['health', '🏥', 'Gesundh.'],
      ['education', '🎓', 'Bildung'],
      ['districts', '🗺️', 'Bezirke'],
    ];
    for (const [k, icon, label] of defs) {
      const b = el('button', 'tool', `${icon}<small>${label}</small>`);
      b.title = `Ansicht: ${label}`;
      b.onclick = () => this.setOverlay(this.overlay === k ? 'none' : k);
      this.overlayButtons.set(k, b);
      this.side.append(b);
    }
  }

  setOverlay(k: OverlayKind): void {
    this.overlay = k;
    for (const [kk, b] of this.overlayButtons) b.classList.toggle('active', kk === k);
    this.cb.setOverlay(k);
    const legends: Partial<Record<OverlayKind, string>> = {
      traffic: '<b>Verkehr</b><div class="grad" style="background:linear-gradient(90deg,#33bf4d,#f2cc33,#f27326,#e6261f)"></div>frei → Stau',
      landValue: '<b>Landwert</b><div class="grad" style="background:linear-gradient(90deg,#d73027,#fee08b,#1a9850)"></div>niedrig → hoch',
      pollution: '<b>Verschmutzung</b><div class="grad" style="background:linear-gradient(90deg,#1a9850,#fee08b,#d73027)"></div>sauber → verschmutzt',
      power: '<b>Strom</b><br>Gelb = versorgt. Leitungen laufen unter Straßen.',
      water: '<b>Wasser</b><br>Blau = versorgt. Rohre laufen unter Straßen.',
      transit: '<b>ÖPNV</b><br>Linien in ihrer Farbe, Haltestellen weiß.<br>Details im Menü „Linien“.',
      crime: '<b>Kriminalität</b><div class="grad" style="background:linear-gradient(90deg,#fee08b,#d73027)"></div>wenig → viel · <span style="color:#6f9bff">Blau</span> = Polizeischutz',
      fire: '<b>Feuerwehr</b><br><span style="color:#ff9a5a">Orange</span> = geschützt. Ohne Schutz brennen Gebäude ab.',
      health: '<b>Gesundheit</b><br><span style="color:#ff7c94">Rosa</span> = Krankenhaus in der Nähe.',
      education: '<b>Bildung</b><br><span style="color:#b08cff">Lila</span> = Schule · <span style="color:#ffc94a">Gold</span> = Universität',
      districts: '<b>Bezirke</b><br>Eigene Regeln je Viertel – Menü „Bezirke“.',
    };
    this.legend.innerHTML = legends[k] ?? '';
    this.legend.style.display = legends[k] ? 'block' : 'none';
  }

  private buildMenu(): void {
    const mk = (label: string, title: string, fn: () => void) => {
      const b = el('button', '', label);
      b.title = title;
      b.onclick = fn;
      this.menu.append(b);
      return b;
    };
    mk('📊 Haushalt', 'Steuern, Kredite, Bilanz', () => this.toggle(this.budget, () => this.renderBudget()));
    mk('🏛️ Doktrin', 'Plan oder Markt – Fünfjahresplan', () => this.toggle(this.doctrineWin, () => this.renderDoctrine()));
    mk('🚏 Linien', 'Bus, Straßenbahn, Metro', () => this.toggle(this.linesWin, () => this.renderLines()));
    mk('🗺️ Bezirke', 'Bezirke mit eigenen Regeln', () => this.toggle(this.districtsWin, () => this.renderDistricts()));
    mk('💾 Speichern', 'Im Browser speichern', () => this.cb.save());
    mk('📂 Laden', 'Spielstand laden', () => this.cb.load());
    mk('✨ Neu', 'Neue Karte', () => confirm('Neue Stadt beginnen? Ungespeicherter Fortschritt geht verloren.') && this.cb.newGame());
    const q = mk('', 'Grafikqualität', () => {
      this.quality = this.quality === 'high' ? 'low' : 'high';
      this.cb.setQuality(this.quality);
      q.textContent = this.quality === 'high' ? '🎨 Grafik: Hoch' : '🎨 Grafik: Niedrig';
    });
    q.textContent = this.quality === 'high' ? '🎨 Grafik: Hoch' : '🎨 Grafik: Niedrig';
    const modes = { cycle: '🌗 Tag/Nacht', day: '☀️ Immer Tag', night: '🌙 Immer Nacht' } as const;
    const d = mk(modes.cycle, 'Tageszeit', () => {
      this.dayMode = this.dayMode === 'cycle' ? 'day' : this.dayMode === 'day' ? 'night' : 'cycle';
      d.textContent = modes[this.dayMode];
      this.cb.setDayMode(this.dayMode);
    });
    const fires = mk('', 'Brände an/aus', () => {
      this.world.fires = !this.world.fires;
      fires.textContent = this.world.fires ? '🔥 Brände: An' : '🔥 Brände: Aus';
    });
    fires.textContent = this.world.fires ? '🔥 Brände: An' : '🔥 Brände: Aus';
    this.firesButton = fires;
    mk('❔', 'Hilfe', () => this.toggle(this.help));
  }

  private buildHelp(): void {
    this.help.innerHTML = `
      <h3>Willkommen, Bürgermeister! <button data-close>×</button></h3>
      <p>Baue eine Stadt – als glitzernde <b>Metropole</b> oder als gewaltige <b>Planstadt</b>.</p>
      <p><b>Los geht's:</b> 1) Straßen ziehen 🛣️ · 2) Zonen entlang der Straßen ausweisen (Wohnen, Gewerbe, Industrie) ·
      3) Kraftwerk ⚡ und Wasserpumpe 💧 (am Fluss) bauen – Leitungen laufen automatisch unter den Straßen.</p>
      <p>Ab ${DOCTRINE_UNLOCK_POP.toLocaleString('de-DE')} Einwohnern wählst du die <b>Stadtdoktrin</b> 🏛️: <b>Plan</b> (Plattenbau-Riegel, Mikrorayons, Kombinate, Fünfjahresplan, kaum Autos)
      oder <b>Markt</b> (Wolkenkratzer, Börse, Luxusviertel – aber Arm und Reich). Einfache Plattenbauten 🏢 gehen immer.</p>
      <p>Behalte die <b>Nachfrage-Balken</b> (W/G/I) oben im Blick. Staus 🚦 machen Bewohner unglücklich – baue Alleen und alternative Routen.
      Parks und Wasserlage erhöhen den Landwert – so wachsen Gebäude auf Stufe 2 und 3.</p>
      <p><b>Dienste</b> 🚒: Polizei senkt Kriminalität, die Feuerwehr löscht Brände (ohne sie brennen Häuser ab), Krankenhäuser und die Uni machen Bewohner zufriedener.
      <b>Bezirke</b> 🗺️: Viertel abgrenzen und eigene Regeln geben – eigene Doktrin, Hochhausverbot, Autoarm, Steuern. Die Ansichten rechts zeigen Abdeckung und Probleme.</p>
      <p><b>iPad / Touch:</b> 1 Finger ziehen = bauen (im Info-Werkzeug: Karte schieben) · 2 Finger: schieben, auseinanderziehen = zoomen, drehen = Blick drehen ·
      3 Finger hoch/runter = neigen · Gebäude: antippen zeigt Vorschau, nochmal tippen oder ✓ baut · ↻ dreht Plattenbauten · ✕ bricht ab.</p>
      <p><b>Tastatur/Maus:</b> <kbd>WASD</kbd> bewegen · <kbd>Q</kbd>/<kbd>E</kbd> drehen · <kbd>Mausrad</kbd> zoomen · <kbd>Rechte Maustaste</kbd> drehen/neigen ·
      <kbd>Mittlere Maustaste</kbd> verschieben · <kbd>R</kbd> Gebäude drehen · <kbd>Leertaste</kbd> Pause · <kbd>1</kbd>–<kbd>3</kbd> Tempo · <kbd>B</kbd> Abriss · <kbd>Esc</kbd> Auswahl</p>
      <button class="btn" data-close>Los geht's!</button>`;
    this.help.querySelectorAll('[data-close]').forEach((b) => ((b as HTMLElement).onclick = () => this.help.classList.remove('open')));
  }

  showHelp(): void {
    this.help.classList.add('open');
  }

  private toggle(w: HTMLElement, render?: () => void): void {
    w.classList.toggle('open');
    if (w.classList.contains('open')) render?.();
  }

  private key(e: KeyboardEvent): void {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.key === ' ') {
      e.preventDefault();
      this.setSpeed(this.sim.speed === 0 ? (this.lastSpeed || 1) : 0);
    } else if (e.key === '1' || e.key === '2' || e.key === '3') this.setSpeed([1, 2, 4][+e.key - 1]);
    else if (e.key === 'Escape') {
      this.tools.setTool({ type: 'select' });
      this.closeFlyout();
      this.info.classList.remove('open');
      this.selected = null;
    } else if (e.key.toLowerCase() === 'b') this.tools.setTool({ type: 'bulldoze' });
  }

  private lastSpeed = 1;
  setSpeed(s: number): void {
    if (s > 0) this.lastSpeed = s;
    this.sim.speed = s;
  }

  private unlocked(d: ToolDef): boolean {
    if (d.minPop && !this.world.sandbox && this.world.stats.population < d.minPop) return false;
    return doctrineAvailable(this.world, d.doctrine);
  }

  private syncTools(): void {
    const k = toolKey(this.tools.tool);
    for (const [kk, b] of this.toolButtons) {
      b.classList.toggle('active', kk === k);
      const def = this.toolDefs.get(kk);
      b.classList.toggle('locked', !!def && !this.unlocked(def));
    }
    for (const c of this.categories) {
      const active = c.tools.some((t) => toolKey(t.tool) === k);
      this.categoryButtons.get(c.id)?.classList.toggle('active', active || this.openCategory === c.id);
    }
    const t = this.tools.tool.type;
    this.actRotate.style.display = t === 'block' ? '' : 'none';
    this.actOk.style.display = this.tools.canConfirm() ? '' : 'none';
    this.actCancel.style.display = t !== 'select' ? '' : 'none';
    this.actions.style.display = t !== 'select' ? 'flex' : 'none';
  }

  toast(text: string, kind: 'info' | 'warn' | 'good' = 'info'): void {
    // Avoid spamming the same message.
    for (const t of this.toasts.children) if (t.textContent === text) return;
    const t = el('div', `toast ${kind}`, '');
    t.textContent = text;
    this.toasts.append(t);
    setTimeout(() => t.remove(), 4000);
  }

  /** Refresh the HUD (called a few times per second). */
  update(): void {
    const w = this.world;
    const s = w.stats;
    const delta = s.income - s.expenses;
    const bar = (v: number, color: string, label: string) => {
      const h = Math.abs(v) * 50;
      const style = v >= 0 ? `bottom:50%;height:${h}%;background:${color}` : `top:50%;bottom:auto;height:${h}%;background:${color};opacity:.45`;
      return `<div class="bar" data-label="${label}"><div class="mid"></div><span style="${style}"></span></div>`;
    };
    if (!this.top.dataset.built) {
      this.top.dataset.built = '1';
      this.top.innerHTML = `
        <div class="stat"><small>Kasse</small><b id="hud-money"></b></div>
        <div class="stat"><small>Bilanz / Monat</small><b id="hud-delta" class="delta"></b></div>
        <div class="stat"><small>Einwohner</small><b id="hud-pop"></b></div>
        <div class="stat"><small>Zufriedenheit</small><b id="hud-happy"></b></div>
        <div class="stat"><small>Arbeitslos</small><b id="hud-unemp"></b></div>
        <div class="rci" id="hud-rci" title="Nachfrage: Wohnen / Gewerbe / Industrie"></div>
        <div class="stat" id="hud-doc-wrap" title="Stadtdoktrin"><small>Doktrin</small><b id="hud-doc"></b></div>
        <div class="stat"><small id="hud-date"></small><div class="speed" id="hud-speed"></div></div>`;
      const sp = this.top.querySelector('#hud-speed')!;
      for (const [label, v] of [['⏸', 0], ['▶', 1], ['▶▶', 2], ['▶▶▶', 4]] as const) {
        const b = el('button', '', label);
        b.onclick = () => this.setSpeed(v);
        b.dataset.speed = String(v);
        sp.append(b);
        this.speedButtons.push(b);
      }
    }
    const q = (id: string) => this.top.querySelector(`#${id}`) as HTMLElement;
    q('hud-money').textContent = eur(w.money);
    q('hud-money').style.color = w.money < 0 ? 'var(--bad)' : '';
    const d = q('hud-delta');
    d.textContent = `${delta >= 0 ? '+' : ''}${eur(delta)}`;
    d.className = `delta ${delta >= 0 ? 'pos' : 'neg'}`;
    q('hud-pop').textContent = s.population.toLocaleString('de-DE');
    q('hud-happy').textContent = s.population > 0 ? pct(s.happiness) : '–';
    q('hud-unemp').textContent = s.workers > 0 ? pct(Math.max(0, 1 - s.employed / s.workers)) : '–';
    q('hud-date').textContent = formatDate(w.day);
    q('hud-rci').innerHTML = bar(w.demand.res, '#5cc85c', 'W') + bar(w.demand.com, '#4f8ff0', 'G') + bar(w.demand.ind, '#e0b23a', 'I');
    for (const b of this.speedButtons) b.classList.toggle('active', Number(b.dataset.speed) === this.sim.speed);
    const doc = q('hud-doc');
    doc.textContent = w.doctrineUnlocked ? doctrineLabel(w.doctrine) : '🔒';
    doc.style.color = w.doctrine <= -30 ? '#ff8a7a' : w.doctrine >= 30 ? '#7ab8ff' : '';
    q('hud-doc-wrap').onclick = () => this.toggle(this.doctrineWin, () => this.renderDoctrine());
    if (this.doctrineWin.classList.contains('open')) this.renderDoctrineNumbers();
    this.syncTools();
    if (this.info.classList.contains('open')) this.renderInfo();
    if (this.budget.classList.contains('open')) this.renderBudgetNumbers();
    if (this.linesWin.classList.contains('open')) this.renderLineNumbers();
    if (this.districtsWin.classList.contains('open')) this.renderDistrictNumbers();
    if (this.firesButton) this.firesButton.textContent = w.fires ? '🔥 Brände: An' : '🔥 Brände: Aus';
  }

  private renderDistricts(): void {
    const w = this.world;
    const locked = !w.doctrineUnlocked;
    const docOpt = (v: DistrictDoctrine, label: string, cur: DistrictDoctrine) =>
      `<option value="${v}" ${v === cur ? 'selected' : ''} ${locked && v !== 'stadt' ? 'disabled' : ''}>${label}</option>`;
    const rows = w.districts.map((d) => `
      <div class="district-row" data-d="${d.id}">
        <div class="row"><span><i class="dot" style="background:#${d.color.toString(16).padStart(6, '0')}"></i><input class="dname" data-name="${d.id}" maxlength="24"></span>
          <span><button class="btn mini" data-ext="${d.id}" title="Bezirk erweitern">🖌️</button> <button class="btn mini" data-deld="${d.id}" title="Bezirk auflösen">🗑️</button></span></div>
        <div class="row"><span>Doktrin</span><select data-doc="${d.id}">
          ${docOpt('stadt', 'wie die Stadt', d.policy.doctrine)}${docOpt('plan', '◀ Plan', d.policy.doctrine)}${docOpt('markt', 'Markt ▶', d.policy.doctrine)}</select></div>
        <div class="row"><label><input type="checkbox" data-ban="${d.id}" ${d.policy.highriseBan ? 'checked' : ''}> Hochhausverbot</label>
          <label><input type="checkbox" data-car="${d.id}" ${d.policy.carLimit ? 'checked' : ''}> Autoarm</label></div>
        <div class="row"><span>Steuern</span><span><input type="range" min="${-TAX_DELTA_MAX}" max="${TAX_DELTA_MAX}" step="1" value="${d.policy.taxDelta}" data-tax="${d.id}"> <b data-taxv="${d.id}"></b></span></div>
        <div class="row"><span data-st="${d.id}"></span></div>
      </div>`).join('<hr>');
    this.districtsWin.innerHTML = `<h3>🗺️ Bezirke <button data-close>×</button></h3>
      ${rows || '<p>Noch keine Bezirke. Unten unter <b>🗺️ Bezirke</b> „Neu“ wählen und ein Rechteck über ein Viertel ziehen.</p>'}
      <p style="color:var(--muted);margin-bottom:0">${locked ? `🔒 Eigene Doktrin pro Bezirk ab ${DOCTRINE_UNLOCK_POP.toLocaleString('de-DE')} Einwohnern. ` : ''}Eigene Doktrin = mindestens ±${DISTRICT_DOCTRINE} im Bezirk: z. B. eine Plattenbau-Siedlung in der Marktstadt oder ein Bankenviertel in der Planstadt.
      Hochhausverbot: Gebäude bleiben bei Stufe 2, keine Plattenbauten über 5 Etagen. Autoarm: halb so viele Autos, mehr ÖPNV und Fußwege.</p>`;
    (this.districtsWin.querySelector('[data-close]') as HTMLElement).onclick = () => this.districtsWin.classList.remove('open');
    const byId = (el: HTMLElement, key: string) => districtById(w, Number(el.dataset[key]));
    const changed = () => {
      w.events.emit('districtsChanged');
      this.onDistrictsEdited();
    };
    this.districtsWin.querySelectorAll<HTMLInputElement>('input[data-name]').forEach((inp) => {
      const d = byId(inp, 'name');
      inp.value = d?.name ?? '';
      inp.onchange = () => {
        if (d && inp.value.trim()) d.name = inp.value.trim();
        changed();
      };
    });
    this.districtsWin.querySelectorAll<HTMLSelectElement>('select[data-doc]').forEach((sel) => {
      sel.onchange = () => {
        const d = byId(sel, 'doc');
        if (d) d.policy.doctrine = sel.value as DistrictDoctrine;
        changed();
      };
    });
    this.districtsWin.querySelectorAll<HTMLInputElement>('input[data-ban]').forEach((c) => (c.onchange = () => {
      const d = byId(c, 'ban');
      if (d) d.policy.highriseBan = c.checked;
      changed();
    }));
    this.districtsWin.querySelectorAll<HTMLInputElement>('input[data-car]').forEach((c) => (c.onchange = () => {
      const d = byId(c, 'car');
      if (d) d.policy.carLimit = c.checked;
      changed();
    }));
    this.districtsWin.querySelectorAll<HTMLInputElement>('input[data-tax]').forEach((inp) => (inp.oninput = () => {
      const d = byId(inp, 'tax');
      if (d) d.policy.taxDelta = Number(inp.value);
      this.renderDistrictNumbers();
    }));
    this.districtsWin.querySelectorAll<HTMLElement>('[data-ext]').forEach((b) => (b.onclick = () => {
      this.tools.activeDistrict = Number(b.dataset.ext);
      this.districtsWin.classList.remove('open');
      this.tools.setTool({ type: 'district', action: 'paint' });
    }));
    this.districtsWin.querySelectorAll<HTMLElement>('[data-deld]').forEach((b) => (b.onclick = () => {
      const d = byId(b, 'deld');
      if (d && confirm(`Bezirk „${d.name}“ auflösen? Die Gebäude bleiben stehen.`)) {
        removeDistrict(w, d.id);
        this.renderDistricts();
      }
    }));
    this.renderDistrictNumbers();
  }

  private renderDistrictNumbers(): void {
    const w = this.world;
    const stats = districtStats(w);
    for (const d of w.districts) {
      const st = this.districtsWin.querySelector(`[data-st="${d.id}"]`) as HTMLElement | null;
      if (!st) return this.renderDistricts();
      const s = stats.get(d.id)!;
      st.textContent = `👥 ${Math.round(s.population).toLocaleString('de-DE')} · 💼 ${Math.round(s.jobs).toLocaleString('de-DE')} · 🙂 ${s.population ? pct(s.happiness) : '–'} · 🚓 ${s.population ? pct(s.crime) : '–'}`;
      const tv = this.districtsWin.querySelector(`[data-taxv="${d.id}"]`) as HTMLElement | null;
      if (tv) tv.textContent = `${d.policy.taxDelta > 0 ? '+' : ''}${d.policy.taxDelta} %`;
    }
    if (this.districtsWin.querySelectorAll('[data-st]').length !== w.districts.length) this.renderDistricts();
  }

  private renderLines(): void {
    const w = this.world;
    const rows = w.lines.map((l) => `
      <div class="line-row" data-line="${l.id}">
        <div class="row"><span><i class="dot" style="background:#${l.color.toString(16).padStart(6, '0')}"></i>${TRANSIT_INFO[l.mode].icon} <b>${lineName(l)}</b> · ${l.stops.length} Halt. · ${l.path.length} Felder</span>
          <button class="btn mini" data-del="${l.id}" title="Linie einstellen">🗑️</button></div>
        <div class="row"><span>Fahrzeuge</span><span><button class="btn mini" data-veh="${l.id}" data-d="-1">−</button> <b data-vn="${l.id}"></b> <button class="btn mini" data-veh="${l.id}" data-d="1">+</button></span></div>
        <div class="row"><span>Fahrgäste / Monat</span><span data-rid="${l.id}"></span></div>
        <div class="meter"><i data-load="${l.id}"></i></div>
      </div>`).join('<hr>');
    this.linesWin.innerHTML = `<h3>🚏 ÖPNV-Linien <button data-close>×</button></h3>
      <div id="lines-sum"></div>
      ${rows || '<p>Noch keine Linien. Unten unter <b>🚏 ÖPNV</b> Bus, Straßenbahn oder Metro wählen und Haltestellen auf Straßen antippen.</p>'}
      <p style="color:var(--muted);margin-bottom:0">Pendler ohne Auto nutzen Linien mit Haltestellen bis ${WALK_RADIUS} Felder von Wohnung und Arbeit (1 Umstieg möglich). Autofahrer steigen um, wenn die Bahn schneller ist.</p>`;
    (this.linesWin.querySelector('[data-close]') as HTMLElement).onclick = () => this.linesWin.classList.remove('open');
    this.linesWin.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => {
      b.onclick = () => {
        const l = w.lines.find((x) => x.id === Number(b.dataset.del));
        if (l && confirm(`${lineName(l)} einstellen? Fahrzeuge werden zum halben Preis verkauft.`)) {
          removeLine(w, l.id);
          this.renderLines();
        }
      };
    });
    this.linesWin.querySelectorAll<HTMLElement>('[data-veh]').forEach((b) => {
      b.onclick = () => {
        const l = w.lines.find((x) => x.id === Number(b.dataset.veh));
        if (!l) return;
        if (!setVehicles(w, l.id, l.vehicles + Number(b.dataset.d))) this.toast('Nicht genug Geld', 'warn');
        this.renderLineNumbers();
      };
    });
    this.renderLineNumbers();
  }

  private renderLineNumbers(): void {
    const w = this.world;
    for (const l of w.lines) {
      const q = (sel: string) => this.linesWin.querySelector(sel) as HTMLElement | null;
      const vn = q(`[data-vn="${l.id}"]`);
      if (!vn) return this.renderLines();
      vn.textContent = String(l.vehicles);
      const cap = lineCapacity(l);
      q(`[data-rid="${l.id}"]`)!.textContent = `${Math.round(l.riders).toLocaleString('de-DE')} / ${cap.toLocaleString('de-DE')}`;
      const load = cap > 0 ? l.riders / cap : 0;
      const bar = q(`[data-load="${l.id}"]`)!;
      bar.style.width = `${Math.min(100, load * 100)}%`;
      bar.style.background = load > 1 ? 'var(--bad)' : load > 0.8 ? 'var(--warn)' : 'var(--good)';
    }
    const tb = transitBudget(w);
    const sum = this.linesWin.querySelector('#lines-sum');
    if (sum) sum.innerHTML = w.lines.length ? `<div class="row"><span>Fahrgäste gesamt</span><b>${Math.round(transitRiders(w)).toLocaleString('de-DE')} / Monat</b></div>
      <div class="row"><span>Fahrkarten − Betrieb</span><b>${eur(tb.fares - tb.upkeep)} / Monat</b></div><hr>` : '';
  }

  private renderInfo(): void {
    const sel = this.selected;
    if (!sel) return;
    const w = this.world;
    const i = idx(sel.x, sel.z);
    const rows: [string, string][] = [];
    let title = 'Freie Fläche';
    const bid = w.bld[i];
    const b: Building | undefined = bid >= 0 ? w.buildings.get(bid) : undefined;
    if (b) {
      const names: Record<string, string> = { res: 'Wohngebäude', com: 'Gewerbe', ind: 'Industrie' };
      title = b.blueprint ? `Plattenbau · ${BLOCK_INFO[b.blueprint].name}` : names[b.kind] ?? SERVICE_INFO[b.kind as ServiceKind].name;
      if (b.zone !== Zone.None) title += b.level >= 4 ? ' · Wolkenkratzer' : ` · Stufe ${b.level}`;
      if (b.zone === Zone.None && !b.blueprint) rows.push(['', `<i>${SERVICE_INFO[b.kind as ServiceKind].description}</i>`]);
      if (b.built < 1) rows.push(['Status', `Im Bau (${pct(b.built)})`]);
      if (['police', 'fire', 'hospital', 'university', 'school'].includes(b.kind) && !b.powered) rows.push(['Strom', '❌ fehlt – ohne Strom keine Wirkung']);
      if (b.kind === 'res') rows.push(['Bewohner', `${Math.round(b.occupants)} / ${b.capacity}`]);
      else if (b.kind !== 'park') rows.push(['Arbeitsplätze', `${Math.round(b.occupants)} / ${b.capacity}`]);
      if (b.kind === 'res' || b.kind === 'com' || b.kind === 'ind') {
        rows.push(['Zufriedenheit', `<span>${pct(b.happiness)}</span>`]);
        rows.push(['Strom', b.powered ? '✅' : '❌ fehlt']);
        rows.push(['Wasser', b.watered ? '✅' : '❌ fehlt']);
        if (b.kind === 'res') {
          rows.push(['Haushalte', WEALTH_NAME[wealthOf(avgLandValue(w, b), b.level)]]);
          rows.push(['Schule', w.education[i] ? '✅' : '– keine in der Nähe']);
          rows.push(['Einkaufen', w.shops[i] ? '✅' : '❌ Mangel – Kaufhalle bauen']);
        }
        if (b.fire) rows.push(['🔥 Brand', w.fireCover[i] ? 'Feuerwehr löscht …' : '❌ keine Feuerwache – brennt ab!']);
        rows.push(['Kriminalität', `${pct(b.crime ?? 0)}${w.police[i] ? ' · 🚓 Polizei' : (b.crime ?? 0) > 0.1 ? ' – Polizeiwache bauen' : ''}`]);
        rows.push(['Feuerwehr', w.fireCover[i] ? '✅' : '❌ kein Brandschutz']);
        if (b.kind === 'res') {
          rows.push(['Krankenhaus', w.health[i] ? '✅' : '– keins in der Nähe']);
          if (w.education[i] & 2) rows.push(['Universität', '✅ 🎓']);
        }
        if (b.kind === 'com') rows.push(['Waren', (b.goods ?? 1) >= 0.5 ? `✅ ${pct(b.goods ?? 1)}` : `❌ ${pct(b.goods ?? 0)} – Industrie oder Außenanbindung fehlt`]);
        if (b.zone !== Zone.None && b.level < 3) {
          const next = growCapacity(b.kind, ZONE_INFO[b.zone as 1].high, b.level + 1, b.w * b.d);
          rows.push(['Nächste Stufe', `ab Landwert ${pct([0, 0.42, 0.62][b.level])} → ${next}`]);
        }
      }
      if (b.kind === 'res') rows.push(['Arbeitsweg', b.commute ? `${b.commute.length} Felder` : b.occupants > 0 ? '❌ kein Arbeitsplatz erreichbar' : '–']);
      if (b.kind === 'res' && b.commute) {
        const car = b.carShare ?? carShare(w);
        const tr = b.transitShare ?? 0;
        const walk = Math.max(0, 1 - car - tr);
        rows.push(['Pendeln', `🚗 ${pct(car)} · 🚏 ${pct(tr)} · 🚶 ${pct(walk)}`]);
        if (b.transitLines?.length) rows.push(['Linien', b.transitLines.map((id) => { const l = w.lines.find((x) => x.id === id); return l ? lineName(l) : ''; }).join(' → ')]);
      }
      if (b.troubled > 0) rows.push(['⚠️ Probleme', `${b.troubled} Monat(e) – Gebäude könnte verlassen werden`]);
    } else if (w.road[i] !== RoadType.None) {
      const t = w.road[i] as RoadType;
      title = ROAD_INFO[t as 1].name + (w.oneway[i] ? ' · Einbahnstraße ' + ['↑ N', '→ O', '↓ S', '← W'][w.oneway[i] - 1] : '');
      rows.push(['Pendler / Monat', Math.round(w.traffic[i]).toLocaleString('de-DE')]);
      const here = w.lines.filter((l) => l.stops.includes(i));
      if (here.length) rows.push(['Haltestelle', here.map((l) => `${TRANSIT_INFO[l.mode].icon} ${lineName(l)}`).join(', ')]);
      if (w.outside.includes(i)) rows.push(['', '<i>🌍 Außenanbindung – Export und Import von Waren</i>']);
      rows.push(['Kapazität', String(Math.round(roadCapacity(w, i)))]);
      if (t === RoadType.Highway) rows.push(['', '<i>Auffahrt nur über Alleen · erschließt keine Grundstücke</i>']);
      rows.push(['Auslastung', pct(congestion(w, i))]);
    } else if (w.zone[i] !== Zone.None) {
      title = `Zone: ${ZONE_INFO[w.zone[i] as 1].name}`;
      if (!w.power[i]) rows.push(['Strom', '❌ fehlt – Kraftwerk bauen']);
      if (!w.water[i]) rows.push(['Wasser', '❌ fehlt – Wasserpumpe bauen']);
    }
    const dist = districtById(w, w.district[i]);
    if (dist) {
      const p = dist.policy;
      const rules = [p.doctrine !== 'stadt' && w.doctrineUnlocked ? (p.doctrine === 'plan' ? 'Plan' : 'Markt') : '', p.highriseBan ? 'Hochhausverbot' : '', p.carLimit ? 'Autoarm' : '', p.taxDelta ? `Steuer ${p.taxDelta > 0 ? '+' : ''}${p.taxDelta} %` : ''].filter(Boolean);
      rows.push(['Bezirk', `<i class="dot" style="background:#${dist.color.toString(16).padStart(6, '0')}"></i>${dist.name}${rules.length ? ' · ' + rules.join(', ') : ''}`]);
    }
    rows.push(['Landwert', pct(w.landValue[i])]);
    rows.push(['Verschmutzung', pct(w.pollution[i])]);
    this.info.innerHTML = `<h3>${title}<button data-close>×</button></h3>` + rows.map(([a, v]) => `<div class="row"><span>${a}</span><span>${v}</span></div>`).join('');
    (this.info.querySelector('[data-close]') as HTMLElement).onclick = () => {
      this.info.classList.remove('open');
      this.selected = null;
    };
    this.info.classList.add('open');
  }

  private renderBudget(): void {
    const w = this.world;
    this.budget.innerHTML = `<h3>Haushalt <button data-close>×</button></h3>
      <div id="bud-numbers"></div><hr>
      ${(['res', 'com', 'ind'] as const).map((k) => `<div class="row"><span>Steuer ${{ res: 'Wohnen', com: 'Gewerbe', ind: 'Industrie' }[k]}</span>
        <span><input type="range" min="0" max="25" step="1" value="${w.taxes[k]}" data-tax="${k}"> <b data-taxv="${k}">${w.taxes[k]} %</b></span></div>`).join('')}
      <hr><div class="row"><span>Kredit</span><b id="bud-loan"></b></div>
      <button class="btn" id="bud-take">+ ${eur(LOAN_STEP)} aufnehmen</button>
      <button class="btn" id="bud-repay">− ${eur(LOAN_STEP)} tilgen</button>`;
    (this.budget.querySelector('[data-close]') as HTMLElement).onclick = () => this.budget.classList.remove('open');
    this.budget.querySelectorAll<HTMLInputElement>('input[data-tax]').forEach((inp) => {
      inp.oninput = () => {
        const k = inp.dataset.tax as 'res' | 'com' | 'ind';
        w.taxes[k] = Number(inp.value);
        (this.budget.querySelector(`[data-taxv=${k}]`) as HTMLElement).textContent = `${inp.value} %`;
        this.renderBudgetNumbers();
      };
    });
    (this.budget.querySelector('#bud-take') as HTMLElement).onclick = () => {
      if (!takeLoan(w)) this.toast(`Kreditlimit erreicht (${eur(LOAN_MAX)})`, 'warn');
      this.renderBudgetNumbers();
    };
    (this.budget.querySelector('#bud-repay') as HTMLElement).onclick = () => {
      if (!repayLoan(w)) this.toast('Nicht genug Geld oder kein Kredit offen', 'warn');
      this.renderBudgetNumbers();
    };
    this.renderBudgetNumbers();
  }

  private renderBudgetNumbers(): void {
    const box = this.budget.querySelector('#bud-numbers');
    if (!box) return;
    const b = computeBudget(this.world);
    const s = this.world.stats;
    const rows: [string, string][] = [
      ['Einnahmen Wohnen', eur(b.incomeRes)],
      ['Einnahmen Gewerbe', eur(b.incomeCom)],
      ['Einnahmen Industrie', eur(b.incomeInd)],
      ...(b.incomeState > 0 ? [['Staatsbetriebe (Plan)', eur(b.incomeState)] as [string, string]] : []),
      ...(b.incomeFinance > 0 ? [['Finanzplatz (Börse)', eur(b.incomeFinance)] as [string, string]] : []),
      ['Handel (Export − Import)', `${b.trade >= 0 ? '' : '−'}${eur(Math.abs(b.trade))}`],
      ...(b.fares > 0 || b.transit > 0 ? [['ÖPNV Fahrkarten', eur(b.fares)] as [string, string], ['ÖPNV Betrieb', `−${eur(b.transit)}`] as [string, string]] : []),
      ['Unterhalt Straßen', `−${eur(b.roads)}`],
      ['Unterhalt Versorgung', `−${eur(b.services)}`],
      ['Kreditzinsen', b.interest > 0 ? `−${eur(b.interest)}` : eur(0)],
      ['<b>Bilanz (Prognose)</b>', `<b>${eur(b.incomeRes + b.incomeCom + b.incomeInd + b.incomeState + b.incomeFinance + b.trade + b.fares - b.transit - b.roads - b.services - b.interest)}</b>`],
      ['Strom', `${Math.round(s.powerDemand).toLocaleString('de-DE')} / ${s.powerSupply.toLocaleString('de-DE')}`],
      ['Wasser', `${Math.round(s.waterDemand).toLocaleString('de-DE')} / ${s.waterSupply.toLocaleString('de-DE')}`],
      ['Ø Verkehrsauslastung', pct(s.congestion)],
      ['🚚 Waren produziert / geliefert', `${Math.round(this.world.freight.produced).toLocaleString('de-DE')} / ${Math.round(this.world.freight.delivered).toLocaleString('de-DE')}`],
      ['🚚 Export / Import', `${Math.round(this.world.freight.exported).toLocaleString('de-DE')} / ${Math.round(this.world.freight.imported).toLocaleString('de-DE')}${this.world.outside.length && this.world.road[this.world.outside[0]] ? '' : ' (keine Außenanbindung)'}`],
      ['Geschäfte mit Ware', pct(this.world.freight.supplied)],
      ['🚓 Ø Kriminalität / Polizeischutz', `${pct(s.crime)} / ${pct(s.policeCover)}`],
      ['🏥 Mit Krankenhaus', pct(s.healthCover)],
      ['🔥 Brände aktuell / abgebrannt', `${s.burning} / ${s.burnedDown}`],
    ];
    box.innerHTML = rows.map(([a, v]) => `<div class="row"><span>${a}</span><span>${v}</span></div>`).join('');
    const loan = this.budget.querySelector('#bud-loan');
    if (loan) loan.textContent = eur(this.world.loan);
  }

  private renderDoctrine(): void {
    const w = this.world;
    this.doctrineWin.innerHTML = `<h3>🏛️ Stadtdoktrin <button data-close>×</button></h3>
      <div id="doc-lock"></div>
      <div id="doc-body">
        <div class="row"><span style="color:#ff8a7a">◀ Plan</span><b id="doc-label"></b><span style="color:#7ab8ff">Markt ▶</span></div>
        <input type="range" id="doc-slider" min="-100" max="100" step="10" value="${w.doctrineTarget}" style="width:100%">
        <div class="meter doc-meter"><i id="doc-meter"></i></div>
        <small style="color:var(--muted)">Die Gesellschaft ändert sich langsam: ±10 Punkte pro Monat.</small>
        <hr><div id="doc-effects"></div>
        <div id="doc-plan"></div>
      </div>`;
    (this.doctrineWin.querySelector('[data-close]') as HTMLElement).onclick = () => this.doctrineWin.classList.remove('open');
    const slider = this.doctrineWin.querySelector('#doc-slider') as HTMLInputElement;
    slider.oninput = () => {
      w.doctrineTarget = Number(slider.value);
      this.renderDoctrineNumbers();
    };
    this.renderDoctrineNumbers();
  }

  private renderDoctrineNumbers(): void {
    const w = this.world;
    const lock = this.doctrineWin.querySelector('#doc-lock') as HTMLElement | null;
    const body = this.doctrineWin.querySelector('#doc-body') as HTMLElement | null;
    if (!lock || !body) return;
    if (!w.doctrineUnlocked) {
      lock.innerHTML = `<p>🔒 Ab <b>${DOCTRINE_UNLOCK_POP.toLocaleString('de-DE')} Einwohnern</b> entscheidest du, wohin die Stadt geht (aktuell ${w.stats.population.toLocaleString('de-DE')}).</p>
        <p>Bis dahin kannst du schon 5- und 9-Geschosser 🏢 bauen.</p>`;
      body.style.display = 'none';
      return;
    }
    lock.innerHTML = '';
    body.style.display = '';
    const target = w.doctrineTarget;
    (body.querySelector('#doc-label') as HTMLElement).textContent = `${doctrineLabel(w.doctrine)} (${w.doctrine > 0 ? '+' : ''}${w.doctrine}${w.doctrine !== target ? ' → ' + target : ''})`;
    const meter = body.querySelector('#doc-meter') as HTMLElement;
    meter.style.width = `${(w.doctrine + 100) / 2}%`;
    meter.style.background = w.doctrine < 0 ? '#e0574a' : '#4f8ff0';
    const pf = planFactor(w);
    const mf = marketFactor(w);
    const s = w.stats;
    const rows: [string, string][] = [];
    rows.push(['Autoverkehr', pct(carShare(w)) + ' der Pendler']);
    if (pf > 0) rows.push(['ÖPNV', `−${Math.round(30 * pf)} % Baukosten, günstige Tickets – Pflicht ohne Autos`]);
    rows.push(['Steuern', pf > 0 ? `−${Math.round(70 * pf)} % (Staatsbetriebe zahlen stattdessen)` : mf > 0 ? `+${Math.round(25 * mf)} % Ertrag` : 'normal']);
    rows.push(['Plattenbau-Preis', `${eur(blockCost(w, 'p9'))} (9-Geschosser)`]);
    rows.push(['Arbeiterhaushalte / Wohlhabende', `${pct(s.poor)} / ${pct(s.rich)}`]);
    rows.push(['Ohne Einkaufsmöglichkeit', pct(s.shortage)]);
    const unlocked: string[] = [];
    if (w.doctrine <= -30) unlocked.push('🏙️ Punkthochhaus, 🧱 Wohnriegel, 🏘️ Mikrorayon, 🏭 Kombinat, 🎭 Kulturpalast, 📜 Fünfjahresplan');
    if (w.doctrine >= 30) unlocked.push('🏙️ Wolkenkratzer (Stufe 4 auf 2×2-Grundstücken mit hohem Landwert), 💹 Börse, 🌳 Stadtpark, Luxusbauten');
    const effects = (this.doctrineWin.querySelector('#doc-effects') as HTMLElement);
    effects.innerHTML = rows.map(([a, v]) => `<div class="row"><span>${a}</span><span>${v}</span></div>`).join('') +
      `<p style="margin:8px 0 0">${unlocked.length ? '<b>Freigeschaltet:</b> ' + unlocked.join('<br>') : 'Ab ±30 werden Plan- bzw. Markt-Gebäude freigeschaltet.'}</p>` +
      '<p style="color:var(--muted)">🗺️ Bezirke können eine eigene Doktrin haben (Menü „Bezirke“).</p>' +
      (w.sandbox ? '<p style="color:var(--muted)">Sandbox-Modus: alle Gebäude sind unabhängig von der Doktrin baubar.</p>' : '') +
      (pf > 0.3 ? '<p style="color:var(--warn)">⚠️ Ohne Kaufhallen droht Mangelwirtschaft. Bewohner brauchen Schulen und Grün.</p>' : '') +
      (mf > 0.3 ? '<p style="color:var(--warn)">⚠️ Arme Viertel werden unzufrieden – Parks und Landwert helfen.</p>' : '');
    const planBox = this.doctrineWin.querySelector('#doc-plan') as HTMLElement;
    const p = w.plan;
    if (!p) {
      planBox.innerHTML = pf >= 0.3 ? '' : '<hr><small style="color:var(--muted)">📜 Ab Doktrin −30 beschließt die Stadt einen Fünfjahresplan.</small>';
      return;
    }
    const left = p.months - (monthIndex(w) - p.start);
    const housing = Math.max(0, s.population - p.housingStart);
    const bar = (v: number, t: number) => `<div class="meter"><i style="width:${Math.min(100, (v / t) * 100)}%;background:${v >= t ? 'var(--good)' : 'var(--warn)'}"></i></div>`;
    planBox.innerHTML = `<hr><b>📜 Fünfjahresplan</b> – noch ${Math.floor(left / 12)} Jahre ${left % 12} Monate
      <div class="row"><span>Industrieproduktion</span><span>${p.production.toLocaleString('de-DE')} / ${p.targetProduction.toLocaleString('de-DE')}</span></div>${bar(p.production, p.targetProduction)}
      <div class="row"><span>Neue Einwohner (Wohnungsbau)</span><span>${housing.toLocaleString('de-DE')} / ${p.targetHousing.toLocaleString('de-DE')}</span></div>${bar(housing, p.targetHousing)}
      <small style="color:var(--muted)">Erfüllt: 40.000 € Prämie und 2 Jahre gute Stimmung. Verfehlt: Unmut.</small>`;
  }
}
