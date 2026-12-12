import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Settings, ThemeSetting } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { getSettings, saveSettings } from '../db/repo';
import { subscribeDbChanges } from '../db/events';

interface SettingsContextValue {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);
const THEME_KEY = 'karteikarten-theme';

function prefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(theme: ThemeSetting): void {
  const dark = theme === 'dark' || (theme === 'system' && prefersDark());
  document.documentElement.classList.toggle('dark', dark);
  const color = dark ? '#0f1110' : '#f6f5f2';
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute('content', color));
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* Speicher evtl. blockiert – kein Problem */
  }
}

/** Setzt das Theme sofort beim Start (vor dem Laden der Datenbank), um Flackern zu vermeiden. */
export function applyInitialTheme(): void {
  let theme: ThemeSetting = 'system';
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark' || t === 'system') theme = t;
  } catch {
    /* ignorieren */
  }
  applyTheme(theme);
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const load = () =>
      getSettings().then((s) => {
        setSettings(s);
        setLoaded(true);
      });
    void load();
    return subscribeDbChanges(() => void load());
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    await saveSettings(patch);
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, loaded, update }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings außerhalb von SettingsProvider');
  return ctx;
}
