import { useState, type ReactNode } from 'react';
import { Switch } from '@base-ui/react/switch';
import { pageSource } from '../workspace/usePdfRerun';
import type { PageComparison } from '../workspace/usePageComparison';
import { SplitDiffView } from './SplitDiffView';

import { SectionPicker } from './SectionPicker';
import { PagePixels } from './original/PagePixels';
import type { Comparison } from '../workspace/useComparison';
import { OriginalPair } from './original/OriginalPair';
import type { DocumentVersion } from '../types/pentim';

type Page = PageComparison['pages'][number];

function PageBodyDiff({ page, original, versions, singleSide, sync, changedLinesOnly, openInspector, pageDiff:diff, activeLineChange:activeChange, focusChange, focusNonce }: {
  page:Page; original:boolean; singleSide?:'a'|'b'; sync:boolean; changedLinesOnly:boolean; versions:[DocumentVersion,DocumentVersion]; openInspector:()=>void;
} & Pick<PageComparison,'pageDiff'|'activeLineChange'|'focusChange'|'focusNonce'>) {
  const left = {id:page.key+'/A',lines:page.before?.lines ?? []}, right = {id:page.key+'/B',lines:page.after?.lines ?? []};
  if (original) return <OriginalPair sync={sync} left={versions[0]} right={versions[1]} indices={[page.leftIndex,page.rightIndex]} diff={diff}
    active={activeChange} nonce={focusNonce} onSelect={index => { focusChange(index); openInspector(); }}/>;
  if (!diff) {
    return (
      <div className="min-h-0 flex-1 overflow-auto">
        <p className="border-b border-[var(--border-soft)] px-4 py-2 text-[12px] text-[var(--text-2)]">
          请核对原件，此组页面的正文无法完整对照。
        </p>
        <div className={singleSide ? 'grid' : 'grid grid-cols-2 divide-x divide-[var(--border-soft)]'}>
          {[page.before, page.after].map((side, i) => {
            if (!side) return null;
            const area = side?.lines.length ? '扫描区域' : '此页';
            const note = side?.ocr === 'failed' ? area + ' OCR 识别失败'
              : side?.ocr === 'empty' ? area + '未识别到正文' : '';
            return (
              <div key={i} className="whitespace-pre-wrap break-words p-4 text-[13px]">
                {note && <p className="mb-2 text-[var(--text-2)]">{note}</p>}
                <span data-find={page.key+i}>{side.lines.join('\n') || (!note && '此页无可提取文字')}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  if (!diff.rows.length) {
    return <p className="p-4 text-[13px] text-[var(--text-3)]">此页没有可比较的正文，可在「原件对照」查看</p>;
  }
  return (
    <SplitDiffView singleSide={singleSide} sync={sync} onlyChanges={changedLinesOnly}
      prefix={page.key} left={left} right={right} diff={diff} markdownHeadings={false}
      activeChangeIdx={activeChange} flashNonce={focusNonce} onSelectChange={focusChange}
    />
  );
}

export function PageDiffView({ tools, textSync, changedLinesOnly, visiblePages, onlyChanged, setOnlyChanged, selected, select, sourceMode, versions, pdfRerun, ...focus }:
  PageComparison & { tools:ReactNode; textSync:boolean; changedLinesOnly:boolean; openInspector:()=>void; pdfRerun: Comparison['pdfRerun']; sourceMode: Comparison['sourceMode']; versions: [DocumentVersion, DocumentVersion] }) {
  const [sync,setSync]=useState(true);
  const singleSide = selected?.leftIndex === null ? 'b' : selected?.rightIndex === null ? 'a' : undefined;
  return <>
    {singleSide && selected && <p className="single-slide-label">{singleSide === 'a'
      ? `删除页 · 仅在左侧版本的第 ${selected.leftIndex! + 1} 页出现`
      : `新增页 · 仅在右侧版本的第 ${selected.rightIndex! + 1} 页出现`}</p>}
    {!selected ? <p className="flex-1 p-4 text-[13px]">没有符合筛选条件的页面</p>
      : sourceMode === 'pixels' && selected.leftIndex !== null && selected.rightIndex !== null
        ? <PagePixels key={selected.key} versions={versions} pages={[selected.leftIndex, selected.rightIndex]}/>
        : <PageBodyDiff singleSide={singleSide} changedLinesOnly={changedLinesOnly} sync={sourceMode==='body' ? textSync : sync} {...focus} key={sourceMode === 'body' ? selected.key : 'original'} page={selected} original={sourceMode !== 'body'} versions={versions}/>}
    {versions[0].family==='pdf' && selected && <div className="pdf-sources" data-single={singleSide}>{[selected.before,selected.after].map((page,i)=>{
      if(!page) return null;
      const physical=(i?selected.rightIndex:selected.leftIndex)!;
      const busy=pdfRerun.isBusy(versions[i],physical);
      return <div key={i}><span>{i?'B':'A'} · {pageSource(page)}</span>{page.ocr &&
        <button className="link-button" disabled={busy} aria-label={`重跑版本 ${i?'B':'A'} 第 ${physical+1} 页 OCR`}
          onClick={()=>void pdfRerun.rerun(versions[i],physical)}>{busy?'识别中…':'重跑 OCR'}</button>}</div>;
    })}</div>}
    <div className="bottom-navigation">
      {selected && <><SectionPicker label="对照页" value={selected.key} select={select} options={visiblePages.map(p => ({
        key: p.key, label: p.location, detail: p.status + ' · ' + p.title }))}/>
        <span className="truncate">{selected.status}</span></>}
      <div className="ml-auto"/>{tools}
      {sourceMode==='original' && selected?.before && selected.after && <label className="filter-switch"><Switch.Root checked={sync} onCheckedChange={setSync}><Switch.Thumb/></Switch.Root>左右同步滚动</label>}
      <label className="filter-switch"><Switch.Root checked={onlyChanged} onCheckedChange={setOnlyChanged}><Switch.Thumb/></Switch.Root>只看有改动页</label>
    </div>
  </>;
}
