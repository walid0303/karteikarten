import { describe, expect, it } from 'vitest';
import {
  createDeck,
  createNote,
  deleteNotes,
  getCard,
  moveNotes,
  loadCards,
  getReviewsOfDay,
  getSettings,
  updateNote,
  getCardsOfNote,
  setDeckCardMode,
} from '../db/repo';
import { answerCard, undoAnswer, newSession, sessionAfterAnswer, sessionAfterUndo } from './study';
import {
  createBackup,
  parseBackupText,
  restoreBackup,
  validateBackup,
  wipeAllData,
  BackupValidationError,
} from './backup';
import { activityByDay, dueForecast, streak } from './stats';
import { CardState, Rating } from '../types';
import { studyDayKey, DAY } from '../lib/time';
import { card, review } from '../test/factories';

async function setup() {
  const deck = await createDeck('Arabisch');
  const note = await createNote({ deckId: deck.id, front: 'Haus', back: 'بَيْت', tags: ['L1'] });
  const cards = await getCardsOfNote(note.id);
  return { deck, note, cards };
}

describe('Lernen, Persistenz und Undo (IndexedDB)', () => {
  it('neue Notiz erzeugt zwei Karten (beide Richtungen) im Zustand New', async () => {
    const { cards } = await setup();
    expect(cards.map((c) => c.direction).sort()).toEqual([0, 1]);
    expect(cards.every((c) => c.fsrs.state === CardState.New)).toBe(true);
  });

  it('Bewertung wird gespeichert, Undo stellt den Zustand exakt wieder her', async () => {
    const { cards } = await setup();
    const settings = await getSettings();
    const original = structuredClone(cards[0]!);
    const now = Date.now();

    const entry = await answerCard(original, Rating.Good, settings, 4200, now);
    const stored = await getCard(original.id);
    expect(stored!.fsrs.state).toBe(CardState.Learning);
    const logs = await getReviewsOfDay(studyDayKey(now, settings.dayStartHour));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ rating: Rating.Good, durationMs: 4200, before: original.fsrs });

    await undoAnswer(entry);
    expect(await getCard(original.id)).toEqual(original);
    expect(await getReviewsOfDay(studyDayKey(now, settings.dayStartHour))).toHaveLength(0);
  });

  it('Antwortzeit wird auf 60 s begrenzt; Session-Zähler und Undo-Stack', async () => {
    const { cards } = await setup();
    const settings = await getSettings();
    const e = await answerCard(cards[0]!, Rating.Again, settings, 5 * 60_000);
    expect(e.durationMs).toBe(60_000);
    let s = sessionAfterAnswer(newSession('d', null), e);
    expect(s.ratings[Rating.Again]).toBe(1);
    expect(s.studyMs).toBe(60_000);
    const u = sessionAfterUndo(s);
    s = u.session;
    expect(u.entry).toEqual(e);
    expect(s.ratings[Rating.Again]).toBe(0);
    expect(s.undo).toHaveLength(0);
  });

  it('Bearbeiten der Notiz behält den Lernstatus', async () => {
    const { deck, note, cards } = await setup();
    const settings = await getSettings();
    await answerCard(cards[0]!, Rating.Easy, settings, 1000);
    const learned = await getCard(cards[0]!.id);
    await updateNote(note.id, {
      deckId: deck.id,
      front: 'das Haus',
      back: 'بَيْت',
      tags: ['L1', 'neu'],
    });
    expect((await getCard(cards[0]!.id))!.fsrs).toEqual(learned!.fsrs);
  });

  it('Kartentyp „nur vorwärts“ setzt umgekehrte Karten aus, „beide“ aktiviert sie wieder', async () => {
    const { deck } = await setup();
    await setDeckCardMode(deck.id, 'forward');
    let cards = await loadCards();
    expect(cards.find((c) => c.direction === 1)!.suspended).toBe(true);
    await setDeckCardMode(deck.id, 'both');
    cards = await loadCards();
    expect(cards.filter((c) => c.direction === 1)).toHaveLength(1);
    expect(cards.every((c) => !c.suspended)).toBe(true);
  });
});

