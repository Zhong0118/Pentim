import { useEffect, useLayoutEffect, useState } from 'react';
import type { AppSettings, ThemePref } from '../types/pentim';

import { readSettings } from '../lib/preferences';

const SETTINGS_KEY = 'pentim.settings.v1';

function loadSettings() {
  try { return readSettings(localStorage.getItem(SETTINGS_KEY)); } catch { return readSettings(null); }
}

const resolveTheme = (theme: ThemePref, dark: boolean) => theme === 'system' ? (dark ? 'dark' : 'light') : theme;

export function applyInitialTheme() {
  document.documentElement.dataset.theme = resolveTheme(loadSettings().theme, window.matchMedia('(prefers-color-scheme: dark)').matches);
}

export function usePreferences(showToast: (message: string) => void) {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Theme resolution
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme = resolveTheme(settings.theme, systemDark);

  useLayoutEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      resolvedTheme === 'dark' ? 'dark' : 'light',
    );
  }, [resolvedTheme]);

  const saveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    showToast('偏好设置已保存');
  };

  const cycleTheme = () => {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length];
    saveSettings({ ...settings, theme: next });
  };

  return { settings, settingsOpen, setSettingsOpen, resolvedTheme, saveSettings, cycleTheme };
}
