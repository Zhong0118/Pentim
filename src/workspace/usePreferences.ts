import { useEffect, useState } from 'react';
import type { AppSettings, ThemePref } from '../types/pentim';

const SETTINGS_KEY = 'pentim.settings.v1';

const DEFAULT_SETTINGS: AppSettings = {
  provider: 'claude',
  apiKey: '',
  baseUrl: 'https://api.anthropic.com',
  model: 'claude-sonnet-4-5',
  sendContextOnly: true,
  theme: 'system',
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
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

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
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
