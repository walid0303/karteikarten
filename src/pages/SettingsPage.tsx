import { useEffect, useState, type ReactNode } from 'react';
import type { ThemeSetting } from '../types';
import { useSettings } from '../hooks/useSettings';
import { navigate } from '../hooks/useRoute';
import {
  getPersistStatus,
  getStorageEstimate,
  isStandalone,
  requestPersistentStorage,
  type PersistStatus,
} from '../lib/platform';
import {
  backupFileName,
  createBackup,
  parseBackupText,
  restoreBackup,
  shareOrDownload,
  wipeAllData,
  type BackupData,
} from '../services/backup';
import { clearSession } from '../services/study';
import {
  Button,
  ConfirmSheet,
  ListGroup,
  ListRow,
  PageHeader,
  Segmented,
  SectionTitle,
  Sheet,
  TextField,
  Toggle,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/Toast';

const dateFmt = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function SettingsPage() {
  const { settings, update } = useSettings();
  const toast = useToast();
  const [persist, setPersist] = useState<PersistStatus | null>(null);
  const [usage, setUsage] = useState<string>('');
  const [pendingRestore, setPendingRestore] = useState<BackupData | null>(null);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [resetText, setResetText] = useState('');

  useEffect(() => {
    void getPersistStatus().then(setPersist);
    void getStorageEstimate().then(
      (e) => e && setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB belegt`),
    );
  }, []);

  const exportBackup = async () => {
    try {
      const backup = await createBackup();
      const ok = await shareOrDownload(backupFileName(), JSON.stringify(backup));
      if (ok) {
        await update({ lastBackupAt: backup.exportedAt });
        toast('Backup erstellt');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const pickBackup = (file: File) => {
    file
      .text()
      .then((t) => setPendingRestore(parseBackupText(t)))
      .catch((e: unknown) =>
        toast(e instanceof Error ? e.message : 'Datei konnte nicht gelesen werden.', 'error'),
      );
  };

  const doRestore = async () => {
    if (!pendingRestore) return;
    try {
      await clearSession();
      await restoreBackup(pendingRestore);
      toast('Backup wiederhergestellt');
      setPendingRestore(null);
      navigate('/');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const doReset = async () => {
    await wipeAllData();
    setResetStep(0);
    setResetText('');
    toast('Alle Daten wurden gelöscht');
    navigate('/');
  };

  return (
    <div className="anim-fade-up">
      <PageHeader title="Einstellungen" />

      <SectionTitle>Darstellung</SectionTitle>
      <ListGroup>
        <div className="px-4 py-3">
          <Segmented<ThemeSetting>
            label="Farbschema"
            value={settings.theme}
            onChange={(t) => void update({ theme: t })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
          />
        </div>
      </ListGroup>

      <SectionTitle>Lernen</SectionTitle>
      <ListGroup>
        <NumberRow
          label="Neue Notizen pro Tag"
          hint="Beide Richtungen einer Vokabel zählen als eine"
          value={settings.newPerDay}
          min={0}
          max={999}
          onCommit={(v) => void update({ newPerDay: v })}
        />
        <NumberRow
          label="Max. Wiederholungen pro Tag"
          value={settings.maxReviewsPerDay}
          min={0}
          max={9999}
          onCommit={(v) => void update({ maxReviewsPerDay: v })}
        />
        <SelectRow
          label="Gewünschte Retention"
          hint="Höher = öfter wiederholen, weniger vergessen"
          value={String(settings.desiredRetention)}
          options={[0.8, 0.85, 0.88, 0.9, 0.92, 0.95, 0.97].map((v) => ({
            value: String(v),
            label: `${Math.round(v * 100)} %${v === 0.9 ? ' (Standard)' : ''}`,
          }))}
          onChange={(v) => void update({ desiredRetention: Number(v) })}
        />
        <NumberRow
          label="Maximales Intervall"
          hint="in Tagen"
          value={settings.maximumInterval}
          min={30}
          max={36500}
          onCommit={(v) => void update({ maximumInterval: v })}
        />
        <ListRow
          right={
            <Toggle
              checked={settings.enableFuzz}
              label="Intervalle streuen"
              onChange={(v) => void update({ enableFuzz: v })}
            />
          }
        >
          <div className="text-[16px]">Intervalle streuen</div>
          <div className="text-[12.5px] text-muted">
            Verteilt Wiederholungen, damit nicht alle am selben Tag fällig werden
          </div>
        </ListRow>
        <SelectRow
          label="Neuer Tag beginnt um"
          hint="Lernen nach Mitternacht zählt bis dahin zum Vortag"
          value={String(settings.dayStartHour)}
          options={Array.from({ length: 24 }, (_, h) => ({
            value: String(h),
            label: `${String(h).padStart(2, '0')}:00 Uhr`,
          }))}
          onChange={(v) => void update({ dayStartHour: Number(v) })}
        />
      </ListGroup>

      <SectionTitle>Vokabeln</SectionTitle>
      <ListGroup>
        <ListRow
          onClick={() => navigate('/import')}
          right={<Icon name="chevron" size={18} className="text-muted" />}
        >
          <div className="flex items-center gap-3 text-[16px]">
            <Icon name="upload" size={20} className="text-accent" /> Karten importieren
            (Anki-Textdatei)
          </div>
        </ListRow>
      </ListGroup>

      <SectionTitle>Backup</SectionTitle>
      <ListGroup>
        <ListRow
          onClick={() => void exportBackup()}
          right={<Icon name="chevron" size={18} className="text-muted" />}
        >
          <div className="flex items-center gap-3 text-[16px]">
            <Icon name="download" size={20} className="text-accent" /> Backup exportieren (JSON)
          </div>
          <div className="pl-8 text-[12.5px] text-muted">
            {settings.lastBackupAt
              ? `Letztes Backup: ${dateFmt.format(settings.lastBackupAt)}`
              : 'Noch kein Backup erstellt'}
          </div>
        </ListRow>
        <label className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-[16px] active:bg-surface-2">
          <Icon name="upload" size={20} className="text-accent" />
          <span className="flex-1">Backup wiederherstellen</span>
          <Icon name="chevron" size={18} className="text-muted" />
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) pickBackup(f);
            }}
          />
        </label>
      </ListGroup>
      <p className="mt-2 px-2 text-[12.5px] leading-relaxed text-muted">
        Auf dem iPhone öffnet sich das Teilen-Menü – wähle „In Dateien sichern“ (z. B. iCloud
        Drive). Sichere am besten einmal pro Woche.
      </p>

      <SectionTitle>Speicher</SectionTitle>
      <ListGroup>
        <ListRow
          right={
            persist === 'not-persisted' ? (
              <Button
                variant="secondary"
                onClick={() => void requestPersistentStorage().then(setPersist)}
              >
                Anfordern
              </Button>
            ) : undefined
          }
        >
          <div className="text-[16px]">Dauerhafter Speicher</div>
          <div className="text-[12.5px] text-muted">
            {persist === 'persisted' && 'Aktiv – der Browser löscht die Daten nicht automatisch.'}
            {persist === 'not-persisted' &&
              'Nicht gewährt – der Browser könnte Daten bei Platzmangel löschen.'}
            {persist === 'unsupported' && 'Von diesem Browser nicht unterstützt.'}
            {usage && ` ${usage}.`}
          </div>
        </ListRow>
        <ListRow>
          <div className="text-[16px]">Installation</div>
          <div className="text-[12.5px] leading-relaxed text-muted">
            {isStandalone()
              ? 'Die App läuft vom Home-Bildschirm. ✓'
              : 'Safari kann Website-Daten löschen, wenn eine Seite einige Wochen nicht genutzt wird. Installiere die App über Teilen → „Zum Home-Bildschirm“ und erstelle regelmäßig Backups.'}
          </div>
        </ListRow>
      </ListGroup>

      <SectionTitle>Gefahrenzone</SectionTitle>
      <ListGroup>
        <ListRow
          onClick={() => setResetStep(1)}
          right={<Icon name="trash" size={18} className="text-again" />}
        >
          <div className="text-[16px] text-again">Alle Daten zurücksetzen</div>
        </ListRow>
      </ListGroup>

      <p className="mt-8 text-center text-[12px] text-muted">
        Karteikarten · Version {__APP_VERSION__} · FSRS-Algorithmus (ts-fsrs)
        <br />
        Alle Daten bleiben auf diesem Gerät.
      </p>

      <ConfirmSheet
        open={pendingRestore !== null}
        title="Backup wiederherstellen?"
        message={
          pendingRestore && (
            <>
              Backup vom <b>{dateFmt.format(pendingRestore.exportedAt)}</b> mit{' '}
              {pendingRestore.data.decks.length} Decks, {pendingRestore.data.notes.length} Notizen
              und {pendingRestore.data.reviews.length} Wiederholungen.{' '}
              <b>Alle aktuellen Daten werden dabei ersetzt.</b>
            </>
          )
        }
        confirmLabel="Wiederherstellen"
        danger
        onClose={() => setPendingRestore(null)}
        onConfirm={() => void doRestore()}
      />
      <ConfirmSheet
        open={resetStep === 1}
        title="Alle Daten löschen?"
        message="Alle Decks, Karten, der gesamte Lernfortschritt und die Einstellungen werden von diesem Gerät gelöscht. Erstelle vorher ein Backup!"
        confirmLabel="Weiter"
        danger
        onClose={() => setResetStep(0)}
        onConfirm={() => setResetStep(2)}
      />
      <Sheet
        open={resetStep === 2}
        onClose={() => {
          setResetStep(0);
          setResetText('');
        }}
        title="Wirklich alles löschen?"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (resetText.trim().toUpperCase() === 'LÖSCHEN') void doReset();
          }}
        >
          <p className="text-[15px] text-muted">
            Gib zur Bestätigung <b className="text-fg">LÖSCHEN</b> ein.
          </p>
          <TextField label="Bestätigung" value={resetText} onChange={setResetText} autoFocus />
          <Button
            type="submit"
            variant="danger"
            size="lg"
            block
            disabled={resetText.trim().toUpperCase() !== 'LÖSCHEN'}
          >
            Endgültig alles löschen
          </Button>
        </form>
      </Sheet>
    </div>
  );
}

function SettingLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <>
      <div className="text-[16px]">{label}</div>
      {hint && <div className="text-[12.5px] text-muted">{hint}</div>}
    </>
  );
}

function NumberRow({
  label,
  hint,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(text));
    if (!Number.isFinite(n) || text.trim() === '') return setText(String(value));
    const clamped = Math.min(max, Math.max(min, n));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <ListRow
      right={
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          aria-label={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="min-h-11 w-24 rounded-xl bg-surface-2 px-3 text-right tabular-nums text-fg outline-none focus:ring-2 focus:ring-accent"
        />
      }
    >
      <SettingLabel label={label} hint={hint} />
    </ListRow>
  );
}

function SelectRow({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}): ReactNode {
  return (
    <ListRow
      right={
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 max-w-40 rounded-xl bg-surface-2 px-3 text-fg outline-none"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      }
    >
      <SettingLabel label={label} hint={hint} />
    </ListRow>
  );
}
