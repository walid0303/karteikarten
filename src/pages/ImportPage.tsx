import { useEffect, useMemo, useState } from 'react';
import type { CardMode, ID } from '../types';
import { useDbQuery } from '../hooks/useDbQuery';
import { navigate } from '../hooks/useRoute';
import { loadCollection } from '../db/repo';
import { parseAnkiText, type ParsedFile } from '../services/importer/ankiParser';
import {
  applyImport,
  fetchBundledDeckText,
  fetchBundledDecks,
  planImport,
  targetLabel,
  type ImportMode,
  type ImportOptions,
  type ImportSummary,
} from '../services/importer/importService';
import { orderedDecks } from '../services/scheduler';
import { FieldView } from '../components/FieldView';
import {
  Button,
  ListGroup,
  PageHeader,
  Panel,
  SectionTitle,
  Segmented,
  TextField,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/Toast';

interface Source {
  name: string;
  parsed: ParsedFile;
}

export function ImportPage({ bundledFile }: { bundledFile: string | null }) {
  const toast = useToast();
  const [source, setSource] = useState<Source | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ImportMode>('byTag');
  const [rootName, setRootName] = useState('Arabisch');
  const [targetDeckId, setTargetDeckId] = useState<ID | ''>('');
  const [cardMode, setCardMode] = useState<CardMode>('both');

  const { data: col } = useDbQuery(loadCollection, []);
  const { data: bundled } = useDbQuery(fetchBundledDecks, []);

  const load = (name: string, text: string) => {
    const parsed = parseAnkiText(text);
    setSource({ name, parsed });
    setSummary(null);
    if (parsed.deckName) setRootName(parsed.deckName);
    if (parsed.rows.length === 0) toast('In der Datei wurden keine Karten gefunden.', 'error');
  };

  useEffect(() => {
    if (!bundledFile) return;
    fetchBundledDeckText(bundledFile)
      .then((text) => load(bundledFile, text))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundledFile]);

  const options: ImportOptions = {
    mode,
    rootDeckName: rootName,
    targetDeckId: targetDeckId || null,
    cardMode,
  };
  const plan = useMemo(
    () => (source && col ? planImport(source.parsed, options, col.notes) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, col, mode, rootName, targetDeckId, cardMode],
  );

  const groups = useMemo(() => {
    if (!plan || !col) return [];
    const map = new Map<string, { add: number; update: number; skip: number }>();
    for (const it of plan.items) {
      const label = targetLabel(it.target, col.decks);
      const g = map.get(label) ?? { add: 0, update: 0, skip: 0 };
      g[it.action]++;
      map.set(label, g);
    }
    return [...map.entries()];
  }, [plan, col]);

  const decks = col?.decks ?? [];
  const byId = new Map(decks.map((d) => [d.id, d]));
  const canImport =
    !!plan &&
    plan.items.length > 0 &&
    (mode === 'byTag' ? rootName.trim() !== '' : targetDeckId !== '');

  const doImport = async () => {
    if (!plan || !canImport) return;
    setBusy(true);
    try {
      // Plan mit aktuellem Datenstand neu berechnen (falls inzwischen etwas geändert wurde)
      const fresh = await loadCollection();
      const res = await applyImport(planImport(source!.parsed, options, fresh.notes), options);
      setSummary(res);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (summary)
    return (
      <Summary
        summary={summary}
        onAgain={() => {
          setSource(null);
          setSummary(null);
          navigate('/import', { replace: true });
        }}
      />
    );

  return (
    <div className="anim-fade-up">
      <PageHeader title="Importieren" back="/decks" />

      {!source && (
        <>
          <Panel>
            <p className="mb-4 text-[15px] leading-relaxed text-muted">
              Importiere eine Anki-Textdatei (<b>.txt</b>, Tab-getrennt: Vorderseite, Rückseite,
              Tags). Bereits vorhandene Karten werden erkannt und nicht doppelt angelegt – dein
              Lernfortschritt bleibt erhalten.
            </p>
            <label className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[17px] font-semibold text-on-accent shadow-card active:opacity-85">
              <Icon name="folder" size={20} />
              Datei auswählen
              <input
                type="file"
                accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  file
                    .text()
                    .then((t) => load(file.name, t))
                    .catch(() => toast('Datei konnte nicht gelesen werden.', 'error'));
                }}
              />
            </label>
          </Panel>
          {bundled && bundled.length > 0 && (
            <>
              <SectionTitle>Mitgelieferte Vokabeln</SectionTitle>
              <ListGroup>
                {bundled.map((b) => (
                  <button
                    key={b.file}
                    type="button"
                    onClick={() => void fetchBundledDeckText(b.file).then((t) => load(b.file, t))}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2"
                  >
                    <Icon name="cards" className="text-accent" />
                    <div className="flex-1">
                      <div className="text-[16px] font-semibold">{b.title}</div>
                      <div className="text-[13px] text-muted">{b.noteCount} Vokabeln</div>
                    </div>
                    <Icon name="chevron" size={18} className="text-muted" />
                  </button>
                ))}
              </ListGroup>
            </>
          )}
        </>
      )}

      {source && plan && (
        <>
          <Panel>
            <div className="flex items-start gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Icon name="cards" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[16px] font-semibold">{source.name}</div>
                <div className="text-[13.5px] text-muted">
                  {source.parsed.rows.length} Notizen erkannt
                  {source.parsed.errors.length > 0 && (
                    <span className="text-again">
                      {' '}
                      · {source.parsed.errors.length} fehlerhafte Zeilen
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="min-h-11 px-1 text-[15px] font-semibold text-accent"
                onClick={() => setSource(null)}
              >
                Ändern
              </button>
            </div>
          </Panel>

          <SectionTitle>Deck-Zuordnung</SectionTitle>
          <Panel className="flex flex-col gap-4">
            <Segmented
              label="Deck-Zuordnung"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'byTag', label: 'Nach Lektion (Tag)' },
                { value: 'single', label: 'Ein Deck' },
              ]}
            />
            {mode === 'byTag' ? (
              <>
                <TextField label="Hauptdeck" value={rootName} onChange={setRootName} />
                <p className="-mt-2 px-1 text-[12.5px] leading-relaxed text-muted">
                  Unterdecks werden nach dem ersten Tag gebildet, z. B. „Lektion5“ → „
                  {rootName || 'Arabisch'} › Lektion 5“.
                </p>
              </>
            ) : (
              <label className="block">
                <span className="mb-1.5 block px-1 text-sm font-medium text-muted">Zieldeck</span>
                <select
                  value={targetDeckId}
                  onChange={(e) => setTargetDeckId(e.target.value)}
                  className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-fg"
                >
                  <option value="">– Deck wählen –</option>
                  {orderedDecks(decks).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.parentId ? `${byId.get(d.parentId)?.name ?? ''} › ${d.name}` : d.name}
                    </option>
                  ))}
                </select>
                {decks.length === 0 && (
                  <span className="mt-1 block px-1 text-[12.5px] text-muted">
                    Noch keine Decks vorhanden – nutze „Nach Lektion“.
                  </span>
                )}
              </label>
            )}
            <div>
              <span className="mb-1.5 block px-1 text-sm font-medium text-muted">
                Kartentyp für neue Karten
              </span>
              <Segmented
                label="Kartentyp"
                value={cardMode}
                onChange={setCardMode}
                options={[
                  { value: 'both', label: 'Beide Richtungen' },
                  { value: 'forward', label: 'Nur vorwärts' },
                ]}
              />
            </div>
          </Panel>

          <SectionTitle>Vorschau</SectionTitle>
          <ListGroup>
            {groups.map(([label, g]) => (
              <div
                key={label}
                className="flex min-h-12 items-center justify-between gap-3 px-4 py-2"
              >
                <div className="min-w-0 flex-1 truncate text-[15px] font-medium">{label}</div>
                <div className="shrink-0 text-right text-[12.5px] leading-tight text-muted">
                  {g.add > 0 && <div className="font-semibold text-good">+{g.add} neu</div>}
                  {g.update > 0 && <div>{g.update} aktualisiert</div>}
                  {g.skip > 0 && <div>{g.skip} vorhanden</div>}
                </div>
              </div>
            ))}
          </ListGroup>

          {source.parsed.rows.length > 0 && (
            <Panel className="mt-3">
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                Beispiele
              </div>
              <div className="divide-y divide-line">
                {source.parsed.rows.slice(0, 3).map((r) => (
                  <div key={r.line} className="grid grid-cols-2 items-center gap-3 py-2">
                    <FieldView html={r.front} className="text-[15px]" />
                    <FieldView html={r.back} className="text-[15px]" />
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {source.parsed.errors.length > 0 && <ErrorList errors={source.parsed.errors} />}

          <div className="mt-5">
            <Button size="lg" block disabled={!canImport || busy} onClick={() => void doImport()}>
              {busy
                ? 'Importiere …'
                : `${plan.items.filter((i) => i.action === 'add').length} Notizen importieren`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function ErrorList({ errors }: { errors: { line: number; message: string }[] }) {
  return (
    <Panel className="mt-3">
      <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-again">
        Fehlerhafte Zeilen (werden übersprungen)
      </div>
      <ul className="space-y-1 text-[13.5px]">
        {errors.slice(0, 50).map((e) => (
          <li key={e.line}>
            <span className="font-semibold tabular-nums">Zeile {e.line}:</span>{' '}
            <span className="text-muted">{e.message}</span>
          </li>
        ))}
        {errors.length > 50 && <li className="text-muted">… und {errors.length - 50} weitere</li>}
      </ul>
    </Panel>
  );
}

function Summary({ summary, onAgain }: { summary: ImportSummary; onAgain: () => void }) {
  const items: [string, number, string][] = [
    ['Hinzugefügt', summary.added, 'text-good'],
    ['Aktualisiert', summary.updated, 'text-easy'],
    ['Übersprungen (schon vorhanden)', summary.skipped, 'text-muted'],
    [
      'Fehlerhafte Zeilen',
      summary.errors.length,
      summary.errors.length ? 'text-again' : 'text-muted',
    ],
  ];
  return (
    <div className="anim-fade-up">
      <PageHeader title="Import abgeschlossen" />
      <ListGroup>
        {items.map(([label, n, cls]) => (
          <div key={label} className="flex min-h-12 items-center justify-between px-4">
            <span className="text-[15.5px]">{label}</span>
            <span className={`text-lg font-bold tabular-nums ${cls}`}>{n}</span>
          </div>
        ))}
      </ListGroup>
      {summary.decksCreated > 0 && (
        <p className="mt-3 px-2 text-[13.5px] text-muted">
          {summary.decksCreated} neue Decks angelegt.
        </p>
      )}
      {summary.errors.length > 0 && <ErrorList errors={summary.errors} />}
      <div className="mt-6 flex flex-col gap-2">
        <Button size="lg" block icon="play" onClick={() => navigate('/lernen')}>
          Jetzt lernen
        </Button>
        <Button variant="secondary" size="lg" block onClick={() => navigate('/decks')}>
          Zu den Decks
        </Button>
        <Button variant="ghost" block onClick={onAgain}>
          Weitere Datei importieren
        </Button>
      </div>
    </div>
  );
}
