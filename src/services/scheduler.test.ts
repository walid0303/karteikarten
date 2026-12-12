import { describe, expect, it } from 'vitest';
import {
  buildQueues,
  orderedDecks,
  pickNextCard,
  queueCounts,
  activeDeckIds,
  countsByDeck,
} from './scheduler';
import { CardState } from '../types';
import { card, deck, review } from '../test/factories';
import { DAY, MINUTE } from '../lib/time';

const NOW = new Date(2026, 4, 5, 18, 0).getTime();
const TODAY = '2026-05-05';
const settings = { newPerDay: 3, maxReviewsPerDay: 2, dayStartHour: 4 };

describe('Deck-Reihenfolge', () => {
  it('Hauptdecks nach order, Unterdecks direkt dahinter', () => {
    const a = deck({ name: 'A', order: 1 });
    const b = deck({ name: 'B', order: 0 });
    const a2 = deck({ name: 'A2', parentId: a.id, order: 1 });
    const a1 = deck({ name: 'A1', parentId: a.id, order: 0 });
    expect(orderedDecks([a, a2, b, a1]).map((d) => d.name)).toEqual(['B', 'A', 'A1', 'A2']);
  });

  it('deaktiviertes Hauptdeck deaktiviert auch Unterdecks; Scope begrenzt auf Deck + Unterdecks', () => {
    const a = deck({ enabled: false });
    const a1 = deck({ parentId: a.id });
    const b = deck();
    const b1 = deck({ parentId: b.id });
    expect([...activeDeckIds([a, a1, b, b1])].sort()).toEqual([b.id, b1.id].sort());
    expect([...activeDeckIds([a, a1, b, b1], b1.id)]).toEqual([b1.id]);
  });
});

describe('Warteschlangen', () => {
  const d1 = deck({ order: 0 });
  const d2 = deck({ order: 1 });
  const decks = [d1, d2];

  it('neue Karten: Limit zählt Notizen, Reihenfolge Deck → Position, Geschwister getrennt', () => {
    const cards = [
      card('n5', d2.id, 0, 1),
      card('n5', d2.id, 1, 1),
      card('n1', d1.id, 0, 10),
      card('n1', d1.id, 1, 10),
      card('n2', d1.id, 0, 11),
      card('n2', d1.id, 1, 11),
      card('n3', d1.id, 0, 12),
      card('n3', d1.id, 1, 12),
      card('n4', d1.id, 0, 13),
    ];
    const q = buildQueues({ decks, cards, reviewsToday: [], settings, now: NOW });
    expect(q.newCards.map((c) => c.id)).toEqual(['n1-0', 'n2-0', 'n3-0', 'n1-1', 'n2-1', 'n3-1']);
  });

  it('heute begonnene Notizen zählen zum Limit, ihre Geschwister bleiben verfügbar', () => {
    const cards = [
      card('n1', d1.id, 1, 1),
      card('n2', d1.id, 0, 2),
      card('n3', d1.id, 0, 3),
      card('n4', d1.id, 0, 4),
    ];
    const reviewsToday = [review('n1', CardState.New, TODAY), review('n9', CardState.New, TODAY)];
    const q = buildQueues({ decks, cards, reviewsToday, settings, now: NOW });
    // Limit 3, davon 2 verbraucht → 1 neue Notiz (n2) + Geschwister von n1
    expect(q.newCards.map((c) => c.id)).toEqual(['n2-0', 'n1-1']);
  });

  it('Wiederholungen: fällig bis Tagesende (4 Uhr), Tageslimit', () => {
    const tomorrow3am = new Date(2026, 4, 6, 3, 0).getTime();
    const tomorrow5am = new Date(2026, 4, 6, 5, 0).getTime();
    const cards = [
      card('r1', d1.id, 0, 1, { state: CardState.Review, due: NOW - DAY }),
      card('r2', d1.id, 0, 2, { state: CardState.Review, due: tomorrow3am }),
      card('r3', d1.id, 0, 3, { state: CardState.Review, due: tomorrow5am }),
      card('r4', d1.id, 0, 4, { state: CardState.Review, due: NOW - 2 * DAY }),
    ];
    const q = buildQueues({ decks, cards, reviewsToday: [], settings, now: NOW });
    expect(q.reviews.map((c) => c.id)).toEqual(['r4-0', 'r1-0']);
    const q2 = buildQueues({
      decks,
      cards,
      reviewsToday: [review('x', CardState.Review, TODAY)],
      settings,
      now: NOW,
    });
    expect(q2.reviews).toHaveLength(1);
  });

  it('ausgesetzte Karten und deaktivierte Decks werden ignoriert', () => {
    const off = deck({ enabled: false });
    const c1 = { ...card('n1', d1.id, 0, 1), suspended: true };
    const c2 = card('n2', off.id, 0, 2);
    const q = buildQueues({
      decks: [...decks, off],
      cards: [c1, c2],
      reviewsToday: [],
      settings,
      now: NOW,
    });
    expect(queueCounts(q)).toEqual({ newCount: 0, learningCount: 0, reviewCount: 0 });
  });
});

