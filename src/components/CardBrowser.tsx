import { useMemo, useState } from 'react';
import type { Card, Deck, ID, Note } from '../types';
import { CardState } from '../types';
import { useDbQuery } from '../hooks/useDbQuery';
import { useSettings } from '../hooks/useSettings';
import { navigate } from '../hooks/useRoute';
import { deleteNotes, loadCollection, moveNotes, resetCards, setCardsSuspended } from '../db/repo';
import { normalizeForSearch, tagLabel } from '../lib/text';
import { studyDayEnd, DAY } from '../lib/time';
import { orderedDecks } from '../services/scheduler';
import { FieldPreview } from './FieldView';
import { Button, ConfirmSheet, EmptyState, ListGroup, Sheet } from './ui';
import { Icon } from './ui/Icon';
import { useToast } from './Toast';

const PAGE = 100;

interface Row {
  note: Note;
  cards: Card[];
  deck: Deck | undefined;
}

function statusOf(cards: Card[], now: number, dayEnd: number): { text: string; cls: string } {
  const active = cards.filter((c) => !c.suspended);
  if (active.length === 0) return { text: 'ausgesetzt', cls: 'text-muted' };
  if (active.every((c) => c.fsrs.state === CardState.New)) return { text: 'neu', cls: 'text-new' };
  const started = active.filter((c) => c.fsrs.state !== CardState.New);
  const due = Math.min(...started.map((c) => c.fsrs.due));
  if (due < dayEnd) return { text: 'fällig', cls: 'text-due' };
  const days = Math.round((due - now) / DAY);
  return { text: days <= 1 ? 'morgen' : `in ${days} T.`, cls: 'text-muted' };
}

