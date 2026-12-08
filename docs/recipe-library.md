# Gerichte, Import und Dateiexport

Stand: 8. Dezember 2026. Diese Anleitung beschreibt die Gerichtebibliothek und die wieder importierbaren Foody-Dateien. Freigabelinks und deren Zugriffsregeln stehen unter [Rezepte teilen](./sharing.md); die Änderungen dieses Stands unter [Neuigkeiten](./changelog.md) und auf der öffentlichen Website-Seite **`/neuigkeiten`**.

## Gerichte finden

Auf der Seite **Gerichte** sind die Suche nach Gericht oder Zutat und **Importieren** direkt erreichbar. Die Suche besitzt eine Schaltfläche **Suche leeren**. Unter **Mehr** liegen **Rezepte auswählen**, **Geteilte Rezepte** und **Archiv anzeigen**. Im Archiv führt dieselbe Aktion zurück zu den aktiven Gerichten.

Die A–Z-Leiste rechts ordnet die aktuell sichtbaren Gerichte alphabetisch. Umlaute werden unter A, O und U geführt; Zahlen und andere Anfangszeichen unter #. Such- und Archivfilter wirken auch auf die Leiste.

- Ein Klick oder eine schnelle Ziehbewegung führt zum Buchstaben.
- Langsames Ziehen aktiviert die genauere Auswahl einzelner Gerichte innerhalb des Buchstabens.
- Überfahren oder Fokussieren öffnet eine Vorschau ausschließlich für den angezeigten Buchstaben. Die Vorschau selbst scrollt die Sammlung nicht. Die Gerichte darin sind anklickbar und öffnen den Rezeptdialog.
- Pfeiltasten wählen einzelne Gerichte, Bild auf/ab wechseln den Buchstaben, Pos1/Ende führen an Anfang/Ende. Eingabe fokussiert den Rezepttitel; Escape schließt die Vorschau.

## Aus dem Internet importieren

1. **Importieren** öffnen und **Link einfügen** wählen.
2. Die vollständige öffentliche HTTP-/HTTPS-Adresse eines Rezepts einfügen und **Rezept übernehmen** anklicken.
3. Die übernommenen Angaben im Editor prüfen, ergänzen und speichern.

Der Import unterstützt Chefkoch und andere Seiten mit strukturierten Schema.org-Rezeptdaten in JSON-LD. Bilder werden zuerst aus den Rezeptdaten, danach ersatzweise aus Bild-Microdata sowie Open-Graph- oder Twitter-Metadaten ermittelt. Eine gültige Bildadresse wird als Bildquelle übernommen; ohne erkennbares Bild bleibt das Feld leer. Quellen, Mengen, Portionen und verschachtelte Zubereitungsschritte werden berücksichtigt, soweit die Seite diese Angaben bereitstellt.

Der Import liest keine geschützten Logins und führt kein JavaScript der Rezeptseite aus. Nicht unterstützte Inhalte, Zugriffssperren oder fehlende Angaben werden nicht geraten. Der Editor bleibt die Kontrolle vor dem Speichern. Technische Netzwerkgrenzen stehen unter [Netzwerkgrenze](./network-boundary.md).

## Foody-Dateien importieren

1. **Importieren → Datei auswählen** öffnen und eine Foody-JSON-Datei oder ein mit Foody exportiertes PDF auswählen.
2. Dateinamen, Rezeptanzahl und Vorschau prüfen. **Datei entfernen** löscht die Vorschau und erlaubt eine neue Auswahl.
3. Die Duplikatmarkierungen prüfen und die verbleibende Anzahl mit **Rezepte importieren** übernehmen.

Zwischen **Link einfügen** und **Datei auswählen** wechseln auch Pfeil links/rechts sowie Pos1/Ende. Während des Lesens oder Speicherns sind konkurrierende Importaktionen gesperrt.

Vollständig identische Rezepte des aktuellen Haushalts und Wiederholungen in derselben Datei werden standardmäßig übersprungen. **Identische Rezepte überspringen** steuert die gemeinsame Einstellung; der Haken **Überspringen** an jedem Duplikat erlaubt eine einzelne Ausnahme. Entfernst du den Haken, wird das Rezept ausdrücklich als weitere Kopie importiert. Bei ausschließlich übersprungenen Einträgen ist die Importaktion deaktiviert.

Der Vergleich umfasst alle Rezeptfelder: Titel, Beschreibung, Portionen, Dauer, Kategorie, Quelle, Archivstatus, Hauptbild, zusätzliche Bilder sowie Zutaten und Schritte einschließlich ihrer Reihenfolge. Zutatenname, Menge und Einheit müssen ebenfalls exakt übereinstimmen. Fehlende zusätzliche Bilder und eine leere Zusatzbildliste zählen gleich. IDs, Revisionen, private Zusatzfelder und die Reihenfolge von Objekteigenschaften zählen nicht. Gleiche Titel, andere Großschreibung oder nur ähnliche Rezepte werden nicht automatisch zusammengelegt.

Die Prüfung verwendet die aktuell auf dem Gerät vorhandenen Haushaltsrezepte einschließlich des Archivs. Sie ist keine globale Eindeutigkeitsregel; noch nicht synchronisierte Änderungen anderer Geräte können erst nach ihrem Empfang berücksichtigt werden. Importierte Rezepte erhalten neue IDs. Vor dem Anlegen wird die gesamte Auswahl validiert; bei ungültigen Daten wird keine teilweise gelesene Auswahl übernommen.