describe('Nächste Karte', () => {
  const d1 = deck();
  const decks = [d1];
  const learnDue = card('l1', d1.id, 0, 1, { state: CardState.Learning, due: NOW - MINUTE });
  const learnLater = card('l2', d1.id, 0, 2, { state: CardState.Learning, due: NOW + 10 * MINUTE });
  const learnMuchLater = card('l3', d1.id, 0, 3, {
    state: CardState.Learning,
    due: NOW + 60 * MINUTE,
  });
  const rev = card('r1', d1.id, 0, 4, { state: CardState.Review, due: NOW - DAY });
  const neu = card('n1', d1.id, 0, 5);

  const q = (cards = [learnDue, learnLater, rev, neu]) =>
    buildQueues({ decks, cards, reviewsToday: [], settings, now: NOW });

  it('fällige Lernkarte → Wiederholung → neu → Lernkarte (Learn-ahead 20 Min)', () => {
    expect(pickNextCard(q(), NOW)?.id).toBe('l1-0');
    expect(pickNextCard(q([learnLater, rev, neu]), NOW)?.id).toBe('r1-0');
    expect(pickNextCard(q([learnLater, neu]), NOW)?.id).toBe('n1-0');
    expect(pickNextCard(q([learnLater]), NOW)?.id).toBe('l2-0');
    expect(pickNextCard(q([learnMuchLater]), NOW)).toBeNull();
  });

  it('Geschwister nicht direkt hintereinander, wenn es Alternativen gibt', () => {
    const a1 = card('a', d1.id, 1, 1);
    const b0 = card('b', d1.id, 0, 2);
    const queues = { learning: [], reviews: [], newCards: [a1, b0] };
    expect(pickNextCard(queues, NOW, 'a')?.id).toBe('b-0');
    expect(pickNextCard({ learning: [], reviews: [], newCards: [a1] }, NOW, 'a')?.id).toBe('a-1');
  });
});

describe('Deck-Kennzahlen', () => {
  it('zählt neu, Lernen, fällig und ausgesetzt', () => {
    const d = deck();
    const cards = [
      card('a', d.id, 0, 1),
      card('b', d.id, 0, 2, { state: CardState.Review, due: NOW - DAY }),
      card('c', d.id, 0, 3, { state: CardState.Review, due: NOW + 5 * DAY }),
      card('d', d.id, 0, 4, { state: CardState.Learning, due: NOW }),
      { ...card('e', d.id, 0, 5), suspended: true },
    ];
    expect(countsByDeck(cards, NOW, 4).get(d.id)).toEqual({
      total: 5,
      newCount: 1,
      learningCount: 1,
      dueCount: 2,
      suspended: 1,
    });
  });
});
