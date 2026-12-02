import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { createPastedVersion, pickLocalFilesTauri, readBrowserFile, readTauriPath } from '../lib/fileIO';
import { checkCompatibility } from '../lib/format';
import { SAMPLE_VERSIONS } from '../lib/sampleData';
import { categoryOf, type Category, categories } from '../lib/categories';
import type { Comparison } from './useComparison';

type HomeSlot = 'a' | 'b' | 'extra';
type ImportTarget = HomeSlot | 'append-compare';

export function useVersionImport(
  inTauri: boolean,
  { view, versions, appendVersions }: Pick<Comparison, 'view' | 'versions' | 'appendVersions'>,
  showToast: (message: string) => void,
) {
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const tickets = useRef(new Map<string, number>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingSlotRef = useRef<ImportTarget>('a');
  const [category, setCategory] = useState<Category>('text');
  const categoryRef = useRef(category);
  function selectCategory(key: Category) { categoryRef.current = key; setCategory(key); }
  type Draft = { a: DocumentVersion | null; b: DocumentVersion | null; extra: DocumentVersion[] };
  const empty: Draft = { a: null, b: null, extra: [] };
  const [drafts, setDrafts] = useState<Partial<Record<Category, Draft>>>({});
  const { a: slotA, b: slotB, extra: extras } = drafts[category] ?? empty;

  const stagedVersions = useMemo(
    () => [slotA, slotB, ...extras].filter(Boolean) as DocumentVersion[],
    [slotA, slotB, extras],
  );
  const compatibilityError = useMemo(
    () => checkCompatibility(stagedVersions),
    [stagedVersions],
  );

  const nextHomeSlot: HomeSlot = !slotA ? 'a' : !slotB ? 'b' : 'extra';
  const nextTarget = view === 'compare' ? 'append-compare' : nextHomeSlot;

  const applyIngested = useCallback((target: ImportTarget, incoming: DocumentVersion[], origin: Category) => {
    if (!incoming.length) return;
    if (target === 'append-compare') { appendVersions(incoming); return; }
    const group = categoryOf(incoming[0].family);
    if (incoming.some(v => categoryOf(v.family) !== group)) { showToast('请一次导入同一类型的版本'); return; }
    if (categoryRef.current === origin) selectCategory(group);
    setDrafts(prev => {
      const draft = prev[group] ?? { a: null, b: null, extra: [] };
      let next;
      if (incoming.length > 1 && target === 'extra' && (draft.a || draft.b)) {
        next = { ...draft, extra: [...draft.extra, ...incoming].slice(0, 3) };
      } else if (incoming.length > 1) next = { a: incoming[0], b: incoming[1], extra: incoming.slice(2, 5) };
      else {
        const slot = group === origin ? target : !draft.a ? 'a' : !draft.b ? 'b' : 'extra';
        next = { ...draft, [slot]: slot === 'extra' ? [...draft.extra, incoming[0]].slice(0, 3) : incoming[0] };
      }
      return { ...prev, [group]: next };
    });
  }, [appendVersions, showToast]);

  const load = useCallback(async (target: ImportTarget, read: () => Promise<DocumentVersion[]>) => {
    const key = category + '/' + target;
    const id = (tickets.current.get(key) ?? 0) + 1;
    tickets.current.set(key, id);
    setPending(n => n + 1);
    try {
      const incoming = await read();
      if (tickets.current.get(key) === id) applyIngested(target, incoming, category);
    } catch (err) {
      if (tickets.current.get(key) === id) showToast(err instanceof Error ? err.message : String(err));
    } finally { setPending(n => n - 1); }
  }, [category, applyIngested, showToast]);

  const openFilePicker = useCallback(
    async (target: ImportTarget) => {
      const extensions = categories[target === 'append-compare' ? categoryOf(versions[0].family) : category].extensions;
      if (inTauri) {
        await load(target, () => pickLocalFilesTauri(target !== 'a' && target !== 'b', setOcrProgress, extensions));
        return;
      }
      pendingSlotRef.current = target;
      if (fileInputRef.current) {
        fileInputRef.current.accept = extensions;
        fileInputRef.current.multiple = target !== 'a' && target !== 'b';
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
    },
    [inTauri, load, category, versions],
  );

  async function readFiles(target: ImportTarget, files: FileList | null) {
    if (!files?.length) return;
    const selected = [...files];
    await load(target, () => Promise.all(selected.map(file => readBrowserFile(file, setOcrProgress))));
  }

  const onNativeDrop = useEffectEvent(async (paths: string[], position: {x: number; y: number}) => {
    if (view === 'home' && category === 'folder') return;
    const hit = document.elementFromPoint(position.x / window.devicePixelRatio, position.y / window.devicePixelRatio);
    const slot = hit?.closest<HTMLElement>('[data-import-slot]')?.dataset.importSlot;
    const target = view === 'home' && (slot === 'a' || slot === 'b') ? slot : nextTarget;
    await load(target, () => Promise.all(paths.map(path => readTauriPath(path, setOcrProgress))));

  });

  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    const subscription = import('@tauri-apps/api/webview')
      .then(({ getCurrentWebview }) => getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (active && payload.type === 'drop' && payload.paths.length) onNativeDrop(payload.paths, payload.position);
      }))
      .catch(() => undefined);
    return () => {
      active = false;
      void subscription.then(unlisten => unlisten?.());
    };
  }, [inTauri]);

  const handlePasteText = useCallback(
    async (explicitText?: string) => {
      let text = explicitText;
      if (text == null) {
        try {
          text = await navigator.clipboard.readText();
        } catch {
          showToast('请直接按 ⌘V 粘贴剪贴板文本');
          return;
        }
      }
      if (!text?.trim()) {
        showToast('剪贴板里没有文本内容');
        return;
      }
      const next = view === 'compare' ? 'append-compare' : nextHomeSlot;
      applyIngested(next, [createPastedVersion(text, String.fromCharCode(65 + (view === 'compare' ? versions.length : stagedVersions.length)))], category);
    }, [view, versions.length, stagedVersions.length, category, nextHomeSlot, applyIngested, showToast],
  );

  const fillSampleSlot = (slot: HomeSlot) => {
    const usedIds = new Set(stagedVersions.map((v) => v.id));
    const next = SAMPLE_VERSIONS.find((v) => !usedIds.has(v.id));
    if (next) applyIngested(slot, [next], category);
  };

  function clearSlot(slot: 'a' | 'b' | number) {
    setDrafts(prev => {
      const draft = prev[category];
      if (!draft) return prev;
      return { ...prev, [category]: typeof slot === 'number'
        ? { ...draft, extra: draft.extra.filter((_, i) => i !== slot) } : { ...draft, [slot]: null } };
    });
  }

  function swapSlots() {
    setDrafts(prev => { const draft = prev[category]; return draft ? { ...prev, [category]: { ...draft, a: draft.b, b: draft.a } } : prev; });
  }

  return {
    category, selectCategory, loading: pending > 0, fileInputRef, slotA, slotB, extras, stagedVersions, compatibilityError, ocrProgress,
    clearSlot, swapSlots, fillSampleSlot, openFilePicker, handlePasteText,
    openNextFile: () => openFilePicker(nextTarget),
    onDropFiles: readFiles,
    onFileInput: (files: FileList | null) => readFiles(pendingSlotRef.current, files),
  };
}
