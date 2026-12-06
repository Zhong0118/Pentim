import { comparable, type DiffOptions } from '../lib/comparison/options';
import { computePairDiff } from '../lib/comparison/pairDiff';
import { useMemo, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { comparePages, hasMissingPdfText } from '../lib/comparison/pages';
import { isPagedFormat } from '../lib/format';
import { pixelPercent } from '../lib/comparison/pixels';
import { usePdfVisualChecks } from './usePdfVisualChecks';

const statusLabels = { added: '新增页', removed: '删除页', modified: '正文修改', same: '正文相同', unreadable: '正文待核对' };
const pageNumber = (i: number | null) => i === null ? '—' : `第 ${i + 1} 页`;

export function usePageComparison(left?: DocumentVersion, right?: DocumentVersion, options?:DiffOptions) {
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [selectedKey, setSelectedKey] = useState('');
  const ignoreSpace = !!options?.ignoreSpace, ignoreCase = !!options?.ignoreCase;
  const aligned = useMemo(() => {
    if (!left || !right || !isPagedFormat(left.family) || left.family !== right.family) return [];
    const original = left.pages ?? left.slides;
    const revised = right.pages ?? right.slides;
    if (!original || !revised) return [];
    const flags = {ignoreSpace, ignoreCase};
    const normalized = (pages:typeof original) => ignoreSpace || ignoreCase
      ? pages.map(page => ({...page, bodyTitle:page.bodyTitle && comparable(page.bodyTitle,flags),
          lines:page.lines.map(line=>comparable(line,flags)).filter(line=>line || !ignoreSpace)}))
      : pages;
    return comparePages(normalized(original), normalized(revised), left.family).map((pair, index) => {
      const before = pair.left === null ? undefined : original[pair.left];
      const after = pair.right === null ? undefined : revised[pair.right];
      const picturesOnly = (before?.imageKey || after?.imageKey) && !before?.lines.length && !after?.lines.length;
      const changeLabel = pair.kind === 'modified' && before?.imageKey !== after?.imageKey ? '页面修改'
        : pair.kind === 'same' && picturesOnly ? '图片相同' : statusLabels[pair.kind];
      const status = pair.moved
        ? pair.kind === 'same' ? '调序' : '调序 · ' + changeLabel
        : changeLabel;
      const missingText = left.family === 'pdf' && (hasMissingPdfText(before) || hasMissingPdfText(after));
      return {
        key: JSON.stringify([left.family === 'pdf' ? 'pdf' : 'slide', left.revision ?? left.id, right.revision ?? right.id, pair.left, pair.right]),
        locationKey: JSON.stringify([left.id, right.id, pair.left, pair.right]),
        index, leftIndex: pair.left, rightIndex: pair.right, before, after, status, missingText, kind:pair.kind, moved:pair.moved,
        changed: pair.moved || (pair.kind !== 'same' && pair.kind !== 'unreadable'),
        location: `${pageNumber(pair.left)} → ${pageNumber(pair.right)}`,
        title: after?.bodyTitle || before?.bodyTitle || after?.lines.find(line => line.trim())?.trim()
          || before?.lines.find(line => line.trim())?.trim() || (picturesOnly ? '图片页' : missingText ? '无可提取文字' : '无正文'),
      };
    });
  }, [left, right, ignoreSpace, ignoreCase]);
  const pdfFiles = left?.family === 'pdf' && right?.family === 'pdf' && !!left.file && !!right.file;
  const pairs = useMemo(() => pdfFiles ? aligned.flatMap(p => p.leftIndex === null || p.rightIndex === null
    ? [] : [{key:p.key, left:p.leftIndex, right:p.rightIndex}]) : [], [aligned, pdfFiles]);
  const results = usePdfVisualChecks(left?.file, right?.file, pairs);
  const pages = useMemo(() => aligned.map(page => {
    const visual = pdfFiles && page.leftIndex !== null && page.rightIndex !== null
      ? results?.get(page.key) ?? 'pending' : undefined;
    const visualChange = typeof visual === 'object' && visual.changedPixels > 0 && (page.kind === 'same' || page.missingText);
    let status = page.status;
    if (visual === 'failed') status += ' · 外观待核对';
    else if (visualChange) status = (page.missingText ? page.status + ' · ' : page.moved ? '调序 · ' : '') + '视觉差异 ' + pixelPercent(visual);
    else if (page.kind === 'same' && !page.moved && visual)
      status = visual === 'pending' ? '正文相同 · 正在核对外观' : '正文与外观相同';
    return {...page, visual, visualChange, status, changed:page.changed || visualChange};
  }), [aligned, results, pdfFiles]);
  const visualPending = pairs.length - (results?.size ?? 0);
  const changes = useMemo(() => pages.filter(p => p.changed || p.missingText || p.visual === 'failed'), [pages]);
  const visiblePages = onlyChanged ? pages.filter(p => p.changed || p.visual === 'pending' || p.visual === 'failed') : pages;
  const selected = visiblePages.find(p => p.locationKey === selectedKey) ?? visiblePages.find(p => p.changed || p.missingText) ?? visiblePages[0];
  const pageDiff = useMemo(() => !selected || selected.missingText ? null : computePairDiff(
    {id:selected.key+'/A',lines:selected.before?.lines ?? []},{id:selected.key+'/B',lines:selected.after?.lines ?? []},options
  ), [selected?.key, selected?.before, selected?.after, selected?.missingText, options]);
  const [focus, setFocus] = useState({key:'',index:0,nonce:0});
  const activeLineChange = focus.key === selected?.key && pageDiff?.changes[focus.index] ? focus.index : 0;
  function focusChange(index:number) {
    if (selected) {
      setSelectedKey(selected.locationKey);
      setFocus(f=>({key:selected.key,index,nonce:f.nonce+1}));
    }
  }
  function select(key: string, index = 0) {
    const target = pages.find(p => p.key === key);
    if (!target) return;
    if (onlyChanged && !visiblePages.some(p => p.key === key)) setOnlyChanged(false);
    setSelectedKey(target.locationKey);
    setFocus(f=>({key,index,nonce:f.nonce+1}));
  }
  const nextIndex = changes.findIndex(page => page.index >= selected?.index);
  const previous = changes[(nextIndex < 0 ? changes.length : nextIndex) - 1];
  const next = changes.find(page => page.index > selected?.index);
  const position = changes.indexOf(selected);

  return {
    options, pageDiff, activeLineChange, focusChange, focusNonce:focus.nonce, textPages:aligned, pages, changes, visualPending, visiblePages, onlyChanged, setOnlyChanged, selected, select,
    pagerInfo: {
      show: changes.length > 0, text: `${position < 0 ? '–' : position + 1} / ${changes.length}`,
      canPrev: !!previous, canNext: !!next,
    },
    stepChange(delta: 1 | -1) {
      const target = delta > 0 ? next : previous;
      if (target) select(target.key);
    },
  };
}

export type PageComparison = ReturnType<typeof usePageComparison>;
