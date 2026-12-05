import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Switch } from '@base-ui/react/switch';
import type { DocumentVersion, InlineSegment, PairDiffResult } from '../../types/pentim';
import { PdfCanvas } from './PdfCanvas';
import { SlideCanvas } from './SlideCanvas';
import { WordPage } from './WordPage';
import { pdfChangedFragments } from './pdfMarks';
import { pairedWordParagraphs, correspondingScroll, type WordLines } from './wordLayout';

interface Props {
  left: DocumentVersion;
  right: DocumentVersion;
  indices?: (number | null)[];
  diff: PairDiffResult | null;
  active?: number;
  nonce?: number;
  onSelect: (index: number) => void;
  sync?: boolean;
}
export function OriginalPair({ left, right, indices, diff, active, nonce, onSelect, sync: externalSync }: Props) {
  const [localSync, setSync] = useState(true);
  const sync = externalSync ?? localSync;
  const root = useRef<HTMLDivElement>(null),
    driver = useRef<number | null>(null);
  const [leftLayout, setLeftLayout] = useState<WordLines | null>(null);
  const [rightLayout, setRightLayout] = useState<WordLines | null>(null);
  const wordAnchors = useMemo(() => pairedWordParagraphs(diff, leftLayout, rightLayout), [diff, leftLayout, rightLayout]);
  const expected = useRef(new WeakMap<Element, { top: number; left: number }>());
  const anchors = useMemo(() => {
    const sides = [new Map<number, number>(), new Map<number, number>()];
    const edits = [new Map<number, InlineSegment[]>(), new Map<number, InlineSegment[]>()];
    for (const row of diff?.rows ?? [])
      if (row.changeIdx !== null) {
        if (row.leftIdx !== null) sides[0].set(row.leftIdx, row.changeIdx);
        if (row.rightIdx !== null) sides[1].set(row.rightIdx, row.changeIdx);
        if (row.leftIdx !== null && row.segsA) edits[0].set(row.leftIdx, row.segsA);
        if (row.rightIdx !== null && row.segsB) edits[1].set(row.rightIdx, row.segsB);
      }
    return sides.map((map, i) => ({ map, marked: new Set(map.keys()), edits: edits[i] }));
  }, [diff]);
  const leftPage = indices ? indices[0] : 0,
    rightPage = indices ? indices[1] : 0;
  const boxes = useMemo(() => {
    let ctx: CanvasRenderingContext2D | null = null;
    const measure = (text:string, font = 'sans-serif') => {
      ctx ??= document.createElement('canvas').getContext('2d')!;
      ctx.font = '100px ' + font;
      return ctx.measureText(text).width;
    };
    return [left, right].map((v, i) => {
      const page = i ? rightPage : leftPage;
      return page === null ? [] : v.pdfLayout?.[page]?.flatMap((b, line) => {
        if (!anchors[i].marked.has(line)) return [];
        const edits = anchors[i].edits.get(line);
        return [{ ...b, line, fragments:edits && pdfChangedFragments(b, edits, measure) }];
      });
    });
  }, [left, right, leftPage, rightPage, anchors]);
  useLayoutEffect(() => {
    driver.current = null;
  }, [active, nonce, diff]);
  function scroll(i: number, source: Element) {
    if (!sync) return;
    const target = root.current?.children[1 - i];
    if (!target || target === source) return;
    const word = left.family === 'word' && right.family === 'word';
    if (word) {
      const previous = expected.current.get(source);
      expected.current.delete(source);
      if (previous && Math.abs(source.scrollTop - previous.top) < 1 && Math.abs(source.scrollLeft - previous.left) < 1) return;
    } else if (driver.current !== i) return;
    const max = source.scrollHeight - source.clientHeight;
    if (max > 0) {
      const fraction = source.scrollTop / max;
      target.scrollTop = word && wordAnchors.length && source.scrollTop > 0 && source.scrollTop < max - 1
        ? correspondingScroll(wordAnchors, i, source, target)
        : fraction * (target.scrollHeight - target.clientHeight);
    }
    const width = source.scrollWidth - source.clientWidth;
    if (width > 0) target.scrollLeft = (source.scrollLeft / width) * (target.scrollWidth - target.clientWidth);
    if (word) expected.current.set(target, { top: target.scrollTop, left: target.scrollLeft });
  }
  const singlePage = indices?.includes(null);
  return (
    <>
      <div className="original-pair" data-single-page={singlePage || undefined} ref={root}>
        {[left, right].map((v, i) => {
          const page = indices ? indices[i] : 0,
            side = i ? 'after' : 'before';
          if (page === null) return null;
          const { map, marked } = anchors[i];
          const pos = active === undefined ? undefined : diff?.changes[active]?.rows[0];
          const field = i ? 'rightIdx' : 'leftIdx';
          const line = pos === undefined ? null : diff!.rows[pos][field];
          // A one-sided block has no mark on its peer. Scroll that pane to the next
          // surviving line, or the last preceding one for an edit at end of file.
          let contextLine: number | null = null;
          if (line === null && pos !== undefined && diff) {
            const end = diff.changes[active!].rows.at(-1)!;
            for (let j = end + 1; j < diff.rows.length && contextLine === null; j++)
              contextLine = diff.rows[j][field];
            for (let j = pos - 1; j >= 0 && contextLine === null; j--) contextLine = diff.rows[j][field];
          }
          const focus = {
            active: line,
            contextLine,
            nonce,
            selectLine: (line: number) => {
              const index = map.get(line);
              if (index !== undefined) onSelect(index);
            },
          };
          const drive = () => {
            driver.current = i;
          };
          return (
            <section
              key={v.id}
              className="original-side"
              aria-label={i ? '右侧原件' : '左侧原件'}
              onWheelCapture={drive}
              onPointerDownCapture={drive}
              onKeyDownCapture={drive}
              onTouchStartCapture={drive}
              onScroll={(e) => scroll(i, e.currentTarget)}
            >
              {!v.file ? (
                <p>此版本无对应页</p>
              ) : v.family === 'pdf' ? (
                <PdfCanvas
                  file={v.file}
                  page={page}
                  side={side}
                  {...focus}
                  boxes={boxes[i]}
                  contextBox={contextLine === null ? undefined : v.pdfLayout?.[page]?.[contextLine]}
                />
              ) : v.family === 'presentation' ? (
                <SlideCanvas
                  file={v.file}
                  page={page}
                  lines={v.slides?.[page]?.lines}
                  changed={marked}
                  side={side}
                  {...focus}
                />
              ) : (
                <WordPage
                  version={v}
                  changed={marked}
                  side={side}
                  {...focus}
                  edits={anchors[i].edits}
                  onLayout={i ? setRightLayout : setLeftLayout}
                />
              )}
            </section>
          );
        })}
      </div>
      {externalSync === undefined && (
        <div className="bottom-navigation justify-end">
          <label className="filter-switch">
            <Switch.Root checked={sync} onCheckedChange={setSync}>
              <Switch.Thumb />
            </Switch.Root>
            左右同步滚动
          </label>
        </div>
      )}
    </>
  );
}
