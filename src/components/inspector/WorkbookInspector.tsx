import { ExcerptExplanation } from './ExcerptExplanation';
import { FileLabel } from '../FileLabel';
import type { Review } from '../../workspace/useReview';
import { cellText, changeAddress, type WorkbookComparison } from '../../workspace/useWorkbookComparison';
import { MarkButtons, ReviewComment, ReviewProgress } from './ReviewControls';

export function WorkbookInspector({ comparison, review }: { comparison: WorkbookComparison; review: Review }) {
  const { sheet, active, reviewKey } = comparison;
  if (!sheet) return null;
  const { marks, handleToggleMark } = review;
  const counts = { ok: 0, doubt: 0 };
  for (const change of sheet.changes) {
    const mark = marks[reviewKey(sheet.name, change)];
    if (mark) counts[mark]++;
  }
  const key = active && reviewKey(sheet.name, active);

  return (
    <div className="flex min-h-0 flex-col border-l border-[var(--border)] bg-[var(--sidebar)] text-[12px]">
      <div className="border-b border-[var(--border)] px-3.5 pt-2.5">
        <div className="flex justify-between gap-2">
          <strong>单元格审阅</strong>
          <span className="text-[var(--text-2)]">本表已判断 {counts.ok + counts.doubt} / {sheet.changes.length}</span>
        </div>
        <ReviewProgress current={comparison.index} markAt={i => marks[reviewKey(sheet.name, sheet.changes[i])]} select={comparison.selectChange}
          total={sheet.changes.length} okCount={counts.ok} doubtCount={counts.doubt} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3.5">
        {active && key ? (
          <>
            <h2 className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 font-semibold"><FileLabel name={sheet.name}/><span>{changeAddress(active)}</span></h2>
            <dl className="my-3 space-y-1">
              <dt className="text-[var(--text-3)]">原内容</dt>
              <dd className="whitespace-pre-wrap break-words">{cellText(active.before)}</dd>
              <dt className="mt-2 text-[var(--text-3)]">新内容</dt>
              <dd className="whitespace-pre-wrap break-words">{cellText(active.after)}</dd>
            </dl>
            <div className="flex gap-2">
              <MarkButtons mark={marks[key]} onToggle={mark => handleToggleMark(key, mark)} />
            </div>
            <ReviewComment key={key} sig={key} review={review}/>
            <ExcerptExplanation review={review} left={cellText(active.before)} right={cellText(active.after)}/>
          </>
        ) : <p className="text-[var(--text-2)]">本表没有待审阅的单元格</p>}
      </div>
    </div>
  );
}
