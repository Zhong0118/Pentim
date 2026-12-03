import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { ThemePref } from '../types/pentim';
import { decodePreferences, type Preferences } from '../lib/presets';
import { loadPreferences, savePreferences, settingsKey } from '../lib/presetStorage';
import { presetVault } from '../lib/presetVault';

function metadata() {
  try {
    return decodePreferences(localStorage.getItem(settingsKey)).settings;
  } catch {
    return decodePreferences(null).settings;
  }
}
const resolveTheme = (theme: ThemePref, dark: boolean) =>
  theme === 'system' ? (dark ? 'dark' : 'light') : theme;
export function applyInitialTheme() {
  document.documentElement.dataset.theme = resolveTheme(
    metadata().theme,
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
}
export function usePreferences(showToast: (message: string) => void) {
  const [settings, setSettings] = useState(metadata);
  const [storageState, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const reload = useCallback(async () => {
    setState((state) => (state === 'ready' ? 'ready' : 'loading'));
    try {
      setSettings(await loadPreferences(localStorage, presetVault));
      setState('ready');
    } catch {
      setState('failed');
    }
  }, []);
  useEffect(() => {
    void reload();
    const changed = (e: StorageEvent) => {
      if (e.key === settingsKey || e.key === null) void reload();
    };
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const theme = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', theme);
    window.addEventListener('storage', changed);
    return () => {
      mq.removeEventListener('change', theme);
      window.removeEventListener('storage', changed);
    };
  }, [reload]);
  const resolvedTheme = resolveTheme(settings.theme, systemDark);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);
  async function save(next: Preferences, edits: Record<string, string> = {}, previous = settings) {
    if (storageState !== 'ready') throw new Error('请先完成本机配置迁移');
    const saved = await savePreferences(localStorage, presetVault, previous, next, edits);
    setSettings(saved);
    showToast('偏好设置已保存');
  }
  function activatePreset(id: string) {
    if (id === settings.activeId || !settings.presets.some((p) => p.id === id)) return;
    void save({ ...settings, activeId: id }).catch((e) =>
      showToast(e instanceof Error ? e.message : String(e)),
    );
  }
  function cycleTheme() {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    void save({ ...settings, theme: order[(order.indexOf(settings.theme) + 1) % 3] }).catch((e) =>
      showToast(String(e)),
    );
  }
  return {
    settings,
    settingsOpen,
    setSettingsOpen,
    resolvedTheme,
    saveSettings: save,
    activatePreset,
    cycleTheme,
    storageState,
    reload,
  };
}
