/**
 * Lernsession-Logik (ohne UI): Daten laden, Bewertung anwenden, Undo, Session-Status speichern.
 */
import type { Card, Deck, ID, Rating, ReviewLog, Settings } from '../types';
import {
  getMeta,
  getReviewsOfDay,
  loadCards,
  loadDecks,
  revertReview,
  saveReview,
  setMeta,
  deleteMeta,
} from '../db/repo';
import { newId } from '../lib/id';
import { studyDayKey } from '../lib/time';
import { FsrsService } from './fsrs';
import { buildQueues, type Queues } from './scheduler';

/** Antwortzeiten über 60 s werden gekappt (wie bei Anki), damit Pausen die Statistik nicht verfälschen. */
export const MAX_ANSWER_MS = 60_000;

export function fsrsFromSettings(s: Settings): FsrsService {
  return new FsrsService({
    desiredRetention: s.desiredRetention,
    maximumInterval: s.maximumInterval,
    enableFuzz: s.enableFuzz,
  });
}

export interface StudyData {
  decks: Deck[];
  cards: Card[];
  queues: Queues;
}

export async function loadStudyData(
  settings: Settings,
  scopeDeckId: ID | null,
  now = Date.now(),
): Promise<StudyData> {
  const [decks, cards, reviewsToday] = await Promise.all([
    loadDecks(),
    loadCards(),
    getReviewsOfDay(studyDayKey(now, settings.dayStartHour)),
  ]);
  return {
    decks,
    cards,
    queues: buildQueues({ decks, cards, reviewsToday, settings, now, scopeDeckId }),
  };
}

export interface UndoEntry {
  /** Exakter Kartenzustand vor der Bewertung. */
  previous: Card;
  reviewId: ID;
  rating: Rating;
  durationMs: number;
}

/** Bewertet eine Karte, speichert neuen Zustand + Review-Log und liefert den Undo-Eintrag. */
export async function answerCard(
  card: Card,
  rating: Rating,
  settings: Settings,
  durationMs: number,
  now = Date.now(),
): Promise<UndoEntry> {
  const outcome = fsrsFromSettings(settings).review(card.fsrs, rating, now);
  const duration = Math.max(0, Math.min(durationMs, MAX_ANSWER_MS));
  const log: ReviewLog = {
    id: newId(),
    cardId: card.id,
    noteId: card.noteId,
    deckId: card.deckId,
    rating,
    reviewedAt: now,
    dayKey: studyDayKey(now, settings.dayStartHour),
    durationMs: duration,
    before: card.fsrs,
    after: outcome.state,
  };
  await saveReview({ ...card, fsrs: outcome.state, updatedAt: now }, log);
  return { previous: structuredClone(card), reviewId: log.id, rating, durationMs: duration };
}

/** Macht eine Bewertung rückgängig. Liefert false, wenn die Karte inzwischen gelöscht wurde. */
export async function undoAnswer(entry: UndoEntry): Promise<boolean> {
  return revertReview(entry.previous, entry.reviewId);
}

// ---------- Gespeicherter Session-Status (Pause/Fortsetzen) ----------

export interface SessionState {
  dayKey: string;
  scopeDeckId: ID | null;
  startedAt: number;
  /** Anzahl Bewertungen je Rating (Index 1–4). */
  ratings: Record<number, number>;
  studyMs: number;
  undo: UndoEntry[];
}

const SESSION_KEY = 'session';
const MAX_UNDO = 20;

export function newSession(dayKey: string, scopeDeckId: ID | null): SessionState {
  return {
    dayKey,
    scopeDeckId,
    startedAt: Date.now(),
    ratings: { 1: 0, 2: 0, 3: 0, 4: 0 },
    studyMs: 0,
    undo: [],
  };
}

export function sessionAfterAnswer(s: SessionState, entry: UndoEntry): SessionState {
  return {
    ...s,
    ratings: { ...s.ratings, [entry.rating]: (s.ratings[entry.rating] ?? 0) + 1 },
    studyMs: s.studyMs + entry.durationMs,
    undo: [...s.undo, entry].slice(-MAX_UNDO),
  };
}

export function sessionAfterUndo(s: SessionState): {
  session: SessionState;
  entry: UndoEntry | null;
} {
  const entry = s.undo[s.undo.length - 1] ?? null;
  if (!entry) return { session: s, entry: null };
  return {
    entry,
    session: {
      ...s,
      ratings: { ...s.ratings, [entry.rating]: Math.max(0, (s.ratings[entry.rating] ?? 0) - 1) },
      studyMs: Math.max(0, s.studyMs - entry.durationMs),
      undo: s.undo.slice(0, -1),
    },
  };
}

export function sessionAnswerCount(s: SessionState): number {
  return Object.values(s.ratings).reduce((a, b) => a + b, 0);
}

export async function loadSession(): Promise<SessionState | null> {
  return (await getMeta<SessionState>(SESSION_KEY)) ?? null;
}

export async function storeSession(s: SessionState): Promise<void> {
  await setMeta(SESSION_KEY, s);
}

export async function clearSession(): Promise<void> {
  await deleteMeta(SESSION_KEY);
}
