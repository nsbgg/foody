# Neuigkeiten

## 8. Dezember 2026

### App-Symbol, Linkvorschau und dunkler Start

- Das bereitgestellte `foody_app.svg` dient als PWA-Icon und Quelle der Linkvorschau. Das Browser-Favicon bleibt das bisherige `foody_small.svg`. Deterministisch erzeugte PNGs ergänzen Browser-/Plattformunterstützung, Maskable- und Apple-Touch-Icons sowie die 1200×630-Linkvorschau.
- Open Graph und Twitter erhalten bereits im initialen HTML ein generisches Foody-Vorschaubild. Absolute Produktionsadressen berücksichtigen `APP_ORIGIN`; Freigabegeheimnisse, Query-Parameter und private Rezeptdaten werden nicht als Metadaten veröffentlicht.
- Die App-eigene Ladeansicht ist von der ersten HTML-Ausgabe bis zur Bereitschaft von Account und Sammlung dunkel und zeigt ausschließlich `foody_green.svg`. Offline-Starts verwenden dieselben gecachten Markenassets.
- Native Startbildschirme installierter PWAs bleiben browser-/betriebssystemabhängig und können das App-Icon und den App-Namen anzeigen. Der Manifest-Hintergrund ist dunkel; die bestehende Installationsidentität bleibt erhalten.

Dieser Stand bündelt die Änderungen an Rezeptsammlung, Import, Teilen und Dateiexport. Die öffentliche Website-Seite **`/neuigkeiten`** ist über **Neuigkeiten** auch aus App, Anmeldung und Freigabeansicht erreichbar. Die Hinweise beschreiben Funktionen, keine formale Release-Freigabe. Tatsächliche Prüfungen und offene Freigabeziele stehen unter [Release-Gates](./release-gates.md).

### Import mit Bildern und Dateien

- Rezeptlinks von Chefkoch und anderen unterstützten Seiten übernehmen verfügbare Bildquellen automatisch. Strukturierte Rezeptbilder haben Vorrang vor ergänzenden Bild-Microdata-, Open-Graph- und Twitter-Angaben; unbekannte Bilder bleiben leer.
- Der überarbeitete Importdialog trennt **Link einfügen** und **Datei auswählen** in zugängliche Tabs mit Tastaturbedienung. Link- und Dateiaktionen sperren sich während der Verarbeitung gegenseitig.
- Foody-JSON und mit Foody exportierte PDFs lassen sich wieder einlesen. Dateiname, Entfernen-Aktion, Rezeptanzahl und Vorschau geben vor dem Speichern Kontrolle über die Auswahl.
- Exakt identische Rezepte im aktuellen Haushalt und Wiederholungen innerhalb der Datei werden markiert und standardmäßig übersprungen. Einzelne oder alle Duplikate lassen sich ausdrücklich als Kopien behalten. Archivstatus, alle Rezeptfelder und die Reihenfolge von Zutaten, Schritten und Bildern werden berücksichtigt.

### Gerichte finden und auswählen

- Suche mit Leeren-Schaltfläche und **Importieren** stehen direkt bereit; Auswahl, geteilte Rezepte und Archiv befinden sich unter **Mehr**.
- Die rechte A–Z-Leiste unterstützt Buchstabensprünge, Touch/Ziehen und langsame Feinauswahl. Umlaute gehören zu A/O/U, Zahlen und andere Zeichen zu #; Such- und Archivfilter bleiben wirksam.
- Hover- und Fokusvorschauen zeigen nur Gerichte des angezeigten Buchstabens. Die Einträge sind anklickbar und öffnen direkt das Rezept. Pfeiltasten, Bild auf/ab, Pos1/Ende, Eingabe und Escape ermöglichen Tastaturbedienung.
- Im Auswahlmodus stehen gemeinsame Auswahlsteuerung, Teilen, PDF und JSON zusammen. Exporte verwenden ausschließlich markierte Rezepte. **Alles auswählen** bezieht sich auf die aktuell gefilterte Ansicht; bestehende Markierungen bleiben bei Suchwechseln erhalten.

### Freigaben für große Sammlungen

