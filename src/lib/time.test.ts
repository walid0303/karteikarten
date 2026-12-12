import { describe, expect, it } from 'vitest';
import { shiftDayKey, studyDayEnd, studyDayKey, studyDayStart } from './time';

describe('Lerntag mit Tageswechsel um 4 Uhr', () => {
  it('nach Mitternacht, vor 4 Uhr → gehört zum Vortag', () => {
    expect(studyDayKey(new Date(2026, 2, 10, 2, 30).getTime(), 4)).toBe('2026-03-09');
  });
  it('ab 4 Uhr → neuer Tag', () => {
    expect(studyDayKey(new Date(2026, 2, 10, 4, 0).getTime(), 4)).toBe('2026-03-10');
    expect(studyDayKey(new Date(2026, 2, 10, 23, 59).getTime(), 4)).toBe('2026-03-10');
  });
  it('Start und Ende des Lerntags', () => {
    const now = new Date(2026, 2, 10, 15, 0).getTime();
    expect(studyDayStart(now, 4)).toBe(new Date(2026, 2, 10, 4).getTime());
    expect(studyDayEnd(now, 4)).toBe(new Date(2026, 2, 11, 4).getTime());
  });
  it('Monats- und Jahreswechsel', () => {
    expect(shiftDayKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDayKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});
