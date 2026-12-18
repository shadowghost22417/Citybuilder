# Game Design: Metropole oder Planstadt

## Vision
Ein Citybuilder, in dem man Straßen baut, Verkehr managt und Zonen für Wohnen und Wirtschaft festlegt. Der besondere Reiz: Zwei klar unterschiedliche Wege zur Großstadt.

- **Markt-Metropole** („New-York-Weg“): Grundstückswerte treiben alles. Hochhäuser, Finanzviertel, Reichtum – aber auch Ungleichheit.
- **Planstadt** („sowjetischer Weg“): Plattenbauten/Kommiblocks, Mikrorayons, Kombinate, Planerfüllung, Massen-ÖPNV statt Autos.

## Stufe 1 – Spielbarer Kern ✅ (umgesetzt)
1. Welt & Kamera: 128×128-Raster, Fluss, Wälder, Hügel am Rand, frei dreh-/zoombare Kamera, Schatten, SSAO, Himmel.
2. Straßen (Straße 2-spurig, Allee 4-spurig), Kreuzungen automatisch, Abriss, Kosten/Unterhalt. *(Kurvenstraßen folgen später.)*
3. Zonen: Wohnen/Gewerbe niedrig & hoch, Industrie.
4. Wachstum: W/G/I-Nachfrage, Gebäude nur mit Straße + Strom + Wasser, Stufen 1–3 nach Landwert, Bauanimation.
5. Versorgung: Kohlekraftwerk, Wasserpumpe (am Wasser); Leitungen unter Straßen; begrenzte Kapazität.
6. Wirtschaft: Steuern je Zonentyp, Unterhalt, Kredite, Monatsbilanz.
7. Verkehr v1: Pendler mit A*-Routen, sichtbare Autos, Auslastung je Abschnitt, Stau-Overlay; Stau senkt Zufriedenheit.
8. UI: HUD, Werkzeugleiste, Infofenster, Haushalt, Spieltempo, Speichern/Laden.

## Stufe 2 – Die zwei Stadt-Wege ✅ (umgesetzt)
**Stadtdoktrin** Markt ↔ Plan, freigeschaltet ab 1.000 Einwohnern, wirkt stadtweit, seit Stufe 4 auch pro Bezirk.

Umgesetzt: Doktrin-Regler mit langsamem Wandel, Plattenbauten (5-/9-Geschosser, Punkthochhaus, Wohnriegel), Mikrorayon-Planer, Kombinat, Kulturpalast, Fünfjahresplan, Staatsbetriebe statt Steuern, weniger Autos, Mangelwirtschaft ohne Kaufhalle; Wolkenkratzer, Börse, Stadtpark, Bodenspekulation, Wohlstandsklassen mit Ungleichheit; Schule und Kaufhalle; Baustil passt sich der Doktrin an.

Noch offen (verschoben): eigene Zone „Finanzviertel“, Gentrifizierung als Verdrängung, Paradeboulevard. (ÖPNV als Pflicht in der Planstadt: mit Stufe 3 erledigt.)

*Weg A – Metropole (Markt)*
- Landwert bestimmt die Höhe: bis zu Wolkenkratzern (Art-déco- und Glas-Varianten).
- Neue Zonen: Finanzviertel/Büro-Hochdichte, Luxuswohnen.
- Wohlstandsklassen (arm/mittel/reich), Gentrifizierung, Mieten.
- Landmarks: Börse, großer Stadtpark, Wahrzeichen-Wolkenkratzer.
- Hohe Einnahmen, aber Ungleichheit → Kriminalität/Unzufriedenheit managen.

*Weg B – Planstadt (Plan)*
- **Plattenbau-Werkzeug**: Kommiblocks direkt platzieren – 5-Geschosser, 9- und 16-Geschosser, langer Wohnriegel, Punkthochhaus. Rasterfassaden, Farb-/Mosaikvarianten.
- **Mikrorayon-Planer**: Rechteck ziehen → Blöcke, Innenhof, Schule, Kaufhalle, Grünfläche automatisch; Bonus bei Vollständigkeit.
- **Kombinate & Fünfjahresplan**: Produktionsziele, Belohnungen, zugeteilte Arbeitsplätze.
- Wenig Privatautos → ÖPNV (Straßenbahn, Bus, Metro) ist Pflicht, dafür riesige Kapazität.
- Landmarks: Kulturpalast, Monument, Paradeboulevard.
- Staatsbudget aus Produktion statt Steuern; Risiko Mangelwirtschaft und Planuntererfüllung.

Mischformen möglich (z. B. Sozialbau in der Marktstadt).

## Stufe 3 – Verkehr & ÖPNV ✅ (umgesetzt)
Einbahnstraßen, Autobahn mit Auffahrten (über Alleen), Linien-Editor für Bus/Tram/Metro mit Verkehrsmittelwahl, Güterverkehr Industrie → Gewerbe, Außenanbindung mit Export/Import, dazu iPad-/Touch-Steuerung als Web-App.

Noch offen (verschoben): Kurvenstraßen, Ampeln vs. Kreisverkehr, agentenbasierte Simulation im Web Worker, Brücken für Autobahnen, Metro-Stationen als eigene Gebäude.

## Stufe 4 – Stadtdienste & Bezirke ✅ (umgesetzt)
Polizei (Kriminalität aus Arbeitslosigkeit, Armut und Landwert), Feuerwehr (Brände mit Ausbreitung, abschaltbar), Krankenhaus, Universität, alle mit Einzugsbereichen und eigenen Ansichten. Bezirke malen, benennen, mit eigenen Regeln: Doktrin pro Bezirk, Hochhausverbot, Autoarm, Steuerzuschlag/-rabatt.

Noch offen (verschoben): Grundwasser-Verschmutzung, Lärm als eigene Ansicht, Einsatzfahrzeuge auf den Straßen (Erreichbarkeit statt Radius), Gefängnis/Müllabfuhr, Bildungsstand der Bewohner als Voraussetzung für Hightech-Jobs.

## Stufe 5 – Atmosphäre & Langzeit
Wetter, Jahreszeiten (Schnee!), Meilensteine/Freischaltungen, Ereignisse (Streik, Börsencrash, Planübererfüllung), größere Karten, Fotomodus, Sandbox.
