import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAnkiText } from './ankiParser';
import { sanitizeHtml } from '../../lib/sanitize';
import { htmlToText, normalizeForSearch } from '../../lib/text';

const HEADER =
  '#separator:tab\n#html:true\n#columns:Vorderseite\tRückseite\tTags\n#tags column:3\n';

describe('Kopfzeilen und Trennzeichen', () => {
  it('liest das Salam!-Format (Tab, HTML, Tags in Spalte 3)', () => {
    const p = parseAnkiText(
      HEADER +
        'Kollege\t<div style="font-size:36px">زَمِيل ج زُمَلَاء</div>\tLektion5 Personen_und_Herkunft\n',
    );
    expect(p.errors).toEqual([]);
    expect(p.rows).toEqual([
      {
        line: 5,
        front: 'Kollege',
        back: 'زَمِيل ج زُمَلَاء',
        tags: ['Lektion5', 'Personen_und_Herkunft'],
      },
    ]);
  });

  it('ohne Kopfzeilen: Tab, optionale dritte Spalte = Tags', () => {
    const p = parseAnkiText('Haus\tبَيْت\nBuch\tكِتَاب\tLektion1\n');
    expect(p.rows.map((r) => [r.front, r.back, r.tags])).toEqual([
      ['Haus', 'بَيْت', []],
      ['Buch', 'كِتَاب', ['Lektion1']],
    ]);
  });

  it('Komma und Semikolon als Trennzeichen, #deck', () => {
    const c = parseAnkiText('#separator:comma\n#deck:Test\na,b\n');
    expect(c.deckName).toBe('Test');
    expect(c.rows[0]).toMatchObject({ front: 'a', back: 'b' });
    const s = parseAnkiText('#separator:semicolon\n#columns:Front;Back;Tags\nx;y;t1 t2\n');
    expect(s.rows[0]).toMatchObject({ front: 'x', back: 'y', tags: ['t1', 't2'] });
  });

  it('Felder in Anführungszeichen mit Trennzeichen, "" und Zeilenumbrüchen', () => {
    const p = parseAnkiText(
      '#separator:comma\n#html:false\n"a, b","Zeile 1\nZeile 2 ""zitiert"""\nnächste,zeile\n',
    );
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]!.front).toBe('a, b');
    expect(p.rows[0]!.back).toBe('Zeile 1<br>Zeile 2 &quot;zitiert&quot;');
    expect(p.rows[1]!.line).toBe(5);
  });

  it('Windows-Zeilenenden und BOM', () => {
    const p = parseAnkiText('\uFEFF#separator:tab\r\nA\tB\r\nC\tD\r\n');
    expect(p.rows.map((r) => r.front)).toEqual(['A', 'C']);
  });

  it('fehlerhafte Zeilen mit Zeilennummer', () => {
    const p = parseAnkiText(
      HEADER + 'nur eine Spalte\n\t<div>leer vorne</div>\tLektion5\nok\tgut\tLektion5\n',
    );
    expect(p.rows).toHaveLength(1);
    expect(p.errors).toEqual([
      { line: 5, message: expect.stringContaining('Zu wenige Spalten') },
      { line: 6, message: 'Vorderseite ist leer.' },
    ]);
  });
});

describe('HTML-Bereinigung', () => {
  it('entfernt Inline-Styles, Skripte, Event-Handler und externe Ressourcen', () => {
    const dirty =
      '<div style="font-size:36px" onclick="alert(1)"><b>fett</b> <i>kursiv</i><script>alert(1)</script>' +
      '<img src="https://evil.example/x.png" onerror="alert(1)"><a href="javascript:alert(1)">Link</a></div>';
    const clean = sanitizeHtml(dirty);
    expect(clean).toBe('<b>fett</b> <i>kursiv</i>Link');
    expect(clean).not.toMatch(/style|script|onclick|onerror|img|href/);
  });

  it('erhält Zeilenumbrüche und arabische Vokalzeichen exakt', () => {
    const ar = 'الحَمْدُ لِلّٰه، بِخَيْر';
    expect(sanitizeHtml(`<div style="font-size:36px">${ar}<br>زَمِيل</div>`)).toBe(`${ar}<br>زَمِيل`);
    // keine Unicode-Normalisierung: Bytefolge identisch
    expect([...sanitizeHtml(ar)].map((c) => c.codePointAt(0))).toEqual(
      [...ar].map((c) => c.codePointAt(0)),
    );
  });
});

describe('Suche ohne Vokalzeichen', () => {
  it('findet vokalisierten Text mit unvokalisierter Eingabe', () => {
    expect(normalizeForSearch('زَمِيل ج زُمَلَاء')).toContain(normalizeForSearch('زميل'));
    expect(normalizeForSearch('أَهْلًا')).toBe(normalizeForSearch('اهلا'));
  });
});

const REAL_FILE = path.resolve(__dirname, '../../../data/Arabisch_Salam_L1-6_Anki.txt');

describe.skipIf(!fs.existsSync(REAL_FILE))('echte Datei Arabisch_Salam_L1-6_Anki.txt', () => {
  const raw = fs.existsSync(REAL_FILE) ? fs.readFileSync(REAL_FILE, 'utf8') : '';
  const p = parseAnkiText(raw);

  it('enthält 287 fehlerfreie Notizen', () => {
    expect(p.errors).toEqual([]);
    expect(p.rows).toHaveLength(287);
  });

  it('jede Notiz: deutsche Vorderseite, arabische Rückseite ohne Styles, zwei Tags', () => {
    for (const r of p.rows) {
      expect(r.front.length).toBeGreaterThan(0);
      expect(r.back).toMatch(/[\u0600-\u06FF]/);
      expect(r.back).not.toMatch(/style|font-size|<div/);
      expect(r.tags.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('arabischer Text inkl. Vokalzeichen bleibt zeichengenau erhalten', () => {
    const rawBacks = raw
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => htmlToText(l.split('\t')[1] ?? ''));
    expect(p.rows.map((r) => htmlToText(r.back))).toEqual(rawBacks);
    const harakat = /[ً-ْ]/;
    expect(p.rows.filter((r) => harakat.test(r.back)).length).toBeGreaterThan(250);
  });

  it('erste Tags verteilen sich wie erwartet', () => {
    const counts: Record<string, number> = {};
    for (const r of p.rows) counts[r.tags[0]!] = (counts[r.tags[0]!] ?? 0) + 1;
    expect(counts).toEqual({
      'Lektion1-4': 140,
      Lektion5: 67,
      Lektion6: 49,
      'Lektion5-6': 24,
      Uebungsbuch: 7,
    });
  });
});
