# Entwicklung

Voraussetzung: Node.js ≥ 20.

```powershell
npm install        # einmalig
npm run dev        # Entwicklungsserver → http://localhost:5173/karteikarten/
npm test           # Tests (Vitest)
npm run lint       # ESLint
npm run build      # Typprüfung + Build nach dist/
npm run preview    # Build lokal ansehen (inkl. Service Worker)
```

Auf dem iPhone im WLAN testen: `npm run dev -- --host` und die angezeigte Netzwerk-Adresse in Safari öffnen.
Über `http://` im Netzwerk läuft kein Service Worker (Offline/Update-Hinweis nur mit HTTPS oder `localhost`).

## Veröffentlichen

Jeder Push auf `main` löst den Workflow `.github/workflows/deploy.yml` aus: Lint, Tests, Build und
Veröffentlichung in den Branch `gh-pages`, den GitHub Pages ausliefert. Nach 1–2 Minuten ist die neue
Version online.

## Vokabeldateien

`data/*.txt` ist in `.gitignore` und wird nicht hochgeladen. Liegen dort Dateien, werden sie bei einem
lokalen Build als „Mitgelieferte Vokabeln“ eingebunden, und die Tests prüfen zusätzlich die echte Datei.
