import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Switch } from '@base-ui/react/switch';
import type { DocumentVersion, PairDiffResult } from '../../types/pentim';
import { PdfCanvas } from './PdfCanvas';
import { SlideCanvas } from './SlideCanvas';
import { WordPage } from './WordPage';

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
  const anchors = useMemo(() => {
    const sides = [new Map<number, number>(), new Map<number, number>()];
    for (const row of diff?.rows ?? [])
      if (row.changeIdx !== null) {
        if (row.leftIdx !== null) sides[0].set(row.leftIdx, row.changeIdx);
        if (row.rightIdx !== null) sides[1].set(row.rightIdx, row.changeIdx);
      }
    return sides.map((map) => ({ map, marked: new Set(map.keys()) }));
  }, [diff]);
  const leftPage = indices ? indices[0] : 0,
    rightPage = indices ? indices[1] : 0;
  const boxes = useMemo(
    () =>
      [left, right].map((v, i) => {
        const page = i ? rightPage : leftPage;
        return page === null
          ? []
          : v.pdfLayout?.[page]?.flatMap((b, line) => (anchors[i].marked.has(line) ? [{ ...b, line }] : []));
      }),
    [left, right, leftPage, rightPage, anchors],
  );
  useLayoutEffect(() => {
    driver.current = null;
  }, [active, nonce, diff]);
  function scroll(i: number, source: Element) {
    if (!sync || driver.current !== i) return;
    const peer = root.current?.children[1 - i];
    if (!peer) return;
    const target = peer.querySelector('iframe')?.contentDocument?.scrollingElement ?? peer;
    const max = source.scrollHeight - source.clientHeight;
    if (max > 0) target.scrollTop = (source.scrollTop / max) * (target.scrollHeight - target.clientHeight);
    const width = source.scrollWidth - source.clientWidth;
    if (width > 0) target.scrollLeft = (source.scrollLeft / width) * (target.scrollWidth - target.clientWidth);
  }
  return (
    <>
      <div className="original-pair" ref={root}>
        {[left, right].map((v, i) => {
          const page = indices ? indices[i] : 0,
            side = i ? 'after' : 'before';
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
              {page === null || !v.file ? (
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
                  onDrive={drive}
                  onScroll={(el) => scroll(i, el)}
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
