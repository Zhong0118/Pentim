import { useEffect, useEffectEvent } from 'react';
import { openNewNativeWindow } from '../lib/fileIO';

interface AppCommands {
  inTauri: boolean;
  comparing: boolean;
  settingsOpen: boolean;
  openSettings: () => void;
  goHome: () => void;
  openFile: () => void;
  paste: (text?: string, images?: File[]) => void;
  stepChange: (delta: 1 | -1) => void;
  showToast: (message: string) => void;
}

function isEditable(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

export function useAppCommands(commands: AppCommands) {
  const { inTauri } = commands;
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (commands.settingsOpen) return;
    if (event.metaKey || event.ctrlKey) {
      switch (event.key.toLowerCase()) {
        case ',':
          event.preventDefault();
          commands.openSettings();
          return;
        case 'n':
          event.preventDefault();
          commands.goHome();
          return;
        case 't':
          if (inTauri) {
            event.preventDefault();
            openNewNativeWindow().catch(() => commands.showToast('新建窗口失败'));
          }
          return;
        case 'o':
          event.preventDefault();
          commands.openFile();
          return;
      }
    }
    if (isEditable(event.target) || commands.settingsOpen || !commands.comparing || !event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      commands.stepChange(event.key === 'ArrowDown' ? 1 : -1);
    }
  });

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (commands.settingsOpen || isEditable(event.target)) return;
    const text = event.clipboardData?.getData('text/plain');
    const images = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
    if (text?.trim() || images.length) {
      event.preventDefault();
      commands.paste(text, images);
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  const openSettings = useEffectEvent(commands.openSettings);
  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    const subscription = import('@tauri-apps/api/event')
      .then(({ listen }) => listen('pentim://open-settings', () => {
        if (active) openSettings();
      }))
      .catch(() => undefined);
    return () => {
      active = false;
      void subscription.then(unlisten => unlisten?.());
    };
  }, [inTauri]);
}
