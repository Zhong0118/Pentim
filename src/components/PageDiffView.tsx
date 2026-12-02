import { useMemo, useState } from 'react';
import { computePairDiff } from '../lib/diffEngine';
import type { PageComparison } from '../workspace/usePageComparison';
import { SplitDiffView } from './SplitDiffView';

import { SectionPicker } from './SectionPicker';
import { PagePixels } from './original/PagePixels';
import type { Comparison } from '../workspace/useComparison';
import { OriginalPair } from './original/OriginalPair';
import type { DocumentVersion } from '../types/pentim';

type Page = PageComparison['pages'][number];

function PageBodyDiff({ page, original, versions }: { page: Page; original: boolean; versions: [DocumentVersion, DocumentVersion] }) {
  const [activeChange, setActiveChange] = useState(-1);
  const { left, right, diff } = useMemo(() => {
    const left = { id: page.key + '/left', lines: page.before?.lines ?? [] };
    const right = { id: page.key + '/right', lines: page.after?.lines ?? [] };
    return { left, right, diff: page.missingText ? null : computePairDiff(left, right) };
  }, [page]);

  if (original) return <OriginalPair left={versions[0]} right={versions[1]} indices={[page.leftIndex, page.rightIndex]} diff={diff}/>;
  if (!diff) {
    return (
      <div className="min-h-0 flex-1 overflow-auto">
        <p className="border-b border-[var(--border-soft)] px-4 py-2 text-[12px] text-[var(--text-2)]">
          请核对原件，此组页面的正文无法完整对照。
        </p>
        <div className="grid grid-cols-2 divide-x divide-[var(--border-soft)]">
          {[page.before, page.after].map((side, i) => {
            const area = side?.lines.length ? '扫描区域' : '此页';
            const note = side?.ocr === 'failed' ? area + ' OCR 识别失败'
              : side?.ocr === 'empty' ? area + '未识别到正文' : '';
            return (
              <div key={i} className="whitespace-pre-wrap break-words p-4 text-[13px]">
                {note && <p className="mb-2 text-[var(--text-2)]">{note}</p>}
                {side ? side.lines.join('\n') || (!note && '此页无可提取文字') : '此版本无对应页'}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  if (!diff.rows.length) {
    return <p className="p-4 text-[13px] text-[var(--text-3)]">此页没有可比较的正文</p>;
  }
  return (
    <SplitDiffView
      left={left} right={right} diff={diff} markdownHeadings={false}
      activeChangeIdx={activeChange} flashNonce={0} onSelectChange={setActiveChange}
    />
  );
}

export function PageDiffView({ pages, selected, select, sourceMode, versions }: PageComparison & { sourceMode: Comparison['sourceMode']; versions: [DocumentVersion, DocumentVersion] }) {
  if (!selected) return null;
  const ocrSides = [selected.before?.ocr && '左页', selected.after?.ocr && '右页'].filter(Boolean);
  return (
    <>
      <div className="flex items-center gap-3 border-b border-[var(--border-soft)] bg-[var(--surface-sub)] px-4 py-2 text-[12px]">
        <SectionPicker label="对照页" value={selected.key} select={select} options={pages.map(p => ({
          key: p.key, label: p.location, detail: p.status + ' · ' + p.title }))}/>
        <span className="shrink-0 text-[var(--text-2)]">{selected.status}</span>
        {ocrSides.length > 0 && (
          <span className="text-[var(--text-3)]">{ocrSides.length === 2 ? '双页' : ocrSides[0]} OCR</span>
        )}
      </div>
      {sourceMode === 'pixels' && selected.leftIndex !== null && selected.rightIndex !== null
        ? <PagePixels key={selected.key} versions={versions} pages={[selected.leftIndex, selected.rightIndex]}/>
        : <PageBodyDiff key={sourceMode === 'body' ? selected.key : 'original'} page={selected} original={sourceMode !== 'body'} versions={versions}/>}
    </>
  );
}
