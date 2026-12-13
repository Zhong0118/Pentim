import { useEffect, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { readTauriPath } from '../lib/fileIO';
import { scheduleRefresh } from './focusRefresh';

function followedFiles(versions: DocumentVersion[]) {
  const files = new Map<string, DocumentVersion>();
  for (const version of versions) {
    if (version.path && version.file && !version.snapshot) files.set(version.path, version);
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
    return scheduleRefresh(async isCurrent => {
      const watched = [...followedFiles(current())];
      const results = await Promise.allSettled(watched.map(([path, previous]) =>
        readTauriPath(path, message => { if (isCurrent() && message) setStatus(message); }, previous)));
      if (!isCurrent()) return;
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
      // Also check for a newer save after a long parse.
      return errors.length > 0 || updates.size > 0;
    }).stop;
  }, [enabled, current, replace, notify]);
  return enabled ? status : null;
}
