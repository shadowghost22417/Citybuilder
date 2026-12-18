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

**iPad / Touch**

| Aktion | Geste |
|---|---|
| Bauen (Straßen, Zonen, Abriss, Einbahnstraße) | 1 Finger ziehen |
| Karte verschieben | 2 Finger ziehen (im Info-Werkzeug und bei Einzelgebäuden/Linien auch 1 Finger) |
| Zoomen / Drehen | 2 Finger auseinander-/zusammenziehen / drehen |
| Neigen | 3 Finger hoch/runter |
| Gebäude bauen | antippen = Vorschau mit Kosten, nochmal tippen oder ✓ = bauen |
| Plattenbau drehen / Abbrechen | Buttons ↻ / ✕ unten rechts |

Tipp: In Safari „Teilen → Zum Home-Bildschirm“ – dann startet das Spiel im Vollbild wie eine App.

**Tastatur / Maus**

| Aktion | Taste / Maus |
|---|---|
| Kamera bewegen | `WASD` / Pfeiltasten, mittlere Maustaste ziehen |
| Drehen / Neigen | `Q` / `E`, rechte Maustaste ziehen |
| Zoomen | Mausrad, `+` / `-` |
| Plattenbau drehen | `R` |
| Pause / Tempo | `Leertaste`, `1` `2` `3` |
| Abriss / Auswahl | `B` / `Esc` |
| ÖPNV-Linie fertigstellen | `Enter` |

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

## Stufe 3: Verkehr, ÖPNV, Güter und iPad

- **iPad-Steuerung**: Gesten für Kamera, Tippen zum Bauen, Buttons ↻ ✓ ✕ statt Tastatur, größere Bedienelemente, Layout für Hoch- und Querformat, Vollbild-Web-App mit eigenem Symbol. Grafik „Hoch“ auf dem iPad mit leichterer Kantenglättung/AO, Handys starten auf „Niedrig“.
- **Autobahn** 🛤️ (ab 2.000 Einwohnern): 900 Fahrzeuge Kapazität, doppelt so schnell, Leitplanken; Auffahrten nur über Alleen, erschließt keine Grundstücke und ist laut.
- **Einbahnstraßen** ⬆️: in Fahrtrichtung über Straßen ziehen (+50 % Kapazität, Pfeile auf der Fahrbahn); Pendler und LKW fahren nie dagegen, der Heimweg wird eigens berechnet.
- **Güterverkehr** 🚚: Industrie produziert Waren, LKW beliefern das nächstgelegene Gewerbe. Gewerbe ohne Ware verliert Kunden und wächst nicht.
- **Außenanbindung** 🌍: Autobahn am linken Kartenrand. Überschuss wird exportiert (Einnahmen, in der Planstadt zählt er für den Fünfjahresplan), fehlende Ware importiert (Kosten). Alte Spielstände bekommen die Anbindung automatisch.
- **ÖPNV-Linien** 🚏:
  - **Bus**, **Straßenbahn** (ab 800 Einwohnern, legt Gleise) und **Metro** (ab 4.000, Tunnel).
  - Haltestellen nacheinander antippen, ✓ = Rundkurs.
  - Pendler ohne Auto fahren mit, wenn Haltestellen höchstens 5 Felder von Wohnung und Arbeit entfernt sind (1 Umstieg möglich). Autofahrer steigen um, wenn die Bahn schneller ist. Ohne Auto und ohne Linie bleibt nur ein langer Fußweg.
  - In der **Planstadt** (30 % Autos) ist der ÖPNV deshalb Pflicht und billiger, die Tickets sind subventioniert.
  - Menü „🚏 Linien“: Fahrgäste, Auslastung, Fahrzeuge +/−, Linie einstellen. Neue Ansicht „ÖPNV“ mit farbigen Linien.
- Infopanel zeigt Pendelmix (🚗/🚏/🚶), Linien, Warenversorgung; Haushalt zeigt Handel und ÖPNV-Kosten.
- Spielstände von Stufe 1/2 laden weiterhin.

## Stufe 4: Stadtdienste und Bezirke

- **Neue Dienste** 🚒 (Kategorie „Dienste“):
  - **Polizeiwache** 🚓 senkt die Kriminalität im Umkreis auf ein Drittel.
  - **Feuerwache** 🚒 löscht Brände nach 2 Tagen und beugt neuen vor.
  - **Krankenhaus** 🏥 macht Bewohner zufriedener und mildert Abgase.
  - Alle drei brauchen Strom, sonst wirken sie nicht.
- **Universität** 🎓 (ab 2.500 Einwohnern, Kategorie „Öffentlich“): Landwert und Zufriedenheit in großem Umkreis.
- **Kriminalität**:
  - Ursachen: Arbeitslosigkeit, niedriger Landwert und Armut. In der Marktstadt wiegt Armut schwerer, die Planstadt kontrolliert strenger.
  - Erst ab etwa 400 Einwohnern spürbar.
  - Senkt Zufriedenheit und Landwert.
- **Brände** 🔥:
  - Industrie brennt häufiger.
  - Ohne Feuerwache brennt ein Gebäude nach 6 Tagen ab und das Feuer kann auf Nachbarn überspringen.
  - Flammen und Rauch sind auf der Karte sichtbar.
  - Abschaltbar im Menü („🔥 Brände: An/Aus“).
- **Bezirke** 🗺️:
  - Werkzeuge „Neu“, „Erweitern“ und „Entfernen“: Rechtecke über die Karte ziehen. Bezirke bekommen automatisch Namen (umbenennbar) und Farben, die Namen schweben über der Karte.
  - Regeln im Menü „🗺️ Bezirke“:
    - **eigene Doktrin** (Plan/Markt, mindestens ±70), z. B. eine Plattenbau-Siedlung in der Marktmetropole oder ein Bankenviertel in der Planstadt
    - **Hochhausverbot** (max. Stufe 2, keine Plattenbauten über 5 Etagen)
    - **Autoarm** (halb so viele Autos)
    - **Steuern** ±3 Prozentpunkte
  - Pro Bezirk werden Einwohner, Arbeitsplätze, Zufriedenheit und Kriminalität angezeigt.
- **Neue Ansichten**: Kriminalität, Feuerwehr, Gesundheit, Bildung (Schule/Uni) und Bezirke. Die Ansichts-Leiste rechts hat jetzt zwei Spalten.
- Infopanel und Haushalt zeigen Kriminalität, Abdeckung durch die Dienste, Brände und Bezirk.
- Spielstände von Stufe 1–3 laden weiterhin (Format v3).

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
