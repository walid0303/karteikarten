import type { Card, Deck, Direction, FsrsState, ReviewLog } from '../types';
import { CardState, Rating } from '../types';
import { emptyFsrsState } from '../services/fsrs';

let seq = 0;
export function deck(partial: Partial<Deck> = {}): Deck {
  seq++;
  return {
    id: `deck${seq}`,
    name: `Deck ${seq}`,
    parentId: null,
    order: 0,
    enabled: true,
    cardMode: 'both',
    createdAt: 0,
    updatedAt: 0,
    ...partial,
  };
}

export function card(
  noteId: string,
  deckId: string,
  direction: Direction,
  pos: number,
  fsrs: Partial<FsrsState> = {},
): Card {
  return {
    id: `${noteId}-${direction}`,
    noteId,
    deckId,
    direction,
    newPosition: pos,
    suspended: false,
    fsrs: { ...emptyFsrsState(0), ...fsrs },
    createdAt: 0,
    updatedAt: 0,
  };
}

export function review(noteId: string, beforeState: CardState, dayKey: string): ReviewLog {
  const before = { ...emptyFsrsState(0), state: beforeState };
  return {
    id: `r-${noteId}-${Math.random()}`,
    cardId: `${noteId}-0`,
    noteId,
    deckId: 'x',
    rating: Rating.Good,
    reviewedAt: 0,
    dayKey,
    durationMs: 1000,
    before,
    after: before,
  };
}
