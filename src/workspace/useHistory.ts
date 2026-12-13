import { useEffect, useRef, useState } from 'react';
import { historyKey, loadRecent, recentEntry, remember, type HistoryEntry } from '../lib/history';
import type { FolderPair } from '../lib/importSources';
import type { Comparison } from './useComparison';
import { forgetReviews } from '../lib/journal';
import { RECENT_PRESETS } from '../lib/sampleData';

function read(fallback: HistoryEntry[] = []) {
  try {
    return loadRecent(localStorage.getItem(historyKey));
  } catch {
    return fallback;
  }
}
export function useHistory(c: Comparison, folders: FolderPair | null) {
  const [entries, setEntries] = useState(() => read());
  const memory = useRef(entries);
  function update(fn: (list: HistoryEntry[]) => HistoryEntry[]) {
    function write() {
      const next = fn(read(memory.current));
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {
        /* session display still works */
      }
      memory.current = next;
      setEntries(next);
    }
    if (navigator.locks) void navigator.locks.request(historyKey, write);
    else write();
  }
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === historyKey) setEntries(read());
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const { view, sources, currentMode, baseId } = c;
  const leftId = c.leftVer?.id,
    rightId = c.rightVer?.id;
  useEffect(() => {
    if (view === 'folder' && folders) {
      const entry = recentEntry(
        folders.map((f) => ({ ...f, family: 'folder' })),
        'folder',
      );
      update((list) => remember(list, entry));
    } else if (
      view === 'compare' &&
      sources.length >= 2 &&
      !RECENT_PRESETS.some(
        (p) => p.versions.every((v, i) => sources[i]?.id === v.id) && p.versions.length === sources.length,
      )
    ) {
      const index = (id?: string) => sources.findIndex((v) => v.id === id);
      const entry = recentEntry(sources, currentMode, Date.now(), {
        left: index(leftId),
        right: index(rightId),
        base: index(baseId),
      });
      update((list) => remember(list, entry));
    }
  }, [view, sources, currentMode, folders, leftId, rightId, baseId]);
  return {
    entries,
    remove: (id: string) => update((list) => { forgetReviews(id); return list.filter((e) => e.id !== id); }),
    clear: () => update(() => { forgetReviews(); return []; }),
  };
}
