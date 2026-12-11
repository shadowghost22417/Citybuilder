# Citybuilder – Metropole oder Planstadt

Ein 3D-Städtebauspiel im Browser (TypeScript + Three.js). Straßen bauen, Zonen ausweisen, Verkehr managen – und langfristig entscheiden: glitzernde **Markt-Metropole** mit Wolkenkratzern oder gewaltige **Planstadt** mit Plattenbauten und Kombinaten.

![Stadt bei Tag](docs/screenshots/stadt.png)
![Verkehrsansicht bei Nacht](docs/screenshots/nacht-verkehr.png)

## Starten

```bash
npm install
npm run dev        # Entwicklungsserver, dann http://localhost:5173 öffnen
npm run build      # Typecheck + Produktions-Build nach dist/
npm test           # Simulations-Tests (Vitest)
```

URL-Parameter: `?seed=123` (andere Karte), `?quality=low` (schwächere Grafikkarten).

## Steuerung

| Aktion | Taste / Maus |
|---|---|
| Kamera bewegen | `WASD` / Pfeiltasten, mittlere Maustaste ziehen |
| Drehen / Neigen | `Q` / `E`, rechte Maustaste ziehen |
| Zoomen | Mausrad, `R` / `F` |
| Pause / Tempo | `Leertaste`, `1` `2` `3` |
| Abriss / Auswahl | `B` / `Esc` |

## Was schon spielbar ist (Stufe 1)

- **Straßen** (2-spurig) und **Alleen** (4-spurig, mehr Kapazität) ziehen, automatische Kreuzungen mit Zebrastreifen, Straßenlaternen.
- **Zonen**: Wohnen, Gewerbe (jeweils niedrige/hohe Dichte), Industrie – bis 3 Felder neben Straßen.
- **Wachstum** nach Nachfrage (W/G/I-Balken), Bauanimation, **3 Ausbaustufen** abhängig von Landwert & Zufriedenheit; hohe Dichte baut auch 2×2-Hochhäuser.
- **Prozedurale Gebäude**: Einfamilienhäuser, Wohnblöcke, Läden, Bürotürme mit Glasfassaden, Fabriken, Kohlekraftwerk mit Kühltürmen, Wasserpumpe, Parks.
- **Strom & Wasser**: Leitungen laufen unter Straßen; Kapazitäten begrenzt.
- **Verkehr**: Jeder Wohnblock pendelt per A*-Routing zu einem Arbeitsplatz; Auslastung je Straßenabschnitt, Stau verlangsamt Autos, senkt Zufriedenheit und Landwert. Pendler weichen auf weniger verstopfte Routen aus.
- **Wirtschaft**: Steuern je Zonentyp, Unterhalt, Kredite, Monatsbilanz.
- **Ansichten**: Verkehr, Landwert, Verschmutzung, Strom, Wasser.
- **Grafik**: Tag/Nacht-Zyklus mit beleuchteten Fenstern, Himmel, Schatten, Ambient Occlusion, Bloom, Spiegelungen.
- Speichern/Laden im Browser.

Die komplette Feature-Roadmap (Stadtdoktrin Markt ↔ Plan, Plattenbauten, Mikrorayons, Fünfjahresplan, ÖPNV …) steht in [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md).

## Projektstruktur

```
src/
  core/      Events, Zeit, RNG, Speichern/Laden
  world/     Raster-Welt, Konstanten, Kartengenerator, Bau-Aktionen
  roads/     Straßenlinien, Nachbarschaft, Straßenanbindung
  zones/     Wachstum & Ausbaustufen
  sim/       Simulation, Nachfrage, Strom/Wasser, Landwert, Verkehr, Wegfindung, Haushalt
  buildings/ Kapazitäten, prozeduraler Gebäudegenerator
  render/    Three.js: Szene/Licht/Postprocessing, Kamera, Terrain, Straßen, Gebäude, Autos, Overlays
  input/     Werkzeuge (Raycast aufs Raster, Ziehen, Vorschau)
  ui/        HUD, Werkzeugleiste, Info-/Haushaltsfenster
tests/       Simulations-Tests
```