## Ausgewählte Gerichte exportieren

1. **Mehr → Rezepte auswählen** öffnen.
2. Einzelne Gerichte markieren oder **Alles auswählen** für die gerade sichtbaren Gerichte verwenden.
3. In derselben Auswahlleiste **PDF**, **JSON** oder **Auswahl teilen** wählen.

PDF und JSON stehen in der normalen Gerichtebibliothek ausschließlich im Auswahlmodus bereit. Ohne markierte Rezepte sind sie deaktiviert. Markierungen bleiben beim Ändern der Suche erhalten; deshalb können auch inzwischen ausgeblendete, weiterhin markierte Rezepte im Export enthalten sein. **Auswahl beenden** blendet die zusätzlichen Aktionen aus.

Auf der Freigabeseite werden ohne Auswahlmodus alle freigegebenen Rezepte exportiert. Dort begrenzt **Rezepte auswählen** den Export auf die markierten Einträge. Dieser Unterschied ist unter [Ansichten und Dateien](./sharing.md#ansichten-und-dateien) beschrieben.

## PDF-Gestaltung und Wiederimport

Jedes neue Rezept beginnt auf einer eigenen A4-Seite mit grafischem Foody-Logo, Rezeptfoto, Titel und Mengen-/Zeitangaben. Zutaten stehen in einer hellgrünen Spalte, Zubereitung und Beschreibung daneben. Die Fotos füllen ihren Rahmen proportional und zentriert; überstehende Bildteile werden beschnitten. Nicht erreichbare, defekte oder nicht sicher verarbeitbare Fotos erhalten eine Tellerillustration.

Normale Rezepte bleiben einseitig. Umfangreiche Rezepte laufen mit lesbarer Schrift auf Fortsetzungsseiten weiter. Zutaten und Zubereitung umbrechen unabhängig und auch innerhalb einzelner langer Einträge an Zeilengrenzen. Die Zutaten bleiben bei 9,5 pt und die Schritte bei 10 pt. Fortsetzungsseiten tragen Logo, Rezepttitel und Fortsetzungsangabe; die Fußzeilen zählen die Seiten im gesamten Dokument. Lange Beschreibungen und Quellen bleiben im Rezepttext lesbar erhalten.

Die PDF-Standardschrift bleibt auswählbarer Text. Andere Schriftzeichen werden lokal mit den Systemschriften des Browsers in hochauflösende Bildzeilen gerendert. Diese Absätze sind nicht als PDF-Text auswählbar; ihre sichtbare Schriftabdeckung hängt vom Gerät ab. Die vollständigen ursprünglichen Rezeptangaben bleiben davon unabhängig im eingebetteten Foody-Datensatz für den Wiederimport erhalten. Allgemeine PDFs, nachträglich veränderte Dateien ohne diesen Datensatz und gescannte Rezepte werden nicht automatisch als Rezepte eingelesen.

Rezeptdialoge zeigen größere Fotos im Coverformat. Dialog-Scrollleisten verwenden die Foody-Farben mit Anpassungen für hohen Kontrast; die abgerundete Außenkontur bleibt auch beim Scrollen erhalten.

## Dateiformat und technische Grenzen

Foody-JSON hat die Form:

```json
{
  "format": "foody-recipes",
  "version": 1,
  "recipes": []
}
```

`recipes` muss mindestens ein gültiges Rezept enthalten; die leere Liste illustriert hier nur die äußere Struktur. Die Rezeptfelder folgen [shared/domain.ts](../shared/domain.ts). Foody-PDFs tragen dieselbe versionierte Struktur in ihren Metadaten. Die Dateien enthalten ausschließlich Rezeptdaten, keine internen IDs, Sitzungen, Freigabegeheimnisse oder Haushaltsinformationen.

Dateien sind auf **128 MiB je Import oder Export** begrenzt; es gibt keine zusätzliche feste Rezeptanzahl. Ein Rezept darf bis zu acht Bilder enthalten. Eingebettete Bilder sind JPEG-Datenadressen bis 500.000 Zeichen je Bild; externe Bild- und Quelladressen sind auf gültige HTTP-/HTTPS-Adressen ohne Zugangsdaten begrenzt. Nicht zulässige Adressen werden entfernt.

Vor der PDF-Bilddekodierung werden Header und Abmessungen geprüft: höchstens 16 Millionen Pixel und 8192 Pixel pro Kante. JPEG, PNG, GIF mit geprüften Framegrenzen und statisches WebP können verarbeitet werden. AVIF, animiertes PNG/WebP und nicht zuverlässig prüfbare Bilder ergeben die Illustration. Identische Bildquellen werden pro Export einmal geladen und gemeinsam im PDF eingebettet. Details zum geschützten Bildabruf stehen unter [Rezepte teilen](./sharing.md#api).

Große Auswahlen und Bilder benötigen mehr Speicher und Zeit. Für 50 oder 500 Rezepte wird keine feste Laufzeit zugesagt; Dateigröße, Textumfang, Gerät und Verbindung beeinflussen die Verarbeitung. Eine exportierte Datei enthält unabhängige Kopien. Das Widerrufen eines Freigabelinks entfernt bereits heruntergeladene Dateien nicht.
