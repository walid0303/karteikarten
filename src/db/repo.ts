/**
 * Repository: alle Lese- und Schreiboperationen auf IndexedDB.
 * Jede schreibende Funktion läuft in einer Transaktion und meldet danach eine Änderung.
 */
import type { Card, CardMode, Deck, Direction, ID, Note, ReviewLog, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { newId } from '../lib/id';
import { buildSearchText, duplicateKey } from '../lib/text';
import { emptyFsrsState } from '../services/fsrs';
import { getDb } from './database';
import { notifyDbChanged } from './events';

// ---------- Meta / Einstellungen ----------

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDb();
  return (await db.get('meta', key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('meta', key);
}

export async function getSettings(): Promise<Settings> {
  const stored = await getMeta<Partial<Settings>>('settings');
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch, updatedAt: Date.now() };
  await setMeta('settings', next);
  notifyDbChanged();
  return next;
}

// ---------- Lesen ----------

export interface Collection {
  decks: Deck[];
  notes: Note[];
  cards: Card[];
}

export async function loadCollection(): Promise<Collection> {
  const db = await getDb();
  const tx = db.transaction(['decks', 'notes', 'cards'], 'readonly');
  const [decks, notes, cards] = await Promise.all([
    tx.objectStore('decks').getAll(),
    tx.objectStore('notes').getAll(),
    tx.objectStore('cards').getAll(),
  ]);
  return { decks, notes, cards };
}

export async function loadDecks(): Promise<Deck[]> {
  return (await getDb()).getAll('decks');
}

export async function loadCards(): Promise<Card[]> {
  return (await getDb()).getAll('cards');
}

export async function getCard(id: ID): Promise<Card | undefined> {
  return (await getDb()).get('cards', id);
}

export async function getNote(id: ID): Promise<Note | undefined> {
  return (await getDb()).get('notes', id);
}

export async function getCardsOfNote(noteId: ID): Promise<Card[]> {
  return (await getDb()).getAllFromIndex('cards', 'noteId', noteId);
}

export async function getReviewsOfDay(dayKey: string): Promise<ReviewLog[]> {
  return (await getDb()).getAllFromIndex('reviews', 'dayKey', dayKey);
}

export async function getAllReviews(): Promise<ReviewLog[]> {
  return (await getDb()).getAllFromIndex('reviews', 'reviewedAt');
}

// ---------- Hilfsfunktionen ----------

/** Vergibt fortlaufende Positionen für neue Karten (Reihenfolge der Einführung). */
async function allocatePositions(count: number): Promise<number> {
  const start = (await getMeta<number>('nextPosition')) ?? 1;
  await setMeta('nextPosition', start + count);
  return start;
}

export function makeCard(note: Note, direction: Direction, position: number, now: number): Card {
  return {
    id: newId(),
    noteId: note.id,
    deckId: note.deckId,
    direction,
    newPosition: position,
    suspended: false,
    fsrs: emptyFsrsState(now),
    createdAt: now,
    updatedAt: now,
  };
}

export function makeNote(
  deckId: ID,
  front: string,
  back: string,
  tags: string[],
  now: number,
): Note {
  return {
    id: newId(),
    deckId,
    front,
    back,
    tags,
    searchText: buildSearchText(front, back, tags),
    dupKey: duplicateKey(front, back),
    createdAt: now,
    updatedAt: now,
  };
}

export function directionsFor(mode: CardMode): Direction[] {
  return mode === 'both' ? [0, 1] : [0];
}

// ---------- Decks ----------

export async function createDeck(
  name: string,
  parentId: ID | null = null,
  cardMode: CardMode = 'both',
): Promise<Deck> {
  const db = await getDb();
  const all = await db.getAll('decks');
  const siblings = all.filter((d) => d.parentId === parentId);
  const now = Date.now();
  const deck: Deck = {
    id: newId(),
    name: name.trim(),
    parentId,
    order: siblings.length ? Math.max(...siblings.map((d) => d.order)) + 1 : 0,
    enabled: true,
    cardMode,
    createdAt: now,
    updatedAt: now,
  };
  await db.put('decks', deck);
  notifyDbChanged();
  return deck;
}

export async function updateDeck(
  id: ID,
  patch: Partial<Pick<Deck, 'name' | 'enabled' | 'parentId'>>,
): Promise<void> {
  const db = await getDb();
  const deck = await db.get('decks', id);
  if (!deck) throw new Error('Deck nicht gefunden.');
  await db.put('decks', { ...deck, ...patch, updatedAt: Date.now() });
  notifyDbChanged();
}

/** Verschiebt ein Deck unter seinen Geschwistern um eine Position nach oben (-1) oder unten (+1). */
export async function moveDeck(id: ID, delta: -1 | 1): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('decks', 'readwrite');
  const all = await tx.store.getAll();
  const deck = all.find((d) => d.id === id);
  if (!deck) return;
  const siblings = all
    .filter((d) => d.parentId === deck.parentId)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'de'));
  const idx = siblings.findIndex((d) => d.id === id);
  const target = idx + delta;
  if (target < 0 || target >= siblings.length) return;
  const [moved] = siblings.splice(idx, 1);
  siblings.splice(target, 0, moved!);
  const now = Date.now();
  await Promise.all(siblings.map((d, i) => tx.store.put({ ...d, order: i, updatedAt: now })));
  await tx.done;
  notifyDbChanged();
}

