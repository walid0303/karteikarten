import { useEffect, useRef, useState, type DependencyList } from 'react';
import { subscribeDbChanges } from '../db/events';

export interface QueryResult<T> {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
}

/** Führt eine asynchrone Datenbankabfrage aus und wiederholt sie bei jeder Datenänderung. */
export function useDbQuery<T>(fn: () => Promise<T>, deps: DependencyList): QueryResult<T> {
  const [state, setState] = useState<QueryResult<T>>({
    data: undefined,
    error: null,
    loading: true,
  });
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let active = true;
    let seq = 0;
    const run = () => {
      const mySeq = ++seq;
      fnRef
        .current()
        .then((data) => {
          if (active && mySeq === seq) setState({ data, error: null, loading: false });
        })
        .catch((e: unknown) => {
          if (active && mySeq === seq)
            setState((s) => ({
              ...s,
              error: e instanceof Error ? e : new Error(String(e)),
              loading: false,
            }));
        });
    };
    run();
    const unsub = subscribeDbChanges(run);
    return () => {
      active = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}
