import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './ui';
import { Icon } from './ui/Icon';

/**
 * Zeigt einen Hinweis, wenn eine neue App-Version bereitsteht.
 * Während einer Lernsession wird der Hinweis zurückgehalten (kein Neuladen mitten im Lernen).
 */
export function UpdateBanner({ suppressed }: { suppressed: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Stündlich nach Updates suchen, solange die App offen ist
      if (reg) setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });

  if (!needRefresh || suppressed) return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 px-4">
      <div className="anim-fade-up mx-auto flex max-w-lg items-center gap-3 rounded-3xl bg-fg p-3 pl-4 text-bg shadow-lg">
        <Icon name="refresh" size={20} />
        <div className="flex-1 text-[14px] font-medium">Neue Version verfügbar</div>
        <button
          type="button"
          className="min-h-11 px-2 text-[14px] opacity-70"
          onClick={() => setNeedRefresh(false)}
        >
          Später
        </button>
        <Button className="bg-bg! text-fg!" onClick={() => void updateServiceWorker(true)}>
          Aktualisieren
        </Button>
      </div>
    </div>
  );
}
