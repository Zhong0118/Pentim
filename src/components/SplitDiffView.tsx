import { useEffect, useRef } from 'react';
import type { DiffRow, DocumentVersion, PairDiffResult } from '../types/pentim';
import { lineField } from '../lib/search';
import { headingClass, renderMarkdownLine } from './BrandMarks';

interface SplitDiffViewProps {
  left: Pick<DocumentVersion, 'id' | 'lines'>;
  right: Pick<DocumentVersion, 'id' | 'lines'>;
  markdownHeadings?: boolean;
  sync?: boolean;
  onlyChanges?: boolean;
  singleSide?: 'a' | 'b';
  prefix?: string;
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
  sync = true,
  onlyChanges = false,
  singleSide,
  prefix = '',
  onSelectChange,
}: SplitDiffViewProps) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const pane of scroller.current?.querySelectorAll('[data-pane]') ?? []) {
      pane.querySelector(`[data-change-first="${activeChangeIdx}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeChangeIdx, flashNonce, left.id, right.id, sync, onlyChanges, singleSide]);

  function cell(row: DiffRow, side: 'a' | 'b') {
    const original = side === 'a';
    const n = original ? row.leftIdx : row.rightIdx;
    const text = n === null ? null : (original ? left : right).lines?.[n];
    const changed = n !== null && row.kind !== 's';
    const tone = original ? 'del' : 'add';
    return (
      <div
        className={'split-cell ' + (n === null ? 'diff-empty-stripe' : '')}
        data-side={side}
        style={{ backgroundColor: changed ? `var(--${tone}-bg)` : undefined }}
      >
        <span className="split-number" style={{ color: changed ? `var(--${tone}-ln)` : 'var(--text-3)' }}>
          {n !== null && n + 1}
        </span>
        <span className="split-sign" style={{ color: `var(--${tone}-ink)` }}>
          {changed && (original ? '−' : '+')}
        </span>
        <div
          data-find={n !== null ? lineField(side, n, prefix) : undefined}
          className={'split-line ' + ((markdownHeadings && headingClass(text)) || 'text-[13.5px]')}
        >
          {text != null &&
            renderMarkdownLine(
              text,
              row.kind === 'm' ? (original ? row.segsA : row.segsB) : undefined,
              markdownHeadings,
            )}
        </div>
      </div>
    );
  }

  function pane(side: 'both' | 'a' | 'b') {
    const seen = new Set<number>();
    return (
      <div data-pane={side} className="min-h-0 min-w-0 overflow-auto py-1.5">
        <div className="pb-[35vh]">
          {diff.rows.map((row, i) => {
            if (onlyChanges && row.kind === 's') return null;
            const n = row.changeIdx,
              selected = n !== null && n === activeChangeIdx;
            const first = n !== null && !seen.has(n);
            if (first) seen.add(n);
            const last = diff.rows[i + 1]?.changeIdx !== n;
            const strokes =
              selected &&
              [first && 'inset 0 1px 0 var(--blue-ring)', last && 'inset 0 -1px 0 var(--blue-ring)']
                .filter(Boolean)
                .join(', ');
            return (
              <div
                key={i + '-' + (selected ? flashNonce : 0)}
                data-change-first={first ? n : undefined}
                className={`relative grid ${side === 'both' ? 'grid-cols-2' : 'grid-cols-1'} ${n !== null ? 'cursor-pointer' : ''} ${selected && flashNonce ? 'row-flash' : ''}`}
                style={{ boxShadow: strokes || undefined }}
                onClick={() => {
                  if (n !== null) onSelectChange(n);
                }}
              >
                {selected && side !== 'b' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[3px] bg-[var(--blue)]"
                  />
                )}
                {side !== 'b' && cell(row, 'a')}
                {side !== 'a' && cell(row, 'b')}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div ref={scroller} className={'grid min-h-0 flex-1 ' + (sync || singleSide ? 'grid-cols-1' : 'grid-cols-2')}>
      {singleSide ? pane(singleSide) : sync ? (
        pane('both')
      ) : (
        <>
          {pane('a')}
          {pane('b')}
        </>
      )}
    </div>
  );
}
