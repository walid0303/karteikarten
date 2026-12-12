/**
 * Statistik-Berechnungen (reine Funktionen).
 */
import type { Card, Deck, ID, ReviewLog } from '../types';
import { CardState, Rating } from '../types';
import { shiftDayKey, studyDayEnd, studyDayKey, DAY } from '../lib/time';
import { orderedDecks } from './scheduler';

export interface DayActivity {
  dayKey: string;
  reviews: number;
  again: number;
  timeMs: number;
}

/** Aktivität der letzten `days` Lerntage (ältester zuerst, heute zuletzt). */
export function activityByDay(reviews: ReviewLog[], todayKey: string, days: number): DayActivity[] {
  const map = new Map<string, DayActivity>();
  for (let i = days - 1; i >= 0; i--) {
    const k = shiftDayKey(todayKey, -i);
    map.set(k, { dayKey: k, reviews: 0, again: 0, timeMs: 0 });
  }
  for (const r of reviews) {
    const a = map.get(r.dayKey);
    if (!a) continue;
    a.reviews++;
    if (r.rating === Rating.Again) a.again++;
    a.timeMs += r.durationMs;
  }
  return [...map.values()];
}

/** Lernserie: aufeinanderfolgende Lerntage mit mind. einer Wiederholung bis heute (oder gestern). */
export function streak(reviews: ReviewLog[], todayKey: string): number {
  const days = new Set(reviews.map((r) => r.dayKey));
  let key = days.has(todayKey) ? todayKey : shiftDayKey(todayKey, -1);
  let n = 0;
  while (days.has(key)) {
    n++;
    key = shiftDayKey(key, -1);
  }
  return n;
}

/** Fällige Karten der nächsten `days` Lerntage (Index 0 = heute inkl. überfällig). */
export function dueForecast(
  cards: Card[],
  now: number,
  dayStartHour: number,
  days: number,
): number[] {
  const out = new Array<number>(days).fill(0);
  const todayEnd = studyDayEnd(now, dayStartHour);
  for (const c of cards) {
    if (c.suspended || c.fsrs.state === CardState.New) continue;
    const due = c.fsrs.due;
    const idx = due < todayEnd ? 0 : Math.floor((due - todayEnd) / DAY) + 1;
    if (idx < days) out[idx]!++;
  }
  return out;
}

export interface DeckProgress {
  deck: Deck;
  label: string;
  newCount: number;
  learning: number;
  learned: number;
}

/** Fortschritt pro Deck (Unterdecks einzeln, Hauptdecks nur mit eigenen Karten). */
export function deckProgress(decks: Deck[], cards: Card[]): DeckProgress[] {
  const byDeck = new Map<ID, { n: number; l: number; r: number }>();
  for (const c of cards) {
    const e = byDeck.get(c.deckId) ?? { n: 0, l: 0, r: 0 };
    if (c.fsrs.state === CardState.New) e.n++;
    else if (c.fsrs.state === CardState.Review) e.r++;
    else e.l++;
    byDeck.set(c.deckId, e);
  }
  const byId = new Map(decks.map((d) => [d.id, d]));
  return orderedDecks(decks)
    .filter((d) => byDeck.has(d.id))
    .map((d) => {
      const e = byDeck.get(d.id)!;
      const parent = d.parentId ? byId.get(d.parentId) : undefined;
      return {
        deck: d,
        label: parent ? `${parent.name} › ${d.name}` : d.name,
        newCount: e.n,
        learning: e.l,
        learned: e.r,
      };
    });
}

export interface Overview {
  totalCards: number;
  learnedCards: number;
  totalReviews: number;
  todayReviews: number;
  todayTimeMs: number;
  totalTimeMs: number;
  streak: number;
  /** Anteil der Bewertungen ≠ „Nochmal“ (0–1), null ohne Daten. */
  successRate: number | null;
  successRate30: number | null;
}

export function overview(
  cards: Card[],
  reviews: ReviewLog[],
  now: number,
  dayStartHour: number,
): Overview {
  const todayKey = studyDayKey(now, dayStartHour);
  const today = reviews.filter((r) => r.dayKey === todayKey);
  const from30 = shiftDayKey(todayKey, -29);
  const last30 = reviews.filter((r) => r.dayKey >= from30);
  const rate = (list: ReviewLog[]) =>
    list.length ? list.filter((r) => r.rating !== Rating.Again).length / list.length : null;
  return {
    totalCards: cards.length,
    learnedCards: cards.filter((c) => c.fsrs.state !== CardState.New).length,
    totalReviews: reviews.length,
    todayReviews: today.length,
    todayTimeMs: today.reduce((s, r) => s + r.durationMs, 0),
    totalTimeMs: reviews.reduce((s, r) => s + r.durationMs, 0),
    streak: streak(reviews, todayKey),
    successRate: rate(reviews),
    successRate30: rate(last30),
  };
}

/** „1 Std 5 Min“, „12 Min“, „40 s“ */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} Min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} Std ${rest} Min` : `${h} Std`;
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export function weekdayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return WEEKDAYS[new Date(y, m - 1, d).getDay()]!;
}
