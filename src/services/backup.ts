/**
 * JSON-Backup: Export und Wiederherstellung aller Daten.
 */
import type { Card, Deck, Note, ReviewLog, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { ALL_STORES, DB_VERSION, getDb } from '../db/database';
import { notifyDbChanged } from '../db/events';

export const BACKUP_FORMAT = 'karteikarten-backup';
export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupData {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  dbVersion: number;
  exportedAt: number;
  data: {
    decks: Deck[];
    notes: Note[];
    cards: Card[];
    reviews: ReviewLog[];
    settings: Settings;
    nextPosition: number;
  };
}

export async function createBackup(now = Date.now()): Promise<BackupData> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readonly');
  const [decks, notes, cards, reviews, settingsRec, posRec] = await Promise.all([
    tx.objectStore('decks').getAll(),
    tx.objectStore('notes').getAll(),
    tx.objectStore('cards').getAll(),
    tx.objectStore('reviews').getAll(),
    tx.objectStore('meta').get('settings'),
    tx.objectStore('meta').get('nextPosition'),
  ]);
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    dbVersion: DB_VERSION,
    exportedAt: now,
    data: {
      decks,
      notes,
      cards,
      reviews,
      settings: { ...DEFAULT_SETTINGS, ...(settingsRec?.value as Partial<Settings> | undefined) },
      nextPosition: (posRec?.value as number | undefined) ?? 1,
    },
  };
}

export class BackupValidationError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Prüft eine Backup-Datei und liefert verständliche Fehlermeldungen. */
export function validateBackup(raw: unknown): BackupData {
  const fail = (msg: string): never => {
    throw new BackupValidationError(msg);
  };
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) {
    fail('Dies ist keine Backup-Datei dieser App.');
  }
  const b = raw as Record<string, unknown>;
  if (!isNum(b.schemaVersion)) fail('Die Backup-Datei hat keine gültige Schema-Version.');
  if ((b.schemaVersion as number) > BACKUP_SCHEMA_VERSION) {
    fail('Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  }
  const d = b.data;
  if (!isObj(d)) return fail('Die Backup-Datei enthält keine Daten.');
  for (const key of ['decks', 'notes', 'cards', 'reviews'] as const) {
    if (!Array.isArray(d[key])) fail(`Im Backup fehlt die Liste „${key}“.`);
  }
  const decks = d.decks as unknown[];
  const notes = d.notes as unknown[];
  const cards = d.cards as unknown[];
  const reviews = d.reviews as unknown[];

  decks.forEach((x, i) => {
    if (!isObj(x) || !isStr(x.id) || typeof x.name !== 'string' || !isNum(x.order)) {
      fail(`Deck Nr. ${i + 1} ist unvollständig.`);
    }
  });
  const deckIds = new Set(decks.map((x) => (x as Deck).id));
  notes.forEach((x, i) => {
    if (
      !isObj(x) ||
      !isStr(x.id) ||
      !isStr(x.deckId) ||
      typeof x.front !== 'string' ||
      typeof x.back !== 'string'
    ) {
      fail(`Notiz Nr. ${i + 1} ist unvollständig.`);
    }
    if (!deckIds.has((x as Note).deckId))
      fail(`Notiz Nr. ${i + 1} verweist auf ein unbekanntes Deck.`);
  });
  const noteIds = new Set(notes.map((x) => (x as Note).id));
  cards.forEach((x, i) => {
    const f = isObj(x) ? x.fsrs : undefined;
    if (
      !isObj(x) ||
      !isStr(x.id) ||
      !isStr(x.noteId) ||
      !isObj(f) ||
      !isNum(f.due) ||
      !isNum(f.stability) ||
      !isNum(f.difficulty) ||
      !isNum(f.state)
    ) {
      fail(`Karte Nr. ${i + 1} ist unvollständig (FSRS-Zustand fehlt).`);
    }
    if (!noteIds.has((x as Card).noteId))
      fail(`Karte Nr. ${i + 1} verweist auf eine unbekannte Notiz.`);
  });
  reviews.forEach((x, i) => {
    if (!isObj(x) || !isStr(x.id) || !isStr(x.cardId) || !isNum(x.rating) || !isNum(x.reviewedAt)) {
      fail(`Wiederholung Nr. ${i + 1} ist unvollständig.`);
    }
  });

  return {
    format: BACKUP_FORMAT,
    schemaVersion: b.schemaVersion as number,
    dbVersion: isNum(b.dbVersion) ? b.dbVersion : DB_VERSION,
    exportedAt: isNum(b.exportedAt) ? b.exportedAt : Date.now(),
    data: {
      decks: decks as Deck[],
      notes: notes as Note[],
      cards: cards as Card[],
      reviews: reviews as ReviewLog[],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(isObj(d.settings) ? (d.settings as Partial<Settings>) : {}),
      },
      nextPosition: isNum(d.nextPosition) ? d.nextPosition : cards.length + 1,
    },
  };
}

export function parseBackupText(text: string): BackupData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupValidationError('Die Datei ist kein gültiges JSON.');
  }
  return validateBackup(raw);
}

/** Ersetzt alle vorhandenen Daten durch das Backup (eine Transaktion – alles oder nichts). */
export async function restoreBackup(backup: BackupData): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  await Promise.all(ALL_STORES.map((s) => tx.objectStore(s).clear()));
  const { decks, notes, cards, reviews, settings, nextPosition } = backup.data;
  for (const d of decks) await tx.objectStore('decks').put(d);
  for (const n of notes) await tx.objectStore('notes').put(n);
  for (const c of cards) await tx.objectStore('cards').put(c);
  for (const r of reviews) await tx.objectStore('reviews').put(r);
  await tx
    .objectStore('meta')
    .put({ key: 'settings', value: { ...settings, lastBackupAt: backup.exportedAt } });
  await tx.objectStore('meta').put({ key: 'nextPosition', value: nextPosition });
  await tx.done;
  notifyDbChanged();
}

/** Löscht alle Daten (Decks, Karten, Historie, Einstellungen). */
export async function wipeAllData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  await Promise.all(ALL_STORES.map((s) => tx.objectStore(s).clear()));
  await tx.done;
  notifyDbChanged();
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `karteikarten-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

/**
 * Gibt die Datei weiter: auf dem iPhone über das Teilen-Menü (in „Dateien“ sichern),
 * sonst als Download. Liefert false, wenn der Nutzer abgebrochen hat.
 */
export async function shareOrDownload(
  fileName: string,
  content: string,
  mime = 'application/json',
): Promise<boolean> {
  const file = new File([content], fileName, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (isTouch && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: fileName });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Teilen nicht möglich → auf Download ausweichen
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
