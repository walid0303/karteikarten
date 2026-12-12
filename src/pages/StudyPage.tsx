import { useEffect, useMemo } from 'react';
import type { ID, Rating as RatingT } from '../types';
import { Rating, RATINGS } from '../types';
import { useStudySession, type CurrentCard } from '../hooks/useStudySession';
import { useArabicVoice } from '../hooks/useArabicVoice';
import { navigate } from '../hooks/useRoute';
import { formatInterval } from '../services/fsrs';
import { formatDuration } from '../services/stats';
import { sessionAnswerCount, type SessionState } from '../services/study';
import type { QueueCounts } from '../services/scheduler';
import { containsArabic, htmlToText, isMostlyArabic } from '../lib/text';
import { FieldView } from '../components/FieldView';
import { Button, EmptyState, IconButton, Panel, ProgressBar } from '../components/ui';
import { Icon } from '../components/ui/Icon';

const RATING_UI: Record<RatingT, { label: string; key: string; cls: string }> = {
  [Rating.Again]: { label: 'Nochmal', key: '1', cls: 'text-again' },
  [Rating.Hard]: { label: 'Schwer', key: '2', cls: 'text-hard' },
  [Rating.Good]: { label: 'Gut', key: '3', cls: 'text-good' },
  [Rating.Easy]: { label: 'Leicht', key: '4', cls: 'text-easy' },
};

export function StudyPage({ scopeDeckId }: { scopeDeckId: ID | null }) {
  const { state, reveal, rate, undo, finish, canUndo } = useStudySession(scopeDeckId);
  const { phase, current, counts, session, preview } = state;

  // Tastaturkürzel: Leertaste/Enter = aufdecken, 1–4 = bewerten, Strg/Cmd+Z = rückgängig
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void undo();
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (phase === 'question') reveal();
        return;
      }
      if (phase === 'answer' && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        void rate(Number(e.key) as RatingT);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, reveal, rate, undo]);

  const leave = () => navigate('/');
  const answered = session ? sessionAnswerCount(session) : 0;
  const remaining = counts.newCount + counts.learningCount + counts.reviewCount;

  return (
    <div className="flex min-h-dvh flex-col pt-safe">
      <header className="flex min-h-14 items-center gap-1">
        <IconButton icon="x" label="Session pausieren" className="-ml-2" onClick={leave} />
        <div className="flex-1">
          {(phase === 'question' || phase === 'answer') && (
            <QueueIndicator counts={counts} current={current} />
          )}
        </div>
        <IconButton
          icon="undo"
          label="Letzte Bewertung rückgängig (Strg+Z)"
          className="-mr-2"
          disabled={!canUndo}
          onClick={() => void undo()}
        />
      </header>
      <ProgressBar
        value={answered + remaining ? answered / (answered + remaining) : 1}
        className="h-1.5"
      />

      {phase === 'loading' && <div className="flex-1" />}
      {phase === 'error' && (
        <Panel className="mt-6">
          <EmptyState icon="info" title="Fehler">
            {state.error}
          </EmptyState>
          <Button block onClick={leave}>
            Zur Übersicht
          </Button>
        </Panel>
      )}
      {(phase === 'question' || phase === 'answer') && current && (
        <CardView current={current} revealed={phase === 'answer'} onReveal={reveal} />
      )}
      {phase === 'waiting' && state.waitingUntil && session && (
        <Summary
          session={session}
          waitingUntil={state.waitingUntil}
          onClose={leave}
          canUndo={canUndo}
          onUndo={() => void undo()}
        />
      )}
      {phase === 'done' && session && (
        <Summary
          session={session}
          waitingUntil={null}
          canUndo={canUndo}
          onUndo={() => void undo()}
          onClose={() => {
            void finish().then(leave);
          }}
        />
      )}

      {(phase === 'question' || phase === 'answer') && (
        <footer className="sticky bottom-0 bg-bg pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          {phase === 'question' ? (
            <Button size="lg" block onClick={reveal} className="min-h-[60px]">
              Antwort zeigen
            </Button>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {RATINGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => void rate(r)}
                  className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl bg-surface shadow-card transition-transform active:scale-95 active:bg-surface-2"
                  aria-label={`${RATING_UI[r].label} (${RATING_UI[r].key})`}
                >
                  <span className={`text-[15px] font-bold ${RATING_UI[r].cls}`}>
                    {RATING_UI[r].label}
                  </span>
                  <span className="mt-0.5 text-[12px] tabular-nums text-muted">
                    {preview ? formatInterval(preview[r].intervalMs) : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}

function QueueIndicator({ counts, current }: { counts: QueueCounts; current: CurrentCard | null }) {
  const st = current?.card.fsrs.state;
  const active = st === 0 ? 'new' : st === 2 ? 'review' : 'learn';
  const item = (value: number, cls: string, label: string, isActive: boolean) => (
    <span
      className={`tabular-nums ${value ? cls : 'text-muted/50'} ${isActive ? 'underline decoration-2 underline-offset-4' : ''}`}
      title={label}
    >
      {value}
    </span>
  );
  return (
    <div
      className="flex justify-center gap-4 text-[17px] font-bold"
      aria-label={`${counts.newCount} neu, ${counts.learningCount} in Lernen, ${counts.reviewCount} Wiederholungen`}
    >
      {item(counts.newCount, 'text-new', 'Neu', active === 'new')}
      {item(counts.learningCount, 'text-learn', 'Lernen', active === 'learn')}
      {item(counts.reviewCount, 'text-due', 'Wiederholung', active === 'review')}
    </div>
  );
}

function CardView({
  current,
  revealed,
  onReveal,
}: {
  current: CurrentCard;
  revealed: boolean;
  onReveal: () => void;
}) {
  const { card, note, deckLabel } = current;
  const question = card.direction === 0 ? note.front : note.back;
  const answer = card.direction === 0 ? note.back : note.front;
  const { available, speak } = useArabicVoice();

  const directionLabel = useMemo(() => {
    const qAr = isMostlyArabic(htmlToText(question));
    const aAr = isMostlyArabic(htmlToText(answer));
    if (qAr === aAr) return card.direction === 1 ? 'umgekehrt' : '';
    return qAr ? 'Arabisch → Deutsch' : 'Deutsch → Arabisch';
  }, [question, answer, card.direction]);

  const arabicText = useMemo(() => {
    const visible = revealed ? [question, answer] : [question];
    return visible
      .map(htmlToText)
      .filter((t) => containsArabic(t))
      .join('، ');
  }, [question, answer, revealed]);

  return (
    <div className="flex flex-1 flex-col py-3">
      <div className="mb-2 flex items-center justify-between gap-2 px-1 text-[13px] text-muted">
        <span className="truncate">{deckLabel}</span>
        {directionLabel && (
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 font-medium">
            {directionLabel}
          </span>
        )}
      </div>
      <div
        role={revealed ? undefined : 'button'}
        tabIndex={revealed ? undefined : 0}
        aria-label={revealed ? undefined : 'Antwort aufdecken'}
        onClick={revealed ? undefined : onReveal}
        className={`anim-fade-up relative flex flex-1 flex-col rounded-[28px] bg-surface px-5 py-8 shadow-card ${revealed ? '' : 'cursor-pointer'}`}
        key={card.id + String(card.fsrs.reps)}
      >
        <div className="flex flex-1 flex-col justify-center gap-6 text-center">
          <FieldView html={question} className="text-[26px] font-medium leading-snug" />
          {revealed && (
            <>
              <div className="mx-auto h-px w-2/3 bg-line" />
              <div className="anim-fade-up">
                <FieldView html={answer} className="text-[26px] font-medium leading-snug" />
              </div>
            </>
          )}
        </div>
        {!revealed && (
          <div className="text-center text-[13px] text-muted">Tippen zum Aufdecken</div>
        )}
        {available && arabicText && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              speak(arabicText);
            }}
            className="absolute right-3 top-3 flex size-11 items-center justify-center rounded-full text-muted active:bg-surface-2"
            aria-label="Vorlesen"
            title="Vorlesen"
          >
            <Icon name="speaker" size={20} />
          </button>
        )}
      </div>
      {note.tags.length > 0 && revealed && (
        <div className="mt-2 truncate px-1 text-center text-[12px] text-muted">
          {note.tags.map((t) => t.replace(/_/g, ' ')).join(' · ')}
        </div>
      )}
    </div>
  );
}

