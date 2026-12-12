import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Bindet alle .txt-Dateien aus `data/` als statische Beispieldecks ein.
 * - Build: Dateien werden nach `decks/<datei>` kopiert, dazu `decks/index.json`.
 * - Dev-Server: dieselben Pfade werden per Middleware ausgeliefert.
 */
export interface BundledDeckInfo {
  file: string;
  title: string;
  noteCount: number;
}

function deckTitle(file: string): string {
  if (/salam/i.test(file)) {
    const m = file.match(/L(\d+)-(\d+)/i);
    return m ? `Arabisch-Vokabeln Salam! L${m[1]}–${m[2]}` : 'Arabisch-Vokabeln Salam!';
  }
  return file
    .replace(/\.txt$/i, '')
    .replace(/_Anki$/i, '')
    .replace(/_/g, ' ');
}

function countNotes(content: string): number {
  return content.split(/\r?\n/).filter((l) => l.trim() !== '' && !l.startsWith('#')).length;
}

function readDecks(dataDir: string): { info: BundledDeckInfo; content: string }[] {
  if (!fs.existsSync(dataDir)) return [];
  return fs
    .readdirSync(dataDir)
    .filter((f) => f.toLowerCase().endsWith('.txt'))
    .sort()
    .map((file) => {
      const content = fs.readFileSync(path.join(dataDir, file), 'utf8');
      return { info: { file, title: deckTitle(file), noteCount: countNotes(content) }, content };
    });
}

export function bundledDecks(dataDir: string): Plugin {
  return {
    name: 'bundled-decks',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
        const m = url.match(/\/decks\/(.+)$/);
        if (!m) return next();
        const decks = readDecks(dataDir);
        if (m[1] === 'index.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(decks.map((d) => d.info)));
          return;
        }
        const deck = decks.find((d) => d.info.file === m[1]);
        if (!deck) return next();
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(deck.content);
      });
    },
    generateBundle() {
      const decks = readDecks(dataDir);
      for (const d of decks) {
        this.emitFile({ type: 'asset', fileName: `decks/${d.info.file}`, source: d.content });
      }
      this.emitFile({
        type: 'asset',
        fileName: 'decks/index.json',
        source: JSON.stringify(decks.map((d) => d.info)),
      });
    },
  };
}
