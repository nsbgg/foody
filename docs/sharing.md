# Rezepte teilen

Stand: 8. Dezember 2026. Für die Bedienung der normalen Gerichtebibliothek, den Importdialog und den Dateivergleich siehe [Gerichte, Import und Dateiexport](./recipe-library.md). Alle Neuerungen dieses Stands sind im [Änderungsprotokoll](./changelog.md) gesammelt.

Beliebig viele ausgewählte Rezepte werden als unveränderliche Momentaufnahme geteilt. Die Freigabe hat weder eine feste Rezeptanzahl noch eine Grenze für die gemeinsame Datengröße. Auch größere Auswahlen mit eingebetteten Bildern können mit einem einzigen Link geteilt werden. Die Validierung und Größenlimits der einzelnen Rezepte und Bilder bleiben bestehen. Spätere Änderungen am Original beeinflussen die Freigabe nicht. Geplante Mahlzeiten, Einkaufslisten und private Haushaltsdaten werden nicht mitgeteilt.

Auswahlen mit 50, 500 oder mehr Rezepten verwenden denselben Ablauf. Es gibt keine feste Laufzeitzusage: Datenumfang, Bilder, Gerät, Server und Verbindung bestimmen die Dauer. Die Fortschrittsanzeige meldet den tatsächlich verarbeiteten Umfang.

## Ziele und Ablauf

- **Link für Gäste:** Ohne Account lesbar. Jeder mit dem vollständigen Link kann ausschließlich die ausgewählten Rezepte bis zum Ablauf ansehen.
- **Person:** Der vollständige Link und ein angemeldeter Account mit der angegebenen E-Mail-Adresse sind nötig. Es wird keine automatische E-Mail verschickt. Die Erstellung verrät nicht, ob ein Account existiert. Da E-Mail-Adressen noch nicht verifiziert sind, gibt es bewusst keinen E-Mail-basierten Freigabe-Posteingang.
- **Eigener anderer Haushalt:** Der Link ist nur für Mitglieder dieses Zielhaushalts lesbar. Der erstellende Account muss beiden Haushalten angehören. Zum Teilen an andere Haushalte wird ein Personen- oder Gastlink verschickt; angemeldete Empfänger wählen beim Übernehmen einen eigenen Haushalt.

Links gelten 1 bis 30 Tage (Standard: 7 Tage) und sind jederzeit durch Mitglieder des Quellhaushalts widerrufbar. Das Entfernen der erstellenden Person aus dem Quellhaushalt widerruft ihre Links dauerhaft, auch bei späterem Wiedereintritt. Bereits angelegte Kopien bleiben im Zielhaushalt erhalten.

Angemeldete Empfänger können die gesamte Auswahl ausdrücklich in einen Haushalt übernehmen, dem sie angehören. Die Kopien erhalten neue IDs. Ein erneutes Übernehmen derselben Freigabe in denselben Haushalt erzeugt keine Duplikate. Batch und Übernahmebeleg werden in derselben SQLite-Transaktion geschrieben.

Neue Freigaben speichern jedes Rezept als eigenen unveränderlichen Snapshot. Erstellung und Übernahme verarbeiten die Rezepte einzeln in einer Transaktion und erzeugen keinen gemeinsamen riesigen JSON-String. Bereits vorhandene Freigabelinks bleiben lesbar und übernehmbar.

Die Vorschau lädt automatisch mehrere Portionen mit höchstens 20 Rezepten und einem Zielbudget von 6 MB je Antwort; ein einzelnes gültiges Rezept wird immer vollständig geliefert. Das begrenzt einzelne Übertragungen, nicht die Gesamtgröße der Auswahl. Jede Portion prüft die Freigabe erneut. Bei einer Drosselung wartet der Client gemäß `Retry-After` und setzt an derselben Stelle fort. Verlassen der Seite oder ein neuer Ladevorgang bricht die alte Übertragung ab.

Erstellen, Laden und Übernehmen zeigen einen nativen Fortschrittsbalken mit Prozentwert und verarbeiteter Rezeptanzahl. Beim Laden wird nach jeder empfangenen Portion weitergezählt; bis zur ersten Antwort ist die Gesamtzahl noch unbekannt. Erstellung und Übernahme melden verarbeitete Rezepte vom Server und erreichen 100 Prozent erst nach erfolgreichem Commit. Bei einem Fehler verschwindet der Balken zugunsten der Fehlermeldung.