export function CardBrowser({
  scopeDeckIds,
  initialQuery = '',
}: {
  scopeDeckIds?: ID[];
  initialQuery?: string;
}) {
  const { settings } = useSettings();
  const toast = useToast();
  const [query, setQuery] = useState(initialQuery);
  const [tag, setTag] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<ID>>(new Set());
  const [action, setAction] = useState<null | 'move' | 'reset' | 'delete'>(null);

  const { data } = useDbQuery(loadCollection, []);
  const scopeKey = scopeDeckIds?.join(',') ?? '';

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const scope = scopeKey ? new Set(scopeKey.split(',')) : null;
    const cardsByNote = new Map<ID, Card[]>();
    for (const c of data.cards)
      cardsByNote.set(c.noteId, [...(cardsByNote.get(c.noteId) ?? []), c]);
    const deckById = new Map(data.decks.map((d) => [d.id, d]));
    const rank = new Map(orderedDecks(data.decks).map((d, i) => [d.id, i]));
    return data.notes
      .filter((n) => !scope || scope.has(n.deckId))
      .map((note) => ({
        note,
        cards: cardsByNote.get(note.id) ?? [],
        deck: deckById.get(note.deckId),
      }))
      .sort(
        (a, b) =>
          (rank.get(a.note.deckId) ?? 0) - (rank.get(b.note.deckId) ?? 0) ||
          Math.min(...a.cards.map((c) => c.newPosition)) -
            Math.min(...b.cards.map((c) => c.newPosition)),
      );
  }, [data, scopeKey]);

  const tags = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of rows) for (const t of r.note.tags) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = normalizeForSearch(query);
    return rows.filter(
      (r) => (!q || r.note.searchText.includes(q)) && (!tag || r.note.tags.includes(tag)),
    );
  }, [rows, query, tag]);

  const now = Date.now();
  const dayEnd = studyDayEnd(now, settings.dayStartHour);
  const selectedRows = filtered.filter((r) => selected.has(r.note.id));
  const selectedCardIds = selectedRows.flatMap((r) => r.cards.map((c) => c.id));
  const allSuspended =
    selectedRows.length > 0 && selectedRows.every((r) => r.cards.every((c) => c.suspended));

  const toggle = (id: ID) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const done = (msg: string) => {
    toast(msg);
    setSelected(new Set());
    setSelecting(false);
    setAction(null);
  };

  const run = async (fn: () => Promise<void>, msg: string) => {
    try {
      await fn();
      done(msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <div>
      <div className="relative">
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          dir="auto"
          placeholder="Suchen (Deutsch oder Arabisch)"
          aria-label="Karten durchsuchen"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          className="min-h-12 w-full rounded-2xl bg-surface-2 pl-10 pr-4 text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
        />
      </div>

      {tags.length > 0 && (
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTag((x) => (x === t ? null : t))}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                tag === t ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'
              }`}
            >
              {tagLabel(t)}
            </button>
          ))}
        </div>
      )}

      <div className="mb-2 mt-3 flex min-h-11 items-center justify-between px-1">
        <span className="text-[13px] text-muted">
          {filtered.length} {filtered.length === 1 ? 'Notiz' : 'Notizen'}
          {selecting && ` · ${selectedRows.length} ausgewählt`}
        </span>
        <div className="flex gap-1">
          {selecting && (
            <button
              type="button"
              className="min-h-11 px-2 text-[15px] font-semibold text-accent"
              onClick={() =>
                setSelected(
                  new Set(
                    selectedRows.length === filtered.length ? [] : filtered.map((r) => r.note.id),
                  ),
                )
              }
            >
              {selectedRows.length === filtered.length ? 'Keine' : 'Alle'}
            </button>
          )}
          {filtered.length > 0 && (
            <button
              type="button"
              className="min-h-11 px-2 text-[15px] font-semibold text-accent"
              onClick={() => {
                setSelecting((s) => !s);
                setSelected(new Set());
              }}
            >
              {selecting ? 'Abbrechen' : 'Auswählen'}
            </button>
          )}
        </div>
      </div>

      {data && filtered.length === 0 ? (
        <EmptyState icon="search" title={rows.length ? 'Keine Treffer' : 'Keine Karten'}>
          {rows.length
            ? 'Versuche einen anderen Suchbegriff.'
            : 'Füge Karten hinzu oder importiere eine Datei.'}
        </EmptyState>
      ) : (
        <ListGroup>
          {filtered.slice(0, limit).map((r) => {
            const st = statusOf(r.cards, now, dayEnd);
            const isSel = selected.has(r.note.id);
            return (
              <button
                key={r.note.id}
                type="button"
                onClick={() => (selecting ? toggle(r.note.id) : navigate(`/notiz/${r.note.id}`))}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2"
              >
                {selecting && (
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${isSel ? 'border-accent bg-accent text-on-accent' : 'border-line'}`}
                  >
                    {isSel && <Icon name="check" size={14} strokeWidth={3} />}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <FieldPreview html={r.note.front} className="text-[15.5px] font-medium" />
                  <FieldPreview html={r.note.back} className="text-[15px] text-muted" />
                </div>
                <span className={`shrink-0 text-[12px] font-semibold ${st.cls}`}>{st.text}</span>
              </button>
            );
          })}
        </ListGroup>
      )}
      {filtered.length > limit && (
        <Button variant="ghost" block className="mt-2" onClick={() => setLimit((l) => l + PAGE)}>
          Weitere {Math.min(PAGE, filtered.length - limit)} anzeigen
        </Button>
      )}

      {selecting && selectedRows.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 px-4">
          <div className="anim-fade-up mx-auto grid max-w-lg grid-cols-4 gap-1 rounded-3xl bg-surface p-2 shadow-lg ring-1 ring-line">
            <BulkButton icon="move" label="Verschieben" onClick={() => setAction('move')} />
            <BulkButton icon="refresh" label="Zurücksetzen" onClick={() => setAction('reset')} />
            <BulkButton
              icon="pauseCircle"
              label={allSuspended ? 'Fortsetzen' : 'Aussetzen'}
              onClick={() =>
                void run(
                  () => setCardsSuspended(selectedCardIds, !allSuspended),
                  allSuspended ? 'Karten werden wieder gelernt' : 'Karten ausgesetzt',
                )
              }
            />
            <BulkButton icon="trash" label="Löschen" danger onClick={() => setAction('delete')} />
          </div>
        </div>
      )}

      <MoveSheet
        open={action === 'move'}
        decks={data?.decks ?? []}
        onClose={() => setAction(null)}
        onMove={(deckId) =>
          void run(
            () =>
              moveNotes(
                selectedRows.map((r) => r.note.id),
                deckId,
              ),
            `${selectedRows.length} Notizen verschoben`,
          )
        }
      />
      <ConfirmSheet
        open={action === 'reset'}
        title="Karten zurücksetzen?"
        message={`Die ${selectedCardIds.length} Karten der ausgewählten Notizen werden wieder als „neu“ behandelt. Der bisherige Lernfortschritt dieser Karten geht verloren.`}
        confirmLabel="Zurücksetzen"
        danger
        onClose={() => setAction(null)}
        onConfirm={() => void run(() => resetCards(selectedCardIds), 'Karten zurückgesetzt')}
      />
      <ConfirmSheet
        open={action === 'delete'}
        title="Notizen löschen?"
        message={`${selectedRows.length} Notizen mit ${selectedCardIds.length} Karten und ihrer Lernhistorie werden endgültig gelöscht.`}
        confirmLabel="Endgültig löschen"
        danger
        onClose={() => setAction(null)}
        onConfirm={() =>
          void run(() => deleteNotes(selectedRows.map((r) => r.note.id)), 'Notizen gelöscht')
        }
      />
    </div>
  );
}

function BulkButton({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: Parameters<typeof Icon>[0]['name'];
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11.5px] font-medium active:bg-surface-2 ${danger ? 'text-again' : 'text-fg'}`}
    >
      <Icon name={icon} size={20} />
      {label}
    </button>
  );
}

export function MoveSheet({
  open,
  decks,
  onClose,
  onMove,
}: {
  open: boolean;
  decks: Deck[];
  onClose: () => void;
  onMove: (deckId: ID) => void;
}) {
  const byId = new Map(decks.map((d) => [d.id, d]));
  return (
    <Sheet open={open} onClose={onClose} title="In Deck verschieben">
      <ListGroup>
        {orderedDecks(decks).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onMove(d.id)}
            className={`flex min-h-12 w-full items-center px-4 text-left text-[16px] active:bg-surface-2 ${d.parentId ? 'pl-8' : 'font-semibold'}`}
          >
            {d.parentId ? `${byId.get(d.parentId)?.name ?? ''} › ${d.name}` : d.name}
          </button>
        ))}
      </ListGroup>
    </Sheet>
  );
}
