import { useEffect, useEffectEvent } from 'react';
import { openNewNativeWindow } from '../lib/fileIO';

interface AppCommands {
  preview?: () => void;
  inTauri: boolean;
  comparing: boolean;
  modalOpen: boolean;
  openSettings: () => void;
  goHome: () => void;
  openFile: () => void;
  paste: (text?: string, files?: File[]) => void;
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
    if (commands.modalOpen || document.querySelector('[aria-modal="true"]')) return;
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
    if (event.key === ' ' && commands.preview && !event.altKey && !event.metaKey && !event.ctrlKey &&
      !isEditable(event.target) && !(event.target instanceof Element &&
        event.target.closest('button,a,select,[role="menuitem"],[role="tab"],[role="switch"]'))) {
      event.preventDefault();
      if (!event.repeat) commands.preview();
      return;
    }
    if (isEditable(event.target) || !commands.comparing || !event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      commands.stepChange(event.key === 'ArrowDown' ? 1 : -1);
    }
  });

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (commands.modalOpen || isEditable(event.target)) return;
    const text = event.clipboardData?.getData('text/plain');
    const files = Array.from(event.clipboardData?.files ?? []);
    if (text?.trim() || files.length) {
      event.preventDefault();
      commands.paste(text, files);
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

  const openSettings = useEffectEvent(() => { if (!commands.modalOpen) commands.openSettings(); });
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