- Große Auswahlen mit 50, 500 oder mehr Rezepten können gemeinsam geteilt werden. Es gibt keine feste Rezeptanzahl und keine zusätzliche Summengrößengrenze der Freigabe; die Grenzen einzelner Rezepte und die Betriebsgrenzen bleiben bestehen.
- Momentaufnahmen werden je Rezept gespeichert und innerhalb einer Transaktion erstellt beziehungsweise übernommen. Die Vorschau lädt automatisch mehrere Portionen; alte Freigabelinks bleiben lesbar.
- Fortschrittsbalken zeigen beim Erstellen, Laden und Übernehmen Prozentwerte und verarbeitete Rezeptanzahl. Erstellung und Übernahme melden Abschluss erst nach erfolgreichem Commit.
- `/share` bietet Detailansicht und Kacheln im Stil der Gerichtebibliothek mit Symbolschaltern. Kacheln öffnen den Rezeptdialog. Die Exportauswahl bleibt beim Ansichtswechsel erhalten; die Übernahme betrifft weiterhin die vollständige Freigabe. Haushaltsauswahl und Übernehmen-Schaltfläche sind ausgerichtet und auf kleinen Bildschirmen untereinander angeordnet.

### PDF und JSON

- Auf Freigabeseiten können alle Rezepte oder eine Auswahl exportiert werden. In der normalen Gerichtebibliothek stehen PDF/JSON ausschließlich im Auswahlmodus neben Teilen bereit.
- PDFs enthalten grafisches Foody-Logo, Rezeptfoto, Titel, Metadaten und getrennte Zutaten-/Zubereitungsspalten. Fotos füllen einen gemeinsamen Rahmen im Coverformat. Wiederverwendete Bildquellen werden einmal geladen und im Dokument gemeinsam eingebettet.
- Jedes Rezept beginnt auf einer neuen Seite. Normale Rezepte bleiben einseitig; lange Rezepte, Beschreibungen und einzelne überlange Einträge setzen sich an Zeilengrenzen auf weiteren Seiten fort. Zutaten und Schritte behalten lesbare Schriftgrößen. Globale Seitenzählung und Quellen sind berücksichtigt.
- Unicode außerhalb der PDF-Standardschrift wird lokal mit Browser-Systemschriften als Bildzeilen dargestellt. Die ursprünglichen Daten bleiben im Foody-Payload für den Reimport erhalten. Nicht verfügbare oder nicht sicher prüfbare Bilder erhalten eine Illustration.
- Foody-Dateien enthalten ein versioniertes Rezeptformat ohne interne IDs oder Haushaltsinformationen. Der vollständige Dateiimport wird validiert; 128 MiB gelten je Datei, ohne feste Rezeptanzahl. Allgemeine PDFs und Scans werden nicht eingelesen.

### Rezeptdialoge und Gestaltung

- Rezeptdialoge zeigen größere Coverbilder mit konsistentem Seitenverhältnis.
- Die Scrollleisten folgen den Foody-Farben und berücksichtigen hohen Kontrast. Die abgerundete Dialogkontur bleibt auch bei langen Inhalten erhalten.

### Wartung und Commitvorbereitung

- Sicherheitsupdates der bestehenden Abhängigkeiten: `cross-spawn` 7.1.2, `minimatch` 11.0.11 und `terser` 5.51.4. Es wurden keine Majorversionen angehoben.
- Die Lizenzhinweise werden aus dem aktuellen Lockfile und den installierten Originaltexten neu erzeugt; auch die neuen PDF-Abhängigkeiten sind enthalten.
- Der Account-Browsertest prüft das Schließen durch einen Klick außerhalb des Menüs nun an einer tatsächlich freien Stelle. Die bisher angeklickte Wochenplanüberschrift war im mobilen Layout vom geöffneten Menü verdeckt. Das Verhalten des Account-Menüs wurde dafür nicht verändert.
- Erzeugte Dateien unter `output/`, einschließlich lokaler PDF-Vorschauen, sind vom Commit ausgeschlossen.

Weitere Anleitungen: [Gerichte und Import](./recipe-library.md), [Rezepte teilen](./sharing.md). Die Website-Inhalte für die Neuigkeitenansicht stehen in [src/updates.ts](../src/updates.ts).
