import { comparable, type DiffOptions } from '../lib/comparison/options';
import { computePairDiff } from '../lib/comparison/pairDiff';
import { useMemo, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { comparePages, hasMissingPdfText } from '../lib/comparison/pages';
import { isPagedFormat } from '../lib/format';

const statusLabels = { added: '新增页', removed: '删除页', modified: '正文修改', same: '正文相同', unreadable: '正文待核对' };
const pageNumber = (i: number | null) => i === null ? '—' : `第 ${i + 1} 页`;

export function usePageComparison(left?: DocumentVersion, right?: DocumentVersion, options?:DiffOptions) {
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [selectedKey, setSelectedKey] = useState('');
  const pages = useMemo(() => {
    if (!left || !right || !isPagedFormat(left.family) || left.family !== right.family) return [];
    const original = left.pages ?? left.slides;
    const revised = right.pages ?? right.slides;
    if (!original || !revised) return [];
    const normalized = (pages:typeof original) => options?.ignoreSpace || options?.ignoreCase
      ? pages.map(page => ({...page, bodyTitle:page.bodyTitle && comparable(page.bodyTitle,options),
          lines:page.lines.map(line=>comparable(line,options)).filter(line=>line || !options.ignoreSpace)}))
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
        key: JSON.stringify([left.family === 'pdf' ? 'pdf' : 'slide', left.id, right.id, pair.left, pair.right]),
        index, leftIndex: pair.left, rightIndex: pair.right, before, after, status, missingText,
        changed: pair.moved || (pair.kind !== 'same' && pair.kind !== 'unreadable'),
        location: `${pageNumber(pair.left)} → ${pageNumber(pair.right)}`,
        title: after?.bodyTitle || before?.bodyTitle || after?.lines.find(line => line.trim())?.trim()
          || before?.lines.find(line => line.trim())?.trim() || (picturesOnly ? '图片页' : missingText ? '无可提取文字' : '无正文'),
      };
    });
  }, [left, right, options]);
  const changes = useMemo(() => pages.filter(page => page.changed || page.missingText), [pages]);
  const visiblePages = onlyChanged ? pages.filter(p => p.changed) : pages;
  const selected = visiblePages.find(p => p.key === selectedKey) ?? visiblePages.find(p => p.changed || p.missingText) ?? visiblePages[0];
  const pageDiff = useMemo(() => !selected || selected.missingText ? null : computePairDiff(
    {id:selected.key+'/A',lines:selected.before?.lines ?? []},{id:selected.key+'/B',lines:selected.after?.lines ?? []},options
  ), [selected,options]);
  const [focus, setFocus] = useState({key:'',index:0,nonce:0});
  const activeLineChange = focus.key === selected?.key && pageDiff?.changes[focus.index] ? focus.index : 0;
  function focusChange(index:number) {
    if (selected) setFocus(f=>({key:selected.key,index,nonce:f.nonce+1}));
  }
  function select(key: string, index = 0) {
    if (onlyChanged && !visiblePages.some(p => p.key === key)) setOnlyChanged(false);
    setSelectedKey(key);
    setFocus(f=>({key,index,nonce:f.nonce+1}));
  }
  const nextIndex = changes.findIndex(page => page.index >= selected?.index);
  const previous = changes[(nextIndex < 0 ? changes.length : nextIndex) - 1];
  const next = changes.find(page => page.index > selected?.index);
  const position = changes.indexOf(selected);

  return {
    options, pageDiff, activeLineChange, focusChange, focusNonce:focus.nonce, pages, changes, visiblePages, onlyChanged, setOnlyChanged, selected, select,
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
