import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPastedVersion, pickLocalFilesTauri, readBrowserFile } from '../lib/fileIO';
import { compareFolders, type FolderRow, folderFromFiles, pickBrowserDirectory } from '../lib/folders';
import {
  asFile,
  asFolder,
  droppedSources,
  nativeSources,
  placeSources,
  removeSource,
  stagedComparison,
  type FolderPair,
  type Source,
  type Stage,
  type Target,
} from '../lib/importSources';
import { reopenRecent, type HistoryEntry } from '../lib/history';
import type { Comparison } from './useComparison';

export function useVersionImport(
  inTauri: boolean,
  comparison: Comparison,
  onFolders: (pair: FolderPair, rows?: FolderRow[]) => void,
  showToast: (message: string) => void,
) {
  const [stage, setStage] = useState<Stage>([null, null]);
  const draft = useRef(stage);
  const [busy, setBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);
  const [readError, setReadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null),
    directoryRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<Target>('next');
  const session = useRef({ queue: Promise.resolve(), pending: 0, failed: false });
  const restoring = useRef<typeof session.current | null>(null);
  function set(next: Stage) {
    draft.current = next;
    setStage(next);
  }
  function reset() {
    session.current = { queue: Promise.resolve(), pending: 0, failed: false };
    set([null, null]);
    setReadError('');
    setBusy(false);
    setOcrProgress(null);
  }

  function enterIfReady(next: Stage) {
    const ready = stagedComparison(next);
    if (ready.files) comparison.startCompareWith(ready.files);
    else if (ready.folders) onFolders(ready.folders);
  }

  // Serialize placement (including slow OCR) in gesture order, then route once per batch.
  function ingest(target: Target, read: (progress: (message: string | null) => void) => Promise<Source[]>) {
    if (restoring.current === session.current) return;
    const appending = comparison.view === 'compare';
    const batch = session.current;
    if (!batch.pending) {
      batch.failed = false;
      setReadError('');
    }
    batch.pending++;
    setBusy(true);
    const reading = read((message) => {
      if (session.current === batch) setOcrProgress(message);
    }).then(
      (items) => ({ items }),
      (reason: unknown) => ({ reason }),
    );
    batch.queue = batch.queue.then(async () => {
      const result = await reading;
      if (session.current !== batch) return;
      try {
        if ('reason' in result) throw result.reason;
        if (result.items.length) {
          if (appending) {
            if (result.items.some((s) => s.kind === 'folder')) throw new Error('文件比较中只能追加文件');
            comparison.appendVersions(result.items.flatMap((s) => (s.kind === 'file' ? [s.value] : [])));
          } else {
            set(placeSources(draft.current, result.items, target));
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        batch.failed = true;
        if (!appending) setReadError(message);
        else showToast(message);
      } finally {
        if (--batch.pending === 0) {
          setBusy(false);
          setOcrProgress(null);
          if (!batch.failed && !appending) enterIfReady(draft.current);
        }
      }
    });
  }

  function openFiles(target: Target = 'next') {
    targetRef.current = target;
    if (inTauri) ingest(target, async (progress) => (await pickLocalFilesTauri(true, progress)).map(asFile));
    else if (fileInputRef.current) {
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
    ingest(target, async (progress) => {
      if (inTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const selected = await open({ directory: true, multiple: true });
        return selected ? nativeSources(Array.isArray(selected) ? selected : [selected], progress) : [];
      }
      try {
        const folder = await pickBrowserDirectory();
        return folder ? [asFolder(folder)] : [];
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
  function paste(text?: string, images?: File[]) {
    if (comparison.view === 'folder') return;
    ingest('next', async () => {
      let files = images ?? [];
      if (text === undefined && !files.length) {
        try {
          if (navigator.clipboard.read) {
            const items = await navigator.clipboard.read();
            for (const item of items) {
              const type = item.types.find((mime) => mime.startsWith('image/'));
              if (type)
                files = [
                  ...files,
                  new File([await item.getType(type)], '粘贴图片.' + type.split('/')[1], { type }),
                ];
              else if (!text && item.types.includes('text/plain'))
                text = await (await item.getType('text/plain')).text();
            }
          } else text = await navigator.clipboard.readText();
        } catch {
          throw new Error('请按 ⌘V 粘贴文本或图片');
        }
      }
      if (files.length) return Promise.all(files.map(async (f) => asFile(await readBrowserFile(f))));
      if (!text?.trim()) throw new Error('剪贴板里没有文本或图片');
      const i = comparison.view === 'compare' ? comparison.versions.length : draft.current[0] ? 1 : 0;
      return [asFile(createPastedVersion(text, String.fromCharCode(65 + i)))];
    });
  }
  const onNativeDrop = useEffectEvent((paths: string[], position: { x: number; y: number }) => {
    const el = document.elementFromPoint(position.x / devicePixelRatio, position.y / devicePixelRatio);
    if (comparison.view === 'folder' || document.querySelector('[aria-modal=true]')) return;
    const slot = el?.closest<HTMLElement>('[data-import-slot]')?.dataset.importSlot;
    const target = slot === 'a' || slot === 'b' ? slot : slot ? Number(slot) : 'next';
    ingest(target, (progress) => nativeSources(paths, progress));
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
    async reopen(entry: HistoryEntry) {
      if (busy || session.current.pending) return;
      const batch = session.current;
      restoring.current = batch;
      batch.pending++;
      setBusy(true);
      setReadError('');
      try {
        const items = await reopenRecent(entry, inTauri, paths => nativeSources(paths, message => {
          if (batch === session.current) setOcrProgress(message);
        }));
        if (batch !== session.current) return;
        const ready = stagedComparison(items);
        if (ready.error) throw new Error(ready.error);
        if (ready.files) comparison.startCompareWith(ready.files, entry.view, entry.selection);
        else if (ready.folders) {
          const rows = await compareFolders(...ready.folders);
          if (batch === session.current) onFolders(ready.folders,rows);
        }
      } catch (err) {
        if (batch === session.current) setReadError(err instanceof Error ? err.message : String(err));
      } finally {
        if (restoring.current === batch) restoring.current = null;
        if (batch === session.current) { batch.pending--; setBusy(false); setOcrProgress(null); }
      }
    },
    busy,
    ocrProgress,
    error: readError || stagedComparison(stage).error,
    fileInputRef,
    directoryRef,
    reset,
    openFiles,
    openFolder,
    paste,
    clear(i: number) {
      const next = removeSource(draft.current, i);
      set(next);
      setReadError('');
      enterIfReady(next);
    },
    swap() {
      const [a, b, ...extra] = draft.current;
      set([b, a, ...extra]);
    },
    drop(target: Target, transfer: DataTransfer) {
      if (!inTauri) ingest(target, (progress) => droppedSources(transfer, progress));
    },
    fileInput(files: FileList | null) {
      if (files?.length)
        ingest(targetRef.current, (progress) =>
          Promise.all(Array.from(files, async (f) => asFile(await readBrowserFile(f, progress)))),
        );
    },
    folderInput(files: FileList | null) {
      const folder = files && folderFromFiles(files);
      if (folder) ingest(targetRef.current, async () => [asFolder(folder)]);
    },
  };
}
