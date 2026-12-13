import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { capture, readSnapshot } from '../lib/timeline';
import { readTauriPath } from '../lib/fileIO';
import { matchingExtensions } from '../lib/format';
import { clipboardCandidates } from '../lib/clipboardImport';
import { compareFolders, type FolderRow, pickBrowserDirectory } from '../lib/folders';
import {
  asFile,
  asFolder,
  directoryCandidates,
  droppedCandidates,
  fileCandidate,
  nativeCandidates,
  pickNativeCandidates,
  readImport,
  placeSources,
  removeSource,
  stagedComparison,
  type FolderPair,
  type ImportCandidate,
  type Stage,
  type Target,
} from '../lib/importSources';
import { reopenRecent, type HistoryEntry } from '../lib/history';
import type { Comparison } from './useComparison';

export function useVersionImport(
  inTauri: boolean,
  comparison: Comparison,
  onFolders: (pair: FolderPair, rows?: FolderRow[]) => void,
  onError: (message: string) => void,
  leaveFolder: () => void,
) {
  const [stage, setStage] = useState<Stage>([null, null]);
  const draft = useRef(stage);
  const [busy, setBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null),
    directoryRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<Target>('next');
  const session = useRef({ queue: Promise.resolve(), pending: 0, awaitingDismissal: false });
  const restoring = useRef<typeof session.current | null>(null);
  function set(next: Stage) {
    draft.current = next;
    setStage(next);
  }
  function reset(next: Stage = [null, null]) {
    session.current = { queue: Promise.resolve(), pending: 0, awaitingDismissal: false };
    set(next);
    setBusy(false);
    setOcrProgress(null);
  }

  function enterIfReady(next: Stage) {
    const ready = stagedComparison(next);
    if (ready.files) comparison.startCompareWith(ready.files);
    else if (ready.folders) {
      onFolders(ready.folders);
      set([null, null]);
    }
  }

  // Capture picker/drop handles within the gesture. Only the head of the queue may read content.
  function ingest(target: Target, prepare: () => ImportCandidate[] | Promise<ImportCandidate[]>) {
    const batch = session.current;
    if (restoring.current === batch) return;
    const appending = comparison.view === 'compare';
    batch.pending++;
    setBusy(true);
    const prepared = (async () => prepare())().then(
      candidates => ({ candidates }),
      (reason: unknown) => ({ reason }),
    );
    batch.queue = batch.queue.then(async () => {
      const result = await prepared;
      if (session.current !== batch) return;
      let reading = true;
      try {
        if ('reason' in result) throw result.reason;
        if (!result.candidates.length) return;
        const slots = appending ? comparison.currentSources().map(asFile) : draft.current;
        const items = await readImport(slots, target, result.candidates, message => {
          if (reading && session.current === batch) setOcrProgress(message);
        }, appending);
        if (session.current !== batch) return;
        if (appending) {
          comparison.appendVersions(items.flatMap(s => s.kind === 'file' ? [s.value] : []));
        } else {
          if (comparison.view === 'folder') leaveFolder();
          set(placeSources(draft.current, items, target));
        }
      } catch (err) {
        if (session.current === batch) {
          batch.awaitingDismissal = true;
          onError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        reading = false;
        if (--batch.pending === 0 && session.current === batch) {
          setBusy(false);
          setOcrProgress(null);
          if (!batch.awaitingDismissal && !appending) enterIfReady(draft.current);
        }
      }
    });
  }

  function openFiles(target: Target = 'next') {
    targetRef.current = target;
    const slots = comparison.view === 'compare' ? comparison.currentSources().map(asFile) : draft.current;
    const replacing = target === 'a' ? 0 : target === 'b' ? 1 : target;
    const other = slots.find((slot, index) => index !== replacing && slot?.kind === 'file');
    const peer = other?.kind === 'file' ? other.value : undefined;
    if (inTauri) ingest(target, () => pickNativeCandidates(false, peer));
    else if (fileInputRef.current) {
      fileInputRef.current.accept = peer ? matchingExtensions(peer).map(ext => '.' + ext).join(',') : '';
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  function openFolder(target: Target = 'next') {
    targetRef.current = target;
    const fallback = () => {
      if (directoryRef.current) {
        directoryRef.current.value = '';
        directoryRef.current.click();
      }
    };
    if (!inTauri && !('showDirectoryPicker' in window)) {
      fallback();
      return;
    }
    ingest(target, async () => {
      if (inTauri) return pickNativeCandidates(true);
      try {
        const folder = await pickBrowserDirectory();
        return folder ? [{ kind: 'folder', read: async () => asFolder(await folder()) }] : [];
      } catch (e) {
        if (e instanceof DOMException && e.name === 'SecurityError') {
          fallback();
          return [];
        }
        if (e instanceof DOMException && e.name === 'AbortError') return [];
        throw e;
      }
    });
  }
  function paste(text?: string, files?: File[]) {
    if (comparison.view === 'folder') return;
    ingest('next', () => clipboardCandidates(() => {
      const free = draft.current.indexOf(null);
      const index = comparison.view === 'compare' ? comparison.currentSources().length : free >= 0 ? free : draft.current.length;
      return String.fromCharCode(65 + index);
    }, text, files));
  }
  const onNativeDrop = useEffectEvent((paths: string[], position: { x: number; y: number }) => {
    const el = document.elementFromPoint(position.x / devicePixelRatio, position.y / devicePixelRatio);
    if (comparison.view === 'folder' || document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
    const slot = el?.closest<HTMLElement>('[data-import-slot]')?.dataset.importSlot;
    const target = slot === 'a' || slot === 'b' ? slot : slot ? Number(slot) : 'next';
    ingest(target, () => nativeCandidates(paths));
  });
  useEffect(() => {
    if (!inTauri) return;
    let live = true;
    const subscription = import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (live && payload.type === 'drop') onNativeDrop(payload.paths, payload.position);
      }),
    );
    return () => {
      live = false;
      void subscription.then((stop) => stop()).catch(() => {});
    };
  }, [inTauri]);
  return {
    stage,
    resume: () => enterIfReady(draft.current),
    async trackFile() {
      const items = draft.current.filter(Boolean);
      const first = items[0];
      if (busy || items.length !== 1 || first?.kind !== 'file' || !first.value.path) return;
      const batch = session.current;
      setBusy(true);
      try {
        const snapshot = await capture(first.value);
        if (batch === session.current) comparison.startCompareWith([
          { ...first.value, snapshot }, { ...first.value, id: crypto.randomUUID() },
        ]);
      } catch (error) {
        if (batch === session.current) onError('无法保存跟踪起点 · ' + String(error));
      } finally {
        if (batch === session.current) setBusy(false);
      }
    },
    dismissError() {
      const batch = session.current;
      if (!batch.awaitingDismissal) return;
      batch.awaitingDismissal = false;
      if (comparison.view === 'home' && !batch.pending) enterIfReady(draft.current);
    },
    async reopen(entry: HistoryEntry) {
      if (busy || session.current.pending) return;
      const batch = session.current;
      restoring.current = batch;
      batch.pending++;
      setBusy(true);
      try {
        if (inTauri && entry.versions.some(v => v.snapshot)) {
          const versions = await Promise.all(entry.versions.map(async v => {
            if (v.snapshot) return readSnapshot(v.snapshot, v.path);
            if (v.path) return readTauriPath(v.path);
            throw new Error('这组比较包含未保存的版本，请重新选择');
          }));
          if (batch === session.current) comparison.startCompareWith(versions, entry.view, entry.selection);
          return;
        }
        const items = await reopenRecent(entry, inTauri, async paths => readImport([], 'next', await nativeCandidates(paths), message => {
          if (batch === session.current) setOcrProgress(message);
        }));
        if (batch !== session.current) return;
        const ready = stagedComparison(items);
        if (ready.error) throw new Error(ready.error);
        if (ready.files) comparison.startCompareWith(ready.files, entry.view, entry.selection);
        else if (ready.folders) {
          const rows = await compareFolders(...ready.folders);
          if (batch === session.current) {
            onFolders(ready.folders, rows);
            set([null, null]);
          }
        }
      } catch (err) {
        if (batch === session.current) onError(err instanceof Error ? err.message : String(err));
      } finally {
        if (restoring.current === batch) restoring.current = null;
        if (batch === session.current) { batch.pending--; setBusy(false); setOcrProgress(null); }
      }
    },
    busy,
    ocrProgress,
    error: stagedComparison(stage).error,
    fileInputRef,
    directoryRef,
    reset,
    openFiles,
    openFolder,
    paste,
    clear(i: number) {
      const next = removeSource(draft.current, i);
      set(next);
      enterIfReady(next);
    },
    swap() {
      const [a, b, ...extra] = draft.current;
      set([b, a, ...extra]);
    },
    drop(target: Target, transfer: DataTransfer) {
      if (!inTauri) ingest(target, () => droppedCandidates(transfer));
    },
    fileInput(files: FileList | null) {
      if (files?.length) ingest(targetRef.current, () => Array.from(files, fileCandidate));
    },
    folderInput(files: FileList | null) {
      if (files?.length) ingest(targetRef.current, () => directoryCandidates(files));
    },
  };
}
