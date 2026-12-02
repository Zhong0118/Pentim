import { useEffect, useRef } from 'react';
import type { Review } from '../../workspace/useReview';
import { ExcerptExplanation } from './ExcerptExplanation';
import { Copy } from 'lucide-react';
import type { FilterKind, PairDiffResult, ReviewMark } from '../../types/pentim';
import { ChangeItem } from './ChangeItem';
import { ReviewProgress } from './ReviewControls';

interface PairInspectorProps {
  diff: PairDiffResult | null;
  filter: FilterKind;
  onFilterChange: (f: FilterKind) => void;
  activeChangeIdx: number;
  onSelectChange: (idx: number) => void;
  marks: Record<string, ReviewMark>;
  onToggleMark: (sig: string, mark: ReviewMark) => void;
  review: Review;
  onCopySummary: () => void;
  onJumpNextUnjudged: () => void;
}

export function PairInspector({
  diff, filter, onFilterChange, activeChangeIdx, onSelectChange, marks, onToggleMark,
  review, onCopySummary, onJumpNextUnjudged,
}: PairInspectorProps) {
  const changes = diff?.changes ?? [];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [activeChangeIdx, diff]);
  const counts = { all: changes.length, m: 0, a: 0, d: 0 };
  for (const c of changes) counts[c.kind]++;

  const okCount = changes.filter((c) => marks[c.sig] === 'ok').length;
  const doubtCount = changes.filter((c) => marks[c.sig] === 'doubt').length;
  const judgedCount = okCount + doubtCount;
  const visible = changes.filter((c) => filter === 'all' || c.kind === filter);
  const remaining = counts.all - judgedCount;

  return (
    <aside
      className="flex min-h-0 flex-col border-l"
      style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="shrink-0 border-b px-3.5 pt-2.5" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-baseline gap-2">
          <strong className="text-[12.5px] font-semibold">变化与批注</strong>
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

        <ReviewProgress total={counts.all} okCount={okCount} doubtCount={doubtCount} />

        <div className="mt-2 flex gap-3.5">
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
                className="border-b-2 pt-1 pb-2 text-[12px] tabular-nums"
                style={{
                  borderColor: active ? 'var(--blue)' : 'transparent',
                  color: active ? 'var(--text)' : 'var(--text-3)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {lbl} {counts[k]}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-auto">
        {visible.length === 0 ? (
          <div className="px-3.5 py-5 text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            当前筛选下没有变化。
          </div>
        ) : (
          visible.map(change => (
            <ChangeItem
              key={change.sig}
              change={change}
              selected={change.index === activeChangeIdx}
              mark={marks[change.sig]}
              explanation={<ExcerptExplanation review={review} left={change.leftText} right={change.rightText}/>}
              onSelect={() => onSelectChange(change.index)}
              onToggleMark={mark => onToggleMark(change.sig, mark)}
            />
          ))
        )}

        {counts.all > 0 && filter === 'all' && (
          <div
            className="flex items-center justify-between gap-2 px-3.5 py-3 text-[12px]"
            style={{ color: 'var(--text-2)' }}
          >
            {remaining > 0 ? (
              <>
                <span>还有 {remaining} 处未判断</span>
                <button
                  type="button"
                  onClick={onJumpNextUnjudged}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--blue-ink)' }}
                >
                  下一处未判断
                </button>
              </>
            ) : (
              <>
                <span>
                  {counts.all} 处已审（认可 {okCount} · 存疑 {doubtCount}）
                </span>
                <button
                  type="button"
                  onClick={onCopySummary}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: 'var(--blue-ink)' }}
                >
                  <Copy size={12} strokeWidth={1.75} />
                  <span>复制摘要</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
