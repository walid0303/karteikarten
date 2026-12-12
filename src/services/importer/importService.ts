/**
 * Import-Service: Vorschau (Plan) und Ausführung eines Anki-Textimports.
 * Duplikate (gleiche Vorder- + Rückseite nach Bereinigung) werden übersprungen
 * bzw. aktualisiert – der Lernfortschritt bleibt dabei unangetastet.
 */
import type { Card, CardMode, Deck, ID, Note } from '../../types';
import { getDb } from '../../db/database';
import { notifyDbChanged } from '../../db/events';
import { allocatePositions, directionsFor, makeCard, makeNote } from '../../db/repo';
import { newId } from '../../lib/id';
import { buildSearchText, duplicateKey, tagLabel } from '../../lib/text';
import type { ParseError, ParsedFile, ParsedRow } from './ankiParser';

/** Standard-Unterdecks für die Salam!-Vokabeldatei (erster Tag → Unterdeck). */
export const TAG_DECK_NAMES: Record<string, string> = {
  'Lektion1-4': 'Grundwortschatz L1–4',
  Lektion5: 'Lektion 5',
  Lektion6: 'Lektion 6',
  'Lektion5-6': 'Städte und Länder',
  Uebungsbuch: 'Übungsbuch',
};

/** Name des Unterdecks für einen Tag; unbekannte Tags werden lesbar übernommen (z. B. „Lektion7“ → „Lektion 7“). */
export function subdeckNameForTag(tag: string): string {
  return TAG_DECK_NAMES[tag] ?? tagLabel(tag).replace(/^(Lektion)(\d)/, '$1 $2');
}

export type ImportMode = 'byTag' | 'single';

export interface ImportOptions {
  mode: ImportMode;
  /** Hauptdeck bei „nach Tag“ (Standard „Arabisch“). */
  rootDeckName: string;
  /** Zieldeck bei „alles in ein Deck“. */
  targetDeckId: ID | null;
  cardMode: CardMode;
}

export interface DeckTarget {
  /** Hauptdeck-Name bzw. null, wenn `deckId` gesetzt ist. */
  rootName: string | null;
  /** Unterdeck-Name (null = direkt ins Hauptdeck). */
  subName: string | null;
  deckId: ID | null;
}

export type PlanAction = 'add' | 'update' | 'skip';

export interface PlannedNote {
  row: ParsedRow;
  target: DeckTarget;
  action: PlanAction;
  existingId: ID | null;
}

export interface ImportPlan {
  items: PlannedNote[];
  errors: ParseError[];
}

export interface ImportSummary {
  added: number;
  updated: number;
  skipped: number;
  errors: ParseError[];
  decksCreated: number;
}

export function targetFor(row: ParsedRow, options: ImportOptions): DeckTarget {
  if (options.mode === 'single')
    return { rootName: null, subName: null, deckId: options.targetDeckId };
  const first = row.tags[0];
  return {
    rootName: options.rootDeckName.trim() || 'Import',
    subName: first ? subdeckNameForTag(first) : null,
    deckId: null,
  };
}

