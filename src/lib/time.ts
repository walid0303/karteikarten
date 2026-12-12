/** Hilfsfunktionen für Lerntage mit verschobenem Tageswechsel (Standard 4 Uhr). */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Lokales Kalenderdatum als YYYY-MM-DD. */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Beginn des Lerntags, zu dem `now` gehört (lokale Zeit).
 * Vor `dayStartHour` gehört ein Zeitpunkt noch zum Vortag.
 */
export function studyDayStart(now: number, dayStartHour: number): number {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), dayStartHour, 0, 0, 0);
  if (d.getTime() < start.getTime()) start.setDate(start.getDate() - 1);
  return start.getTime();
}

/** Ende des aktuellen Lerntags = Beginn des nächsten (berücksichtigt Sommerzeit). */
export function studyDayEnd(now: number, dayStartHour: number): number {
  const start = new Date(studyDayStart(now, dayStartHour));
  start.setDate(start.getDate() + 1);
  return start.getTime();
}

/** Schlüssel (YYYY-MM-DD) des Lerntags. */
export function studyDayKey(now: number, dayStartHour: number): string {
  return localDateKey(new Date(studyDayStart(now, dayStartHour)));
}

/** Schlüssel des Lerntags `offset` Tage vor/nach dem Lerntag von `now`. */
export function shiftDayKey(key: string, offset: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return localDateKey(new Date(y, m - 1, d + offset));
}
