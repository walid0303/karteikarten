import { useState } from 'react';
import type { ID } from '../types';
import { useDbQuery } from '../hooks/useDbQuery';
import { navigate } from '../hooks/useRoute';
import { useSettings } from '../hooks/useSettings';
import { createDeck, deleteDeck, loadCollection, setDeckCardMode, updateDeck } from '../db/repo';
import { aggregateCounts, countsByDeck, orderedDecks } from '../services/scheduler';
import { CardBrowser } from '../components/CardBrowser';
import { NewDeckSheet } from './DecksPage';
import {
  Button,
  ConfirmSheet,
  CountPill,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  PageHeader,
  Panel,
  SectionTitle,
  Segmented,
  Sheet,
  TextField,
  Toggle,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/Toast';

export function DeckDetailPage({ deckId }: { deckId: ID }) {
  const { settings } = useSettings();
  const toast = useToast();
  const [sheet, setSheet] = useState<null | 'rename' | 'delete' | 'subdeck'>(null);
  const [newName, setNewName] = useState('');
  const { data, loading } = useDbQuery(async () => {
    const col = await loadCollection();
    return { ...col, counts: countsByDeck(col.cards, Date.now(), settings.dayStartHour) };
  }, [settings.dayStartHour]);

  const deck = data?.decks.find((d) => d.id === deckId);
  if (!loading && !deck) {
    return (
      <>
        <PageHeader title="Deck" back="/decks" />
        <EmptyState icon="layers" title="Deck nicht gefunden" />
      </>
    );
  }
  if (!data || !deck) return <PageHeader title="" back="/decks" />;

  const parent = deck.parentId ? data.decks.find((d) => d.id === deck.parentId) : undefined;
  const children = orderedDecks(data.decks).filter((d) => d.parentId === deck.id);
  const counts = aggregateCounts(deck, data.decks, data.counts);
  const scope = [deck.id, ...children.map((c) => c.id)];
  const noteCount = data.notes.filter((n) => scope.includes(n.deckId)).length;

  const run = async (p: Promise<unknown>, msg?: string) => {
    try {
      await p;
      if (msg) toast(msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <div className="anim-fade-up">
      <PageHeader
        title={deck.name}
        subtitle={parent ? parent.name : undefined}
        back={parent ? `/decks/${parent.id}` : '/decks'}
        actions={
          <IconButton
            icon="plus"
            label="Neue Karte"
            className="text-accent"
            onClick={() => navigate(`/notiz/neu?deck=${deck.id}`)}
          />
        }
      />

      <Panel>
        <div className="grid grid-cols-4 gap-1 text-center">
          <Mini label="Karten" value={counts.total} />
          <Mini label="Neu" value={counts.newCount} cls="text-new" />
          <Mini label="Fällig" value={counts.dueCount} cls="text-due" />
          <Mini label="Ausgesetzt" value={counts.suspended} />
        </div>
        <Button
          size="lg"
          block
          icon="play"
          className="mt-4"
          disabled={!deck.enabled || (parent && !parent.enabled)}
          onClick={() => navigate(`/lernen?deck=${deck.id}`)}
        >
          Dieses Deck lernen
        </Button>
      </Panel>

      {children.length > 0 && (
        <>
          <SectionTitle>Unterdecks</SectionTitle>
          <ListGroup>
            {children.map((c) => {
              const cc = aggregateCounts(c, data.decks, data.counts);
              return (
                <ListRow
                  key={c.id}
                  onClick={() => navigate(`/decks/${c.id}`)}
                  right={
                    <span className="flex items-center gap-2.5 text-[15px]">
                      <CountPill value={cc.newCount} tone="new" label="neu" />
                      <CountPill value={cc.dueCount} tone="due" label="fällig" />
                      <Icon name="chevron" size={18} className="text-muted/60" />
                    </span>
                  }
                >
                  <div
                    className={`truncate text-[16px] font-medium ${c.enabled ? '' : 'text-muted line-through'}`}
                  >
                    {c.name}
                  </div>
                  <div className="text-[12.5px] text-muted">{cc.total} Karten</div>
                </ListRow>
              );
            })}
          </ListGroup>
        </>
      )}

      <SectionTitle>Einstellungen</SectionTitle>
      <ListGroup>
        <ListRow
          right={
            <Toggle
              checked={deck.enabled}
              label="Zum Lernen aktiv"
              onChange={(v) => void run(updateDeck(deck.id, { enabled: v }))}
            />
          }
        >
          <div className="text-[16px]">Zum Lernen aktiv</div>
          {parent && !parent.enabled && (
            <div className="text-[12.5px] text-muted">Hauptdeck ist deaktiviert</div>
          )}
        </ListRow>
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Kartentyp</div>
          <Segmented
            label="Kartentyp"
            value={deck.cardMode}
            onChange={(m) =>
              void run(
                setDeckCardMode(deck.id, m),
                m === 'both' ? 'Umgekehrte Karten aktiviert' : 'Umgekehrte Karten ausgesetzt',
              )
            }
            options={[
              { value: 'both', label: 'Beide Richtungen' },
              { value: 'forward', label: 'Nur vorwärts' },
            ]}
          />
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            „Beide Richtungen“ erzeugt zu jeder Notiz zusätzlich die umgekehrte Karte (z. B.
            Arabisch → Deutsch).
          </p>
        </div>
        <ListRow
          onClick={() => {
            setNewName(deck.name);
            setSheet('rename');
          }}
          right={<Icon name="edit" size={18} className="text-muted" />}
        >
          <div className="text-[16px]">Umbenennen</div>
        </ListRow>
        {!parent && (
          <ListRow
            onClick={() => setSheet('subdeck')}
            right={<Icon name="plus" size={18} className="text-muted" />}
          >
            <div className="text-[16px]">Unterdeck anlegen</div>
          </ListRow>
        )}
        <ListRow
          onClick={() => setSheet('delete')}
          right={<Icon name="trash" size={18} className="text-again" />}
        >
          <div className="text-[16px] text-again">Deck löschen</div>
        </ListRow>
      </ListGroup>

      <SectionTitle>Karten</SectionTitle>
      <CardBrowser scopeDeckIds={scope} />

      <Sheet open={sheet === 'rename'} onClose={() => setSheet(null)} title="Deck umbenennen">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            void run(updateDeck(deck.id, { name: newName.trim() }), 'Umbenannt').then(() =>
              setSheet(null),
            );
          }}
        >
          <TextField label="Name" value={newName} onChange={setNewName} autoFocus />
          <Button type="submit" size="lg" block>
            Speichern
          </Button>
        </form>
      </Sheet>
      <NewDeckSheet
        open={sheet === 'subdeck'}
        decks={data.decks}
        fixedParentId={deck.id}
        onClose={() => setSheet(null)}
        onCreate={async (name, pid, mode) => {
          await createDeck(name, pid, mode);
          setSheet(null);
          toast(`Unterdeck „${name}“ erstellt`);
        }}
      />
      <ConfirmSheet
        open={sheet === 'delete'}
        title={`„${deck.name}“ löschen?`}
        message={
          <>
            Das Deck{children.length > 0 && ` mit ${children.length} Unterdecks`} und{' '}
            <b>{noteCount} Notizen</b> samt Lernfortschritt werden endgültig gelöscht. Dies kann
            nicht rückgängig gemacht werden.
          </>
        }
        confirmLabel="Endgültig löschen"
        danger
        onClose={() => setSheet(null)}
        onConfirm={() => {
          setSheet(null);
          void run(deleteDeck(deck.id), 'Deck gelöscht').then(() =>
            navigate(parent ? `/decks/${parent.id}` : '/decks', { replace: true }),
          );
        }}
      />
    </div>
  );
}

function Mini({ label, value, cls = '' }: { label: string; value: number; cls?: string }) {
  return (
    <div>
      <div className={`text-2xl font-bold tabular-nums ${value ? cls : 'text-muted/60'}`}>
        {value}
      </div>
      <div className="text-[12px] text-muted">{label}</div>
    </div>
  );
}