const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

function Summary({
  session,
  waitingUntil,
  onClose,
  canUndo,
  onUndo,
}: {
  session: SessionState;
  waitingUntil: number | null;
  onClose: () => void;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const total = sessionAnswerCount(session);
  const max = Math.max(1, ...RATINGS.map((r) => session.ratings[r] ?? 0));
  return (
    <div className="anim-fade-up flex flex-1 flex-col py-6">
      <Panel>
        <EmptyState
          icon={waitingUntil ? 'clock' : 'check'}
          title={waitingUntil ? 'Kurze Pause' : 'Geschafft!'}
        >
          {waitingUntil
            ? `Die nächste Lernkarte ist um ${timeFmt.format(waitingUntil)} Uhr fällig. Du kannst warten oder später weitermachen.`
            : total
              ? 'Für jetzt sind alle fälligen Karten erledigt.'
              : 'Gerade sind keine Karten fällig.'}
        </EmptyState>
        {total > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl bg-surface-2 p-3">
                <div className="text-2xl font-bold tabular-nums">{total}</div>
                <div className="text-[13px] text-muted">Karten</div>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3">
                <div className="text-2xl font-bold tabular-nums">
                  {formatDuration(session.studyMs)}
                </div>
                <div className="text-[13px] text-muted">Lernzeit</div>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {RATINGS.map((r) => {
                const n = session.ratings[r] ?? 0;
                return (
                  <div key={r} className="flex items-center gap-3 text-[14px]">
                    <span className={`w-16 font-semibold ${RATING_UI[r].cls}`}>
                      {RATING_UI[r].label}
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-current opacity-80"
                        style={{
                          width: `${(n / max) * 100}%`,
                          color: `var(--${['', 'again', 'hard', 'good', 'easy'][r]})`,
                        }}
                      />
                    </div>
                    <span className="w-8 text-right tabular-nums text-muted">{n}</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Panel>
      <div className="mt-auto flex flex-col gap-2 pt-6 pb-safe">
        <Button size="lg" block onClick={onClose}>
          {waitingUntil ? 'Später weitermachen' : 'Fertig'}
        </Button>
        {canUndo && (
          <Button variant="ghost" block icon="undo" onClick={onUndo}>
            Letzte Bewertung rückgängig
          </Button>
        )}
      </div>
    </div>
  );
}
