import { formatDate } from '../core/Time';
import { computeBudget, LOAN_MAX, LOAN_STEP, repayLoan, takeLoan } from '../sim/Economy';
import type { Simulation } from '../sim/Simulation';
import { congestion } from '../sim/Traffic';
import { BLOCK_INFO, BlockId, DOCTRINE_UNLOCK_POP, DoctrineReq, ROAD_INFO, RoadType, SERVICE_INFO, ServiceKind, ZONE_INFO, Zone, idx } from '../world/constants';
import { doctrineLabel, marketFactor, meetsDoctrine, monthIndex, planFactor, WEALTH_NAME, wealthOf } from '../sim/Doctrine';
import { blockCost } from '../world/Actions';
import { carShare } from '../sim/Traffic';
import { avgLandValue } from '../zones/Growth';
import type { Building, World } from '../world/World';
import type { OverlayKind } from '../render/OverlayRenderer';
import { ToolId, Tools, toolKey } from '../input/Tools';
import { growCapacity } from '../buildings/Catalog';

const eur = (v: number) => `${Math.round(v).toLocaleString('de-DE')} €`;
const pct = (v: number) => `${Math.round(v * 100)} %`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

interface ToolDef { tool: ToolId; icon: string; label: string; title: string; swatch?: number; doctrine?: DoctrineReq }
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
  private flyout = el('div', 'panel');
  private categories: Category[] = [];
  private openCategory: string | null = null;
  private categoryButtons = new Map<string, HTMLButtonElement>();
  private toolDefs = new Map<string, ToolDef>();
  private help = el('div', 'panel window');
  private legend = el('div', 'panel');
  readonly tooltip = el('div');
  private toasts = el('div');
  private toolButtons = new Map<string, HTMLButtonElement>();
  private overlayButtons = new Map<OverlayKind, HTMLButtonElement>();
  private speedButtons: HTMLButtonElement[] = [];
  private selected: { x: number; z: number } | null = null;
  private overlay: OverlayKind = 'none';
  private quality: 'high' | 'low';
  private dayMode: 'cycle' | 'day' | 'night' = 'cycle';

  constructor(private world: World, private sim: Simulation, private tools: Tools, private cb: UICallbacks, quality: 'high' | 'low') {
    this.quality = quality;
    this.top.id = 'topbar';
    this.toolbar.id = 'toolbar';
    this.side.id = 'side';
    this.menu.id = 'menu';
    this.info.id = 'info';
    this.budget.id = 'budget';
    this.doctrineWin.id = 'doctrine';
    this.flyout.id = 'flyout';
    this.help.id = 'help';
    this.legend.id = 'legend';
    this.tooltip.id = 'tooltip';
    this.toasts.id = 'toasts';
    document.body.append(this.flyout, this.doctrineWin, this.top, this.toolbar, this.side, this.menu, this.info, this.budget, this.help, this.legend, this.tooltip, this.toasts);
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
    const svc = (k: ServiceKind, icon: string, label: string): ToolDef => ({
      tool: { type: 'service', service: k },
      icon,
      label,
      title: `${SERVICE_INFO[k].name} – ${eur(SERVICE_INFO[k].cost)}. ${SERVICE_INFO[k].description}`,
      doctrine: SERVICE_INFO[k].doctrine,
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
      { id: 'public', icon: '🏫', label: 'Öffentlich', tools: [svc('park', '🌲', 'Park'), svc('school', '🏫', 'Schule'), svc('store', '🛒', 'Kaufhalle')] },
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
        if (!meetsDoctrine(this.world, d.doctrine)) {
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
      <p><kbd>WASD</kbd> bewegen · <kbd>Q</kbd>/<kbd>E</kbd> drehen · <kbd>Mausrad</kbd> zoomen · <kbd>Rechte Maustaste</kbd> drehen/neigen ·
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

  private syncTools(): void {
    const k = toolKey(this.tools.tool);
    for (const [kk, b] of this.toolButtons) {
      b.classList.toggle('active', kk === k);
      const def = this.toolDefs.get(kk);
      b.classList.toggle('locked', !!def && !meetsDoctrine(this.world, def.doctrine));
    }
    for (const c of this.categories) {
      const active = c.tools.some((t) => toolKey(t.tool) === k);
      this.categoryButtons.get(c.id)?.classList.toggle('active', active || this.openCategory === c.id);
    }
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
        if (b.zone !== Zone.None && b.level < 3) {
          const next = growCapacity(b.kind, ZONE_INFO[b.zone as 1].high, b.level + 1, b.w * b.d);
          rows.push(['Nächste Stufe', `ab Landwert ${pct([0, 0.42, 0.62][b.level])} → ${next}`]);
        }
      }
      if (b.kind === 'res') rows.push(['Arbeitsweg', b.commute ? `${b.commute.length} Felder` : b.occupants > 0 ? '❌ kein Arbeitsplatz erreichbar' : '–']);
      if (b.troubled > 0) rows.push(['⚠️ Probleme', `${b.troubled} Monat(e) – Gebäude könnte verlassen werden`]);
    } else if (w.road[i] !== RoadType.None) {
      const t = w.road[i] as RoadType;
      title = ROAD_INFO[t as 1].name;
      rows.push(['Pendler / Monat', Math.round(w.traffic[i]).toLocaleString('de-DE')]);
      rows.push(['Kapazität', String(ROAD_INFO[t as 1].capacity)]);
      rows.push(['Auslastung', pct(congestion(w, i))]);
    } else if (w.zone[i] !== Zone.None) {
      title = `Zone: ${ZONE_INFO[w.zone[i] as 1].name}`;
      if (!w.power[i]) rows.push(['Strom', '❌ fehlt – Kraftwerk bauen']);
      if (!w.water[i]) rows.push(['Wasser', '❌ fehlt – Wasserpumpe bauen']);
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
      ['Unterhalt Straßen', `−${eur(b.roads)}`],
      ['Unterhalt Versorgung', `−${eur(b.services)}`],
      ['Kreditzinsen', b.interest > 0 ? `−${eur(b.interest)}` : eur(0)],
      ['<b>Bilanz (Prognose)</b>', `<b>${eur(b.incomeRes + b.incomeCom + b.incomeInd + b.incomeState + b.incomeFinance - b.roads - b.services - b.interest)}</b>`],
      ['Strom', `${Math.round(s.powerDemand).toLocaleString('de-DE')} / ${s.powerSupply.toLocaleString('de-DE')}`],
      ['Wasser', `${Math.round(s.waterDemand).toLocaleString('de-DE')} / ${s.waterSupply.toLocaleString('de-DE')}`],
      ['Ø Verkehrsauslastung', pct(s.congestion)],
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
