import { ExcerptExplanation } from './ExcerptExplanation';
import { FileLabel } from '../FileLabel';
import { Copy } from 'lucide-react';
import type { Review } from '../../workspace/useReview';
import { cellText, changeAddress, type WorkbookComparison } from '../../workspace/useWorkbookComparison';
import { MarkButtons, ReviewProgress } from './ReviewControls';

export function WorkbookInspector({ comparison, review }: { comparison: WorkbookComparison; review: Review }) {
  const { sheet, active, reviewKey } = comparison;
  if (!sheet) return null;
  const { marks, handleToggleMark, handleCopySummary } = review;
  const counts = { ok: 0, doubt: 0 };
  for (const change of sheet.changes) {
    const mark = marks[reviewKey(sheet.name, change)];
    if (mark) counts[mark]++;
  }
  const key = active && reviewKey(sheet.name, active);

  return (
    <aside className="flex min-h-0 flex-col border-l border-[var(--border)] bg-[var(--sidebar)] text-[12px]">
      <div className="border-b border-[var(--border)] px-3.5 pt-2.5">
        <div className="flex justify-between gap-2">
          <strong>单元格审阅</strong>
          <span className="text-[var(--text-2)]">本表已判断 {counts.ok + counts.doubt} / {sheet.changes.length}</span>
        </div>
        <ReviewProgress total={sheet.changes.length} okCount={counts.ok} doubtCount={counts.doubt} />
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
            <ExcerptExplanation review={review} id={key} excerpt={() => `原内容：${cellText(active.before)}\n新内容：${cellText(active.after)}`}/>
          </>
        ) : <p className="text-[var(--text-2)]">本表没有待审阅的单元格</p>}
      </div>
      <button type="button" onClick={handleCopySummary}
        className="flex items-center justify-center gap-1.5 border-t border-[var(--border)] py-2 hover:bg-[var(--surface-hover)]">
        <Copy size={13} strokeWidth={1.75} />复制工作簿审阅摘要
      </button>
    </aside>
  );
}
