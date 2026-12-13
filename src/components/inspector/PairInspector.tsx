import { BatchClassification } from './BatchClassification';
import type { Explanation } from '../../lib/aiCache';
import { parseSemantic } from '../../lib/semantic';
import { useEffect, useRef, useState } from 'react';
import type { Review } from '../../workspace/useReview';
import { ExcerptExplanation } from './ExcerptExplanation';
import type { DiffChange, FilterKind, PairDiffResult, ReviewMark } from '../../types/pentim';
import { ChangeItem } from './ChangeItem';
import { ReviewComment, ReviewProgress } from './ReviewControls';

interface PairInspectorProps {
  left: string;
  right: string;
  diff: PairDiffResult | null;
  filter: FilterKind;
  onFilterChange: (f: FilterKind) => void;
  activeChangeIdx: number;
  reveal: number;
  onSelectChange: (idx: number) => void;
  marks: Record<string, ReviewMark>;
  onToggleMark: (sig: string, mark: ReviewMark) => void;
  review: Review;
}

export function PairInspector({
  left, right, diff, filter, onFilterChange, activeChangeIdx, reveal, onSelectChange, marks, onToggleMark,
  review,
}: PairInspectorProps) {
  const [notes,setNotes]=useState<Record<string,Explanation>>({});
  const changes = diff?.changes ?? [];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [activeChangeIdx, diff, reveal]);
  const counts = { all: changes.length, m: 0, a: 0, d: 0 };
  for (const c of changes) counts[c.kind]++;

  const okCount = changes.filter((c) => marks[c.sig] === 'ok').length;
  const doubtCount = changes.filter((c) => marks[c.sig] === 'doubt').length;
  const judgedCount = okCount + doubtCount;
  const visible = changes.filter((c) => filter === 'all' || c.kind === filter);

  function location(change: DiffChange) {
    if (change.kind === 'a') return right + ' ' + change.lineLabel;
    if (change.kind === 'd') return left + ' ' + change.lineLabel.replace(/^原/, '');
    const row = diff?.rows[change.rows[0]];
    return row && row.leftIdx !== null && row.rightIdx !== null && row.leftIdx !== row.rightIdx
      ? left + ' ' + (row.leftIdx + 1) + ' → ' + right + ' ' + (row.rightIdx + 1)
      : change.lineLabel;
  }

  return (
    <div
      className="flex min-h-0 flex-col border-l"
      style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="shrink-0 border-b px-3.5 py-2.5 has-[.review-filters]:pb-0" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-baseline gap-2">
          <strong className="text-[12.5px] font-semibold">审阅改动</strong>
          <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-3)' }}>
            {counts.all} 处
          </span>
          <span
            className="ml-auto text-[11.5px] tabular-nums"
            style={{ color: 'var(--text-2)' }}
          >
            已判断 {judgedCount} / {counts.all}
          </span>
        </div>

        <ReviewProgress current={activeChangeIdx} markAt={i => marks[changes[i].sig]} select={onSelectChange}
          total={counts.all} okCount={okCount} doubtCount={doubtCount} />

        {counts.all > 0 && <BatchClassification changes={changes} review={review} publish={updates=>setNotes(prev=>({...prev,...updates}))}/>}
        {counts.all > 0 && <div className="review-filters">
          {(
            [
              ['all', '全部'],
              ['m', '修改'],
              ['a', '新增'],
              ['d', '删除'],
            ] as Array<[FilterKind, string]>
          ).map(([k, lbl]) => {
            const active = filter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => onFilterChange(k)}
                aria-pressed={active}
                disabled={!counts[k]}
              >
                {lbl} {counts[k]}
              </button>
            );
          })}
        </div>}
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-auto">
        {visible.length === 0 ? (
          <div className="px-3.5 py-5 text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            {counts.all ? '此类改动已清空，请选择其他类型' : '未发现文字差异'}
          </div>
        ) : (
          visible.map(change => (
            <ChangeItem
              key={change.sig}
              change={change}
              location={location(change)}
              selected={change.index === activeChangeIdx}
              mark={marks[change.sig]}
              hasComment={!!review.decision(change.sig)?.comment}
              semanticTag={change.index !== activeChangeIdx && notes[change.sig] ? parseSemantic(notes[change.sig].note).tag : undefined}
              explanation={<><ReviewComment key={change.sig} review={review} sig={change.sig}/><ExcerptExplanation value={notes[change.sig]} onResult={note=>setNotes(prev=>({...prev,[change.sig]:note}))} review={review} left={change.leftText} right={change.rightText}/></>}
              onSelect={() => onSelectChange(change.index)}
              onToggleMark={mark => onToggleMark(change.sig, mark)}
            />
          ))
        )}
      </div>
    </div>
  );
}
