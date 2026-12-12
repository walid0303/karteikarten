# Karteikarten – Arabisch-Vokabeltrainer für das iPhone

Eine persönliche, kostenlose Anki-Alternative als Web-App (PWA). Sie läuft im Browser, lässt sich auf dem
iPhone zum Home-Bildschirm hinzufügen und funktioniert danach **komplett offline**. Alle Lerndaten bleiben
auf deinem Gerät – es gibt keinen Server, kein Konto und keine Kosten.

- Spaced Repetition mit dem **FSRS-Algorithmus** (Bibliothek `ts-fsrs` 5.4.2)
- Karten in **beide Richtungen** (Deutsch → Arabisch und Arabisch → Deutsch)
- Arabische Schrift mit Vokalzeichen (Noto Naskh Arabic, lokal eingebunden), rechts-nach-links
- Import von Anki-Textdateien, Duplikat-Erkennung ohne Verlust des Lernfortschritts
- Statistiken, JSON-Backup, Dark Mode

---

## Online stellen – Schritt für Schritt (Windows)

### 1. Git und Node.js installieren

1. **Node.js** (LTS-Version) von <https://nodejs.org> herunterladen und installieren. Benötigt wird Node 20 oder neuer.
2. **Git** von <https://git-scm.com/download/win> installieren (alle Voreinstellungen übernehmen).
3. Eine neue Eingabeaufforderung (PowerShell) öffnen und prüfen:
   ```powershell
   node -v
   git --version
   ```

### 2. Projekt lokal starten (optional, zum Ausprobieren)

```powershell
cd C:\Users\walid\karteikarten
npm install
npm run dev
```

Dann im Browser <http://localhost:5173/karteikarten/> öffnen.

### 3. Repository auf GitHub anlegen und Projekt hochladen

1. Auf <https://github.com> ein kostenloses Konto anlegen bzw. anmelden.
2. Oben rechts **+ → New repository** wählen.
   - Name: `karteikarten` (beliebig – der Name wird Teil der Adresse)
   - Sichtbarkeit: **Public** (GitHub Pages ist für private Repositorys nur in bezahlten Tarifen verfügbar)
   - **Keine** README, .gitignore oder Lizenz hinzufügen
   - **Create repository**
3. In PowerShell im Projektordner (ersetze `DEIN-NAME` durch deinen GitHub-Benutzernamen):
   ```powershell
   cd C:\Users\walid\karteikarten
   git init -b main
   git add .
   git commit -m "Erste Version"
   git remote add origin https://github.com/DEIN-NAME/karteikarten.git
   git push -u origin main
   ```
   Beim ersten `git push` öffnet sich ein Anmeldefenster für GitHub.

> **Hinweis zur Vokabeldatei:** Bei einem öffentlichen Repository ist auch `data/Arabisch_Salam_L1-6_Anki.txt`
> öffentlich sichtbar und Teil der veröffentlichten Website. Die Vokabeln stammen aus einem Lehrbuch –
> wenn du das nicht veröffentlichen möchtest, trage vor dem `git add .` die Zeile `data/*.txt` in die
> Datei `.gitignore` ein. Die Datei kannst du dann auf dem iPhone über **Decks → Vokabeln importieren →
> Datei auswählen** (z. B. aus iCloud Drive) laden.

### Alternative ohne Git: fertige App im Browser hochladen

1. In PowerShell im Projektordner `npm install` (nur beim ersten Mal) und dann `npm run build` ausführen.
   Danach liegt die fertige App im Ordner `dist`.
2. Auf GitHub ein **öffentliches** Repository mit dem Namen **`karteikarten`** anlegen (genau dieser Name,
   weil die App für die Adresse `/karteikarten/` gebaut ist).
3. Auf der leeren Repository-Seite auf **„uploading an existing file“** klicken.
4. Den Ordner `dist` im Explorer öffnen, **alles darin** markieren (Strg+A, auch `.nojekyll`) und ins
   Browserfenster ziehen → unten **Commit changes**.
5. **Settings → Pages → Source: „Deploy from a branch“**, Branch **main**, Ordner **/ (root)** → **Save**.
6. Nach 1–2 Minuten ist die App unter `https://DEIN-NAME.github.io/karteikarten/` erreichbar.

