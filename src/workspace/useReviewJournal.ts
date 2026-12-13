import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fingerprint, journalKey, readJournal, type Decision, type Journal } from '../lib/journal';
import { recentEntry } from '../lib/history';
import { isPagedFormat } from '../lib/format';
import type { ReviewMark } from '../types/pentim';
import type { Comparison } from './useComparison';

// Persist only a digest of each ordered comparison, location and both values.
// Import IDs change on every launch, so they must never identify a saved decision.
function reviewUnits(c: Comparison) {
  const slot = (id: string) => c.sources.findIndex(v => v.id === id);
  const group = c.sources.map(v => [v.family, v.path ?? v.snapshot ?? v.name]);
  const scope = fingerprint([group, slot(c.leftVer.id), slot(c.rightVer.id)]);
  if (c.textMode === 'ov' && c.overview) {
    return c.overview.rows.filter(row => row.changed).map(row => ({
      key: row.reviewKey,
      id: fingerprint([group, slot(c.baseId), row.type, row.baseLineIdx, row.baseText,
        row.groups.map(g => [g.kind, g.text, g.versionIds.map(slot)])]),
    }));
  }
  if (isPagedFormat(c.activeFamily)) {
    return c.pageComparison.pages.map(p => ({
      key: p.key,
      id: fingerprint([scope, c.leftVer.contentHash, c.rightVer.contentHash, p.leftIndex, p.rightIndex, p.before, p.after]),
    }));
  }
  const sheet = c.workbook.sheet;
  if (sheet && !c.tableText) {
    return sheet.changes.map(ch => ({
      key: c.workbook.reviewKey(sheet.name, ch), id: fingerprint([scope, 'cell', sheet.name, ch.before, ch.after]),
    }));
  }
  return (c.pairDiff?.changes ?? []).map(ch => ({
    key: ch.sig, id: fingerprint([scope, 'line', sheet?.name, ...JSON.parse(ch.sig).slice(2)]),
  }));
}

export function useReviewJournal(c: Comparison, notify: (message: string) => void) {
  const comparing = c.view === 'compare' && c.activeFamily !== 'image';
  const key = useMemo(() => comparing ? journalKey(recentEntry(c.sources, '').id) : '', [comparing, c.sources]);
  const [revision, refresh] = useState(0);
  const fallback = useRef(new Map<string, Journal>());
  const journal = useMemo(() => {
    if (fallback.current.has(key)) return fallback.current.get(key)!;
    try { if (key) return readJournal(key); } catch { /* Report storage errors on the first write. */ }
    return { items: {} } as Journal;
  }, [key, revision]);
  const { workbook, pageComparison: pages } = c;
  const units = useMemo(() => comparing ? reviewUnits(c) : [], [comparing, c.sources, c.leftVer, c.rightVer,
    c.textMode, c.pairDiff, c.overview, workbook.sheet, pages.textPages]);
  const byKey = useMemo(() => new Map(units.map(unit => [unit.key, unit.id])), [units]);
  const selected = c.textMode === 'ov' ? c.selectedOverviewRow?.reviewKey
    : isPagedFormat(c.activeFamily) ? pages.selected?.key
    : workbook.sheet && !c.tableText ? workbook.active && workbook.reviewKey(workbook.sheet.name, workbook.active)
    : c.pairDiff?.changes[c.activeChangeIdx]?.sig;
  const cursor = selected && byKey.get(selected);
  const sheet = workbook.sheet?.name;

  function save(change: (next: Journal) => void) {
    const next = { ...journal, items: { ...journal.items } };
    try {
      if (!fallback.current.has(key)) Object.assign(next, readJournal(key));
      change(next);
      localStorage.setItem(key, JSON.stringify(next));
      fallback.current.delete(key);
    } catch {
      change(next);
      fallback.current.set(key, next);
      notify('本机存储不可用，审阅仅在当前窗口保留');
    }
  }
  useEffect(() => {
    const sync = (e: StorageEvent) => { if (!e.key || e.key === key) refresh(n => n + 1); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  const restored = useRef('');
  useLayoutEffect(() => {
    if (!key) { restored.current = ''; return; }
    if (restored.current !== key) {
      if (journal.sheet && sheet !== journal.sheet && workbook.sheets.some(s => s.name === journal.sheet)) {
        workbook.selectSheet(journal.sheet);
        return;
      }
      restored.current = key;
      const i = units.findIndex(unit => unit.id === journal.cursor);
      if (i >= 0) {
        if (c.textMode === 'ov') c.focusOverview(c.overview!.rows.filter(row => row.changed)[i].key);
        else if (isPagedFormat(c.activeFamily)) pages.select(units[i].key);
        else if (sheet && !c.tableText) workbook.selectChange(i);
        else c.jumpToChange(i);
        return;
      }
    }
    if (cursor) {
      save(next => { next.cursor = cursor; next.sheet = sheet; });
    }
  }, [key, cursor, sheet]);

  function edit(sig: string, update: (entry: Decision) => void) {
    const id = byKey.get(sig);
    if (!id) return;
    const entry = { ...journal.items[id] };
    update(entry);
    save(next => {
      if (entry.mark || entry.comment) next.items[id] = entry;
      else delete next.items[id];
      next.cursor = cursor;
      next.sheet = sheet;
    });
    refresh(n => n + 1);
  }
  const marks: Record<string, ReviewMark> = {};
  for (const { key, id } of units) {
    const mark = journal.items[id]?.mark;
    if (mark) marks[key] = mark;
  }
  // Reports can include sheets that are not mounted in the inspector.
  function decision(sig: string): Decision | undefined {
    const id = byKey.get(sig);
    if (id) return journal.items[id];
    if (!sheet) return;
    const parts = JSON.parse(sig);
    const scope = fingerprint([c.sources.map(v => [v.family, v.path ?? v.snapshot ?? v.name]), c.sources.indexOf(c.leftVer), c.sources.indexOf(c.rightVer)]);
    if (parts[0] === 'cell') return journal.items[fingerprint([scope, 'cell', ...parts.slice(3)])];
    if (c.tableText && parts.length === 7) return journal.items[fingerprint([scope, 'line', JSON.parse(parts[0])[1], ...parts.slice(2)])];
  }
  return {
    marks, decision, temporary: fallback.current.has(key),
    handleToggleMark: (sig: string, mark: ReviewMark) => edit(sig, entry => { entry.mark = entry.mark === mark ? undefined : mark; }),
    comment: (sig: string, text: string) => edit(sig, entry => { entry.comment = text; }),
  };
}