## Ansichten und Dateien

Die Freigabeseite lässt sich zwischen vollständiger Detailansicht und den Kacheln der Gerichtebibliothek umschalten. Kacheln öffnen das vollständige Rezept in einem Dialog. Dropdown und Übernehmen-Schaltfläche sind auf großen Bildschirmen gleich hoch ausgerichtet; auf schmalen Bildschirmen stehen sie untereinander.

Die beiden Ansichten werden über beschriftete Symbole mit erkennbarem Auswahlzustand gewechselt. Die Auswahl des Zielhaushalts verwendet dieselbe zugängliche Auswahlkomponente wie die übrige Anwendung. In Rezeptdialogen füllen die Fotos ihren Bildbereich im Coverformat; die Scrollleisten und die abgerundete Außenkontur passen sich dem übrigen Foody-Design an.

PDF und JSON exportieren standardmäßig alle sichtbaren Rezepte. „Rezepte auswählen“ erlaubt einen Export einzelner Rezepte; diese Auswahl bleibt beim Ansichtswechsel erhalten. Die Übernahme in einen Haushalt betrifft weiterhin die vollständige Freigabe. Die Dateien enthalten ausschließlich Rezeptdaten, keine internen IDs, Freigabegeheimnisse oder Haushaltsinformationen.

Im Dialog „Rezepte importieren“ können Foody-JSON-Dateien und mit Foody exportierte PDFs ausgewählt werden. Eine Vorschau zeigt Anzahl und Titel vor dem Speichern. Vollständig identische Rezepte im aktuellen Haushalt und wiederholte Einträge derselben Datei werden als Duplikate markiert und standardmäßig übersprungen. Einzelne oder alle Duplikate lassen sich ausdrücklich trotzdem importieren. Verglichen werden sämtliche Rezeptangaben einschließlich Zutaten- und Schrittreihenfolge, Bildern, Quelle und Archivstatus; interne IDs und Revisionen zählen nicht. Fehlende zusätzliche Bilder und eine leere Bildliste sind gleichwertig. Ein gleicher Titel allein führt nicht zum Überspringen. Wenn alle Einträge übersprungen werden, ist die Importaktion deaktiviert.