**Update** (z. B. neue Vokabeldatei in `data\`): erneut `npm run build`, dann im Repository
**Add file → Upload files** und wieder den gesamten Inhalt von `dist` hineinziehen. Alte Dateien darf man
liegen lassen. In der App erscheint danach „Neue Version verfügbar“.

Bei dieser Variante gibt es keine automatischen Tests auf GitHub; führe vorher lokal `npm test` aus.

### 4. GitHub Pages aktivieren

1. Im Repository auf **Settings → Pages** gehen.
2. Unter **Build and deployment → Source** die Option **GitHub Actions** wählen.
3. Auf den Reiter **Actions** wechseln: Der Workflow „Testen und veröffentlichen“ läuft (ca. 1–2 Minuten).
   Falls er noch nicht gestartet ist: Workflow anklicken → **Run workflow**.
4. Sobald er grün ist, ist die App erreichbar unter:
   **`https://DEIN-NAME.github.io/karteikarten/`**

Bei jedem weiteren `git push` auf `main` wird automatisch getestet, gebaut und neu veröffentlicht.

### 5. Auf dem iPhone installieren

1. Den Link **in Safari** öffnen (nicht in Chrome o. Ä. – nur Safari kann auf iOS Web-Apps installieren).
2. Unten auf **Teilen** (Quadrat mit Pfeil) tippen → **„Zum Home-Bildschirm“** → **Hinzufügen**.
3. Die App ab jetzt immer über das neue Symbol auf dem Home-Bildschirm starten.
   Sie läuft dann im Vollbild, funktioniert offline, und iOS behandelt die Daten als App-Daten.
4. Beim ersten Start **„Arabisch-Vokabeln Salam! L1–6 laden“** antippen → **Importieren**.

> **Wichtig:** Safari kann Daten von Websites löschen, die lange nicht genutzt wurden. Erstelle daher
> regelmäßig unter **Einstellungen → Backup exportieren** eine Sicherung und lege sie in „Dateien“
> (z. B. iCloud Drive) ab. Die App erinnert dich alle 7 Tage daran.

### 6. Neue Vokabeldateien hinzufügen

**Variante A – in die App einbauen (erscheint für alle Geräte automatisch):**

1. Die neue Datei (gleiches Format, z. B. `Arabisch_Salam_L7-8_Anki.txt`) in den Ordner `data\` legen.
2. Hochladen:
   ```powershell
   git add data
   git commit -m "Vokabeln Lektion 7-8"
   git push
   ```
3. Nach 1–2 Minuten auf dem iPhone die App öffnen → es erscheint „Neue Version verfügbar“ → **Aktualisieren**.
4. **Decks → Vokabeln importieren → Mitgelieferte Vokabeln** → Datei wählen → **Importieren**.

**Variante B – direkt auf dem iPhone:** Datei in iCloud Drive / „Dateien“ ablegen, dann
**Decks → Vokabeln importieren → Datei auswählen**.

Wird eine erweiterte Datei erneut importiert (z. B. L1–8 statt L1–6), werden bereits vorhandene Vokabeln
erkannt und übersprungen – **dein Lernfortschritt bleibt erhalten**, nur neue Vokabeln kommen hinzu.
Unterdecks entstehen automatisch aus dem ersten Tag (z. B. `Lektion7` → „Arabisch › Lektion 7“).

---

## Während der Entwicklung auf dem iPhone testen (WLAN)

```powershell
npm run dev -- --host
```

Vite zeigt eine Adresse wie `http://192.168.178.23:5173/karteikarten/` an. Diese auf dem iPhone in Safari
öffnen (Laptop und iPhone müssen im selben WLAN sein; ggf. in der Windows-Firewall Node.js für
private Netzwerke erlauben).

Einschränkungen im Entwicklungsmodus: Über eine `http://`-Adresse im Netzwerk läuft **kein Service Worker**
(Browser erlauben ihn nur über HTTPS oder `localhost`). Offline-Modus und Update-Hinweis lassen sich daher nur
mit der veröffentlichten Version (GitHub Pages) oder lokal testen:

```powershell
npm run build
npm run preview
```

→ <http://localhost:4173/karteikarten/>

---

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver |
| `npm test` | Alle Tests (Vitest) |
| `npm run build` | Typprüfung + Produktions-Build nach `dist/` |
| `npm run preview` | Gebaute Version lokal ansehen (mit Service Worker) |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run icons` | App-Icons neu erzeugen |

## Bedienung

- **Lernen:** Karte antippen oder **Antwort zeigen**, dann bewerten: **Nochmal / Schwer / Gut / Leicht**.
  Unter jedem Button steht, wann die Karte wiederkommt.
- **Rückgängig:** Pfeil oben rechts (am Computer **Strg+Z**).
- **Pause:** **×** oben links – auf der Startseite erscheint „Session fortsetzen“.
- **Tastatur am Computer:** Leertaste/Enter = aufdecken, 1–4 = bewerten.
- **Tageswechsel:** 4 Uhr morgens (einstellbar) – Lernen nach Mitternacht zählt noch zum Vortag.
- **Neue Karten pro Tag:** zählt Vokabeln (Notizen). Bei 15 kommen also 15 Vokabeln in beide Richtungen,
  wobei die umgekehrte Karte erst nach den anderen neuen Karten erscheint.

Technische Details und Entscheidungen: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md)
