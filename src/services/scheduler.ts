/**
 * Scheduler: bestimmt, welche Karten heute gelernt werden und in welcher Reihenfolge.
 * Reine Funktionen ohne Datenbankzugriff (gut testbar).
 *
 * Reihenfolge: fällige Lernkarten → fällige Wiederholungen → neue Karten → Lernkarten,
 * die in den nächsten 20 Minuten fällig werden (Learn-ahead wie bei Anki).
 */
import type { Card, Deck, ID, ReviewLog, Settings } from '../types';
import { CardState } from '../types';
import { MINUTE, studyDayEnd } from '../lib/time';

export const LEARN_AHEAD_MS = 20 * MINUTE;

export interface Queues {
  /** Karten im Zustand Lernen/Neu lernen, die bis Tagesende fällig werden (nach Fälligkeit sortiert). */
  learning: Card[];
  /** Fällige Wiederholungen (bis zum Tageslimit). */
  reviews: Card[];
  /** Neue Karten für heute (bis zum Notiz-Limit, Geschwister getrennt). */
  newCards: Card[];
}

export interface QueueCounts {
  newCount: number;
  learningCount: number;
  reviewCount: number;
}

/** Decks in Lernreihenfolge: Hauptdecks nach `order`, direkt gefolgt von ihren Unterdecks. */
export function orderedDecks(decks: Deck[]): Deck[] {
  const byOrder = (a: Deck, b: Deck) => a.order - b.order || a.name.localeCompare(b.name, 'de');
  const roots = decks.filter((d) => d.parentId === null || !decks.some((p) => p.id === d.parentId));
  const out: Deck[] = [];
  for (const root of [...roots].sort(byOrder)) {
    out.push(root);
    out.push(...decks.filter((d) => d.parentId === root.id).sort(byOrder));
  }
  return out;
}

/** IDs der Decks, die beim Lernen berücksichtigt werden (optional auf ein Deck + Unterdecks begrenzt). */
export function activeDeckIds(decks: Deck[], scopeDeckId?: ID | null): Set<ID> {
  const byId = new Map(decks.map((d) => [d.id, d]));
  const ids = new Set<ID>();
  for (const d of decks) {
    const parent = d.parentId ? byId.get(d.parentId) : undefined;
    if (!d.enabled || (parent && !parent.enabled)) continue;
    if (scopeDeckId && d.id !== scopeDeckId && d.parentId !== scopeDeckId) continue;
    ids.add(d.id);
  }
  return ids;
}

export interface TodayUsage {
  /** Notizen, deren erste Karte heute eingeführt wurde. */
  introducedNoteIds: Set<ID>;
  reviewsDone: number;
}

export function todayUsage(reviewsToday: ReviewLog[]): TodayUsage {
  const introducedNoteIds = new Set<ID>();
  let reviewsDone = 0;
  for (const r of reviewsToday) {
    if (r.before.state === CardState.New) introducedNoteIds.add(r.noteId);
    else if (r.before.state === CardState.Review) reviewsDone++;
  }
  return { introducedNoteIds, reviewsDone };
}

export interface BuildQueuesInput {
  decks: Deck[];
  cards: Card[];
  reviewsToday: ReviewLog[];
  settings: Pick<Settings, 'newPerDay' | 'maxReviewsPerDay' | 'dayStartHour'>;
  now: number;
  scopeDeckId?: ID | null;
}

export function buildQueues(input: BuildQueuesInput): Queues {
  const { decks, cards, reviewsToday, settings, now, scopeDeckId } = input;
  const active = activeDeckIds(decks, scopeDeckId);
  const dayEnd = studyDayEnd(now, settings.dayStartHour);
  const usage = todayUsage(reviewsToday);

  const learning: Card[] = [];
  const reviewCandidates: Card[] = [];
  const newCandidates: Card[] = [];
  for (const c of cards) {
    if (c.suspended || !active.has(c.deckId)) continue;
    const s = c.fsrs.state;
    if (s === CardState.Learning || s === CardState.Relearning) {
      if (c.fsrs.due < dayEnd) learning.push(c);
    } else if (s === CardState.Review) {
      if (c.fsrs.due < dayEnd) reviewCandidates.push(c);
    } else {
      newCandidates.push(c);
    }
  }

  learning.sort((a, b) => a.fsrs.due - b.fsrs.due);
  reviewCandidates.sort((a, b) => a.fsrs.due - b.fsrs.due);
  const reviewLimit = Math.max(0, settings.maxReviewsPerDay - usage.reviewsDone);
  const reviews = reviewCandidates.slice(0, reviewLimit);

  return {
    learning,
    reviews,
    newCards: selectNewCards(newCandidates, decks, usage, settings.newPerDay),
  };
}

/**
 * Wählt die neuen Karten für heute:
 * - Reihenfolge: Deck-Reihenfolge, dann Position in der Datei.
 * - Limit zählt Notizen; heute bereits begonnene Notizen zählen nicht erneut.
 * - Geschwister-Trennung: erst alle Vorwärts-Karten, danach die umgekehrten Karten derselben Notizen.
 */
