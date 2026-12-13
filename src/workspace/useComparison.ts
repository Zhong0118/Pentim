import type { HistorySelection } from '../lib/history';
import { usePdfRerun } from './usePdfRerun';
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  DefaultViews, DocumentVersion, FilterKind, ImageCompareMode, OverviewRow, TextCompareMode,
} from '../types/pentim';
import { computeOverview, overviewChangeIndex } from '../lib/comparison/overview';
import { computePairDiff } from '../lib/diffEngine';
import { sheetTextLines } from '../lib/comparison/workbook';
import { useWorkbookComparison } from './useWorkbookComparison';
import { usePageComparison } from './usePageComparison';
import { checkCompatibility, isPagedFormat } from '../lib/format';

import { restoreView, type viewLabels } from '../lib/preferences';

export function useComparison(showToast: (message: string) => void, defaults: DefaultViews) {
  const overviewScrollRef = useRef(0);
  const [view, setView] = useState<'home' | 'compare' | 'folder'>('home');
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const latestVersions = useRef(versions);
  const currentSources = useCallback(() => latestVersions.current, []);
  const replaceSources = useCallback((next: DocumentVersion[]) => {
    latestVersions.current = next;
    setVersions(next);
  }, []);
  const pdfRerun = usePdfRerun(latestVersions, setVersions, showToast);
  const [leftId, setLeftId] = useState('');
  const [rightId, setRightId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [textMode, setTextMode] = useState<TextCompareMode>('split');
  const [imageMode, setImageMode] = useState<ImageCompareMode>('curtain');
  const [ignoreSpace, setIgnoreSpace] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [changedLinesOnly, setChangedLinesOnly] = useState(false);
  const [syncScroll, setSyncScroll] = useState(true);
  const options = useMemo(() => ({ignoreSpace, ignoreCase}), [ignoreSpace,ignoreCase]);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [filter, setFilter] = useState<FilterKind>('all');
  const [requestedChangeIdx, setActiveChangeIdx] = useState(0);
  const [flashNonce, setFlashNonce] = useState(0);
  const [inspectorReveal, setInspectorReveal] = useState(0);
  const [overviewFocus,setOverviewFocus] = useState<{key:string;tick:number}>();
  const [selectedOvKey, setSelectedOvKey] = useState<string | null>(null);

  const [sourceMode, setSourceMode] = useState<DefaultViews['document']>('original');
  const [byAddress, setByAddress] = useState(false);
  const startCompareWith = useCallback((list: DocumentVersion[], saved?: string, selection?:HistorySelection) => {
    if (list.length < 2) return;
    const mismatch = checkCompatibility(list);
    if (mismatch) { showToast(mismatch); return; }
    if (!saved && !selection && list.length === latestVersions.current.length && list.every((v, i) => v === latestVersions.current[i])) {
      setView('compare');
      return;
    }
    const family = list[0].family;
    const mode = restoreView(family,list.length,defaults,saved);
    setIgnoreSpace(false); setIgnoreCase(false); setChangedLinesOnly(false); setSyncScroll(true);
    replaceSources(list);
    setLeftId(list[selection?.left ?? 0].id);
    setRightId(list[selection?.right ?? 1].id);
    setBaseId(list[selection?.base ?? 0].id);
    setFilter('all');
    setActiveChangeIdx(0);
    setSelectedOvKey(null);
    overviewScrollRef.current = 0;
    setTextMode(mode === 'ov' ? 'ov' : mode === 'uni' || mode === 'plain' ? 'uni' : 'split');
    setSourceMode(mode === 'redline' ? mode : mode === 'body' ? 'body' : mode === 'pixels' ? 'pixels' : 'original');
    setByAddress(mode === 'address');
    setImageMode(mode === 'split' || mode === 'pixel' ? mode : 'curtain');
    setView('compare');
  }, [defaults, showToast, replaceSources]);

  const appendVersions = useCallback((incoming: DocumentVersion[]) => {
    if (latestVersions.current.length + incoming.length > 5) { showToast('一组最多比较 5 个版本'); return; }
    const merged = [...latestVersions.current, ...incoming];
    const err = checkCompatibility(merged);
    if (err) {
      showToast(err);
      return;
    }
    replaceSources(merged);
    if (merged.length >= 3 && merged[0].family === 'text') {
      setTextMode('ov');
    }
    showToast(`已追加 ${incoming.length} 个版本`);
  }, [showToast, replaceSources]);

  const activeFamily = versions[0]?.family ?? 'text';
  const leftVer = versions.find((v) => v.id === leftId) ?? versions[0];
  const rightVer = versions.find((v) => v.id === rightId) ?? versions[1];

  const textOptions = activeFamily === 'text' || activeFamily === 'table' || sourceMode === 'body' ? options : undefined;
  const pageComparison = usePageComparison(view === 'compare' ? leftVer : undefined, rightVer, textOptions);

  const workbook = useWorkbookComparison(leftVer, rightVer, byAddress, options);
  const plainSheet = activeFamily === 'table' && textMode === 'uni' ? workbook.sheet : undefined;
  const tableText = useMemo(() => plainSheet && leftVer && rightVer ? [
    { id: JSON.stringify([leftVer.id, plainSheet.name]), lines: sheetTextLines(plainSheet.before) },
    { id: JSON.stringify([rightVer.id, plainSheet.name]), lines: sheetTextLines(plainSheet.after) },
  ] : undefined, [plainSheet, leftVer, rightVer]);
  const sectionNavigation = activeFamily === 'table' && !plainSheet ? workbook : isPagedFormat(activeFamily) ? pageComparison : null;

  const pairDiff = useMemo(() => {
    if (view !== 'compare') return null;
    if (tableText) return computePairDiff(tableText[0],tableText[1],textOptions);
    if (!leftVer?.lines || !rightVer?.lines) return null;
    return computePairDiff(leftVer, rightVer, textOptions);
  }, [view, leftVer, rightVer, tableText, textOptions]);

  const overview = useMemo(() => {
    if (view !== 'compare' || versions.length < 3 || !versions[0].lines) return null;
    return computeOverview(versions, baseId || versions[0].id);
  }, [view, versions, baseId]);

  const visibleChanges = useMemo(() => {
    if (!pairDiff) return [];
    return pairDiff.changes.filter((c) => filter === 'all' || c.kind === filter);
  }, [pairDiff, filter]);
  const activeChangeIdx = visibleChanges.find(c => c.index >= requestedChangeIdx)?.index ?? visibleChanges.at(-1)?.index ?? 0;

  const jumpToChange = useCallback(
    (changeIdx: number, flash = true) => {
      if (!pairDiff || pairDiff.changes.length === 0) return;
      const clamped = Math.max(0, Math.min(changeIdx, pairDiff.changes.length - 1));
      const target = pairDiff.changes[clamped];
      if (filter !== 'all' && target.kind !== filter) {
        setFilter('all');
      }
      setActiveChangeIdx(clamped);
      if (flash) setFlashNonce((n) => n + 1);
    },
    [pairDiff, filter],
  );

  const focusOverview = useCallback((key: string) => {
    setSelectedOvKey(key);
    setOverviewFocus(prev => ({key, tick: (prev?.tick ?? 0) + 1}));
  }, []);

  const stepChange = useCallback(
    (delta: 1 | -1) => {
      if (textMode === 'ov' && overview) {
        const changed = overview.rows.filter((r) => r.changed);
        if (changed.length === 0) return;
        const curIdx = selectedOvKey === null ? 0 : changed.findIndex((r) => r.key === selectedOvKey);
        const nextIdx =
          curIdx < 0
            ? delta > 0
              ? 0
              : changed.length - 1
            : Math.max(0, Math.min(changed.length - 1, curIdx + delta));
        focusOverview(changed[nextIdx].key);
        return;
      }

      if (visibleChanges.length === 0) return;
      const pos = visibleChanges.findIndex((c) => c.index === activeChangeIdx);
      const nextPos =
        pos < 0
          ? delta > 0
            ? 0
            : visibleChanges.length - 1
          : Math.max(0, Math.min(visibleChanges.length - 1, pos + delta));
      jumpToChange(visibleChanges[nextPos].index, true);
    },
    [textMode, overview, selectedOvKey, visibleChanges, activeChangeIdx, jumpToChange, focusOverview],
  );

  const handleSwapCompare = () => {
    setLeftId(rightId);
    setRightId(leftId);
    setFilter('all');
    setActiveChangeIdx(0);
    setFlashNonce((n) => n + 1);
    showToast('已交换左右版本');
  };

  const handleSelectSide = (side: 'L' | 'R', id: string) => {
    if (side === 'L') {
      if (id === rightId) setRightId(leftId);
      setLeftId(id);
    } else {
      if (id === leftId) setLeftId(rightId);
      setRightId(id);
    }
    setFilter('all');
    setActiveChangeIdx(0);
    setFlashNonce((n) => n + 1);
  };

  const handleJumpFromOverview = (targetVersionId: string, row?: OverviewRow) => {
    const baseVer = versions.find(v => v.id === baseId) ?? versions[0];
    const targetVer = versions.find(v => v.id === targetVersionId);
    if (!baseVer || !targetVer) return;

    let targetChangeIdx = 0;
    if (row) {
      let hit = overviewChangeIndex(row, targetVersionId, computePairDiff(baseVer, targetVer, textOptions));
      if (hit == null && (textOptions?.ignoreSpace || textOptions?.ignoreCase)) {
        // The overview includes exact changes, even when the pair was previously filtered.
        hit = overviewChangeIndex(row, targetVersionId, computePairDiff(baseVer, targetVer));
        if (hit != null) {
          setIgnoreSpace(false);
          setIgnoreCase(false);
          showToast('已恢复精确比较，显示所选改动');
        }
      }
      if (hit == null) return;
      targetChangeIdx = hit;
      setSelectedOvKey(row.key);
    }

    setLeftId(baseVer.id);
    setRightId(targetVer.id);
    setFilter('all');
    setActiveChangeIdx(targetChangeIdx);
    setTextMode('split');
    setFlashNonce((n) => n + 1);
  };

  // Compute toolbar pager text
  const pagerInfo = useMemo(() => {
    if (view !== 'compare' || activeFamily === 'image') {
      return { show: false, text: '—', canPrev: false, canNext: false };
    }
    if (textMode === 'ov' && overview) {
      const changed = overview.rows.filter((r) => r.changed);
      const pos = changed.findIndex((r) => r.key === selectedOvKey);
      return {
        show: changed.length > 0,
        text: `${pos >= 0 ? pos + 1 : 1} / ${changed.length}`,
        canPrev: pos > 0,
        canNext: changed.length > 1 && pos < changed.length - 1,
      };
    }
    const pos = visibleChanges.findIndex((c) => c.index === activeChangeIdx);
    return {
      show: true,
      text: `${pos < 0 ? '–' : pos + 1} / ${visibleChanges.length}`,
      canPrev: pos > 0,
      canNext: visibleChanges.length > 0 && (pos < 0 || pos < visibleChanges.length - 1),
    };
  }, [view, activeFamily, textMode, overview, selectedOvKey, visibleChanges, activeChangeIdx]);

  const selectedOverviewRow = useMemo(() => {
    if (!overview) return null;
    return (
      overview.rows.find((r) => r.key === selectedOvKey) ??
      overview.rows.find((r) => r.changed) ??
      null
    );
  }, [overview, selectedOvKey]);

  function selectBase(id: string) {
    setBaseId(id);
    setSelectedOvKey(null);
    overviewScrollRef.current = 0;
  }

  function changeTextMode(mode: TextCompareMode) {
    setTextMode(mode);
    if (mode !== 'ov') setFlashNonce(n => n + 1);
  }

  function changeFilter(next: FilterKind) {
    setFilter(next);
    const visible = pairDiff?.changes.filter(c => next === 'all' || c.kind === next);
    if (visible?.length && !visible.some(c => c.index === activeChangeIdx)) {
      setActiveChangeIdx(visible[0].index);
      setFlashNonce(n => n + 1);
    }
  }

  const currentMode: keyof typeof viewLabels = activeFamily === 'image' ? imageMode : activeFamily === 'table' ? textMode === 'uni' ? 'plain' : byAddress ? 'address' : 'aligned' : activeFamily === 'text' ? textMode : sourceMode;
  return {
    options, changedLinesOnly, setChangedLinesOnly, syncScroll, setSyncScroll,
    setIgnoreSpace(value: boolean) { setIgnoreSpace(value); setActiveChangeIdx(0); setFilter('all'); },
    setIgnoreCase(value: boolean) { setIgnoreCase(value); setActiveChangeIdx(0); setFilter('all'); },
    pdfRerun, sourceMode, setSourceMode, byAddress, setByAddress,
    view, showFolder: () => setView('folder'), goHome: (keepFiles = false) => {
      if (!keepFiles) { latestVersions.current = []; setVersions([]); }
      setView('home');
    }, startCompareWith, appendVersions,
    sources: versions, currentMode, currentSources, replaceSources,
    versions, leftVer, rightVer, baseId, activeFamily, selectBase,
    handleSelectSide, handleSwapCompare, handleJumpFromOverview,
    textMode, changeTextMode, imageMode, setImageMode, onlyChanged, setOnlyChanged,
    overviewFocus, focusOverview,
    tableText, pairDiff, overview, selectedOverviewRow, setSelectedOvKey, overviewScrollRef,
    filter, changeFilter, activeChangeIdx, flashNonce, jumpToChange, pageComparison,
    inspectorReveal, selectFromWord(index: number) {
      jumpToChange(index, false);
      setInspectorReveal(n => n + 1);
    },
    workbook: {...workbook, selectSheet(name:string) {
      workbook.selectSheet(name);
      setActiveChangeIdx(0);
      setFilter('all');
    }},
    stepChange: sectionNavigation?.stepChange ?? stepChange,
    pagerInfo: sectionNavigation?.pagerInfo ?? pagerInfo,
  };
}

export type Comparison = ReturnType<typeof useComparison>;
