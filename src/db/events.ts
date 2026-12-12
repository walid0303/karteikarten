/** Einfacher Änderungs-Bus: Nach jedem Schreibvorgang laden abonnierte Ansichten neu. */
type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeDbChanges(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyDbChanged(): void {
  for (const fn of listeners) fn();
}
