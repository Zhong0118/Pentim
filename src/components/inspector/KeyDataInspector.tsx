import { useEffect, useMemo, useRef, useState } from 'react';
import { categories, keyChanges, type Category } from '../../lib/keyData';
import { changeAddress } from '../../lib/cellText';
import { isPagedFormat } from '../../lib/format';
import type { Comparison } from '../../workspace/useComparison';
import type { Review } from '../../workspace/useReview';
import { MarkButtons, ReviewComment } from './ReviewControls';

interface Source {
  key: string;
  label: string;
  before: string;
  after: string;
  hint?: string;
  row?: string;
  index: number;
}
function sources(c: Comparison): Source[] {
  if (c.textMode === 'ov' && c.overview) {
    return c.overview.rows.filter(r => r.changed).flatMap(r => r.groups.map(g => ({
      key: r.reviewKey, row: r.key, index: r.baseLineIdx,
      label: (r.type === 'insert' ? r.baseLineIdx < 0 ? '文首' : '第 ' + (r.baseLineIdx + 1) + ' 行后' : '第 ' + (r.baseLineIdx + 1) + ' 行')
        + ' · ' + g.versionIds.map(id => String.fromCharCode(65 + c.versions.findIndex(v => v.id === id))).join(' / '),
      before: r.type === 'insert' ? '' : r.baseText, after: g.kind === 'd' ? '' : g.text,
    })));
  }
  if (isPagedFormat(c.activeFamily)) return c.pageComparison.changes.map(p => ({
    key: p.key, label: p.location, index: p.index, before: p.before?.lines.join('\n') ?? '', after: p.after?.lines.join('\n') ?? '',
  }));
  const sheet = c.workbook.sheet;
  if (sheet && !c.tableText) return sheet.changes.map((ch, index) => ({
    key: c.workbook.reviewKey(sheet.name, ch), index, label: sheet.name + ' · ' + changeAddress(ch),
    before: ch.before?.value ?? '', after: ch.after?.value ?? '',
    hint: sheet.after?.rows[0]?.cells.find(cell => cell.column === ch.after?.column)?.value
      ?? sheet.before?.rows[0]?.cells.find(cell => cell.column === ch.before?.column)?.value,
  }));
  return (c.pairDiff?.changes ?? []).map(ch => ({
    key: ch.sig, index: ch.index, label: ch.lineLabel, before: ch.leftText, after: ch.rightText,
  }));
}

export function KeyDataInspector({ c, review }: { c: Comparison; review: Review }) {
  const [filter, setFilter] = useState<Category | ''>('');
  const results = useMemo(() => sources(c).flatMap(item => {
    const changes = keyChanges(item.before, item.after, item.hint);
    return changes.length ? [{ ...item, changes }] : [];
  }), [c.overview, c.pairDiff, c.pageComparison.changes, c.workbook.sheet, c.textMode]);
  const visible = results.filter(r => !filter || r.changes.some(ch => ch.kind === filter));
  const paged = isPagedFormat(c.activeFamily);
  const grid = c.workbook.sheet && !c.tableText;
  const active = c.textMode === 'ov' ? c.selectedOverviewRow?.reviewKey : paged ? c.pageComparison.selected?.key
    : grid && c.workbook.active ? c.workbook.reviewKey(c.workbook.sheet!.name, c.workbook.active)
    : c.pairDiff?.changes[c.activeChangeIdx]?.sig;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, filter]);
  function select(item: Source) {
    if (item.row) c.focusOverview(item.row);
    else if (paged) c.pageComparison.select(item.key);
    else if (grid) c.workbook.selectChange(item.index);
    else c.jumpToChange(item.index);
  }
  return <div className="key-panel">
    <div className="key-header">
      <strong>关键数据{c.workbook.sheet ? ' · 本表' : ''}</strong>
      <select aria-label="筛选关键数据" value={filter} onChange={e => setFilter(e.target.value as Category | '')}>
        <option value="">全部 {results.length}</option>
        {categories.map(kind => <option key={kind} value={kind}>
          {kind} {results.filter(r => r.changes.some(d => d.kind === kind)).length}
        </option>)}
      </select>
    </div>
    <div ref={list} className="min-h-0 overflow-auto">
      {!visible.length && <p className="p-3.5 text-[var(--text-2)]">未识别到{filter || '关键数据'}变化</p>}
      {visible.map((item, i) => <div className="key-item" key={item.key + ':' + i} data-active={active === item.key}>
        <button onClick={() => select(item)} aria-current={active === item.key || undefined} title={item.label}>
          <span className="block truncate">{item.label}</span>
          {item.changes.filter(d => !filter || d.kind === filter).map(d => <div key={d.kind} className="key-change">
            <strong>{d.kind}</strong>
            <span>{d.before.length > 0 && <del>− {d.before.join('、')}</del>}
            {d.after.length > 0 && <ins>+ {d.after.join('、')}</ins>}</span>
          </div>)}
        </button>
        {active === item.key && <div className="px-3.5 pb-3">
          <div className="flex gap-2"><MarkButtons mark={review.marks[item.key]} onToggle={mark => review.handleToggleMark(item.key, mark)}/></div>
          <ReviewComment review={review} sig={item.key}/>
        </div>}
      </div>)}
    </div>
    <p className="key-caption">按{paged ? '页' : grid ? '单元格' : '改动'}标记 · 本机规则识别，请核对原文</p>
  </div>;
}
