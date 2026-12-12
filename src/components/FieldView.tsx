import { useMemo } from 'react';
import { sanitizeHtml } from '../lib/sanitize';
import { containsArabic, htmlToText, isMostlyArabic } from '../lib/text';

const AR_RUN =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u060C\u061B\u061F.,!?/()-]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;

/** Umschließt arabische Wortfolgen in überwiegend lateinischem Text mit <bdi lang="ar">. */
export function isolateArabicRuns(html: string): string {
  return html
    .split(/(<[^>]+>)/)
    .map((part) =>
      part.startsWith('<')
        ? part
        : part.replace(AR_RUN, (m) => `<bdi lang="ar" class="ar-inline">${m}</bdi>`),
    )
    .join('');
}

/**
 * Zeigt den Inhalt eines Kartenfelds an.
 * - Überwiegend arabisch: dir="rtl", lang="ar", arabische Schrift, 1,4-fache Größe.
 * - Sonst dir="auto", arabische Einschübe isoliert (korrekte Bidi-Darstellung).
 * Das HTML wird vor der Anzeige erneut bereinigt (doppelte Absicherung).
 */
export function FieldView({ html, className = '' }: { html: string; className?: string }) {
  const { content, arabic } = useMemo(() => {
    const clean = sanitizeHtml(html);
    const text = htmlToText(clean);
    const ar = isMostlyArabic(text);
    return { arabic: ar, content: !ar && containsArabic(text) ? isolateArabicRuns(clean) : clean };
  }, [html]);
  // Äußeres Element trägt die Grundgröße, das innere skaliert arabischen Text relativ dazu (1,4em).
  return (
    <div className={className}>
      <div
        dir={arabic ? 'rtl' : 'auto'}
        lang={arabic ? 'ar' : 'de'}
        className={`field ${arabic ? 'ar ar-field' : ''}`}
        dangerouslySetInnerHTML={{ __html: content }}
      />
    </div>
  );
}

/** Einzeilige Vorschau (z. B. in Listen). */
export function FieldPreview({ html, className = '' }: { html: string; className?: string }) {
  const text = useMemo(() => htmlToText(html).replace(/\n/g, ' · '), [html]);
  const arabic = isMostlyArabic(text);
  return (
    <div
      dir={arabic ? 'rtl' : 'auto'}
      lang={arabic ? 'ar' : 'de'}
      className={`truncate ${arabic ? 'ar text-[1.25em] leading-[1.7]' : ''} ${className}`}
    >
      {text}
    </div>
  );
}
