import DOMPurify from 'dompurify';

/**
 * HTML-Bereinigung für Karteninhalte.
 * Erlaubt nur einfache Formatierung; entfernt Skripte, Event-Handler, Styles,
 * Bilder und andere externe Ressourcen. Der Text (inkl. arabischer Vokalzeichen)
 * bleibt unverändert – es findet keine Unicode-Normalisierung statt.
 */
const ALLOWED_TAGS = [
  'b',
  'strong',
  'i',
  'em',
  'u',
  'br',
  'div',
  'p',
  'span',
  'ul',
  'ol',
  'li',
  'sub',
  'sup',
];

export function sanitizeHtml(html: string): string {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true,
  });
  return tidy(clean);
}

/** Entfernt bedeutungslose Hüllen (leere <span>, eine einzelne äußere <div>) und Leerraum am Rand. */
function tidy(html: string): string {
  let s = html.replace(/<span>([\s\S]*?)<\/span>/g, '$1').trim();
  // Eine einzige umschließende <div> oder <p> entfernen, wenn darin keine weitere Blockstruktur steckt.
  const m = s.match(/^<(div|p)>([\s\S]*)<\/\1>$/);
  if (m && !/<\/?(div|p)>/.test(m[2] ?? '')) s = (m[2] ?? '').trim();
  return s.replace(/^(<br>)+|(<br>)+$/g, '').trim();
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Reiner Text (z. B. aus dem Import ohne HTML) → sicheres HTML mit Zeilenumbrüchen. */
export function plainTextToHtml(text: string): string {
  return escapeHtml(text.trim()).replace(/\r?\n/g, '<br>');
}

/** Editor-Text (Zeilenumbrüche + <b>/<i>-Tags) → bereinigtes HTML. */
export function editorTextToHtml(text: string): string {
  return sanitizeHtml(text.trim().replace(/\r?\n/g, '<br>'));
}

/** Gespeichertes HTML → Editor-Text (Zeilenumbrüche statt <br>, Blöcke als neue Zeilen). */
export function htmlToEditorText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li)>\s*/gi, '\n')
    .replace(/<(div|p|ul|ol|li)>/gi, '')
    .replace(/<\/(ul|ol)>/gi, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n+$/, '');
}
