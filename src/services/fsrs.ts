/**
 * FSRS-Service: einzige Stelle, die die Bibliothek `ts-fsrs` kennt.
 * Er wandelt den serialisierbaren `FsrsState` (Zahlen statt Date-Objekte)
 * in das Format der Bibliothek um und zurück.
 */
import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  type Card as LibCard,
  type FSRS,
  type Grade,
} from 'ts-fsrs';
import type { FsrsState, Rating } from '../types';
import { CardState } from '../types';

export interface SchedulerOptions {
  desiredRetention: number;
  maximumInterval: number;
  enableFuzz: boolean;
}

export interface ReviewOutcome {
  rating: Rating;
  state: FsrsState;
  /** Abstand zwischen Bewertungszeitpunkt und neuer Fälligkeit in ms. */
  intervalMs: number;
}

export type ReviewPreview = Record<Rating, ReviewOutcome>;

export function toLibCard(s: FsrsState): LibCard {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsedDays,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    last_review: s.lastReview === null ? undefined : new Date(s.lastReview),
  };
}

export function fromLibCard(c: LibCard): FsrsState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as unknown as CardState,
    lastReview: c.last_review ? c.last_review.getTime() : null,
  };
}

/** FSRS-Zustand einer neuen (noch nie gelernten) Karte. */
export function emptyFsrsState(now: number): FsrsState {
  return fromLibCard(createEmptyCard(new Date(now)));
}

export class FsrsService {
  private readonly engine: FSRS;

  constructor(readonly options: SchedulerOptions) {
    this.engine = fsrs(
      generatorParameters({
        request_retention: options.desiredRetention,
        maximum_interval: options.maximumInterval,
        enable_fuzz: options.enableFuzz,
        enable_short_term: true,
        learning_steps: ['1m', '10m'],
        relearning_steps: ['10m'],
      }),
    );
  }

  /** Zustand einer brandneuen Karte. */
  newState(now: number): FsrsState {
    return emptyFsrsState(now);
  }

  /** Bewertet eine Karte zum tatsächlichen Zeitpunkt `now`. */
  review(state: FsrsState, rating: Rating, now: number): ReviewOutcome {
    const item = this.engine.next(toLibCard(state), new Date(now), rating as unknown as Grade);
    const next = this.capInterval(fromLibCard(item.card), now);
    return { rating, state: next, intervalMs: next.due - now };
  }

  /** Vorschau aller vier Bewertungen (für die Intervalle unter den Buttons). */
  preview(state: FsrsState, now: number): ReviewPreview {
    const log = this.engine.repeat(toLibCard(state), new Date(now));
    const out = {} as ReviewPreview;
    for (const item of log) {
      const rating = item.log.rating as unknown as Rating;
      const next = this.capInterval(fromLibCard(item.card), now);
      out[rating] = { rating, state: next, intervalMs: next.due - now };
    }
    return out;
  }

  /**
   * ts-fsrs erzwingt „Schwer < Gut < Leicht“, indem es nach der Begrenzung je einen Tag
   * aufschlägt – dadurch kann das maximale Intervall um 1–2 Tage überschritten werden.
   * Hier wird das konfigurierte Maximum strikt durchgesetzt.
   */
  private capInterval(s: FsrsState, now: number): FsrsState {
    const max = this.options.maximumInterval;
    if (s.scheduledDays <= max) return s;
    return { ...s, scheduledDays: max, due: now + max * 86_400_000 };
  }

  /** Abrufwahrscheinlichkeit (0–1); für neue Karten 0. */
  retrievability(state: FsrsState, now: number): number {
    if (state.state === CardState.New) return 0;
    return this.engine.get_retrievability(toLibCard(state), new Date(now), false);
  }
}

/** Formatiert ein Intervall kurz auf Deutsch („<1 Min“, „10 Min“, „3 Std“, „4 Tage“, „2,5 Mon“, „1,2 J“). */
export function formatInterval(ms: number): string {
  const min = ms / 60_000;
  if (min < 1) return '<1 Min';
  if (min < 60) return `${Math.round(min)} Min`;
  const h = min / 60;
  if (h < 24) return `${Math.round(h)} Std`;
  const d = h / 24;
  if (d < 30.5) {
    const days = Math.round(d);
    return days === 1 ? '1 Tag' : `${days} Tage`;
  }
  const months = d / 30.44;
  if (months < 12) return `${fmt(months)} Mon`;
  return `${fmt(d / 365.25)} J`;
}

function fmt(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString('de-DE');
}