/** Löscht ein Deck samt Unterdecks, Notizen, Karten und deren Review-Historie. */
export async function deleteDeck(id: ID): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['decks', 'notes', 'cards', 'reviews'], 'readwrite');
  const decks = await tx.objectStore('decks').getAll();
  const ids = [id, ...decks.filter((d) => d.parentId === id).map((d) => d.id)];
  for (const deckId of ids) {
    const cards = await tx.objectStore('cards').index('deckId').getAll(deckId);
    for (const c of cards) {
      const reviewKeys = await tx.objectStore('reviews').index('cardId').getAllKeys(c.id);
      for (const k of reviewKeys) await tx.objectStore('reviews').delete(k);
      await tx.objectStore('cards').delete(c.id);
    }
    const noteKeys = await tx.objectStore('notes').index('deckId').getAllKeys(deckId);
    for (const k of noteKeys) await tx.objectStore('notes').delete(k);
    await tx.objectStore('decks').delete(deckId);
  }
  await tx.done;
  notifyDbChanged();
}

/**
 * Ändert den Kartentyp eines Decks.
 * „both“: fehlende umgekehrte Karten werden erzeugt bzw. wieder aktiviert.
 * „forward“: umgekehrte Karten werden ausgesetzt (Lernfortschritt bleibt erhalten).
 */
export async function setDeckCardMode(id: ID, mode: CardMode): Promise<void> {
  const db = await getDb();
  const deck = await db.get('decks', id);
  if (!deck) throw new Error('Deck nicht gefunden.');
  const notes = await db.getAllFromIndex('notes', 'deckId', id);
  const cards = await db.getAllFromIndex('cards', 'deckId', id);
  const now = Date.now();
  const byNote = new Map<ID, Card[]>();
  for (const c of cards) byNote.set(c.noteId, [...(byNote.get(c.noteId) ?? []), c]);

  const missing =
    mode === 'both' ? notes.filter((n) => !byNote.get(n.id)?.some((c) => c.direction === 1)) : [];
  let pos = missing.length ? await allocatePositions(missing.length) : 0;

  const tx = db.transaction(['decks', 'cards'], 'readwrite');
  await tx.objectStore('decks').put({ ...deck, cardMode: mode, updatedAt: now });
  for (const c of cards) {
    if (c.direction !== 1) continue;
    const suspended = mode === 'forward';
    if (c.suspended !== suspended)
      await tx.objectStore('cards').put({ ...c, suspended, updatedAt: now });
  }
  for (const n of missing) {
    const forward = byNote.get(n.id)?.find((c) => c.direction === 0);
    await tx.objectStore('cards').put(makeCard(n, 1, forward?.newPosition ?? pos++, now));
  }
  await tx.done;
  notifyDbChanged();
}

// ---------- Notizen ----------

export interface NoteInput {
  deckId: ID;
  front: string;
  back: string;
  tags: string[];
}

export async function createNote(input: NoteInput): Promise<Note> {
  const db = await getDb();
  const deck = await db.get('decks', input.deckId);
  if (!deck) throw new Error('Deck nicht gefunden.');
  const now = Date.now();
  const note = makeNote(input.deckId, input.front, input.back, input.tags, now);
  const pos = await allocatePositions(1);
  const tx = db.transaction(['notes', 'cards'], 'readwrite');
  await tx.objectStore('notes').put(note);
  for (const dir of directionsFor(deck.cardMode)) {
    await tx.objectStore('cards').put(makeCard(note, dir, pos, now));
  }
  await tx.done;
  notifyDbChanged();
  return note;
}

