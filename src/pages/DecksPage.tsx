import { useState } from 'react';
import type { CardMode, Deck, ID } from '../types';
import { useDbQuery } from '../hooks/useDbQuery';
import { navigate, useRoute } from '../hooks/useRoute';
import { useSettings } from '../hooks/useSettings';
import { createDeck, loadCollection, moveDeck, updateDeck } from '../db/repo';
import { aggregateCounts, countsByDeck, orderedDecks } from '../services/scheduler';
import {
  Button,
  CountPill,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  PageHeader,
  Panel,
  Segmented,
  Sheet,
  TextField,
  Toggle,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/Toast';

export function DecksPage() {
  const route = useRoute();
  const { settings } = useSettings();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(route.query.get('neu') === '1');
  const [search, setSearch] = useState('');
  const { data } = useDbQuery(async () => {
    const col = await loadCollection();
    return { ...col, counts: countsByDeck(col.cards, Date.now(), settings.dayStartHour) };
  }, [settings.dayStartHour]);

  const decks = data?.decks ?? [];
  const roots = orderedDecks(decks).filter((d) => d.parentId === null);
  const childrenOf = (id: ID) => orderedDecks(decks).filter((d) => d.parentId === id);

  const run = (p: Promise<unknown>) =>
    p.catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'));

  return (
    <div className="anim-fade-up">
      <PageHeader
        title="Decks"
        actions={
          <>
            {decks.length > 0 && (
              <button
                type="button"
                className="min-h-11 px-2 text-[16px] font-semibold text-accent"
                onClick={() => setEditing((e) => !e)}
              >
                {editing ? 'Fertig' : 'Bearbeiten'}
              </button>
            )}
            <IconButton
              icon="plus"
              label="Neues Deck"
              className="text-accent"
              onClick={() => setCreating(true)}
            />
          </>
        }
      />

      <form
        className="relative mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/karten?q=${encodeURIComponent(search)}`);
        }}
      >
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          dir="auto"
          enterKeyHint="search"
          placeholder="Karten durchsuchen"
          aria-label="Alle Karten durchsuchen"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-12 w-full rounded-2xl bg-surface-2 pl-10 pr-4 text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
        />
      </form>

      {data && decks.length === 0 && (
        <Panel>
          <EmptyState icon="layers" title="Noch keine Decks">
            Erstelle ein Deck oder importiere eine Vokabeldatei.
          </EmptyState>
        </Panel>
      )}

      <div className="flex flex-col gap-3">
        {roots.map((root, i) => {
          const children = childrenOf(root.id);
          return (
            <ListGroup key={root.id}>
              <DeckRow
                deck={root}
                counts={data ? aggregateCounts(root, decks, data.counts) : undefined}
                editing={editing}
                canUp={i > 0}
                canDown={i < roots.length - 1}
                onMove={(d) => void run(moveDeck(root.id, d))}
                onToggle={(v) => void run(updateDeck(root.id, { enabled: v }))}
              />
              {children.map((c, j) => (
                <DeckRow
                  key={c.id}
                  deck={c}
                  child
                  parentEnabled={root.enabled}
                  counts={data ? aggregateCounts(c, decks, data.counts) : undefined}
                  editing={editing}
                  canUp={j > 0}
                  canDown={j < children.length - 1}
                  onMove={(d) => void run(moveDeck(c.id, d))}
                  onToggle={(v) => void run(updateDeck(c.id, { enabled: v }))}
                />
              ))}
            </ListGroup>
          );
        })}
      </div>

      {editing && decks.length > 0 && (
        <p className="mt-3 px-2 text-[13px] leading-relaxed text-muted">
          Die Reihenfolge bestimmt, in welcher Reihenfolge neue Karten eingeführt werden.
          Deaktivierte Decks werden beim Lernen übersprungen.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-2">
        <Button variant="secondary" block icon="upload" onClick={() => navigate('/import')}>
          Vokabeln importieren
        </Button>
        <Button variant="secondary" block icon="cards" onClick={() => navigate('/karten')}>
          Alle Karten anzeigen
        </Button>
      </div>

      <NewDeckSheet
        open={creating}
        decks={decks}
        onClose={() => setCreating(false)}
        onCreate={async (name, parentId, mode) => {
          const deck = await createDeck(name, parentId, mode);
          setCreating(false);
          toast(`Deck „${deck.name}“ erstellt`);
        }}
      />
    </div>
  );
}

function DeckRow({
  deck,
  child = false,
  parentEnabled = true,
  counts,
  editing,
  canUp,
  canDown,
  onMove,
  onToggle,
}: {
  deck: Deck;
  child?: boolean;
  parentEnabled?: boolean;
  counts?: { total: number; newCount: number; dueCount: number };
  editing: boolean;
  canUp: boolean;
  canDown: boolean;
  onMove: (d: -1 | 1) => void;
  onToggle: (v: boolean) => void;
}) {
  const active = deck.enabled && parentEnabled;
  return (
    <ListRow
      onClick={editing ? undefined : () => navigate(`/decks/${deck.id}`)}
      className={child ? 'pl-8' : ''}
      right={
        editing ? (
          <div className="flex items-center">
            <IconButton icon="up" label="Nach oben" disabled={!canUp} onClick={() => onMove(-1)} />
            <IconButton
              icon="down"
              label="Nach unten"
              disabled={!canDown}
              onClick={() => onMove(1)}
            />
            <Toggle
              checked={deck.enabled}
              onChange={onToggle}
              label={`${deck.name} zum Lernen aktivieren`}
            />
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-[15px]">
            <CountPill value={counts?.newCount ?? 0} tone="new" label="neu" />
            <CountPill value={counts?.dueCount ?? 0} tone="due" label="fällig" />
            <Icon name="chevron" size={18} className="text-muted/60" />
          </div>
        )
      }
    >
      <div
        className={`truncate ${child ? 'text-[15px]' : 'text-[16px] font-semibold'} ${active ? '' : 'text-muted line-through decoration-1'}`}
      >
        {deck.name}
      </div>
      {!editing && <div className="text-[12.5px] text-muted">{counts?.total ?? 0} Karten</div>}
    </ListRow>
  );
}

export function NewDeckSheet({
  open,
  decks,
  onClose,
  onCreate,
  fixedParentId,
}: {
  open: boolean;
  decks: Deck[];
  onClose: () => void;
  onCreate: (name: string, parentId: ID | null, mode: CardMode) => Promise<void>;
  fixedParentId?: ID;
}) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<ID | ''>(fixedParentId ?? '');
  const [mode, setMode] = useState<CardMode>('both');
  const [error, setError] = useState('');
  const roots = orderedDecks(decks).filter((d) => d.parentId === null);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('Bitte einen Namen eingeben.');
    const pid = parentId || null;
    if (decks.some((d) => d.parentId === pid && d.name === trimmed))
      return setError('Ein Deck mit diesem Namen gibt es hier schon.');
    await onCreate(trimmed, pid, mode);
    setName('');
    setError('');
  };

  return (
    <Sheet open={open} onClose={onClose} title={fixedParentId ? 'Neues Unterdeck' : 'Neues Deck'}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Name"
          value={name}
          onChange={setName}
          placeholder="z. B. Lektion 7"
          autoFocus
        />
        {!fixedParentId && roots.length > 0 && (
          <label className="block">
            <span className="mb-1.5 block px-1 text-sm font-medium text-muted">
              Übergeordnetes Deck
            </span>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-fg"
            >
              <option value="">– keins (Hauptdeck) –</option>
              {roots.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div>
          <span className="mb-1.5 block px-1 text-sm font-medium text-muted">Kartentyp</span>
          <Segmented
            label="Kartentyp"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'both', label: 'Beide Richtungen' },
              { value: 'forward', label: 'Nur vorwärts' },
            ]}
          />
        </div>
        {error && <p className="px-1 text-[14px] text-again">{error}</p>}
        <Button type="submit" size="lg" block>
          Erstellen
        </Button>
      </form>
    </Sheet>
  );
}
