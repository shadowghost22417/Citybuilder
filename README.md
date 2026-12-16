# Citybuilder 

Ein 3D-Städtebauspiel im Browser (TypeScript + Three.js). Straßen bauen, Zonen ausweisen, Verkehr managen – und langfristig entscheiden: glitzernde **Markt-Metropole** mit Wolkenkratzern oder gewaltige **Planstadt** mit Plattenbauten und Kombinaten.

![Planstadt mit Mikrorayon und Kulturpalast](design/screenshots/planstadt.png)
![Metropole mit Wolkenkratzern](design/screenshots/metropole.png)
![Stadt bei Tag](design/screenshots/stadt.png)
![Verkehrsansicht bei Nacht](design/screenshots/nacht-verkehr.png)

## Starten

```bash
npm install
npm run dev        # Entwicklungsserver, dann http://localhost:5173 öffnen
npm run build      # Typecheck + Produktions-Build nach docs/ (für GitHub Pages)
npm test           # Simulations-Tests (Vitest)
```

URL-Parameter: `?seed=123` (andere Karte), `?quality=low` (schwächere Grafikkarten), `?sandbox=1` (unbegrenztes Geld, alle Gebäude frei).

## Online spielen (GitHub Pages)

Das fertig gebaute Spiel liegt im Ordner **`docs/`** und ist mit eingecheckt.
Einmalig einrichten: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“, Branch `main`, Ordner `/docs`**.
Danach ist das Spiel unter `https://<benutzername>.github.io/<repo-name>/` erreichbar.

Nach Code-Änderungen `npm run build` ausführen und den aktualisierten Ordner `docs/` mit committen.
Der Workflow `.github/workflows/ci.yml` prüft bei jedem Push, dass die Tests laufen und `docs/` zum Code passt.

## Steuerung

| Aktion | Taste / Maus |
|---|---|
| Kamera bewegen | `WASD` / Pfeiltasten, mittlere Maustaste ziehen |
| Drehen / Neigen | `Q` / `E`, rechte Maustaste ziehen |
| Zoomen | Mausrad, `+` / `-` |
| Plattenbau drehen | `R` |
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

## Stufe 2: Metropole oder Planstadt

- **Stadtdoktrin** (ab 1.000 Einwohnern, Menü „🏛️ Doktrin“): Regler von Plan bis Markt; die Gesellschaft ändert sich um 10 Punkte pro Monat.
- **Plattenbauten** 🏢 direkt platzieren: 5-Geschosser und 9-Geschosser (immer verfügbar), Punkthochhaus und Wohnriegel (Plan). Mit `R` drehen. Rasterfassaden, Mosaik-Giebel, Farbvarianten.
- **Mikrorayon-Planer** (Plan): Rechteck ziehen → Ringstraße, Plattenbau-Zeilen, Punkthochhäuser, Schule, Kaufhalle und Parks im Innenhof. Bonus-Zufriedenheit, wenn alles da ist.
- **Planwirtschaft**: Kombinat 🏭, Kulturpalast 🎭, **Fünfjahresplan** mit Produktions- und Wohnungsbauzielen (Prämie oder Unmut), Staatsbetriebe statt Steuern, nur 30 % Autopendler, Wohnungen werden zugeteilt, Mangelwirtschaft ohne Kaufhallen.
- **Marktwirtschaft**: Bodenspekulation treibt den Landwert, **Wolkenkratzer** (Stufe 4 auf 2×2-Grundstücken), Börse 💹 mit Finanzeinnahmen, großer Stadtpark, höhere Steuererträge – aber arme Haushalte werden unzufrieden (Wohlstandsklassen arm/mittel/reich).
- Neue öffentliche Gebäude: **Schule** (Bildung) und **Kaufhalle** (Nahversorgung).
- Gewachsene Gebäude übernehmen den Baustil der Doktrin (Plattenbau-Optik in der Planstadt, Glas in der Metropole).
- Warnungen bei Strom- und Wasserknappheit; Fehler behoben, durch den Felder neben Straßen manchmal keinen Strom/kein Wasser bekamen.

Die komplette Feature-Roadmap steht in [design/GAME_DESIGN.md](design/GAME_DESIGN.md).

## Projektstruktur

```
src/
  core/      Events, Zeit, RNG, Speichern/Laden
  world/     Raster-Welt, Konstanten, Kartengenerator, Bau-Aktionen
  roads/     Straßenlinien, Nachbarschaft, Straßenanbindung
  zones/     Wachstum & Ausbaustufen, Mikrorayon-Planer
  sim/       Simulation, Doktrin & Fünfjahresplan, Nachfrage, Strom/Wasser, Landwert, Verkehr, Wegfindung, Haushalt
  buildings/ Kapazitäten, prozeduraler Gebäudegenerator
  render/    Three.js: Szene/Licht/Postprocessing, Kamera, Terrain, Straßen, Gebäude, Autos, Overlays
  input/     Werkzeuge (Raycast aufs Raster, Ziehen, Vorschau)
  ui/        HUD, Werkzeugleiste, Info-/Haushaltsfenster
tests/       Simulations-Tests
```
