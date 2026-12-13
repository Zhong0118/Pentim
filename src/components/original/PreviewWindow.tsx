import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus, X } from 'lucide-react';
import { closePreview, receivePreview, type PreviewData } from '../../lib/preview';
import { shortcut } from '../../lib/platform';
import { columnLetter } from '../../lib/comparison/workbook';
import { formatBytes } from '../../lib/format';
import type { WorkbookSheet } from '../../types/workbook';
import type { DocumentVersion, InlineSegment } from '../../types/pentim';
import { FileLabel } from '../FileLabel';
import { WordPage } from './WordPage';
import { PdfCanvas } from './PdfCanvas';
import { SlideCanvas } from './SlideCanvas';

const noLines = new Set<number>(), noEdits = new Map<number, InlineSegment[]>();
const noop = () => {};
const batch = 200;
function Sheet({ sheet, page }: { sheet: WorkbookSheet; page: number }) {
  const rows = sheet.rows.slice(page * batch, (page + 1) * batch);
  const columns = [...new Set(rows.flatMap(r => r.cells.map(cell => cell.column)))].sort((a, b) => a - b);
  if (!rows.length) return <p>空工作表</p>;
  return <table className="preview-grid">
    <thead><tr><th></th>{columns.map(c => <th key={c}>{columnLetter(c)}</th>)}</tr></thead>
    <tbody>{rows.map(row => {
      const cells = new Map(row.cells.map(c => [c.column, c.value]));
      return <tr key={row.number}><th>{row.number}</th>
        {columns.map(c => <td key={c}>{cells.get(c)}</td>)}
      </tr>;
    })}</tbody>
  </table>;
}

function Original({ version: v, page, sheet }: { version: DocumentVersion; page: number; sheet?: WorkbookSheet }) {
  if (sheet) return <Sheet sheet={sheet} page={page}/>;
  if (v.dataUrl) return <img src={v.dataUrl} alt={v.name} className="preview-image"/>;
  if (v.family === 'word' && v.file) return <WordPage version={v} changed={noLines} edits={noEdits}
    active={null} contextLine={null} side="before" selectLine={noop} onLayout={noop}/>;
  if (v.family === 'presentation' && v.file) return <SlideCanvas file={v.file} page={page}/>;
  if (v.family === 'pdf' && v.file) return <PdfCanvas file={v.file} page={page} width={1800}/>;
  if (v.lines) return <pre>{v.lines.join('\n')}</pre>;
  return <p>这份文件暂时无法预览</p>;
}

function Viewer({ data }: { data: PreviewData }) {
  const [index, setIndex] = useState(data.index);
  const [zoom, setZoom] = useState(100);
  const [sheetName, setSheet] = useState(data.sheet);
  const [position, setPosition] = useState(data.page);
  const version = data.versions[index];
  const sheet = version.sheets?.find(s => s.name === sheetName) ?? version.sheets?.[0];
  const total = Math.max(1, sheet ? Math.ceil(sheet.rows.length / batch) : version.pages?.length ?? 1);
  const page = Math.min(position, total - 1);
  const scroll = useRef<HTMLDivElement>(null);
  const step = (delta: number) => setZoom(z => Math.max(25, Math.min(300, z + delta)));
  useEffect(() => {
    document.title = version.name + ' · Pentim';
    scroll.current?.scrollTo(0, 0);
  }, [index, page, sheet]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLSelectElement || e.altKey) return;
      if (e.key === 'ArrowLeft') setIndex(Math.max(0, index - 1));
      else if (e.key === 'ArrowRight') setIndex(Math.min(data.versions.length - 1, index + 1));
      else if (e.key === 'PageDown' && total > 1) setPosition(Math.min(total - 1, page + 1));
      else if (e.key === 'PageUp' && total > 1) setPosition(Math.max(0, page - 1));
      else if (e.key === '+' || e.key === '=') step(25);
      else if (e.key === '-') step(-25);
      else if (e.key === '0') setZoom(100);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) void closePreview();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [data, index, page, total]);
  useEffect(() => {
    const surface = scroll.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      step(event.deltaY < 0 ? 10 : -10);
    };
    surface.addEventListener('wheel', wheel, { passive: false });
    return () => surface.removeEventListener('wheel', wheel);
  }, []);
  return <main className="preview-window">
    <header>
      <div role="group" aria-label="切换原件">
        {data.versions.map((v, i) => <button key={v.id} title={v.name} aria-pressed={i === index}
          onClick={() => setIndex(i)}>{String.fromCharCode(65 + i)}</button>)}
      </div>
      <strong><FileLabel name={version.name}/></strong>
      <button aria-label="缩小" disabled={zoom <= 25} onClick={() => step(-25)}><Minus/></button>
      <button className="preview-zoom" title="恢复 100%" onClick={() => setZoom(100)}>{zoom}%</button>
      <button aria-label="放大" disabled={zoom >= 300} onClick={() => step(25)}><Plus/></button>
      <button aria-label="适应窗口" title="适应窗口" onClick={() => {
        const surface = scroll.current!;
        const content = surface.querySelector<HTMLElement>('.preview-page')!;
        const scale = Math.min(1, (surface.clientWidth - 40) / content.scrollWidth,
          (surface.clientHeight - 40) / content.scrollHeight);
        setZoom(Math.max(25, Math.floor(scale * 100)));
        surface.scrollTo(0, 0);
      }}><Maximize/></button>
      <button aria-label="关闭预览" title="关闭预览（Esc）" onClick={closePreview}><X/></button>
    </header>
    <div ref={scroll} className="preview-scroll">
      <div className="preview-page" style={{zoom:zoom / 100, width: 'calc(100vw - 48px)'}} data-format={version.family}>
        <Original key={version.id} version={version} page={page} sheet={sheet}/>
      </div>
    </div>
    <footer>
      <span>{version.formatLabel} · {formatBytes(version.sizeBytes)}</span>
      {sheet && <select aria-label="工作表" value={sheet.name} onChange={e => { setSheet(e.target.value); setPosition(0); }}>
        {version.sheets?.map(s => <option key={s.name}>{s.name}</option>)}
      </select>}
      {total > 1 && <div className="preview-pages">
        <button aria-label="上一页" onClick={() => setPosition(page - 1)} disabled={!page}><ChevronLeft/></button>
        <span>{page + 1} / {total}</span>
        <button aria-label="下一页" onClick={() => setPosition(page + 1)} disabled={page + 1 === total}><ChevronRight/></button>
      </div>}
      <span className="preview-hints">{data.versions.length > 1 && '← → 切换版本 · '}{shortcut}滚轮缩放 · Esc 关闭</span>
    </footer>
  </main>;
}

export default function PreviewWindow({ token }: { token: string }) {
  const [data, setData] = useState<PreviewData>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') void closePreview(); };
    window.addEventListener('keydown', key);
    const stop = receivePreview(token, setData, () => setFailed(true));
    return () => { stop(); window.removeEventListener('keydown', key); };
  }, [token]);
  return data ? <Viewer data={data}/> : <p role="status" className="p-5 text-sm">
    {failed ? '预览已失效，请从比较窗口重新打开' : '正在打开原件…'}
  </p>;
}
