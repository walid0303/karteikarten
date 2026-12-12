import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAnkiText } from './ankiParser';
import { applyImport, planImport, subdeckNameForTag, type ImportOptions } from './importService';
import { loadCollection, saveReview } from '../../db/repo';
import { FsrsService } from '../fsrs';
import { Rating } from '../../types';

const OPTIONS: ImportOptions = {
  mode: 'byTag',
  rootDeckName: 'Arabisch',
  targetDeckId: null,
  cardMode: 'both',
};
const HEADER =
  '#separator:tab\n#html:true\n#columns:Vorderseite\tRückseite\tTags\n#tags column:3\n';
const FILE_V1 =
  HEADER +
  'Kollege\t<div style="font-size:36px">زَمِيل ج زُمَلَاء</div>\tLektion5 Personen\n' +
  'Haus\t<div>بَيْت</div>\tLektion1-4 Wohnen\n' +
  'Haus\t<div>بَيْت</div>\tLektion1-4 Wohnen\n';

async function importText(text: string, options = OPTIONS) {
  const { notes } = await loadCollection();
  const plan = planImport(parseAnkiText(text), options, notes);
  return applyImport(plan, options);
}

describe('Deck-Zuordnung', () => {
  it('bekannte und unbekannte Tags', () => {
    expect(subdeckNameForTag('Lektion1-4')).toBe('Grundwortschatz L1–4');
    expect(subdeckNameForTag('Lektion5-6')).toBe('Städte und Länder');
    expect(subdeckNameForTag('Uebungsbuch')).toBe('Übungsbuch');
    expect(subdeckNameForTag('Lektion7')).toBe('Lektion 7');
    expect(subdeckNameForTag('Mein_Thema')).toBe('Mein Thema');
  });
});

describe('Import mit Duplikat-Erkennung', () => {
  it('legt Hauptdeck, Unterdecks, Notizen und Karten in beide Richtungen an', async () => {
    const s = await importText(FILE_V1);
    expect(s).toMatchObject({ added: 2, updated: 0, skipped: 1, decksCreated: 3 });
    const { decks, notes, cards } = await loadCollection();
    const root = decks.find((d) => d.parentId === null)!;
    expect(root.name).toBe('Arabisch');
    expect(
      decks
        .filter((d) => d.parentId === root.id)
        .map((d) => d.name)
        .sort(),
    ).toEqual(['Grundwortschatz L1–4', 'Lektion 5']);
    expect(notes).toHaveLength(2);
    expect(cards).toHaveLength(4);
    expect(new Set(cards.map((c) => c.direction))).toEqual(new Set([0, 1]));
  });

  it('erneuter Import überspringt Bestehendes und erhält den Lernfortschritt', async () => {
    await importText(FILE_V1);
    const before = await loadCollection();
    const card = before.cards[0]!;
    const fsrs = new FsrsService({
      desiredRetention: 0.9,
      maximumInterval: 36500,
      enableFuzz: false,
    });
    const out = fsrs.review(card.fsrs, Rating.Easy, Date.now());
    const reviewed = { ...card, fsrs: out.state };
    await saveReview(reviewed, {
      id: 'r1',
      cardId: card.id,
      noteId: card.noteId,
      deckId: card.deckId,
      rating: Rating.Easy,
      reviewedAt: Date.now(),
      dayKey: 'x',
      durationMs: 1,
      before: card.fsrs,
      after: out.state,
    });

    // Erweiterte Datei: eine neue Zeile, eine mit geänderten Tags
    const v2 =
      HEADER +
      'Kollege\t<div style="font-size:36px">زَمِيل ج زُمَلَاء</div>\tLektion5 Personen_und_Herkunft\n' +
      'Haus\t<div>بَيْت</div>\tLektion1-4 Wohnen\n' +
      'Tür\t<div>بَاب</div>\tLektion7 Wohnen\n';
    const s = await importText(v2);
    expect(s).toMatchObject({ added: 1, updated: 1, skipped: 1, decksCreated: 1 });

    const after = await loadCollection();
    expect(after.notes).toHaveLength(3);
    expect(after.cards).toHaveLength(6);
    expect(after.cards.find((c) => c.id === card.id)!.fsrs).toEqual(out.state);
    const kollege = after.notes.find((n) => n.front === 'Kollege')!;
    expect(kollege.tags).toEqual(['Lektion5', 'Personen_und_Herkunft']);
    expect(after.decks.some((d) => d.name === 'Lektion 7')).toBe(true);
  });

  it('Reihenfolge neuer Karten = Reihenfolge in der Datei', async () => {
    await importText(HEADER + 'A\tأ\tL\nB\tب\tL\nC\tت\tL\n');
    const { notes, cards } = await loadCollection();
    const pos = (front: string) =>
      cards.find((c) => c.noteId === notes.find((n) => n.front === front)!.id)!.newPosition;
    expect(pos('A')).toBeLessThan(pos('B'));
    expect(pos('B')).toBeLessThan(pos('C'));
  });

  it('alles in ein gewähltes Deck, nur Vorwärts-Karten', async () => {
    await importText(HEADER + 'X\tس\tL\n');
    const { decks } = await loadCollection();
    const target = decks.find((d) => d.parentId !== null)!;
    const s = await importText(HEADER + 'Y\tص\tLektion9\n', {
      ...OPTIONS,
      mode: 'single',
      targetDeckId: target.id,
      cardMode: 'forward',
    });
    expect(s.added).toBe(1);
    const { notes, cards } = await loadCollection();
    const y = notes.find((n) => n.front === 'Y')!;
    expect(y.deckId).toBe(target.id);
    expect(cards.filter((c) => c.noteId === y.id)).toHaveLength(1);
  });
});

const REAL_FILE = path.resolve(__dirname, '../../../data/Arabisch_Salam_L1-6_Anki.txt');
describe.skipIf(!fs.existsSync(REAL_FILE))('Import der echten Datei', () => {
  it('287 Notizen in den richtigen Unterdecks; zweiter Import fügt nichts hinzu', async () => {
    const raw = fs.readFileSync(REAL_FILE, 'utf8');
    const s = await importText(raw);
    expect(s.added).toBe(287);
    const { decks, notes, cards } = await loadCollection();
    expect(cards).toHaveLength(574);
    const count = (name: string) =>
      notes.filter((n) => n.deckId === decks.find((d) => d.name === name)!.id).length;
    expect(count('Grundwortschatz L1–4')).toBe(140);
    expect(count('Lektion 5')).toBe(67);
    expect(count('Lektion 6')).toBe(49);
    expect(count('Städte und Länder')).toBe(24);
    expect(count('Übungsbuch')).toBe(7);
    const again = await importText(raw);
    expect(again).toMatchObject({ added: 0, updated: 0, skipped: 287 });
  });
});
