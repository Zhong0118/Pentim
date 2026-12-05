import { useLayoutEffect, useRef } from 'react';
import type { PageBox } from '../../lib/formats/pdfText';

export interface LineFocus {
  active?: number | null;
  nonce?: number;
  contextLine?: number | null;
  selectLine?: (line: number) => void;
}
export interface LineBox extends PageBox {
  line: number;
  fragments?: PageBox[];
}
export function LineTargets({
  boxes,
  side,
  active,
  nonce,
  selectLine,
  contextBox,
  scrollToActive = true,
}: LineFocus & { boxes: LineBox[]; side?: string; contextBox?: PageBox; scrollToActive?: boolean }) {
  const current = useRef<HTMLButtonElement>(null);
  const context = useRef<HTMLSpanElement>(null);
  const selectedBox = boxes.find((b) => b.line === active);
  useLayoutEffect(() => {
    if (scrollToActive) (current.current ?? context.current)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, nonce, selectedBox, contextBox, scrollToActive]);
  return (
    <>
      {contextBox && (
        <span
          ref={context}
          aria-hidden
          className="pointer-events-none absolute"
          style={{ left: 100 * contextBox.left + '%', top: 100 * contextBox.top + '%' }}
        />
      )}
      {boxes
        .filter((b) => Number.isFinite(b.left))
        .map((b, i) => (
          <button
            key={i}
            type="button"
            ref={b.line === active ? current : undefined}
            className={b.fragments ? 'pdf-line-target' : 'pdf-mark'}
            data-side={side}
            aria-current={b.line === active || undefined}
            aria-label={`${side === 'before' ? '原文' : '修订'}第 ${b.line + 1} 行改动`}
            onClick={() => selectLine?.(b.line)}
            style={{
              left: 100 * b.left + '%',
              top: 100 * b.top + '%',
              width: 100 * (b.right - b.left) + '%',
              height: 100 * (b.bottom - b.top) + '%',
            }}
          >
            {b.fragments?.map((part, j) => <span key={j} className="pdf-mark" data-side={side} aria-hidden style={{
              left:100 * (part.left - b.left) / (b.right - b.left) + '%',
              top:100 * (part.top - b.top) / (b.bottom - b.top) + '%',
              width:100 * (part.right - part.left) / (b.right - b.left) + '%',
              height:100 * (part.bottom - part.top) / (b.bottom - b.top) + '%',
            }}/>)}
          </button>
        ))}
    </>
  );
}
