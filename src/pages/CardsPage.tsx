import { navigate } from '../hooks/useRoute';
import { CardBrowser } from '../components/CardBrowser';
import { IconButton, PageHeader } from '../components/ui';

export function CardsPage({ initialQuery }: { initialQuery: string }) {
  return (
    <div className="anim-fade-up">
      <PageHeader
        title="Alle Karten"
        back="/decks"
        actions={
          <IconButton
            icon="plus"
            label="Neue Karte"
            className="text-accent"
            onClick={() => navigate('/notiz/neu')}
          />
        }
      />
      <CardBrowser initialQuery={initialQuery} />
    </div>
  );
}
