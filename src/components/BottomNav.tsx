import { Icon, type IconName } from './ui/Icon';

const ITEMS: { path: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { path: '/', label: 'Home', icon: 'home', match: (p) => p === '/' },
  { path: '/lernen', label: 'Lernen', icon: 'play', match: (p) => p.startsWith('/lernen') },
  {
    path: '/decks',
    label: 'Decks',
    icon: 'layers',
    match: (p) =>
      p.startsWith('/decks') ||
      p.startsWith('/karten') ||
      p.startsWith('/notiz') ||
      p.startsWith('/import'),
  },
  {
    path: '/statistik',
    label: 'Statistik',
    icon: 'chart',
    match: (p) => p.startsWith('/statistik'),
  },
  {
    path: '/einstellungen',
    label: 'Einstellungen',
    icon: 'gear',
    match: (p) => p.startsWith('/einstellungen'),
  },
];

export function BottomNav({ path }: { path: string }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/92 pb-safe backdrop-blur-lg"
      aria-label="Hauptnavigation"
    >
      <ul className="mx-auto flex max-w-lg">
        {ITEMS.map((it) => {
          const active = it.match(path);
          return (
            <li key={it.path} className="flex-1">
              <a
                href={`#${it.path}`}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 pt-1.5 text-[10.5px] font-medium transition-colors ${
                  active ? 'text-accent' : 'text-muted'
                }`}
              >
                <Icon name={it.icon} size={24} strokeWidth={active ? 2.2 : 1.8} />
                {it.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
