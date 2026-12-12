/** Textfunktionen für arabischen und deutschen Inhalt. */

const ARABIC_CHAR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;
const ARABIC_LETTER_G = /[\u0621-\u064A\u0671-\u06D3\uFB50-\uFDFF\uFE70-\uFEFF]/g;

/** Arabische Vokalzeichen und Koranzeichen (Harakat, Tanwin, Schadda, Sukun, Dagger-Alif …) und Tatweel. */
const ARABIC_DIACRITICS =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g;

export function containsArabic(text: string): boolean {
  return ARABIC_CHAR.test(text);
}

/** true, wenn der Text überwiegend arabisch ist (mehr arabische als lateinische Buchstaben). */
export function isMostlyArabic(text: string): boolean {
  const ar = text.match(ARABIC_LETTER_G)?.length ?? 0;
  const lat = text.match(LATIN_LETTER)?.length ?? 0;
  return ar > 0 && ar >= lat;
}

export function stripArabicDiacritics(text: string): string {
  return text.replace(ARABIC_DIACRITICS, '');
}

/** Wandelt HTML in reinen Text um (ohne DOM, damit es überall läuft). */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Normalisiert Text für die Suche: Kleinbuchstaben, ohne Vokalzeichen,
 * Alif-Varianten (أ إ آ ٱ) → ا, ى → ي, ة → ه. Nur für den Vergleich, nie für die Anzeige.
 */
export function normalizeForSearch(text: string): string {
  return stripArabicDiacritics(text)
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Schlüssel für die Duplikat-Erkennung: bereinigter Text, Vokalzeichen bleiben erhalten. */
export function duplicateKey(frontHtml: string, backHtml: string): string {
  const norm = (h: string) => htmlToText(h).replace(/\s+/g, ' ').trim();
  return `${norm(frontHtml)}\u0001${norm(backHtml)}`;
}

export function buildSearchText(front: string, back: string, tags: string[]): string {
  return normalizeForSearch(`${htmlToText(front)} ${htmlToText(back)} ${tags.join(' ')}`);
}

/** Wandelt einen Tag in eine lesbare Bezeichnung um (Unterstrich → Leerzeichen). */
export function tagLabel(tag: string): string {
  return tag.replace(/_/g, ' ');
}
