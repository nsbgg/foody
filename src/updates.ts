export type ProductUpdate = {
  id: string;
  date: string;
  title: string;
  description: string;
  sections: { title: string; items: string[] }[];
};

export const productUpdates: ProductUpdate[] = [
  {
    id: "2026-12-08-app-symbol-und-start",
    date: "2026-12-08",
    title: "Foody beim Teilen und Starten erkennen",
    description:
      "Ein gemeinsames App-Symbol für installierte Apps und Linkvorschauen – und ein ruhiger, dunkler Start.",
    sections: [
      {
        title: "App-Symbol und Linkvorschau",
        items: [
          "Das neue Foody-App-Symbol erscheint als PWA-Icon und als Vorschaubild geteilter Links. Für Plattformen ohne SVG-Unterstützung stehen passende PNG-Versionen bereit.",
          "Die Linkvorschau zeigt Foody als Marke. Private Rezeptinhalte und Freigabegeheimnisse werden darin nicht angezeigt.",
        ],
      },
      {
        title: "Dunkler Ladebildschirm",
        items: [
          "Während Foody startet, siehst du nur das grüne Foody-Logo auf dunklem Hintergrund. Sobald deine Küche bereit ist, öffnet sich die gewohnte Ansicht in deinem gewählten Farbschema.",
          "Der Browser oder das Betriebssystem kann davor einen eigenen Startbildschirm mit dem App-Symbol anzeigen.",
        ],
      },
    ],
  },
  {
    id: "2026-12-08-rezeptsammlung",
    date: "2026-12-08",
    title: "Rezepte leichter finden, teilen und mitnehmen",
    description:
      "Neue Möglichkeiten für deine Gerichte: Rezepte mit Bildern importieren, große Sammlungen teilen und ausgewählte Lieblingsrezepte als PDF oder JSON mitnehmen.",
    sections: [
      {
        title: "Aus Links und Dateien importieren",
        items: [
          "Foody übernimmt verfügbare Rezeptbilder automatisch von Chefkoch und anderen unterstützten Rezeptseiten. Angaben und Bildquelle kannst du vor dem Speichern prüfen und ergänzen.",
          "Im Importdialog wechselst du zwischen „Link einfügen“ und „Datei auswählen“. Beide Bereiche sind auch mit der Tastatur erreichbar.",
          "Foody-Dateien als JSON und mit Foody exportierte PDFs lassen sich wieder importieren. Dateiname, Rezeptanzahl und Vorschau helfen dir bei der Kontrolle; „Datei entfernen“ setzt die Auswahl zurück.",
          "Vollständig identische Rezepte im Haushalt oder mehrfach in derselben Datei werden erkannt und zunächst übersprungen. Über „Überspringen“ kannst du einzelne oder alle Duplikate trotzdem als Kopien importieren. Ein gleicher Titel allein reicht nicht aus.",
        ],
      },
      {
        title: "Mit dem Alphabet schneller durch deine Gerichte",
        items: [
          "Suche und „Importieren“ stehen direkt bereit. Unter „Mehr“ findest du Rezeptauswahl, geteilte Rezepte und das Archiv. Die Suche lässt sich mit einem Klick leeren.",
          "Die A–Z-Leiste rechts führt dich per Klick oder Ziehen zum gewünschten Buchstaben. Langsames Ziehen macht die Auswahl einzelner Gerichte genauer.",
          "Beim Überfahren oder Fokussieren öffnet sich die Vorschau. Sie zeigt ausschließlich Gerichte des angezeigten Buchstabens; ein Klick auf ein Gericht öffnet direkt das Rezept.",
          "Im Auswahlmodus stehen „Alles auswählen“, Teilen, PDF und JSON gemeinsam bereit. Exportiert werden nur markierte Rezepte; „Auswahl beenden“ räumt die zusätzlichen Aktionen wieder weg.",
        ],
      },
      {
        title: "Große Sammlungen gemeinsam nutzen",
        items: [
          "Auch große Auswahlen mit 50, 500 oder mehr Rezepten lassen sich mit einem gemeinsamen Freigabelink teilen. Wie lange es dauert, hängt unter anderem von den Bildern und deiner Verbindung ab.",
          "Beim Freigeben, Laden und Übernehmen zeigen Ladebalken den Fortschritt mit Prozentwert und Rezeptanzahl.",
          "Auf der Freigabeseite wechselst du über die Ansichtssymbole zwischen vollständigen Rezepten und den vertrauten Kacheln aus „Gerichte“. Kacheln öffnen das Rezept in einem Dialog; deine Exportauswahl bleibt beim Wechsel erhalten.",
          "Auf der Freigabeseite kannst du alle Rezepte oder eine Auswahl als PDF oder JSON herunterladen. Die Übernahme in deinen gewählten Haushalt betrifft weiterhin die vollständige Freigabe. Haushaltsauswahl und Übernehmen sind übersichtlich ausgerichtet.",
        ],
      },
      {
        title: "PDFs zum Kochen und Wiederimportieren",
        items: [
          "PDFs erhalten das grafische Foody-Logo, Rezeptfoto, Zutaten und Zubereitung in einem gemeinsamen Layout. Die Fotos füllen ihren Bildrahmen gleichmäßig aus.",
          "Jedes neue Rezept startet auf einer neuen Seite. Normale Rezepte bleiben einseitig; sehr lange Rezepte erhalten lesbare Fortsetzungsseiten mit Rezepttitel und Seitenzahlen, statt immer kleiner zu werden.",
          "Auch zusätzliche Schriftzeichen wie Emoji, Griechisch und chinesische, japanische oder koreanische Zeichen können dargestellt werden. Nicht verfügbare Rezeptfotos werden durch eine Tellerillustration ersetzt, damit der Export weitergehen kann.",
          "PDF und JSON behalten die Rezeptangaben für den späteren Foody-Import. Interne Rezeptkennungen, Haushaltsinformationen und Freigabegeheimnisse werden nicht mit exportiert.",
        ],
      },
      {
        title: "Dialoge und Zuverlässigkeit",
        items: [
          "Rezeptfotos zeigen einen größeren, gleichmäßig gefüllten Bildbereich im Dialog.",
          "Die Scrollleiste passt sich dem Foody-Design und dem gewählten Farbschema an. Die abgerundete Außenkontur bleibt auch bei langen, gescrollten Inhalten erhalten.",
          "Sicherheitsupdates für verwendete Bibliotheken sind eingespielt. Die Neuigkeiten sind auch ohne Anmeldung über den Link am Seitenende erreichbar.",
        ],
      },
    ],
  },
];
