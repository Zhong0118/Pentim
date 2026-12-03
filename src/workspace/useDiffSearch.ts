import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Comparison } from './useComparison';
import { lineField, searchFields, stepMatch, type SearchField } from '../lib/search';
import { gridFields } from '../lib/gridSearch';
import { computePairDiff } from '../lib/comparison/pairDiff';
import { sheetTextLines } from '../lib/comparison/workbook';
import { isPagedFormat } from '../lib/format';
import { paintMatches } from '../lib/searchPaint';

function* pairedFields(
  diff: ReturnType<typeof computePairDiff>,
  a: string[],
  b: string[],
  onlyChanges: boolean,
  prefix: string,
) {
  let row = 0;
  for (const item of diff.rows) {
    if (onlyChanges && item.kind === 's') continue;
    if (item.leftIdx !== null) yield { id: lineField('a', item.leftIdx, prefix), text: a[item.leftIdx], row };
    if (item.rightIdx !== null) yield { id: lineField('b', item.rightIdx, prefix), text: b[item.rightIdx], row };
    row++;
  }
}
function visibleFields(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-find]'), (el, i) => ({
    id: el.dataset.find || 'visible-' + i,
    text: el.textContent ?? '',
  }));
}
export function useDiffSearch(c: Comparison) {
  const root = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(''),
    [index, setIndex] = useState(0);
  const supported =
    c.activeFamily === 'table' ||
    (c.activeFamily === 'text' && c.textMode !== 'ov') ||
    c.sourceMode === 'redline' ||
    (c.activeFamily !== 'image' && c.sourceMode === 'body');
  const [revision, setRevision] = useState(0);
  const { sheets } = c.workbook,
    { pages } = c.pageComparison;
  const plain = !!c.tableText;
  const indexed = c.activeFamily === 'table' || (isPagedFormat(c.activeFamily) && c.sourceMode === 'body');
  const scope = JSON.stringify([c.leftVer?.id, c.rightVer?.id, c.currentMode, c.changedLinesOnly, c.options]);
  useEffect(() => {
    setIndex(0);
    if (!supported) setOpen(false);
  }, [scope, supported]);
  function show() {
    setOpen(true);
    input.current?.focus();
    input.current?.select();
  }
  const shortcut = useEffectEvent((e: KeyboardEvent) => {
    if (!supported || document.querySelector('[aria-modal=true]')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      show();
    }
    if (open && e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      root.current?.focus();
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => shortcut(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  useLayoutEffect(() => {
    if (!open || !root.current) return;
    input.current?.focus();
    const observer = new MutationObserver(() => setRevision((v) => v + 1));
    observer.observe(root.current, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-find'],
    });
    return () => observer.disconnect();
  }, [open]);

  const searching = open && !!query;
  const fields = useMemo(() => {
    if (!searching || !indexed) return;
    if (c.activeFamily === 'table' && !plain) return () => gridFields(sheets, c.changedLinesOnly);
    const result: SearchField[] = [];
    if (plain) {
      for (const sheet of sheets) {
        const a = sheetTextLines(sheet.before),
          b = sheetTextLines(sheet.after);
        const diff = computePairDiff({ id: 'a', lines: a }, { id: 'b', lines: b }, c.options);
        for (const f of pairedFields(diff, a, b, c.changedLinesOnly, JSON.stringify(sheet.name)))
          result.push({ ...f, sheet: sheet.name });
      }
    } else
      for (const page of pages) {
        if (c.pageComparison.onlyChanged && !page.changed) continue;
        const a = page.before?.lines ?? [],
          b = page.after?.lines ?? [];
        if (page.missingText) {
          for (const [i, lines] of [a, b].entries())
            result.push({ id: page.key + i, text: lines.join('\n'), page: page.key });
        } else {
          const diff = computePairDiff({ id: 'a', lines: a }, { id: 'b', lines: b },c.options);
          for (const f of pairedFields(diff, a, b, c.changedLinesOnly, page.key)) result.push({ ...f, page: page.key });
        }
      }
    return () => result;
  }, [
    searching,
    indexed,
    c.activeFamily,
    plain,
    sheets,
    pages,
    c.options,
    c.changedLinesOnly,
    c.pageComparison.onlyChanged,
  ]);
  const visibleRevision = fields ? 0 : revision;
  const hits = useMemo(
    () => (open && query && root.current ? searchFields(fields?.() ?? visibleFields(root.current), query) : []),
    [open, query, fields, visibleRevision, scope],
  );
  const position = Math.min(index, hits.length - 1),
    hit = hits[position];
  const reveal = useEffectEvent(() => {
    if (hit?.sheet && c.workbook.sheet?.name !== hit.sheet) c.workbook.selectSheet(hit.sheet);
    if (hit?.page && c.pageComparison.selected?.key !== hit.page) c.pageComparison.select(hit.page);
  });
  useLayoutEffect(() => {
    reveal();
  }, [hit]);
  useLayoutEffect(() => {
    if (!open || !root.current) return;
    return paintMatches(root.current, hits, hit);
  }, [open, hits, hit, revision]);
  return {
    root,
    input,
    open: open && supported,
    supported,
    show,
    close: () => {
      setOpen(false);
      root.current?.focus();
    },
    query,
    setQuery: (value: string) => {
      setQuery(value);
      setIndex(0);
    },
    position,
    count: hits.length,
    hit,
    step: (delta: number) => setIndex(stepMatch(position, hits.length, delta)),
  };
}
