import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Deck, ID, Note, Rating } from '../types';
import { getNote } from '../db/repo';
import { useSettings } from './useSettings';
import { studyDayKey } from '../lib/time';
import {
  pickNextCard,
  queueCounts,
  nextLearningDue,
  type QueueCounts,
} from '../services/scheduler';
import type { ReviewPreview } from '../services/fsrs';
import {
  answerCard,
  clearSession,
  fsrsFromSettings,
  loadSession,
  loadStudyData,
  newSession,
  sessionAfterAnswer,
  sessionAfterUndo,
  storeSession,
  undoAnswer,
  type SessionState,
} from '../services/study';

export type StudyPhase = 'loading' | 'question' | 'answer' | 'waiting' | 'done' | 'error';

export interface CurrentCard {
  card: Card;
  note: Note;
  deck: Deck | undefined;
  deckLabel: string;
}

export interface StudyState {
  phase: StudyPhase;
  current: CurrentCard | null;
  counts: QueueCounts;
  session: SessionState | null;
  preview: ReviewPreview | null;
  /** Zeitpunkt der nächsten Lernkarte (Phase „waiting“). */
  waitingUntil: number | null;
  error: string | null;
}

const EMPTY_COUNTS: QueueCounts = { newCount: 0, learningCount: 0, reviewCount: 0 };

function deckLabel(deck: Deck | undefined, decks: Deck[]): string {
  if (!deck) return '';
  const parent = deck.parentId ? decks.find((d) => d.id === deck.parentId) : undefined;
  return parent ? `${parent.name} › ${deck.name}` : deck.name;
}

/** Steuert eine Lernsession: Karte zeigen → aufdecken → bewerten → nächste Karte; mit Undo und Pause. */
export function useStudySession(scopeDeckId: ID | null) {
  const { settings, loaded } = useSettings();
  const [state, setState] = useState<StudyState>({
    phase: 'loading',
    current: null,
    counts: EMPTY_COUNTS,
    session: null,
    preview: null,
    waitingUntil: null,
    error: null,
  });
  const shownAt = useRef(Date.now());
  const lastNoteId = useRef<ID | null>(null);
  const busy = useRef(false);
  const sessionRef = useRef<SessionState | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const show = useCallback(
    async (card: Card | null, counts: QueueCounts, decks: Deck[], waitingUntil: number | null) => {
      if (!card) {
        setState((s) => ({
          ...s,
          phase: waitingUntil ? 'waiting' : 'done',
          current: null,
          counts,
          preview: null,
          waitingUntil,
          session: sessionRef.current,
        }));
        return;
      }
      const note = await getNote(card.noteId);
      if (!note) throw new Error('Notiz zur Karte nicht gefunden.');
      const deck = decks.find((d) => d.id === card.deckId);
      shownAt.current = Date.now();
      setState((s) => ({
        ...s,
        phase: 'question',
        current: { card, note, deck, deckLabel: deckLabel(deck, decks) },
        counts,
        preview: null,
        waitingUntil: null,
        session: sessionRef.current,
      }));
    },
    [],
  );

  const advance = useCallback(async () => {
    const now = Date.now();
    const data = await loadStudyData(settingsRef.current, scopeDeckId, now);
    const next = pickNextCard(data.queues, now, lastNoteId.current);
    const counts = queueCounts(data.queues);
    await show(next, counts, data.decks, next ? null : nextLearningDue(data.queues));
  }, [scopeDeckId, show]);

  const fail = useCallback((e: unknown) => {
    setState((s) => ({ ...s, phase: 'error', error: e instanceof Error ? e.message : String(e) }));
  }, []);

  // Start: gespeicherte Session desselben Tages fortsetzen oder neue beginnen
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    (async () => {
      const dayKey = studyDayKey(Date.now(), settingsRef.current.dayStartHour);
      const saved = await loadSession();
      const session =
        saved && saved.dayKey === dayKey && saved.scopeDeckId === scopeDeckId
          ? saved
          : newSession(dayKey, scopeDeckId);
      if (cancelled) return;
      sessionRef.current = session;
      await storeSession(session);
      await advance();
    })().catch(fail);
    return () => {
      cancelled = true;
    };
  }, [loaded, scopeDeckId, advance, fail]);

  // Warten auf die nächste Lernkarte: regelmäßig neu prüfen
  useEffect(() => {
    if (state.phase !== 'waiting') return;
    const t = setInterval(() => void advance().catch(fail), 15_000);
    return () => clearInterval(t);
  }, [state.phase, advance, fail]);

  const reveal = useCallback(() => {
    setState((s) => {
      if (s.phase !== 'question' || !s.current) return s;
      const preview = fsrsFromSettings(settingsRef.current).preview(
        s.current.card.fsrs,
        Date.now(),
      );
      return { ...s, phase: 'answer', preview };
    });
  }, []);

  const { phase, current } = state;
  const rate = useCallback(
    async (rating: Rating) => {
      if (busy.current || phase !== 'answer' || !current || !sessionRef.current) return;
      busy.current = true;
      try {
        const card = current.card;
        const entry = await answerCard(
          card,
          rating,
          settingsRef.current,
          Date.now() - shownAt.current,
        );
        sessionRef.current = sessionAfterAnswer(sessionRef.current, entry);
        await storeSession(sessionRef.current);
        lastNoteId.current = card.noteId;
        await advance();
      } catch (e) {
        fail(e);
      } finally {
        busy.current = false;
      }
    },
    [phase, current, advance, fail],
  );

  const undo = useCallback(async () => {
    if (busy.current || !sessionRef.current) return;
    const { session, entry } = sessionAfterUndo(sessionRef.current);
    if (!entry) return;
    busy.current = true;
    try {
      const restored = await undoAnswer(entry);
      sessionRef.current = session;
      await storeSession(session);
      lastNoteId.current = null;
      if (!restored) {
        await advance();
        return;
      }
      const data = await loadStudyData(settingsRef.current, scopeDeckId);
      await show(entry.previous, queueCounts(data.queues), data.decks, null);
    } catch (e) {
      fail(e);
    } finally {
      busy.current = false;
    }
  }, [scopeDeckId, show, advance, fail]);

  const finish = useCallback(async () => {
    await clearSession();
  }, []);

  return { state, reveal, rate, undo, finish, canUndo: (state.session?.undo.length ?? 0) > 0 };
}
