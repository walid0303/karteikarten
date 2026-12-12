/**
 * IndexedDB-Zugriff mit versioniertem Schema.
 *
 * Neue Schemaversionen: DB_VERSION erhöhen und eine Migration an `MIGRATIONS` anhängen.
 * Migrationen laufen nacheinander von der vorhandenen bis zur neuen Version,
 * bestehende Daten bleiben dabei erhalten.
 */
import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb';
import type { Card, Deck, Note, ReviewLog } from '../types';

export const DB_NAME = 'karteikarten';
export const DB_VERSION = 1;

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface KarteikartenDB extends DBSchema {
  decks: { key: string; value: Deck };
  notes: { key: string; value: Note; indexes: { deckId: string; dupKey: string } };
  cards: { key: string; value: Card; indexes: { noteId: string; deckId: string } };
  reviews: {
    key: string;
    value: ReviewLog;
    indexes: { cardId: string; dayKey: string; reviewedAt: number };
  };
  meta: { key: string; value: MetaRecord };
}

export type StoreName = StoreNames<KarteikartenDB>;
export const ALL_STORES: StoreName[] = ['decks', 'notes', 'cards', 'reviews', 'meta'];

type UpgradeTx = IDBPTransaction<KarteikartenDB, StoreName[], 'versionchange'>;
type Migration = (db: IDBPDatabase<KarteikartenDB>, tx: UpgradeTx) => void;

/** MIGRATIONS[i] überführt Version i in Version i+1. */
const MIGRATIONS: Migration[] = [
  // 0 → 1: Grundschema
  (db) => {
    db.createObjectStore('decks', { keyPath: 'id' });
    const notes = db.createObjectStore('notes', { keyPath: 'id' });
    notes.createIndex('deckId', 'deckId');
    notes.createIndex('dupKey', 'dupKey');
    const cards = db.createObjectStore('cards', { keyPath: 'id' });
    cards.createIndex('noteId', 'noteId');
    cards.createIndex('deckId', 'deckId');
    const reviews = db.createObjectStore('reviews', { keyPath: 'id' });
    reviews.createIndex('cardId', 'cardId');
    reviews.createIndex('dayKey', 'dayKey');
    reviews.createIndex('reviewedAt', 'reviewedAt');
    db.createObjectStore('meta', { keyPath: 'key' });
  },
];

let dbPromise: Promise<IDBPDatabase<KarteikartenDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<KarteikartenDB>> {
  if (!dbPromise) {
    dbPromise = openDB<KarteikartenDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, newVersion, tx) {
        for (let v = oldVersion; v < (newVersion ?? DB_VERSION); v++) {
          MIGRATIONS[v]?.(db, tx);
        }
      },
      blocking() {
        // Eine neuere App-Version (anderer Tab) möchte das Schema aktualisieren.
        void dbPromise?.then((db) => db.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

/** Nur für Tests: Verbindung schließen und vergessen. */
export async function closeDbForTests(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}
