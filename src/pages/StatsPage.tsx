import { useState } from 'react';
import { useDbQuery } from '../hooks/useDbQuery';
import { useSettings } from '../hooks/useSettings';
import { getAllReviews, loadCollection } from '../db/repo';
import {
  activityByDay,
  deckProgress,
  dueForecast,
  formatDuration,
  overview,
  weekdayLabel,
} from '../services/stats';
import { studyDayKey } from '../lib/time';
import { BarChart, Legend, StackedBar, type BarDatum } from '../components/Charts';
import { EmptyState, PageHeader, Panel, SectionTitle, Segmented, Stat } from '../components/ui';

const PROGRESS_COLORS = [
  { label: 'Neu', color: 'var(--prog-new)' },
  { label: 'In Lernen', color: 'var(--prog-learn)' },
  { label: 'Gelernt', color: 'var(--prog-done)' },
];

const dayFmt = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
function keyToDate(k: string): Date {
  const [y, m, d] = k.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}
const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)} %`);

export function StatsPage() {
  const { settings } = useSettings();
  const [range, setRange] = useState<'7' | '30'>('7');
  const { data } = useDbQuery(async () => {
    const [col, reviews] = await Promise.all([loadCollection(), getAllReviews()]);
    const now = Date.now();
    const todayKey = studyDayKey(now, settings.dayStartHour);
    return {
      todayKey,
      ov: overview(col.cards, reviews, now, settings.dayStartHour),
      days30: activityByDay(reviews, todayKey, 30),
      forecast: dueForecast(col.cards, now, settings.dayStartHour, 8),
      progress: deckProgress(col.decks, col.cards),
    };
  }, [settings.dayStartHour]);

  if (!data) return <PageHeader title="Statistik" />;
  const { ov, days30, forecast, progress, todayKey } = data;

  if (ov.totalCards === 0) {
    return (
      <>
        <PageHeader title="Statistik" />
        <Panel>
          <EmptyState icon="chart" title="Noch keine Daten">
            Sobald du Karten lernst, erscheinen hier deine Statistiken.
          </EmptyState>
        </Panel>
      </>
    );
  }

  const days = range === '7' ? days30.slice(-7) : days30;
  const activity: BarDatum[] = days.map((d) => ({
    key: d.dayKey,
    label: range === '7' ? weekdayLabel(d.dayKey) : String(keyToDate(d.dayKey).getDate()),
    value: d.reviews,
    highlight: d.dayKey === todayKey,
    detail: `${dayFmt.format(keyToDate(d.dayKey))}: ${d.reviews} Wiederholungen${d.reviews ? ` · ${formatDuration(d.timeMs)} · ${Math.round(((d.reviews - d.again) / d.reviews) * 100)} % richtig` : ''}`,
  }));
  const forecastData: BarDatum[] = forecast.slice(0, 8).map((n, i) => ({
    key: String(i),
    label: i === 0 ? 'Heute' : i === 1 ? 'Morgen' : `+${i}`,
    value: n,
    highlight: i === 0,
    detail: `${i === 0 ? 'Heute (inkl. überfällig)' : i === 1 ? 'Morgen' : `In ${i} Tagen`}: ${n} Karten fällig`,
  }));
  const periodReviews = days.reduce((s, d) => s + d.reviews, 0);
  const periodTime = days.reduce((s, d) => s + d.timeMs, 0);

  return (
    <div className="anim-fade-up">
      <PageHeader title="Statistik" />
      <div className="grid grid-cols-2 gap-3">
        <Stat
          icon="flame"
          label="Lernserie"
          value={`${ov.streak} ${ov.streak === 1 ? 'Tag' : 'Tage'}`}
        />
        <Stat
          icon="check"
          label="Gelernte Karten"
          value={ov.learnedCards}
          hint={`von ${ov.totalCards}`}
        />
        <Stat
          icon="clock"
          label="Lernzeit heute"
          value={formatDuration(ov.todayTimeMs)}
          hint={`gesamt ${formatDuration(ov.totalTimeMs)}`}
        />
        <Stat
          icon="refresh"
          label="Wiederholungen"
          value={ov.totalReviews}
          hint={`heute ${ov.todayReviews}`}
        />
      </div>
      <Panel className="mt-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-medium text-muted">Trefferquote (nicht „Nochmal“)</span>
          <span className="text-2xl font-bold tabular-nums">{pct(ov.successRate30)}</span>
        </div>
        <div className="mt-0.5 text-right text-[12px] text-muted">
          letzte 30 Tage · insgesamt {pct(ov.successRate)}
        </div>
      </Panel>

      <SectionTitle>Lernaktivität</SectionTitle>
      <Panel>
        <div className="mb-3">
          <Segmented
            label="Zeitraum"
            value={range}
            onChange={setRange}
            options={[
              { value: '7', label: '7 Tage' },
              { value: '30', label: '30 Tage' },
            ]}
          />
        </div>
        <BarChart data={activity} unitLabel="Wiederholungen pro Tag" />
        <div className="mt-3 flex justify-between border-t border-line pt-3 text-[13px] text-muted">
          <span>
            <b className="text-fg tabular-nums">{periodReviews}</b> Wiederholungen
          </span>
          <span>
            <b className="text-fg">{formatDuration(periodTime)}</b> Lernzeit
          </span>
        </div>
      </Panel>

      <SectionTitle>Fällige Karten</SectionTitle>
      <Panel>
        <BarChart data={forecastData} unitLabel="fällige Karten der nächsten Tage" height={120} />
      </Panel>

      <SectionTitle>Fortschritt pro Deck</SectionTitle>
      <Panel>
        <Legend items={PROGRESS_COLORS} />
        <div className="mt-4 flex flex-col gap-4">
          {progress.map((p) => (
            <div key={p.deck.id}>
              <div className="mb-1.5 flex justify-between gap-3 text-[14px]">
                <span className="truncate font-medium">{p.label}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {p.newCount} · {p.learning} · <b className="text-fg">{p.learned}</b>
                </span>
              </div>
              <StackedBar
                label={p.label}
                segments={[
                  { label: 'Neu', value: p.newCount, color: PROGRESS_COLORS[0]!.color },
                  { label: 'In Lernen', value: p.learning, color: PROGRESS_COLORS[1]!.color },
                  { label: 'Gelernt', value: p.learned, color: PROGRESS_COLORS[2]!.color },
                ]}
              />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
