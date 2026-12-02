import { useMemo } from 'react';
import type { DocumentVersion, PairDiffResult } from '../../types/pentim';
import { PdfCanvas } from './PdfCanvas';
import { SlideCanvas } from './SlideCanvas';
import { WordPage } from './WordPage';

interface Props { left: DocumentVersion; right: DocumentVersion; indices?: (number | null)[]; diff: PairDiffResult | null; active?: number }
export function OriginalPair({ left, right, indices, diff, active }: Props) {
  const marked = useMemo(() => {
    const sides = [new Set<number>(), new Set<number>()];
    for (const row of diff?.rows ?? []) if (row.kind !== 's') {
      if (row.leftIdx !== null) sides[0].add(row.leftIdx);
      if (row.rightIdx !== null) sides[1].add(row.rightIdx);
    }
    return sides;
  }, [diff]);
  return <div className="original-pair">{[left, right].map((v, i) => {
    const page = indices ? indices[i] : 0;
    const side = i ? 'after' : 'before';
    const row = diff?.rows.find(r => r.changeIdx === active);
    const activeLine = (i ? row?.rightIdx : row?.leftIdx) ?? null;
    const boxes = page === null ? [] : v.pdfLayout?.[page]?.filter((_, j) => marked[i].has(j));
    const changedLines = page === null ? [] : (v.slides?.[page]?.lines ?? []).filter((_, j) => marked[i].has(j));
    return <section key={v.id} className="original-side" aria-label={i ? '右侧原件' : '左侧原件'}>
      {page === null || !v.file ? <p>此版本无对应页</p>
        : v.family === 'pdf' ? <PdfCanvas file={v.file} page={page} side={side} boxes={boxes}/>
        : v.family === 'presentation' ? <><SlideCanvas file={v.file} page={page} lines={v.slides?.[page]?.lines} changed={marked[i]} side={side}/>
          {changedLines.length > 0 && <div className="slide-changes" data-side={side}><strong>{i ? '修订文字' : '原文字句'}</strong>{changedLines.map((line,j) => <p key={j}>{line}</p>)}</div>}</>
        : <WordPage version={v} changed={marked[i]} active={activeLine} side={side}/>}
    </section>;
  })}</div>;
}
