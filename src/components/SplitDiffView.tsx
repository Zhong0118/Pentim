import { useEffect, useRef } from 'react';
import type { DocumentVersion, PairDiffResult } from '../types/pentim';
import { headingClass, renderMarkdownLine } from './BrandMarks';

interface SplitDiffViewProps {
  left: Pick<DocumentVersion, 'id' | 'lines'>;
  right: Pick<DocumentVersion, 'id' | 'lines'>;
  markdownHeadings?: boolean;
  diff: PairDiffResult;
  activeChangeIdx: number;
  flashNonce: number;
  onSelectChange: (changeIdx: number) => void;
}

export function SplitDiffView({
  left,
  right,
  diff,
  activeChangeIdx,
  flashNonce,
  markdownHeadings = true,
  onSelectChange,
}: SplitDiffViewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const leftLines = left.lines ?? [];
  const rightLines = right.lines ?? [];

  useEffect(() => {
    const sc = scrollerRef.current;
    if (!sc) return;
    const target = sc.querySelector<HTMLElement>(`[data-change-first="${activeChangeIdx}"]`);
    if (target) {
      sc.scrollTop = Math.max(0, target.offsetTop - sc.clientHeight * 0.3);
    }
  }, [activeChangeIdx, flashNonce, left.id, right.id]);

  const seenFirst = new Set<number>();

  return (
    <div ref={scrollerRef} className="min-h-0 flex-1 overflow-auto py-1.5">
      <div className="pb-[35vh]">
        {diff.rows.map((row, idx) => {
          const isCur = row.changeIdx != null && row.changeIdx === activeChangeIdx;
          const isFirstOfChange =
            row.changeIdx != null && !seenFirst.has(row.changeIdx)
              ? (seenFirst.add(row.changeIdx), true)
              : false;
          const prevSame = idx > 0 && diff.rows[idx - 1].changeIdx === row.changeIdx;
          const nextSame =
            idx < diff.rows.length - 1 && diff.rows[idx + 1].changeIdx === row.changeIdx;

          const lt = row.leftIdx != null ? leftLines[row.leftIdx] : null;
          const rt = row.rightIdx != null ? rightLines[row.rightIdx] : null;

          const leftKind = row.kind === 's' ? 's' : row.kind === 'a' ? 'empty' : 'del';
          const rightKind = row.kind === 's' ? 's' : row.kind === 'd' ? 'empty' : 'add';

          return (
            <div
              key={`${idx}-${isCur && flashNonce ? flashNonce : 0}`}
              data-change-first={isFirstOfChange ? row.changeIdx : undefined}
              onClick={() => {
                if (row.changeIdx != null) onSelectChange(row.changeIdx);
              }}
              className={`relative grid grid-cols-2 ${row.changeIdx != null ? 'cursor-pointer' : ''} ${
                isCur && flashNonce > 0 ? 'row-flash' : ''
              }`}
              style={{
                boxShadow: isCur
                  ? [
                      !prevSame ? 'inset 0 1px 0 var(--blue-ring)' : '',
                      !nextSame ? 'inset 0 -1px 0 var(--blue-ring)' : '',
                    ]
                      .filter(Boolean)
                      .join(', ') || undefined
                  : undefined,
              }}
            >
              {isCur && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-[3px]"
                  style={{ background: 'var(--blue)' }}
                />
              )}

              {/* Left half */}
              <div
                className={`grid min-w-0 grid-cols-[42px_18px_minmax(0,1fr)] items-baseline ${
                  leftKind === 'empty' ? 'diff-empty-stripe' : ''
                }`}
                style={{
                  background: leftKind === 'del' ? 'var(--del-bg)' : undefined,
                }}
              >
                <span
                  className="pr-1.5 text-right text-[11.5px] tabular-nums select-none"
                  style={{
                    fontFamily: 'var(--mono)',
                    color: leftKind === 'del' ? 'var(--del-ln)' : 'var(--text-3)',
                  }}
                >
                  {row.leftIdx != null ? row.leftIdx + 1 : ''}
                </span>
                <span
                  className="text-center text-[11.5px] select-none"
                  style={{
                    fontFamily: 'var(--mono)',
                    color: leftKind === 'del' ? 'var(--del-ink)' : 'transparent',
                  }}
                >
                  {leftKind === 'del' ? '−' : ''}
                </span>
                <div
                  className={`min-h-[24px] py-[1.5px] pr-4 pl-0.5 text-[13.5px] leading-[1.64] whitespace-pre-wrap break-words ${markdownHeadings ? headingClass(lt) : ''}`}
                >
                  {lt != null ? renderMarkdownLine(lt, row.kind === 'm' ? row.segsA : undefined, markdownHeadings) : ''}
                </div>
              </div>

              {/* Right half */}
              <div
                className={`grid min-w-0 grid-cols-[42px_18px_minmax(0,1fr)] items-baseline border-l ${
                  rightKind === 'empty' ? 'diff-empty-stripe' : ''
                }`}
                style={{
                  borderColor: 'var(--border-soft)',
                  background: rightKind === 'add' ? 'var(--add-bg)' : undefined,
                }}
              >
                <span
                  className="pr-1.5 text-right text-[11.5px] tabular-nums select-none"
                  style={{
                    fontFamily: 'var(--mono)',
                    color: rightKind === 'add' ? 'var(--add-ln)' : 'var(--text-3)',
                  }}
                >
                  {row.rightIdx != null ? row.rightIdx + 1 : ''}
                </span>
                <span
                  className="text-center text-[11.5px] select-none"
                  style={{
                    fontFamily: 'var(--mono)',
                    color: rightKind === 'add' ? 'var(--add-ink)' : 'transparent',
                  }}
                >
                  {rightKind === 'add' ? '+' : ''}
                </span>
                <div
                  className={`min-h-[24px] py-[1.5px] pr-4 pl-0.5 text-[13.5px] leading-[1.64] whitespace-pre-wrap break-words ${markdownHeadings ? headingClass(rt) : ''}`}
                >
                  {rt != null ? renderMarkdownLine(rt, row.kind === 'm' ? row.segsB : undefined, markdownHeadings) : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
