import type { HistorySelection } from '../lib/history';
import { usePdfRerun } from './usePdfRerun';
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  DefaultViews, DocumentVersion, FilterKind, ImageCompareMode, OverviewRow, TextCompareMode,
} from '../types/pentim';
import { computeOverview, computePairDiff } from '../lib/diffEngine';
import { sheetTextLines } from '../lib/comparison/workbook';
import { useWorkbookComparison } from './useWorkbookComparison';
import { usePageComparison } from './usePageComparison';
import { checkCompatibility, comparisonVersions, usesMixedBody, isPagedFormat } from '../lib/format';

import { restoreView, type viewLabels } from '../lib/preferences';

export function useComparison(showToast: (message: string) => void, defaults: DefaultViews) {
  const overviewScrollRef = useRef(0);
  const [view, setView] = useState<'home' | 'compare' | 'folder'>('home');
  const [sources, setVersions] = useState<DocumentVersion[]>([]);
  const latestVersions = useRef(sources);
  const pdfRerun = usePdfRerun(latestVersions, setVersions, showToast);
  const versions = useMemo(() => comparisonVersions(sources), [sources]);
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
  const [activeChangeIdx, setActiveChangeIdx] = useState(0);
  const [flashNonce, setFlashNonce] = useState(0);
  const [selectedOvKey, setSelectedOvKey] = useState<string | null>(null);

  const [sourceMode, setSourceMode] = useState<DefaultViews['document']>('original');
  const [byAddress, setByAddress] = useState(false);
  const startCompareWith = useCallback((list: DocumentVersion[], saved?: string, selection?:HistorySelection) => {
    if (list.length < 2) return;
    const family = usesMixedBody(list) ? 'text' : list[0].family;
    const mode = restoreView(family,list.length,defaults,saved);
    setIgnoreSpace(false); setIgnoreCase(false); setChangedLinesOnly(false); setSyncScroll(true);
    latestVersions.current = list;
    setVersions(list);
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
  }, [defaults]);

  const appendVersions = useCallback((incoming: DocumentVersion[]) => {
    if (latestVersions.current.length + incoming.length > 5) { showToast('一组最多比较 5 个版本'); return; }
    const merged = [...latestVersions.current, ...incoming];
    const err = checkCompatibility(merged);
    if (err) {
      showToast(err);
      return;
    }
    latestVersions.current = merged;
    setVersions(merged);
    if (merged.length >= 3 && (merged[0].family === 'text' || usesMixedBody(merged))) {
      setTextMode('ov');
    }
    showToast(`已追加 ${incoming.length} 个版本`);
  }, [showToast]);

  const activeFamily = versions[0]?.family ?? 'text';
  const leftVer = versions.find((v) => v.id === leftId) ?? versions[0];
  const rightVer = versions.find((v) => v.id === rightId) ?? versions[1];

  const textOptions = activeFamily === 'text' || activeFamily === 'table' || sourceMode === 'body' ? options : undefined;
  const pageComparison = usePageComparison(leftVer, rightVer, textOptions);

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
        setSelectedOvKey(changed[nextIdx].key);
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
    [textMode, overview, selectedOvKey, visibleChanges, activeChangeIdx, jumpToChange],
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

  const handleJumpFromOverview = (
    targetVersionId: string,
    row?: OverviewRow,
    insertText?: string,
  ) => {
    const baseVer = versions.find((v) => v.id === baseId) ?? versions[0];
    const targetVer = versions.find((v) => v.id === targetVersionId);
    if (!baseVer || !targetVer) return;

    const computed = computePairDiff(baseVer, targetVer, options);
    let targetChangeIdx = 0;

    if (row) {
      if (row.type === 'line') {
        const hit = computed.rows.find((r) => r.leftIdx === row.baseLineIdx && r.changeIdx != null);
        if (hit && hit.changeIdx != null) targetChangeIdx = hit.changeIdx;
      } else if (insertText) {
        // Match insertion near row.baseLineIdx so duplicate lines don't jump to the wrong block
        let lastBase = -1;
        for (const r of computed.rows) {
          if (r.leftIdx != null) lastBase = r.leftIdx;
          if (
            r.kind === 'a' &&
            r.rightIdx != null &&
            lastBase === row.baseLineIdx &&
            (targetVer.lines ?? [])[r.rightIdx] === insertText &&
            r.changeIdx != null
          ) {
            targetChangeIdx = r.changeIdx;
            break;
          }
        }
      }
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
    }
  }

  const currentMode: keyof typeof viewLabels = activeFamily === 'image' ? imageMode : activeFamily === 'table' ? textMode === 'uni' ? 'plain' : byAddress ? 'address' : 'aligned' : activeFamily === 'text' ? textMode : sourceMode;
  return {
    options, changedLinesOnly, setChangedLinesOnly, syncScroll, setSyncScroll,
    setIgnoreSpace(value: boolean) { setIgnoreSpace(value); setActiveChangeIdx(0); setFilter('all'); },
    setIgnoreCase(value: boolean) { setIgnoreCase(value); setActiveChangeIdx(0); setFilter('all'); },
    pdfRerun, sourceMode, setSourceMode, byAddress, setByAddress,
    view, showFolder: () => setView('folder'), goHome: () => { latestVersions.current = []; setVersions([]); setView('home'); }, startCompareWith, appendVersions,
    sources, currentMode, currentSources: () => latestVersions.current,
    versions, mixedBody: versions !== sources, leftVer, rightVer, baseId, activeFamily, selectBase,
    handleSelectSide, handleSwapCompare, handleJumpFromOverview,
    textMode, changeTextMode, imageMode, setImageMode, onlyChanged, setOnlyChanged,
    tableText, pairDiff, overview, selectedOverviewRow, setSelectedOvKey, overviewScrollRef,
    filter, changeFilter, activeChangeIdx, flashNonce, jumpToChange, pageComparison,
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
