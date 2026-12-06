import { useEffect, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { readTauriPath } from '../lib/fileIO';

function followedFiles(versions: DocumentVersion[]) {
  const files = new Map<string, DocumentVersion>();
  for (const version of versions) {
    if (version.path && version.file) files.set(version.path, version);
  }
  return files;
}

export function useFileRefresh(
  enabled: boolean,
  current: () => DocumentVersion[],
  replace: (versions: DocumentVersion[]) => void,
  notify: (message: string) => void,
) {
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) { setStatus(null); return; }
    let live = true, running = false, queued = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check(retry: boolean) {
      if (!live) return;
      if (running) { queued = true; return; }
      running = true;
      try {
        const watched = [...followedFiles(current())];
        const results = await Promise.allSettled(watched.map(([path, previous]) =>
          readTauriPath(path, message => { if (live && message) setStatus(message); }, previous)));
        if (!live) return;
        const versions = current();
        const followed = followedFiles(versions);
        const updates = new Map<string, DocumentVersion>();
        const errors: string[] = [];
        for (const [i, result] of results.entries()) {
          const [path, previous] = watched[i];
          const latest = followed.get(path);
          // An append, a new comparison, or another read can supersede this slot.
          if (latest?.id !== previous.id || latest.file !== previous.file) continue;
          if (result.status === 'rejected') {
            const reason = result.reason;
            errors.push(`「${previous.name}」已保留上次内容 · ${reason instanceof Error ? reason.message : String(reason)}`);
          } else if (result.value !== previous) {
            updates.set(previous.id, result.value);
          }
        }
        if (updates.size) {
          replace(versions.map(v => updates.get(v.id) ?? v));
          notify(`已刷新 ${[...updates.values()].map(v => '「' + v.name + '」').join('、')}`);
        }
        setStatus(errors.length ? errors.join(' / ') : null);
        // An atomic save can briefly remove the path. Also catch saves made during long parsing.
        if (retry && (errors.length || updates.size)) {
          clearTimeout(timer);
          timer = setTimeout(() => void check(false), 650);
        }
      } finally {
        running = false;
        if (queued && live) { queued = false; schedule(); }
      }
    }
    function schedule() {
      if (!live) return;
      clearTimeout(timer);
      timer = setTimeout(() => void check(true), 120);
    }
    const subscription = import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().onFocusChanged(e => { if (e.payload) schedule(); }))
      .catch(() => undefined);
    window.addEventListener('focus', schedule);
    schedule(); // A file may have changed while the user was still filling the other slots.
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener('focus', schedule);
      void subscription.then(stop => stop?.());
    };
  }, [enabled, current, replace, notify]);
  return enabled ? status : null;
}