export function selectNewCards(
  candidates: Card[],
  decks: Deck[],
  usage: TodayUsage,
  newPerDay: number,
): Card[] {
  const deckRank = new Map(orderedDecks(decks).map((d, i) => [d.id, i]));
  const sorted = [...candidates].sort(
    (a, b) =>
      (deckRank.get(a.deckId) ?? 0) - (deckRank.get(b.deckId) ?? 0) ||
      a.newPosition - b.newPosition ||
      a.direction - b.direction,
  );
  let remaining = Math.max(0, newPerDay - usage.introducedNoteIds.size);
  const chosenNotes = new Set<ID>();
  const selected: Card[] = [];
  for (const c of sorted) {
    if (usage.introducedNoteIds.has(c.noteId) || chosenNotes.has(c.noteId)) {
      selected.push(c);
      continue;
    }
    if (remaining <= 0) continue;
    remaining--;
    chosenNotes.add(c.noteId);
    selected.push(c);
  }
  // Geschwister trennen: stabile Aufteilung in Richtung 0 und Richtung 1.
  return [
    ...selected.filter((c) => c.direction === 0),
    ...selected.filter((c) => c.direction === 1),
  ];
}

export function queueCounts(q: Queues): QueueCounts {
  return {
    newCount: q.newCards.length,
    learningCount: q.learning.length,
    reviewCount: q.reviews.length,
  };
}

/**
 * Nächste Karte. `lastNoteId` vermeidet, dass zwei Karten derselben Notiz direkt
 * hintereinander kommen, solange es eine Alternative gibt.
 */
export function pickNextCard(q: Queues, now: number, lastNoteId: ID | null = null): Card | null {
  const pick = (list: Card[]): Card | null => {
    if (list.length === 0) return null;
    return list.find((c) => c.noteId !== lastNoteId) ?? list[0]!;
  };
  const dueLearning = q.learning.filter((c) => c.fsrs.due <= now);
  const chosen =
    pickPreferringOther(dueLearning, q, lastNoteId) ??
    pick(q.reviews) ??
    pick(q.newCards) ??
    pick(q.learning.filter((c) => c.fsrs.due <= now + LEARN_AHEAD_MS));
  return chosen;
}

/** Fällige Lernkarten haben Vorrang – außer es ist nur das Geschwister der gerade gezeigten Karte. */
function pickPreferringOther(dueLearning: Card[], q: Queues, lastNoteId: ID | null): Card | null {
  const other = dueLearning.find((c) => c.noteId !== lastNoteId);
  if (other) return other;
  if (dueLearning.length === 0) return null;
  const hasAlternative = [...q.reviews, ...q.newCards].some((c) => c.noteId !== lastNoteId);
  return hasAlternative ? null : dueLearning[0]!;
}

/** Zeitpunkt der nächsten Lernkarte, die heute noch kommt (für „später fällig“-Hinweise). */
export function nextLearningDue(q: Queues): number | null {
  return q.learning.length ? Math.min(...q.learning.map((c) => c.fsrs.due)) : null;
}

export interface DeckCounts {
  total: number;
  newCount: number;
  learningCount: number;
  dueCount: number;
  suspended: number;
}

/** Kennzahlen pro Deck (nur eigene Karten, ohne Unterdecks). */
export function countsByDeck(
  cards: Card[],
  now: number,
  dayStartHour: number,
): Map<ID, DeckCounts> {
  const dayEnd = studyDayEnd(now, dayStartHour);
  const map = new Map<ID, DeckCounts>();
  for (const c of cards) {
    let m = map.get(c.deckId);
    if (!m) {
      m = { total: 0, newCount: 0, learningCount: 0, dueCount: 0, suspended: 0 };
      map.set(c.deckId, m);
    }
    m.total++;
    if (c.suspended) {
      m.suspended++;
      continue;
    }
    const s = c.fsrs.state;
    if (s === CardState.New) m.newCount++;
    else if (s === CardState.Review) {
      if (c.fsrs.due < dayEnd) m.dueCount++;
    } else {
      m.learningCount++;
      if (c.fsrs.due < dayEnd) m.dueCount++;
    }
  }
  return map;
}

/** Summiert die Kennzahlen eines Decks inklusive seiner Unterdecks. */
export function aggregateCounts(
  deck: Deck,
  decks: Deck[],
  counts: Map<ID, DeckCounts>,
): DeckCounts {
  const ids = [deck.id, ...decks.filter((d) => d.parentId === deck.id).map((d) => d.id)];
  const sum: DeckCounts = { total: 0, newCount: 0, learningCount: 0, dueCount: 0, suspended: 0 };
  for (const id of ids) {
    const c = counts.get(id);
    if (!c) continue;
    sum.total += c.total;
    sum.newCount += c.newCount;
    sum.learningCount += c.learningCount;
    sum.dueCount += c.dueCount;
    sum.suspended += c.suspended;
  }
  return sum;
}
