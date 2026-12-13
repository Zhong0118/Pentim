import { useEffect, useRef } from 'react';
import { ExcerptExplanation } from './ExcerptExplanation';
import { FileLabel } from '../FileLabel';
import type { PageComparison } from '../../workspace/usePageComparison';
import type { Review } from '../../workspace/useReview';
import { MarkButtons, ReviewComment, ReviewProgress } from './ReviewControls';

interface PageInspectorProps {
  comparison: PageComparison;
  review: Review;
}

export function PageInspector({ comparison, review }: PageInspectorProps) {
  const { changes, select, selected, pageDiff, activeLineChange, focusChange } = comparison;
  const { marks, handleToggleMark } = review;
  const okCount = changes.filter(page => marks[page.key] === 'ok').length;
  const doubtCount = changes.filter(page => marks[page.key] === 'doubt').length;

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = list.current?.querySelector('.page-anchors [aria-current=true]') ?? list.current?.querySelector('[aria-current=true]');
    target?.scrollIntoView({block:'nearest'});
  }, [selected?.key, activeLineChange, comparison.focusNonce]);
  const needsCheck = changes.filter(page => page.missingText).length;
  const visualFailed = changes.filter(page => page.visual === 'failed').length;
  const changed = changes.filter(page => page.changed).length;
  return (
    <div className="flex min-h-0 flex-col border-l border-[var(--border)] bg-[var(--sidebar)]">
      <div className="border-b border-[var(--border)] px-3.5 pt-2.5">
        <div className="flex items-baseline gap-2 text-[12px]">
          <strong>{needsCheck || visualFailed ? '页面审阅' : '页面改动'}</strong>
          <span className="text-[var(--text-3)]">{changed} 页{needsCheck || visualFailed ? '改动' : ''}</span>
          <span className="ml-auto text-[var(--text-2)]">已判断 {okCount + doubtCount} / {changes.length}</span>
        </div>
        {needsCheck > 0 && (
          <p className="mt-1 text-[11.5px] text-[var(--text-2)]">{needsCheck} 组对照页缺少文字，需核对原件</p>
        )}
        {comparison.visualPending > 0 && <p role="status" className="mt-1 text-[11.5px] text-[var(--text-2)]">
          还有 {comparison.visualPending} 组页面正在核对外观，完成后可导出报告
        </p>}
        {visualFailed > 0 && <p className="mt-1 text-[11.5px] text-[var(--text-2)]">{visualFailed} 组页面未能核对外观，请查看原件</p>}
        <ReviewProgress current={changes.indexOf(selected)} markAt={i => marks[changes[i].key]} select={i => select(changes[i].key)}
          total={changes.length} okCount={okCount} doubtCount={doubtCount} />
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-auto">
        {changes.length === 0 && !comparison.visualPending && (
          <p className="p-3.5 text-[12px] text-[var(--text-2)]">{comparison.pages.some(p => p.visual)
            ? '各页正文、外观和顺序相同' : '各页正文和顺序相同'}</p>
        )}
        {changes.map(page => (
          <div key={page.key} className="border-b border-[var(--border-soft)]">
            <button
              type="button" aria-current={page === selected ? 'true' : undefined}
              onClick={() => select(page.key)}
              className="block w-full px-3.5 py-2 text-left hover:bg-[var(--surface-hover)] aria-current:bg-[var(--blue-tint)]"
            >
              <span className="flex justify-between gap-2 text-[11.5px] text-[var(--text-2)]">
                <span>{page.location}</span><span>{page.status}</span>
              </span>
              <span className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 text-[12.5px]">
                <FileLabel name={page.title}/>
                {marks[page.key] && <span className="ml-auto shrink-0 text-[11.5px]">{marks[page.key] === 'ok' ? '已认可' : '存疑'}</span>}
              </span>
            </button>
            {page === selected && (
              <div className="flex gap-2 px-3.5 py-1.5">
                <MarkButtons mark={marks[page.key]} onToggle={mark => handleToggleMark(page.key, mark)} />
              </div>
            )}
            {page === selected && <div className="mx-3.5 mb-2"><ReviewComment key={page.key} sig={page.key} review={review}/></div>}
            {page === selected && pageDiff && <div className="page-anchors">
              {pageDiff.changes.map((change,i)=><button key={change.sig} aria-current={i===activeLineChange || undefined}
                onClick={()=>focusChange(i)}>{change.lineLabel} · {change.addedSnippet || change.removedSnippet}</button>)}
              {pageDiff.changes[activeLineChange] && <ExcerptExplanation review={review}
                left={pageDiff.changes[activeLineChange].leftText} right={pageDiff.changes[activeLineChange].rightText}/>}
            </div>}
          </div>
        ))}
      </div>
    </div>
  );
}
