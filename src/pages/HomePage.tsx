import { useState } from 'react';
import { useSettings } from '../hooks/useSettings';
import { useDbQuery } from '../hooks/useDbQuery';
import { navigate } from '../hooks/useRoute';
import { getAllReviews, loadCollection } from '../db/repo';
import {
  buildQueues,
  countsByDeck,
  aggregateCounts,
  orderedDecks,
  queueCounts,
} from '../services/scheduler';
import { overview, dueForecast } from '../services/stats';
import { loadSession } from '../services/study';
import { fetchBundledDecks } from '../services/importer/importService';
import { studyDayKey, DAY } from '../lib/time';
import { isIos, isStandalone } from '../lib/platform';
import {
  Button,
  CountPill,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  PageHeader,
  Panel,
  ProgressBar,
  SectionTitle,
  Stat,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';

function useDashboard() {
  const { settings, loaded } = useSettings();
  return useDbQuery(async () => {
    const now = Date.now();
    const [col, reviews, session, bundled] = await Promise.all([
      loadCollection(),
      getAllReviews(),
      loadSession(),
      fetchBundledDecks(),
    ]);
    const todayKey = studyDayKey(now, settings.dayStartHour);
    const reviewsToday = reviews.filter((r) => r.dayKey === todayKey);
    const queues = buildQueues({ decks: col.decks, cards: col.cards, reviewsToday, settings, now });
    return {
      ...col,
      now,
      counts: queueCounts(queues),
      stats: overview(col.cards, reviews, now, settings.dayStartHour),
      tomorrowDue: dueForecast(col.cards, now, settings.dayStartHour, 2)[1] ?? 0,
      deckCounts: countsByDeck(col.cards, now, settings.dayStartHour),
      pausedSession:
        session && session.dayKey === todayKey && session.undo.length > 0 ? session : null,
      bundled,
      hasReviews: reviews.length > 0,
    };
  }, [loaded, settings.dayStartHour, settings.newPerDay, settings.maxReviewsPerDay]);
}

const dateFmt = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export function HomePage() {
  const { data, error } = useDashboard();

  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageHeader title="Heute" />;

  const { decks, counts, stats, deckCounts, pausedSession, bundled, cards } = data;
  const totalToday = counts.newCount + counts.learningCount + counts.reviewCount;
  const rootDecks = orderedDecks(decks).filter((d) => d.parentId === null);
  const progress = stats.totalCards ? stats.learnedCards / stats.totalCards : 0;

  return (
    <div className="anim-fade-up">
      <PageHeader title="Heute" subtitle={dateFmt.format(new Date())} />
      <InstallHint />
      <BackupReminder hasData={cards.length > 0} hasReviews={data.hasReviews} />

      {decks.length === 0 ? (
        <Welcome bundled={bundled} />
      ) : (
        <>
          <Panel className="mt-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <Count label="Neu" value={counts.newCount} className="text-new" />
              <Count label="Lernen" value={counts.learningCount} className="text-learn" />
              <Count label="Fällig" value={counts.reviewCount} className="text-due" />
            </div>
            <div className="mt-4">
              {totalToday > 0 ? (
                <Button size="lg" block icon="play" onClick={() => navigate('/lernen')}>
                  {pausedSession ? 'Session fortsetzen' : 'Lernen starten'}
                </Button>
              ) : (
                <div className="rounded-2xl bg-accent-soft px-4 py-3 text-center text-[15px] font-medium text-accent">
                  Für heute alles erledigt!{' '}
                  {data.tomorrowDue > 0 && (
                    <span className="font-normal">Morgen: {data.tomorrowDue} Karten fällig.</span>
                  )}
                </div>
              )}
            </div>
          </Panel>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Stat
              icon="flame"
              label="Lernserie"
              value={`${stats.streak} ${stats.streak === 1 ? 'Tag' : 'Tage'}`}
              hint={stats.todayReviews ? 'heute gelernt ✓' : 'heute noch nicht gelernt'}
            />
            <Stat
              icon="check"
              label="Gelernt"
              value={stats.learnedCards}
              hint={`von ${stats.totalCards} Karten`}
            />
            <Stat icon="clock" label="Heute" value={stats.todayReviews} hint="Wiederholungen" />
            <div className="rounded-3xl bg-surface p-4 shadow-card">
              <div className="text-[13px] font-medium text-muted">Fortschritt</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {Math.round(progress * 100)} %
              </div>
              <ProgressBar value={progress} className="mt-2" />
            </div>
          </div>

          <SectionTitle
            action={
              <a
                href="#/decks"
                className="flex min-h-11 items-center text-[15px] font-semibold text-accent"
              >
                Alle Decks
              </a>
            }
          >
            Decks
          </SectionTitle>
          <ListGroup>
            {rootDecks.map((d) => {
              const c = aggregateCounts(d, decks, deckCounts);
              return (
                <ListRow
                  key={d.id}
                  onClick={() => navigate(`/decks/${d.id}`)}
                  right={
                    <div className="flex items-center gap-3">
                      <span className="flex gap-2.5 text-[15px]">
                        <CountPill value={c.newCount} tone="new" label="neu" />
                        <CountPill value={c.dueCount} tone="due" label="fällig" />
                      </span>
                      <IconButton
                        icon="play"
                        label={`${d.name} lernen`}
                        className="bg-accent-soft text-accent"
                        disabled={!d.enabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/lernen?deck=${d.id}`);
                        }}
                      />
                    </div>
                  }
                >
                  <div
                    className={`truncate text-[16px] font-semibold ${d.enabled ? '' : 'text-muted'}`}
                  >
                    {d.name}
                  </div>
                  <div className="text-[13px] text-muted">
                    {c.total} Karten{!d.enabled && ' · deaktiviert'}
                  </div>
                </ListRow>
              );
            })}
          </ListGroup>
        </>
      )}
    </div>
  );
}

function Count({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div>
      <div
        className={`text-[34px] font-bold leading-none tabular-nums ${value ? className : 'text-muted/50'}`}
      >
        {value}
      </div>
      <div className="mt-1.5 text-[13px] font-medium text-muted">{label}</div>
    </div>
  );
}

function Welcome({ bundled }: { bundled: { file: string; title: string; noteCount: number }[] }) {
  return (
    <Panel className="mt-2">
      <EmptyState icon="cards" title="Willkommen!">
        Lade deine Vokabeln, um mit dem Lernen zu beginnen. Alle Daten bleiben auf diesem Gerät.
      </EmptyState>
      <div className="flex flex-col gap-2">
        {bundled.map((b) => (
          <Button
            key={b.file}
            size="lg"
            block
            icon="download"
            onClick={() => navigate(`/import?beispiel=${encodeURIComponent(b.file)}`)}
          >
            {b.title} laden
          </Button>
        ))}
        <Button
          variant="secondary"
          size="lg"
          block
          icon="upload"
          onClick={() => navigate('/import')}
        >
          Datei importieren
        </Button>
        <Button variant="ghost" block icon="plus" onClick={() => navigate('/decks?neu=1')}>
          Leeres Deck erstellen
        </Button>
      </div>
    </Panel>
  );
}

function InstallHint() {
  const { settings, update } = useSettings();
  if (settings.installHintDismissed || !isIos() || isStandalone()) return null;
  return (
    <Panel className="anim-fade-up mb-3 mt-2 border border-accent/30">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Icon name="share" size={20} />
        </div>
        <div className="flex-1 text-[14px] leading-relaxed">
          <div className="font-semibold">Als App installieren</div>
          <div className="text-muted">
            Tippe unten in Safari auf <b>Teilen</b>{' '}
            <Icon name="share" size={14} className="inline -mt-1" /> und dann auf{' '}
            <b>„Zum Home-Bildschirm“</b>. So startet die App im Vollbild, funktioniert offline und
            deine Daten werden zuverlässiger gespeichert.
          </div>
        </div>
        <IconButton
          icon="x"
          label="Hinweis ausblenden"
          className="-mr-2 -mt-2"
          onClick={() => void update({ installHintDismissed: true })}
        />
      </div>
    </Panel>
  );
}

function BackupReminder({ hasData, hasReviews }: { hasData: boolean; hasReviews: boolean }) {
  const { settings, update } = useSettings();
  const [now] = useState(() => Date.now());
  if (!hasData || !hasReviews) return null;
  const last = settings.lastBackupAt;
  const due = last === null || now - last > 7 * DAY;
  const dismissed =
    settings.backupReminderDismissedAt !== null &&
    now - settings.backupReminderDismissedAt < 7 * DAY;
  if (!due || dismissed) return null;
  return (
    <div className="anim-fade-up mb-3 mt-2 flex items-center gap-3 rounded-3xl bg-surface-2 px-4 py-2 text-[14px]">
      <Icon name="info" size={18} className="text-muted" />
      <div className="flex-1 text-muted">
        {last === null
          ? 'Noch kein Backup erstellt.'
          : 'Dein letztes Backup ist über eine Woche alt.'}{' '}
        <a href="#/einstellungen" className="font-semibold text-accent">
          Jetzt sichern
        </a>
      </div>
      <IconButton
        icon="x"
        label="Erinnerung ausblenden"
        className="-mr-2"
        onClick={() => void update({ backupReminderDismissedAt: Date.now() })}
      />
    </div>
  );
}

export function ErrorBox({ error }: { error: Error }) {
  return (
    <Panel className="mt-6">
      <EmptyState icon="info" title="Etwas ist schiefgelaufen">
        {error.message}
      </EmptyState>
    </Panel>
  );
}
