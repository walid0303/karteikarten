import { useEffect, useRef, useState } from 'react';
import type { Card, ID } from '../types';
import { CardState } from '../types';
import { useDbQuery } from '../hooks/useDbQuery';
import { goBack, navigate } from '../hooks/useRoute';
import { useSettings } from '../hooks/useSettings';
import {
  createNote,
  deleteNotes,
  getCardsOfNote,
  getNote,
  loadDecks,
  resetCards,
  setCardsSuspended,
  updateNote,
} from '../db/repo';
import { editorTextToHtml, htmlToEditorText } from '../lib/sanitize';
import { htmlToText } from '../lib/text';
import { orderedDecks } from '../services/scheduler';
import { fsrsFromSettings } from '../services/study';
import { FieldView } from '../components/FieldView';
import {
  Button,
  ConfirmSheet,
  IconButton,
  ListGroup,
  PageHeader,
  Panel,
  SectionTitle,
  TextField,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/Toast';

const STATE_LABEL: Record<number, string> = {
  [CardState.New]: 'Neu',
  [CardState.Learning]: 'Lernen',
  [CardState.Review]: 'Wiederholung',
  [CardState.Relearning]: 'Neu lernen',
};
const dateFmt = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function NoteEditorPage({ noteId, deckId }: { noteId: ID | null; deckId: ID | null }) {
  const toast = useToast();
  const { settings } = useSettings();
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [tags, setTags] = useState('');
  const [targetDeck, setTargetDeck] = useState<ID>(deckId ?? '');
  const [loaded, setLoaded] = useState(noteId === null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [createdAt, setCreatedAt] = useState<number | null>(null);

  const { data: decks } = useDbQuery(loadDecks, []);
  const { data: cards } = useDbQuery(
    () => (noteId ? getCardsOfNote(noteId) : Promise.resolve([] as Card[])),
    [noteId],
  );

  useEffect(() => {
    if (!noteId) return;
    void getNote(noteId).then((n) => {
      if (!n) return;
      setFront(htmlToEditorText(n.front));
      setBack(htmlToEditorText(n.back));
      setTags(n.tags.join(' '));
      setTargetDeck(n.deckId);
      setCreatedAt(n.createdAt);
      setLoaded(true);
    });
  }, [noteId]);

  // Standarddeck für neue Notizen: zuerst verfügbares Deck
  useEffect(() => {
    if (!targetDeck && decks && decks.length) setTargetDeck(orderedDecks(decks)[0]!.id);
  }, [decks, targetDeck]);

  const frontHtml = editorTextToHtml(front);
  const backHtml = editorTextToHtml(back);
  const valid = htmlToText(frontHtml) !== '' && htmlToText(backHtml) !== '' && targetDeck !== '';

  const save = async (andNew: boolean) => {
    if (!valid) return;
    const input = {
      deckId: targetDeck,
      front: frontHtml,
      back: backHtml,
      tags: tags.split(/\s+/).filter(Boolean),
    };
    try {
      if (noteId) {
        await updateNote(noteId, input);
        toast('Gespeichert');
        goBack('/decks');
      } else {
        await createNote(input);
        toast('Karte hinzugefügt');
        if (andNew) {
          setFront('');
          setBack('');
        } else goBack('/decks');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  if (decks && decks.length === 0) {
    return (
      <div className="pt-safe">
        <PageHeader title="Neue Karte" back="/decks" />
        <Panel>
          <p className="mb-4 text-[15px] text-muted">Lege zuerst ein Deck an.</p>
          <Button block onClick={() => navigate('/decks?neu=1', { replace: true })}>
            Deck erstellen
          </Button>
        </Panel>
      </div>
    );
  }

  const byId = new Map((decks ?? []).map((d) => [d.id, d]));
  const fsrs = fsrsFromSettings(settings);

  return (
    <div className="anim-fade-up pb-safe">
      <PageHeader
        title={noteId ? 'Karte bearbeiten' : 'Neue Karte'}
        back="/decks"
        actions={
          noteId ? (
            <IconButton
              icon="trash"
              label="Notiz löschen"
              className="text-again"
              onClick={() => setConfirmDelete(true)}
            />
          ) : undefined
        }
      />
      {loaded && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <label className="block">
            <span className="mb-1.5 block px-1 text-sm font-medium text-muted">Deck</span>
            <select
              value={targetDeck}
              onChange={(e) => setTargetDeck(e.target.value)}
              className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-fg"
            >
              {orderedDecks(decks ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.parentId ? `${byId.get(d.parentId)?.name ?? ''} › ${d.name}` : d.name}
                </option>
              ))}
            </select>
          </label>
          <FormatField
            label="Vorderseite"
            value={front}
            onChange={setFront}
            placeholder="z. B. Kollege"
            autoFocus={!noteId}
          />
          <FormatField
            label="Rückseite"
            value={back}
            onChange={setBack}
            placeholder="z. B. زَمِيل ج زُمَلَاء"
          />
          <TextField
            label="Tags (durch Leerzeichen getrennt)"
            value={tags}
            onChange={setTags}
            placeholder="z. B. Lektion7 Familie"
          />

          {(htmlToText(frontHtml) || htmlToText(backHtml)) && (
            <Panel>
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                Vorschau
              </div>
              <div className="flex flex-col gap-3 text-center">
                <FieldView html={frontHtml} className="text-[22px]" />
                <div className="mx-auto h-px w-1/2 bg-line" />
                <FieldView html={backHtml} className="text-[22px]" />
              </div>
            </Panel>
          )}

          <div className="flex flex-col gap-2">
            <Button type="submit" size="lg" block disabled={!valid}>
              Speichern
            </Button>
            {!noteId && (
              <Button
                variant="secondary"
                size="lg"
                block
                disabled={!valid}
                onClick={() => void save(true)}
              >
                Speichern & nächste Karte
              </Button>
            )}
          </div>
        </form>
      )}

      {noteId && cards && cards.length > 0 && (
        <>
          <SectionTitle>Lernstatus</SectionTitle>
          <ListGroup>
            {[...cards]
              .sort((a, b) => a.direction - b.direction)
              .map((c) => (
                <div key={c.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[15px] font-semibold">
                      {c.direction === 0 ? 'Vorderseite → Rückseite' : 'Rückseite → Vorderseite'}
                    </div>
                    <span
                      className={`text-[13px] font-semibold ${c.suspended ? 'text-muted' : 'text-accent'}`}
                    >
                      {c.suspended ? 'Ausgesetzt' : STATE_LABEL[c.fsrs.state]}
                    </span>
                  </div>
                  {c.fsrs.state !== CardState.New && (
                    <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px] text-muted">
                      <dt>Fällig</dt>
                      <dd className="text-right tabular-nums text-fg">
                        {dateFmt.format(c.fsrs.due)}
                      </dd>
                      <dt>Stabilität</dt>
                      <dd className="text-right tabular-nums text-fg">
                        {c.fsrs.stability.toFixed(1)} Tage
                      </dd>
                      <dt>Schwierigkeit</dt>
                      <dd className="text-right tabular-nums text-fg">
                        {c.fsrs.difficulty.toFixed(1)} / 10
                      </dd>
                      <dt>Abrufwahrscheinlichkeit</dt>
                      <dd className="text-right tabular-nums text-fg">
                        {Math.round(fsrs.retrievability(c.fsrs, Date.now()) * 100)} %
                      </dd>
                      <dt>Wiederholungen / Fehler</dt>
                      <dd className="text-right tabular-nums text-fg">
                        {c.fsrs.reps} / {c.fsrs.lapses}
                      </dd>
                    </dl>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button
                      variant="secondary"
                      className="flex-1"
                      onClick={() =>
                        void setCardsSuspended([c.id], !c.suspended).then(() =>
                          toast(c.suspended ? 'Karte wird wieder gelernt' : 'Karte ausgesetzt'),
                        )
                      }
                    >
                      {c.suspended ? 'Fortsetzen' : 'Aussetzen'}
                    </Button>
                    <Button
                      variant="secondary"
                      className="flex-1"
                      disabled={c.fsrs.state === CardState.New}
                      onClick={() =>
                        void resetCards([c.id]).then(() => toast('Karte zurückgesetzt'))
                      }
                    >
                      Zurücksetzen
                    </Button>
                  </div>
                </div>
              ))}
          </ListGroup>
          {createdAt && (
            <p className="mt-3 px-2 text-[12.5px] text-muted">
              Erstellt am {dateFmt.format(createdAt)}
            </p>
          )}
        </>
      )}

      <ConfirmSheet
        open={confirmDelete}
        title="Notiz löschen?"
        message="Die Notiz und ihre Karten samt Lernhistorie werden endgültig gelöscht."
        confirmLabel="Endgültig löschen"
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (!noteId) return;
          void deleteNotes([noteId]).then(() => {
            toast('Notiz gelöscht');
            goBack('/decks');
          });
        }}
      />
    </div>
  );
}

/** Mehrzeiliges Eingabefeld mit Buttons für Fett und Kursiv. */
function FormatField({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const wrap = (tag: 'b' | 'i') => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const next = `${value.slice(0, s)}<${tag}>${value.slice(s, e)}</${tag}>${value.slice(e)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + tag.length + 2, e + tag.length + 2);
    });
  };
  return (
    <div className="relative">
      <TextField
        label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        multiline
        rows={2}
        autoFocus={autoFocus}
        inputRef={ref}
      />
      <div className="absolute -top-3 right-0 flex">
        <button
          type="button"
          aria-label="Fett"
          title="Fett"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrap('b')}
          className="flex size-11 items-center justify-center rounded-xl text-muted active:bg-surface-2"
        >
          <Icon name="bold" size={16} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          aria-label="Kursiv"
          title="Kursiv"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrap('i')}
          className="flex size-11 items-center justify-center rounded-xl text-muted active:bg-surface-2"
        >
          <Icon name="italic" size={16} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