export function targetLabel(t: DeckTarget, decks: Deck[]): string {
  if (t.deckId) {
    const d = decks.find((x) => x.id === t.deckId);
    const parent = d?.parentId ? decks.find((x) => x.id === d.parentId) : undefined;
    return d ? (parent ? `${parent.name} › ${d.name}` : d.name) : '?';
  }
  return t.subName ? `${t.rootName} › ${t.subName}` : (t.rootName ?? '');
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

/** Erstellt den Importplan: was wird hinzugefügt, aktualisiert oder übersprungen. */
export function planImport(
  parsed: ParsedFile,
  options: ImportOptions,
  existingNotes: Note[],
): ImportPlan {
  const byKey = new Map(existingNotes.map((n) => [n.dupKey, n]));
  const seenInFile = new Set<string>();
  const items: PlannedNote[] = [];
  for (const row of parsed.rows) {
    const key = duplicateKey(row.front, row.back);
    const target = targetFor(row, options);
    if (seenInFile.has(key)) {
      items.push({ row, target, action: 'skip', existingId: null });
      continue;
    }
    seenInFile.add(key);
    const existing = byKey.get(key);
    if (!existing) {
      items.push({ row, target, action: 'add', existingId: null });
    } else {
      const changed =
        !sameTags(existing.tags, row.tags) ||
        existing.front !== row.front ||
        existing.back !== row.back;
      items.push({ row, target, action: changed ? 'update' : 'skip', existingId: existing.id });
    }
  }
  return { items, errors: parsed.errors };
}

/** Führt den Import in einer einzigen Transaktion aus. */
export async function applyImport(
  plan: ImportPlan,
  options: ImportOptions,
): Promise<ImportSummary> {
  const db = await getDb();
  const decks = await db.getAll('decks');
  const now = Date.now();
  const newDecks: Deck[] = [];

  const findOrCreate = (name: string, parentId: ID | null): Deck => {
    const all = [...decks, ...newDecks];
    const found = all.find((d) => d.parentId === parentId && d.name === name);
    if (found) return found;
    const siblings = all.filter((d) => d.parentId === parentId);
    const deck: Deck = {
      id: newId(),
      name,
      parentId,
      order: siblings.length ? Math.max(...siblings.map((d) => d.order)) + 1 : 0,
      enabled: true,
      cardMode: options.cardMode,
      createdAt: now,
      updatedAt: now,
    };
    newDecks.push(deck);
    return deck;
  };

  const resolveDeck = (t: DeckTarget): Deck => {
    if (t.deckId) {
      const d = decks.find((x) => x.id === t.deckId);
      if (!d) throw new Error('Das gewählte Zieldeck existiert nicht mehr.');
      return d;
    }
    const root = findOrCreate(t.rootName ?? 'Import', null);
    return t.subName ? findOrCreate(t.subName, root.id) : root;
  };

  const toAdd = plan.items.filter((i) => i.action === 'add');
  let pos = toAdd.length ? await allocatePositions(toAdd.length) : 0;
  const notes: Note[] = [];
  const cards: Card[] = [];
  for (const item of toAdd) {
    const deck = resolveDeck(item.target);
    const note = makeNote(deck.id, item.row.front, item.row.back, item.row.tags, now);
    notes.push(note);
    for (const dir of directionsFor(options.cardMode)) cards.push(makeCard(note, dir, pos, now));
    pos++;
  }

  const tx = db.transaction(['decks', 'notes', 'cards'], 'readwrite');
  for (const d of newDecks) await tx.objectStore('decks').put(d);
  for (const n of notes) await tx.objectStore('notes').put(n);
  for (const c of cards) await tx.objectStore('cards').put(c);
  let updated = 0;
  for (const item of plan.items) {
    if (item.action !== 'update' || !item.existingId) continue;
    const existing = await tx.objectStore('notes').get(item.existingId);
    if (!existing) continue;
    const { front, back, tags } = item.row;
    await tx.objectStore('notes').put({
      ...existing,
      front,
      back,
      tags,
      searchText: buildSearchText(front, back, tags),
      updatedAt: now,
    });
    updated++;
  }
  await tx.done;
  notifyDbChanged();

  return {
    added: notes.length,
    updated,
    skipped: plan.items.filter((i) => i.action === 'skip').length,
    errors: plan.errors,
    decksCreated: newDecks.length,
  };
}

/** Lädt die Liste der mitgelieferten Beispieldecks (aus `data/`). */
export interface BundledDeck {
  file: string;
  title: string;
  noteCount: number;
}

export async function fetchBundledDecks(): Promise<BundledDeck[]> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}decks/index.json`);
    if (!res.ok) return [];
    return (await res.json()) as BundledDeck[];
  } catch {
    return [];
  }
}

export async function fetchBundledDeckText(file: string): Promise<string> {
  const res = await fetch(`${import.meta.env.BASE_URL}decks/${encodeURIComponent(file)}`);
  if (!res.ok) throw new Error('Beispieldeck konnte nicht geladen werden.');
  return res.text();
}
