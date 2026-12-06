import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { compareFolders, type FolderRow } from '../lib/folders';
import type { FolderPair } from '../lib/importSources';
import { scheduleRefresh } from './focusRefresh';

type Listing = { sources: FolderPair; rows?: FolderRow[]; error?: string; busy: boolean };

export function useFolderRows(sources: FolderPair, initialRows: FolderRow[] | undefined, active: boolean) {
  const [listing, setListing] = useState<Listing>();
  const current = listing?.sources === sources ? listing : undefined;
  const rows = current?.rows ?? initialRows;
  const lastRows = useEffectEvent(() => rows);
  const hidden = useRef<FolderPair | null>(null);
  const retry = useRef<() => void>(() => {});
  const desktop = Boolean(sources[0].path && sources[1].path);
  const enabled = !desktop || active;
  useEffect(() => {
    if (!enabled) { hidden.current = sources; return; }
    let previous = lastRows();
    // History already validated its initial listing. Returning from a file needs a fresh one.
    const initial = previous === undefined || hidden.current === sources;
    hidden.current = null;
    const task = scheduleRefresh(async isCurrent => {
      setListing(old => ({ sources, rows: previous, busy: true, error: old?.sources === sources ? old.error : undefined }));
      try {
        const next = await compareFolders(...sources, previous);
        if (isCurrent()) {
          previous = next;
          setListing({ sources, rows: next, busy: false });
        }
      } catch (err) {
        if (isCurrent()) setListing({ sources, rows: previous, busy: false, error: String(err) });
        return true;
      }
    }, { onFocus: desktop, initial });
    retry.current = task.refresh;
    return task.stop;
  }, [sources, initialRows, enabled, desktop]);
  return { rows, error: current?.error, refreshing: !!current?.busy, retry: () => retry.current() };
}