/** Ändert Text/Tags/Deck einer Notiz. Der Lernstatus der Karten bleibt erhalten. */
export async function updateNote(id: ID, input: NoteInput): Promise<void> {
  const db = await getDb();
  const note = await db.get('notes', id);
  if (!note) throw new Error('Notiz nicht gefunden.');
  const now = Date.now();
  const updated: Note = {
    ...note,
    deckId: input.deckId,
    front: input.front,
    back: input.back,
    tags: input.tags,
    searchText: buildSearchText(input.front, input.back, input.tags),
    dupKey: duplicateKey(input.front, input.back),
    updatedAt: now,
  };
  const tx = db.transaction(['notes', 'cards'], 'readwrite');
  await tx.objectStore('notes').put(updated);
  await tx.done;
  // Deckwechsel: Karten mitnehmen und ggf. umgekehrte Karte ergänzen
  if (note.deckId !== input.deckId) await moveNotes([id], input.deckId);
  else notifyDbChanged();
}

export async function moveNotes(noteIds: ID[], deckId: ID): Promise<void> {
  const db = await getDb();
  const target = await db.get('decks', deckId);
  if (!target) throw new Error('Deck nicht gefunden.');
  const tx = db.transaction(['notes', 'cards'], 'readwrite');
  const now = Date.now();
  for (const id of noteIds) {
    const note = await tx.objectStore('notes').get(id);
    if (!note) continue;
    const moved = { ...note, deckId, updatedAt: now };
    await tx.objectStore('notes').put(moved);
    const cards = await tx.objectStore('cards').index('noteId').getAll(id);
    for (const c of cards) await tx.objectStore('cards').put({ ...c, deckId, updatedAt: now });
    // Zieldeck lernt beide Richtungen → fehlende umgekehrte Karte anlegen
    if (target.cardMode === 'both' && !cards.some((c) => c.direction === 1)) {
      await tx.objectStore('cards').put(makeCard(moved, 1, cards[0]?.newPosition ?? 0, now));
    }
  }
  await tx.done;
  notifyDbChanged();
}

export async function deleteNotes(noteIds: ID[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['notes', 'cards', 'reviews'], 'readwrite');
  for (const id of noteIds) {
    const cards = await tx.objectStore('cards').index('noteId').getAll(id);
    for (const c of cards) {
      const reviewKeys = await tx.objectStore('reviews').index('cardId').getAllKeys(c.id);
      for (const k of reviewKeys) await tx.objectStore('reviews').delete(k);
      await tx.objectStore('cards').delete(c.id);
    }
    await tx.objectStore('notes').delete(id);
  }
  await tx.done;
  notifyDbChanged();
}

// ---------- Karten ----------

async function updateCards(ids: ID[], fn: (c: Card, now: number) => Card): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('cards', 'readwrite');
  const now = Date.now();
  for (const id of ids) {
    const c = await tx.store.get(id);
    if (c) await tx.store.put({ ...fn(c, now), updatedAt: now });
  }
  await tx.done;
  notifyDbChanged();
}

/** Setzt Karten zurück auf „neu“ (die Review-Historie bleibt für die Statistik erhalten). */
export function resetCards(ids: ID[]): Promise<void> {
  return updateCards(ids, (c, now) => ({ ...c, fsrs: emptyFsrsState(now) }));
}

export function setCardsSuspended(ids: ID[], suspended: boolean): Promise<void> {
  return updateCards(ids, (c) => ({ ...c, suspended }));
}

// ---------- Lernen ----------

/** Speichert eine Bewertung: neuer Kartenzustand + Review-Eintrag in einer Transaktion. */
export async function saveReview(card: Card, log: ReviewLog): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['cards', 'reviews'], 'readwrite');
  await tx.objectStore('cards').put(card);
  await tx.objectStore('reviews').put(log);
  await tx.done;
  notifyDbChanged();
}

/** Macht eine Bewertung rückgängig: vorherigen Kartenzustand exakt wiederherstellen, Log löschen. */
export async function revertReview(previous: Card, reviewId: ID): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction(['notes', 'cards', 'reviews'], 'readwrite');
  await tx.objectStore('reviews').delete(reviewId);
  // Wurde die Notiz inzwischen gelöscht, darf die Karte nicht „wiederauferstehen“.
  const noteExists = (await tx.objectStore('notes').get(previous.noteId)) !== undefined;
  if (noteExists) await tx.objectStore('cards').put(previous);
  await tx.done;
  notifyDbChanged();
  return noteExists;
}

// ---------- Sammelzugriff (Import/Backup) ----------

export { allocatePositions };