describe('JSON-Backup', () => {
  it('Export → Löschen → Import stellt alles wieder her', async () => {
    const { cards } = await setup();
    await answerCard(cards[0]!, Rating.Good, await getSettings(), 1000);
    const backup = await createBackup();
    const text = JSON.stringify(backup);
    await wipeAllData();
    expect(await loadCards()).toHaveLength(0);
    await restoreBackup(parseBackupText(text));
    const restored = await createBackup(backup.exportedAt);
    expect(restored.data.cards).toEqual(backup.data.cards);
    expect(restored.data.reviews).toEqual(backup.data.reviews);
    expect(restored.data.decks).toEqual(backup.data.decks);
    expect(restored.data.notes).toEqual(backup.data.notes);
  });

  it('erkennt ungültige Dateien mit verständlicher Meldung', () => {
    expect(() => parseBackupText('kein json')).toThrow('kein gültiges JSON');
    expect(() => validateBackup({ foo: 1 })).toThrow('keine Backup-Datei');
    expect(() =>
      validateBackup({ format: 'karteikarten-backup', schemaVersion: 99, data: {} }),
    ).toThrow('neueren App-Version');
    expect(() =>
      validateBackup({
        format: 'karteikarten-backup',
        schemaVersion: 1,
        data: {
          decks: [],
          notes: [{ id: 'n', deckId: 'fehlt', front: 'a', back: 'b' }],
          cards: [],
          reviews: [],
        },
      }),
    ).toThrow(BackupValidationError);
  });
});

describe('Statistik', () => {
  it('Lernserie zählt bis heute bzw. gestern', () => {
    const r = (d: string) => review('n', CardState.Review, d);
    expect(streak([r('2026-05-03'), r('2026-05-04'), r('2026-05-05')], '2026-05-05')).toBe(3);
    expect(streak([r('2026-05-03'), r('2026-05-04')], '2026-05-05')).toBe(2);
    expect(streak([r('2026-05-02')], '2026-05-05')).toBe(0);
  });

  it('Aktivität der letzten 7 Tage', () => {
    const a = activityByDay([review('n', CardState.New, '2026-05-05')], '2026-05-05', 7);
    expect(a).toHaveLength(7);
    expect(a[6]).toMatchObject({ dayKey: '2026-05-05', reviews: 1 });
    expect(a[0]!.dayKey).toBe('2026-04-29');
  });

  it('Fälligkeitsvorschau', () => {
    const now = new Date(2026, 4, 5, 12).getTime();
    const cards = [
      card('a', 'd', 0, 1, { state: CardState.Review, due: now - DAY }),
      card('b', 'd', 0, 2, { state: CardState.Review, due: now + DAY }),
      card('c', 'd', 0, 3, { state: CardState.Review, due: now + 3 * DAY }),
      card('e', 'd', 0, 4),
    ];
    expect(dueForecast(cards, now, 4, 7)).toEqual([1, 1, 0, 1, 0, 0, 0]);
  });
});

describe('Korrekturen aus dem Code-Review', () => {
  it('Undo nach Löschen der Notiz lässt die Karte nicht wiederauferstehen', async () => {
    const { note, cards } = await setup();
    const entry = await answerCard(cards[0]!, Rating.Good, await getSettings(), 1000);
    await deleteNotes([note.id]);
    expect(await undoAnswer(entry)).toBe(false);
    expect(await getCard(cards[0]!.id)).toBeUndefined();
  });

  it('Verschieben in ein Deck mit beiden Richtungen ergänzt die umgekehrte Karte', async () => {
    const forwardDeck = await createDeck('Nur vorwärts', null, 'forward');
    const bothDeck = await createDeck('Beide', null, 'both');
    const note = await createNote({ deckId: forwardDeck.id, front: 'Tür', back: 'بَاب', tags: [] });
    expect(await getCardsOfNote(note.id)).toHaveLength(1);
    await moveNotes([note.id], bothDeck.id);
    const cards = await getCardsOfNote(note.id);
    expect(cards.map((c) => c.direction).sort()).toEqual([0, 1]);
    expect(cards.every((c) => c.deckId === bothDeck.id)).toBe(true);
  });

  it('Deckwechsel im Editor verhält sich wie Verschieben', async () => {
    const forwardDeck = await createDeck('Nur vorwärts', null, 'forward');
    const bothDeck = await createDeck('Beide', null, 'both');
    const note = await createNote({ deckId: forwardDeck.id, front: 'Tür', back: 'بَاب', tags: [] });
    await updateNote(note.id, { deckId: bothDeck.id, front: 'die Tür', back: 'بَاب', tags: [] });
    expect(await getCardsOfNote(note.id)).toHaveLength(2);
  });
});
