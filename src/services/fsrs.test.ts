import { describe, expect, it } from 'vitest';
import { FsrsService, formatInterval, fromLibCard, toLibCard } from './fsrs';
import { CardState, Rating, RATINGS } from '../types';
import { DAY, MINUTE } from '../lib/time';

const T0 = new Date(2026, 0, 10, 12, 0, 0).getTime();
const svc = new FsrsService({ desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: false });

describe('FsrsService – neue Karte', () => {
  const s0 = svc.newState(T0);

  it('neue Karte ist New und sofort fällig', () => {
    expect(s0.state).toBe(CardState.New);
    expect(s0.due).toBe(T0);
    expect(s0.reps).toBe(0);
  });

  it('Nochmal → Lernen, 1 Minute', () => {
    const r = svc.review(s0, Rating.Again, T0);
    expect(r.state.state).toBe(CardState.Learning);
    expect(r.intervalMs).toBe(1 * MINUTE);
    expect(r.state.reps).toBe(1);
    expect(r.state.lastReview).toBe(T0);
  });

  it('Schwer → Lernen, 6 Minuten', () => {
    const r = svc.review(s0, Rating.Hard, T0);
    expect(r.state.state).toBe(CardState.Learning);
    expect(r.intervalMs).toBe(6 * MINUTE);
  });

  it('Gut → Lernen, 10 Minuten (zweiter Lernschritt)', () => {
    const r = svc.review(s0, Rating.Good, T0);
    expect(r.state.state).toBe(CardState.Learning);
    expect(r.intervalMs).toBe(10 * MINUTE);
  });

  it('Leicht → direkt Wiederholung mit Intervall ≥ 1 Tag', () => {
    const r = svc.review(s0, Rating.Easy, T0);
    expect(r.state.state).toBe(CardState.Review);
    expect(r.intervalMs).toBeGreaterThanOrEqual(DAY);
    expect(r.state.scheduledDays).toBeGreaterThanOrEqual(1);
  });

  it('Stabilität und Schwierigkeit sind nach der ersten Bewertung gesetzt und monoton', () => {
    const st = RATINGS.map((r) => svc.review(s0, r, T0).state);
    for (const s of st) {
      expect(s.stability).toBeGreaterThan(0);
      expect(s.difficulty).toBeGreaterThanOrEqual(1);
      expect(s.difficulty).toBeLessThanOrEqual(10);
    }
    // Bessere Bewertung → höhere Anfangsstabilität, geringere Schwierigkeit
    for (let i = 1; i < st.length; i++) {
      expect(st[i]!.stability).toBeGreaterThan(st[i - 1]!.stability);
      expect(st[i]!.difficulty).toBeLessThan(st[i - 1]!.difficulty);
    }
  });

  it('Vorschau stimmt mit tatsächlicher Bewertung überein', () => {
    const p = svc.preview(s0, T0);
    for (const r of RATINGS) {
      expect(p[r].state).toEqual(svc.review(s0, r, T0).state);
    }
    expect(p[Rating.Again].intervalMs).toBeLessThan(p[Rating.Easy].intervalMs);
  });
});

