/** Zentrale Typdefinitionen des Datenmodells. Alle Zeitpunkte sind Unix-Millisekunden. */

export type ID = string;

/** Kartentyp eines Decks: nur Vorderseite→Rückseite oder zusätzlich umgekehrt. */
export type CardMode = 'forward' | 'both';

export interface Deck {
  id: ID;
  name: string;
  /** Übergeordnetes Deck (eine Ebene), sonst null. */
  parentId: ID | null;
  /** Sortierung unter Geschwister-Decks; bestimmt die Reihenfolge neuer Karten. */
  order: number;
  /** Deaktivierte Decks werden beim Lernen ignoriert. */
  enabled: boolean;
  cardMode: CardMode;
  createdAt: number;
  updatedAt: number;
}

export interface Note {
  id: ID;
  deckId: ID;
  /** Bereinigtes HTML (nur erlaubte Formatierung). */
  front: string;
  back: string;
  tags: string[];
  /** Kleinbuchstaben, ohne HTML und ohne arabische Vokalzeichen – für die Suche. */
  searchText: string;
  /** Schlüssel zur Duplikat-Erkennung (Vorder- + Rückseite als bereinigter Text). */
  dupKey: string;
  createdAt: number;
  updatedAt: number;
}

/** FSRS-Zustände (identisch zu ts-fsrs `State`). */
export const CardState = {
  New: 0,
  Learning: 1,
  Review: 2,
  Relearning: 3,
} as const;
export type CardState = (typeof CardState)[keyof typeof CardState];

/** Bewertungen (identisch zu ts-fsrs `Rating`, ohne „Manual“). */
export const Rating = {
  Again: 1,
  Hard: 2,
  Good: 3,
  Easy: 4,
} as const;
export type Rating = (typeof Rating)[keyof typeof Rating];
export const RATINGS: Rating[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

/** Vollständiger, serialisierbarer FSRS-Zustand einer Karte. */
export interface FsrsState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: CardState;
  lastReview: number | null;
}

/** 0 = Vorderseite → Rückseite, 1 = Rückseite → Vorderseite. */
export type Direction = 0 | 1;

export interface Card {
  id: ID;
  noteId: ID;
  /** Kopie des Decks der Notiz (für schnelle Abfragen). */
  deckId: ID;
  direction: Direction;
  /** Reihenfolge, in der neue Karten eingeführt werden (Dateireihenfolge beim Import). */
  newPosition: number;
  suspended: boolean;
  fsrs: FsrsState;
  createdAt: number;
  updatedAt: number;
}

export interface ReviewLog {
  id: ID;
  cardId: ID;
  noteId: ID;
  deckId: ID;
  rating: Rating;
  reviewedAt: number;
  /** Lerntag (YYYY-MM-DD) unter Berücksichtigung des Tageswechsels. */
  dayKey: string;
  durationMs: number;
  before: FsrsState;
  after: FsrsState;
}

export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeSetting;
  /** Neue Notizen pro Tag (beide Richtungen einer Notiz zählen zusammen als eine). */
  newPerDay: number;
  maxReviewsPerDay: number;
  desiredRetention: number;
  /** Maximales Intervall in Tagen. */
  maximumInterval: number;
  enableFuzz: boolean;
  /** Stunde (0–23), zu der ein neuer Lerntag beginnt. */
  dayStartHour: number;
  lastBackupAt: number | null;
  backupReminderDismissedAt: number | null;
  installHintDismissed: boolean;
  updatedAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  newPerDay: 15,
  maxReviewsPerDay: 200,
  desiredRetention: 0.9,
  maximumInterval: 36500,
  enableFuzz: true,
  dayStartHour: 4,
  lastBackupAt: null,
  backupReminderDismissedAt: null,
  installHintDismissed: false,
  updatedAt: 0,
};