Der Importdialog trennt **Link einfügen** und **Datei auswählen**. Die Dateiauswahl nennt die geladene Datei; **Datei entfernen** setzt die Auswahl und ihre Vorschau zurück. Die Tabs sind mit Pfeiltasten sowie Pos1/Ende bedienbar. Eine ausführliche Schrittfolge steht unter [Foody-Dateien importieren](./recipe-library.md#foody-dateien-importieren).

Der Import validiert die gesamte Auswahl und speichert die gewählten Rezepte gemeinsam mit neuen IDs im lokalen Haushalt; die vorhandene Synchronisierung übernimmt anschließend die Übertragung zum Server. Die Duplikatprüfung verwendet die aktuell auf dem Gerät vorhandene Sammlung; sie ersetzt keine serverseitige Eindeutigkeitsregel oder einen vollständig synchronisierten Stand. Ungültige Auswahlen werden vollständig abgelehnt. Allgemeine PDFs und Scans werden nicht als Rezepte erkannt.

Das Dateiformat ist `{format:"foody-recipes",version:1,recipes:[...]}`. PDFs enthalten A4-Rezeptblätter mit grafischem Foody-Logo, Rezeptfoto, Zutaten und Zubereitung sowie dieselben verlustfreien Rezeptdaten in ihren Metadaten. Zutaten und Zubereitung stehen in getrennten Spalten. Normale Rezepte bleiben einseitig; sehr umfangreiche Rezepte laufen mit lesbarer Schrift auf Fortsetzungsseiten weiter. Auch einzelne überlange Zutaten und Zubereitungsschritte können an Zeilengrenzen umgebrochen werden. Jedes neue Rezept beginnt auf einer neuen Seite. Inhalte werden nicht abgeschnitten. Bei fehlenden oder nicht erreichbaren Fotos erscheint eine grafische Tellerillustration. Dateiimporte und -exporte sind auf 128 MiB je Datei begrenzt, ohne feste Rezeptanzahl. Unsichere Quellen- und Bildadressen werden entfernt.

Zutaten verwenden 9,5 pt und Schritte 10 pt. Lange Beschreibungen werden im Rezepttext mitgeführt, statt die Titelsektion zu verkleinern. Fortsetzungsseiten wiederholen Logo und Rezepttitel; die Fußzeilen zeigen die globale Seitenzahl. Lange Quellen werden lesbar am Rezeptende untergebracht. Eine lange Zubereitung verkleinert die unabhängige Zutatenspalte nicht.

Vor der Bilddekodierung werden Header und Abmessungen geprüft: höchstens 16 Millionen Pixel und 8192 Pixel pro Kante. Übergrößen, nicht sicher prüfbare Bilder sowie AVIF und animierte PNG/WebP erhalten ebenfalls die Illustration; der PDF-Export wird dadurch nicht abgebrochen. Wiederverwendete Bildquellen werden pro Export nur einmal geladen und als gemeinsames PDF-Bildobjekt eingebettet.

Rezeptfotos füllen den festen Bildrahmen proportional und zentriert aus (Cover). Überstehende Bildteile werden auf diesen Rahmen beschnitten, sodass alle Fotos dasselbe sichtbare Seitenverhältnis ohne freie Ränder haben.

Der PDF-Export unterstützt auch zusätzliche Schriftzeichen wie Emoji, Griechisch oder CJK. Text innerhalb der PDF-Standardschrift bleibt auswählbar. Andere Absätze werden lokal mit den Systemschriften des Browsers gerendert und als hochauflösende Bildzeilen eingebettet; ihre Darstellung entspricht der verfügbaren Schriftabdeckung des Geräts. Diese Absätze sind im PDF nicht als Text auswählbar, bleiben beim Reimport aber exakt erhalten. Es werden keine externen Schriftarten geladen. Link- und Dateiimport sperren sich während der Verarbeitung gegenseitig; geschlossene Importdialoge werden durch späte Antworten nicht erneut geöffnet.

Im normalen Gerichte-Tab stehen PDF- und JSON-Export ausschließlich im Auswahlmodus zusammen mit den Aktionen zum Auswählen und Teilen zur Verfügung. Es zählen ausschließlich markierte Rezepte, auch wenn sie durch eine spätere Suche ausgeblendet sind. „Alles auswählen“ markiert die aktuell angezeigten Gerichte unter Berücksichtigung von Such- und Archivfilter. Bei leerer Auswahl sind die Exportaktionen deaktiviert; nach „Auswahl beenden“ werden sie ausgeblendet. Dateiformat, PDF-Gestaltung und Wiederimport entsprechen dem Export geteilter Rezepte.

Rezeptbilder für diesen PDF-Export werden über `POST /api/recipe-images` mit `{recipeId,url}` und explizitem `X-Household-Id` geladen. Anmeldung und CSRF sind verpflichtend. Der Server akzeptiert nur die exakte aktuelle Bildadresse des angegebenen Haushaltsrezepts und prüft Session, Mitgliedschaft und Bildzuordnung vor und nach dem Abruf erneut. Es gelten dieselben sicheren Downloadgrenzen wie bei Freigabebildern, drei gleichzeitige Abrufe und 1000 Anfragen pro Benutzer und Minute. Bilder werden pro Export zwischengespeichert; eingebettete JPEG-Bilder bleiben lokal. Beim Verlassen des Gerichte-Tabs oder Wechsel des Haushalts werden laufende Bildanfragen abgebrochen und späte Downloads unterdrückt.

## Sicherheitsgrenzen

- 32 kryptografisch zufällige Bytes; ausschließlich SHA-256-Hash des Link-Geheimnisses gespeichert. Das Geheimnis wird nur bei der Erstellung zurückgegeben.
- Der Client verwendet `/share#<Geheimnis>` und überträgt das Geheimnis ausschließlich im JSON-Body. Es gehört weder in Suchparameter, Logs, Analytics noch in dauerhafte Browser-Speicher.
- Gastansichten liefern nur Rezeptdaten, Anzahl und Ablauf; keine E-Mail-Adressen, Mitglieder, Quellhaushaltsnamen oder Quellrezept-IDs.
- Jede Vorschau und Übernahme prüft Ablauf, Widerruf, Quellmitgliedschaft und gegebenenfalls Zielbindung erneut.
- Die Übernahme verlangt Anmeldung, CSRF-Prüfung und Zielmitgliedschaft. Der anonyme Vorschau-Endpunkt ist ausschließlich lesend, begrenzt Anfragen pro IP und erzeugt keine anonymen Sessions.
- Jedes Rezept wird vor der Freigabe einzeln validiert; es gibt keine zusätzliche Summengrößengrenze. Höchstens 30 aktive Freigaben pro Quellhaushalt und 10 neue Freigaben pro Person und Minute. Abgelaufene/widerrufene Freigaben werden bei der nächsten Erstellung entfernt. Die Erstellung ruft keine externen Bilder ab; die Freigabe enthält dieselben HTTP(S)-Bilder und eingebetteten JPEG-Bilder wie das ausgewählte Rezept. Beim ausdrücklichen PDF-Export dürfen Bilder dieser Freigabe über den abgesicherten Bild-Endpunkt geladen werden. Bildinhalte können persönliche Informationen enthalten und sollten vor dem Teilen geprüft werden.

## API

Alle Antworten sind `Cache-Control: no-store`. Verwaltungsrouten liegen hinter der normalen API-Anmeldung, Herkunftsprüfung, CSRF- und Benutzerbegrenzung.

- `POST /api/households/:householdId/recipe-shares`: `{recipeIds, target, expiresInDays}` → `{share, token}`. Ziel: `{kind:"guest"}`, `{kind:"user",email}` oder `{kind:"household",householdId}`.
- `GET /api/households/:householdId/recipe-shares`: `{shares}` ohne Geheimnisse.
- `DELETE /api/households/:householdId/recipe-shares/:shareId`: Widerruf, `204`.
- `POST /api/recipe-shares/resolve`: `{token,offset?}` → `{id,recipeCount,createdAt,expiresAt,recipes,nextOffset?}`. `offset` beginnt bei 0; `recipeCount` zählt die ganze Freigabe, `recipes` enthält die aktuelle Portion. Solange `nextOffset` vorhanden ist, wird mit diesem Wert und demselben Token weitergeladen. Nur Gastfreigaben funktionieren anonym. Nach erfolgreicher Autorisierung enthalten haushaltsgebundene Freigaben zusätzlich `targetHouseholdId`; die Oberfläche legt damit den einzig zulässigen Zielhaushalt fest. Gast- und Personenfreigaben enthalten dieses Feld nicht.
- `POST /api/recipe-shares/image`: `{token,url}` → Rasterbild als Binärantwort. Akzeptiert ausschließlich exakte Bildadressen eines autorisierten Freigabe-Snapshots und prüft den Zugriff vor und nach dem Abruf erneut. JPEG, PNG, WebP, GIF und AVIF sind bis 5 MB erlaubt; SVG und HTML werden abgelehnt. DNS-Prüfung, Verbindungs-Pinning und Redirect-Validierung verhindern Zugriffe auf interne Adressen. Es gelten zwölf Sekunden Abruffrist, höchstens drei gleichzeitige Abrufe und ein separates Limit von 1000 Bildanfragen pro IP und Minute. Der Client behält Bilder nur für diesen Export im Speicher und lädt gleiche Adressen pro Export einmal. Kurze Drosselungen werden höchstens zweimal wiederholt, sonst wird eine Illustration verwendet.
- `POST /api/recipe-shares/:shareId/accept`: `{token,householdId}` → `{recipeIds,alreadyAccepted}`.

Die öffentlichen Routen werden nach Sicherheits- und JSON-Middleware, aber vor der globalen API-Anmeldesperre installiert. Verwaltende Routen werden nach dieser Sperre installiert.

Erstellung und Übernahme unterstützen zusätzlich `Accept: application/x-ndjson`. Dann enthält jede Zeile eine Nachricht: `{type:"progress",completed,total}`, abschließend `{type:"result",result}` mit dem normalen API-Ergebnis. Fehler nach Beginn der Übertragung erscheinen als `{type:"error",error,code}`; ohne abschließende Ergebnisnachricht gilt der Vorgang clientseitig als unbestätigt. Berechtigungen und CSRF-Prüfungen bleiben unverändert. Ohne diesen Accept-Header bleibt die normale JSON-Antwort erhalten. Der Client bricht eine inaktive Übertragung nach 15 Sekunden ab; neue Fortschrittsdaten setzen diese Frist zurück.
