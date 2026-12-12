# Architektur

## Überblick

Reine Client-Anwendung (React 19 + TypeScript strict + Vite 6 + Tailwind 4), ausgeliefert als statische
Dateien über GitHub Pages. Daten liegen ausschließlich in IndexedDB im Browser.

```
src/
  types.ts              Datenmodell (Deck, Note, Card, FsrsState, ReviewLog, Settings)
  db/
    database.ts         IndexedDB-Schema (versioniert, Migrationen)
    repo.ts             Alle Lese-/Schreiboperationen (Transaktionen)
    events.ts           Änderungs-Bus → Ansichten laden neu
  services/
    fsrs.ts             Kapselung von ts-fsrs (einzige Stelle, die die Bibliothek kennt)
    scheduler.ts        Warteschlangen, Limits, Tageswechsel, Geschwister-Trennung (rein funktional)
    study.ts            Bewerten, Undo, Session-Status (Pause/Fortsetzen)
    importer/           Anki-Textparser, Deck-Zuordnung, Duplikat-Erkennung
    backup.ts           JSON-Export/-Import mit Validierung
    stats.ts            Statistik-Berechnungen (rein funktional)
  lib/                  Zeit (Lerntage), Text (Arabisch, Suche), HTML-Bereinigung, Plattform
  hooks/                Routing, Einstellungen/Theme, DB-Abfragen, Lernsession, Sprachausgabe
  components/           UI-Bausteine, Kartenliste, Feldanzeige, Diagramme
  pages/                Seiten (Home, Lernen, Decks, Deck, Karten, Editor, Import, Statistik, Einstellungen)
vite-plugins/
  bundledDecks.ts       bindet data/*.txt als Beispieldecks ein (decks/index.json + Dateien)
```

## Entscheidungen

**FSRS über `ts-fsrs` 5.4.2 (gepinnt).** Etablierte Referenzimplementierung der FSRS-Autoren (open-spaced-repetition).
Version 6 setzt Node ≥ 24 voraus; 5.4.2 ist die letzte Version mit Node-20-Unterstützung und nutzt dieselben
FSRS-Standardparameter. Lernschritte 1 Min/10 Min, Neu-Lern-Schritt 10 Min (wie Anki).
Die App speichert den vollständigen Zustand (`due`, `stability`, `difficulty`, `elapsedDays`, `scheduledDays`,
`learningSteps`, `reps`, `lapses`, `state`, `lastReview`) als Zahlen, sodass er JSON-serialisierbar ist.
`ts-fsrs` erzwingt „Schwer < Gut < Leicht“ durch +1-Tag-Aufschläge, die das maximale Intervall überschreiten
können – `FsrsService` begrenzt das Intervall danach strikt.

**Undo** speichert eine exakte Kopie der Karte vor der Bewertung und die ID des Review-Logs; Rückgängig schreibt
die Kopie zurück und löscht den Log in einer Transaktion. Der Undo-Stapel (max. 20) liegt mit dem Session-Status
in IndexedDB und übersteht so auch ein Neuladen.

**Tageswechsel** um 4 Uhr (einstellbar). Wiederholungen gelten als fällig, wenn sie vor Ende des Lerntags fällig
werden; Lernkarten (Minuten-Intervalle) erst zum tatsächlichen Zeitpunkt, mit 20 Min Learn-ahead wie bei Anki.

**Neue Karten pro Tag zählen Notizen**, nicht Karten: Eine Vokabel bringt beide Richtungen mit. Zur
Geschwister-Trennung kommen zuerst alle Vorwärts-Karten der heutigen Auswahl, danach die umgekehrten Karten; außerdem
wird nie eine Karte derselben Notiz direkt nach ihrem Geschwister gezeigt, solange es eine Alternative gibt.

**Duplikat-Erkennung** über `dupKey` = bereinigter Text von Vorder- + Rückseite (Vokalzeichen bleiben Teil des
Schlüssels). Gleiche Notiz → überspringen; gleiche Notiz mit geänderten Tags/Formatierung → nur Text/Tags
aktualisieren, Karten und FSRS-Zustand bleiben unberührt.

**HTML-Bereinigung** mit DOMPurify (Allowlist: b, i, u, strong, em, br, div, p, span, ul, ol, li, sub, sup; keine
Attribute). Damit sind Skripte, Event-Handler, Styles (z. B. `font-size:36px` aus der Anki-Datei) und externe
Ressourcen ausgeschlossen. Bereinigt wird beim Import/Speichern und erneut bei der Anzeige. Es findet keine
Unicode-Normalisierung statt, Vokalzeichen bleiben exakt erhalten (getestet).

**Arabische Darstellung:** Felder, die überwiegend arabisch sind, erhalten `dir="rtl" lang="ar"`, die lokal
gebündelte Schrift Noto Naskh Arabic (Fallback Geeza Pro), 1,4-fache Größe und Zeilenhöhe 1,9. Arabische Einschübe in
deutschem Text werden in `<bdi lang="ar">` isoliert. Die Suche normalisiert nur für den Vergleich (ohne Vokalzeichen,
Alif-Varianten vereinheitlicht).

**Routing per Hash** (`#/decks/…`): funktioniert auf GitHub Pages ohne Serverkonfiguration, auch beim Neuladen.
Eigener Mini-Router statt react-router (weniger Abhängigkeiten).

**PWA** mit `vite-plugin-pwa` (Workbox, `registerType: 'prompt'`): Alle Dateien inkl. Schriften (woff2) und
Beispieldecks werden vorab gecacht. Ein Update wird nur angeboten („Aktualisieren“) und während einer Lernsession
zurückgehalten.

**Persistenz:** `navigator.storage.persist()` wird beim Start angefragt; Status in den Einstellungen.
Schema-Änderungen: `DB_VERSION` erhöhen und eine Migration in `MIGRATIONS` ergänzen – bestehende Daten bleiben erhalten.
Backups haben ein eigenes `schemaVersion`-Feld und werden vor dem Import validiert.

**Sync-Vorbereitung:** UUIDs für alle Datensätze und `updatedAt` an Decks, Notizen, Karten und Einstellungen. Für eine
spätere Synchronisierung fehlen noch Lösch-Markierungen (Tombstones); Löschungen sind derzeit endgültig.

**Diagramme** als eigenes SVG (keine Bibliothek). Der Deck-Fortschritt nutzt eine einfarbige Stufung
(Grau → helles Petrol → Petrol) statt Ampelfarben, damit er auch bei Farbfehlsichtigkeit lesbar bleibt.

## Tests

`npm test` (Vitest, jsdom, fake-indexeddb):
- FSRS-Integration: jede Bewertung für neue Karten, Wiederholung, Verspätung, Lapse, max. Intervall, Retention,
  Fuzzing, Serialisierung, Undo
- Scheduler: Deck-Reihenfolge, Limits, Tageswechsel, Geschwister-Trennung, Prioritäten
- Parser: Kopfzeilen, Trennzeichen, Anführungszeichen, Zeilenumbrüche, BOM/CRLF, Fehlerzeilen, HTML-Bereinigung,
  Vokalzeichen, echte Datei (287 Notizen, Tag-Verteilung)
- Import: Unterdecks, Duplikate, Erhalt des Lernfortschritts, Reihenfolge, Zieldeck
- Persistenz/Undo/Backup gegen IndexedDB
