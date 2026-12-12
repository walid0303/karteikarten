import { useEffect } from 'react';
import { SettingsProvider } from './hooks/useSettings';
import { useRoute } from './hooks/useRoute';
import { ToastProvider } from './components/Toast';
import { BottomNav } from './components/BottomNav';
import { UpdateBanner } from './components/UpdateBanner';
import { requestPersistentStorage } from './lib/platform';
import { HomePage } from './pages/HomePage';
import { StudyPage } from './pages/StudyPage';
import { DecksPage } from './pages/DecksPage';
import { DeckDetailPage } from './pages/DeckDetailPage';
import { CardsPage } from './pages/CardsPage';
import { NoteEditorPage } from './pages/NoteEditorPage';
import { ImportPage } from './pages/ImportPage';
import { StatsPage } from './pages/StatsPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <SettingsProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </SettingsProvider>
  );
}

function Shell() {
  const route = useRoute();
  const [section, id] = route.segments;

  useEffect(() => {
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);

  const fullScreen = section === 'lernen' || section === 'notiz';

  let page;
  switch (section) {
    case undefined:
      page = <HomePage />;
      break;
    case 'lernen':
      page = (
        <StudyPage key={route.query.get('deck') ?? 'all'} scopeDeckId={route.query.get('deck')} />
      );
      break;
    case 'decks':
      page = id ? <DeckDetailPage key={id} deckId={id} /> : <DecksPage />;
      break;
    case 'karten':
      page = <CardsPage initialQuery={route.query.get('q') ?? ''} />;
      break;
    case 'notiz':
      page = (
        <NoteEditorPage
          key={id ?? 'neu'}
          noteId={id === 'neu' ? null : (id ?? null)}
          deckId={route.query.get('deck')}
        />
      );
      break;
    case 'import':
      page = <ImportPage bundledFile={route.query.get('beispiel')} />;
      break;
    case 'statistik':
      page = <StatsPage />;
      break;
    case 'einstellungen':
      page = <SettingsPage />;
      break;
    default:
      page = <HomePage />;
  }

  return (
    <>
      <main
        className={`mx-auto w-full max-w-lg px-safe ${fullScreen ? '' : 'pb-[calc(88px+env(safe-area-inset-bottom))]'}`}
      >
        {page}
      </main>
      {!fullScreen && <BottomNav path={route.path} />}
      <UpdateBanner suppressed={section === 'lernen'} />
    </>
  );
}