describe('FsrsService – Wiederholungen', () => {
  function graduate(): { state: ReturnType<FsrsService['newState']>; t: number } {
    let s = svc.newState(T0);
    s = svc.review(s, Rating.Good, T0).state; // → 10 Min
    const t1 = T0 + 10 * MINUTE;
    s = svc.review(s, Rating.Good, t1).state; // → Review
    return { state: s, t: t1 };
  }

  it('Lernschritte abgeschlossen → Wiederholung', () => {
    const { state } = graduate();
    expect(state.state).toBe(CardState.Review);
    expect(state.scheduledDays).toBeGreaterThanOrEqual(1);
  });

  it('pünktliche Wiederholung: Gut verlängert das Intervall', () => {
    const { state } = graduate();
    const r = svc.review(state, Rating.Good, state.due);
    expect(r.state.scheduledDays).toBeGreaterThan(state.scheduledDays);
    expect(r.state.stability).toBeGreaterThan(state.stability);
  });

  it('verspätete Wiederholung berücksichtigt den tatsächlichen Zeitpunkt', () => {
    const { state } = graduate();
    const onTime = svc.review(state, Rating.Good, state.due);
    const late = svc.review(state, Rating.Good, state.due + 20 * DAY);
    expect(late.state.lastReview).toBe(state.due + 20 * DAY);
    // Erfolgreicher Abruf nach längerer Zeit → höhere Stabilität
    expect(late.state.stability).toBeGreaterThan(onTime.state.stability);
    expect(svc.retrievability(state, state.due + 20 * DAY)).toBeLessThan(
      svc.retrievability(state, state.due),
    );
  });

  it('Nochmal bei Wiederholung → Neu lernen, Lapse gezählt', () => {
    const { state } = graduate();
    const r = svc.review(state, Rating.Again, state.due);
    expect(r.state.state).toBe(CardState.Relearning);
    expect(r.state.lapses).toBe(state.lapses + 1);
    expect(r.intervalMs).toBe(10 * MINUTE);
  });

  it('maximales Intervall wird eingehalten', () => {
    const capped = new FsrsService({
      desiredRetention: 0.9,
      maximumInterval: 5,
      enableFuzz: false,
    });
    let s = capped.newState(T0);
    let t = T0;
    for (let i = 0; i < 8; i++) {
      s = capped.review(s, Rating.Easy, t).state;
      expect(s.scheduledDays).toBeLessThanOrEqual(5);
      t = s.due;
    }
  });

  it('höhere Retention → kürzere Intervalle', () => {
    const high = new FsrsService({
      desiredRetention: 0.97,
      maximumInterval: 36500,
      enableFuzz: false,
    });
    const { state } = graduate();
    const a = svc.review(state, Rating.Good, state.due).state.scheduledDays;
    const b = high.review(state, Rating.Good, state.due).state.scheduledDays;
    expect(b).toBeLessThan(a);
  });

  it('Fuzzing streut Intervalle, bleibt aber in der Nähe', () => {
    const fuzz = new FsrsService({
      desiredRetention: 0.9,
      maximumInterval: 36500,
      enableFuzz: true,
    });
    const { state } = graduate();
    let s = state;
    let t = state.due;
    for (let i = 0; i < 3; i++) {
      s = svc.review(s, Rating.Good, t).state;
      t = s.due;
    }
    const plain = svc.review(s, Rating.Good, t).state.scheduledDays;
    const fuzzed = fuzz.review(s, Rating.Good, t).state.scheduledDays;
    expect(Math.abs(fuzzed - plain)).toBeLessThanOrEqual(Math.ceil(plain * 0.25) + 1);
  });
});

describe('Persistenz und Undo', () => {
  it('Zustand übersteht JSON-Serialisierung ohne Verlust', () => {
    let s = svc.newState(T0);
    s = svc.review(s, Rating.Good, T0).state;
    s = svc.review(s, Rating.Good, T0 + 10 * MINUTE).state;
    const restored = JSON.parse(JSON.stringify(s)) as typeof s;
    expect(restored).toEqual(s);
    const t = s.due + 3 * DAY;
    expect(svc.review(restored, Rating.Hard, t)).toEqual(svc.review(s, Rating.Hard, t));
  });

  it('Umwandlung in das Bibliotheksformat ist verlustfrei', () => {
    let s = svc.newState(T0);
    s = svc.review(s, Rating.Easy, T0).state;
    expect(fromLibCard(toLibCard(s))).toEqual(s);
    const n = svc.newState(T0);
    expect(fromLibCard(toLibCard(n))).toEqual(n);
  });

  it('Undo: der gespeicherte Vorher-Zustand führt zur identischen Neuberechnung', () => {
    const before = svc.review(svc.newState(T0), Rating.Good, T0).state;
    const snapshot = structuredClone(before);
    const after = svc.review(before, Rating.Again, T0 + MINUTE).state;
    expect(after).not.toEqual(snapshot);
    // „Rückgängig“ stellt snapshot wieder her – Eingabe wurde nicht verändert
    expect(before).toEqual(snapshot);
    expect(svc.review(snapshot, Rating.Good, T0 + MINUTE)).toEqual(
      svc.review(before, Rating.Good, T0 + MINUTE),
    );
  });
});

describe('formatInterval', () => {
  it('formatiert deutsch und kurz', () => {
    expect(formatInterval(30_000)).toBe('<1 Min');
    expect(formatInterval(10 * MINUTE)).toBe('10 Min');
    expect(formatInterval(3 * 60 * MINUTE)).toBe('3 Std');
    expect(formatInterval(DAY)).toBe('1 Tag');
    expect(formatInterval(4 * DAY)).toBe('4 Tage');
    expect(formatInterval(75 * DAY)).toBe('2,5 Mon');
    expect(formatInterval(438 * DAY)).toBe('1,2 J');
  });
});
