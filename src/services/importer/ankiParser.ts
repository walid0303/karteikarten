/**
 * Parser für das Anki-Textimport-Format (.txt/.csv).
 *
 * Unterstützte Kopfzeilen: #separator, #html, #columns, #tags column, #deck.
 * Felder dürfen in Anführungszeichen stehen (dann auch mit Trennzeichen/Zeilenumbrüchen,
 * "" = einzelnes Anführungszeichen). Ohne Kopfzeilen: Tab-getrennt, Spalten
 * Vorderseite, Rückseite, optional Tags.
 */
import { plainTextToHtml, sanitizeHtml } from '../../lib/sanitize';
import { htmlToText } from '../../lib/text';

export interface ParsedRow {
  /** Zeilennummer in der Datei (1-basiert, Beginn des Datensatzes). */
  line: number;
  front: string;
  back: string;
  tags: string[];
}

export interface ParseError {
  line: number;
  message: string;
}

export interface ParsedFile {
  separator: string;
  html: boolean;
  deckName: string | null;
  rows: ParsedRow[];
  errors: ParseError[];
}

const SEPARATORS: Record<string, string> = {
  tab: '\t',
  comma: ',',
  semicolon: ';',
  space: ' ',
  pipe: '|',
  colon: ':',
};

interface Headers {
  separator?: string;
  html?: boolean;
  columnsRaw?: string;
  tagsColumn?: number;
  deck?: string;
}

function parseHeaderLine(line: string, h: Headers): void {
  const m = line.match(/^#([^:]+):(.*)$/);
  if (!m) return;
  const key = m[1]!.trim().toLowerCase();
  const value = m[2]!.trim();
  switch (key) {
    case 'separator': {
      const sep = SEPARATORS[value.toLowerCase()] ?? (value.length === 1 ? value : undefined);
      if (sep) h.separator = sep;
      break;
    }
    case 'html':
      h.html = value.toLowerCase() === 'true';
      break;
    case 'columns':
      h.columnsRaw = m[2]!;
      break;
    case 'tags column': {
      const n = parseInt(value, 10);
      if (n > 0) h.tagsColumn = n;
      break;
    }
    case 'deck':
      if (value) h.deck = value;
      break;
  }
}

interface RawRecord {
  line: number;
  fields: string[];
}

/** Zerlegt den Inhalt in Datensätze unter Beachtung von Anführungszeichen. */
function splitRecords(text: string, sep: string, startLine: number): RawRecord[] {
  const records: RawRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let atFieldStart = true;
  let line = startLine;
  let recordLine = startLine;

  const endField = () => {
    fields.push(field);
    field = '';
    atFieldStart = true;
  };
  const endRecord = () => {
    endField();
    if (fields.some((f) => f.trim() !== '')) records.push({ line: recordLine, fields });
    fields = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        if (ch !== '\r') field += ch;
      }
      continue;
    }
    if (ch === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
    } else if (ch === sep) {
      endField();
    } else if (ch === '\n') {
      endRecord();
      line++;
      recordLine = line;
    } else if (ch !== '\r') {
      field += ch;
      atFieldStart = false;
    }
  }
  if (field !== '' || fields.length > 0) endRecord();
  return records;
}

/** Bereinigt ein Feld: HTML säubern (Inline-Styles entfernen) bzw. Text sicher umwandeln. */
export function cleanField(value: string, html: boolean): string {
  return html ? sanitizeHtml(value) : plainTextToHtml(value);
}

export function parseAnkiText(input: string): ParsedFile {
  const text = input.replace(/^\uFEFF/, '');
  const lines = text.split('\n');
  const headers: Headers = {};
  let firstDataLine = 0;
  while (firstDataLine < lines.length && lines[firstDataLine]!.startsWith('#')) {
    parseHeaderLine(lines[firstDataLine]!.replace(/\r$/, ''), headers);
    firstDataLine++;
  }

  const separator = headers.separator ?? '\t';
  const columns = headers.columnsRaw?.split(separator).map((c) => c.trim());
  const body = lines.slice(firstDataLine).join('\n');
  const records = splitRecords(body, separator, firstDataLine + 1);
  const html = headers.html ?? records.some((r) => r.fields.some((f) => /<[a-z][^>]*>/i.test(f)));

  let tagsIdx: number | null = headers.tagsColumn ? headers.tagsColumn - 1 : null;
  if (tagsIdx === null && columns) {
    const i = columns.findIndex((c) => /^tags?$/i.test(c));
    if (i >= 0) tagsIdx = i;
  }
  if (tagsIdx === null && !columns) {
    tagsIdx = 2; // Standard ohne Kopfzeilen: 3. Spalte = Tags (falls vorhanden)
  }

  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  for (const rec of records) {
    const contentFields = rec.fields.filter((_, i) => i !== tagsIdx);
    const tagField = tagsIdx !== null ? (rec.fields[tagsIdx] ?? '') : '';
    if (contentFields.length < 2) {
      errors.push({
        line: rec.line,
        message: 'Zu wenige Spalten (Vorder- und Rückseite erforderlich).',
      });
      continue;
    }
    const front = cleanField(contentFields[0]!, html);
    const back = cleanField(contentFields[1]!, html);
    if (!htmlToText(front)) {
      errors.push({ line: rec.line, message: 'Vorderseite ist leer.' });
      continue;
    }
    if (!htmlToText(back)) {
      errors.push({ line: rec.line, message: 'Rückseite ist leer.' });
      continue;
    }
    const tags = tagField.split(/\s+/).filter(Boolean);
    rows.push({ line: rec.line, front, back, tags });
  }

  return { separator, html, deckName: headers.deck ?? null, rows, errors };
}
