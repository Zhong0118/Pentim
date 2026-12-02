import { ArrowLeftRight, FilePlus2, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { DocumentVersion, RecentPreset } from '../types/pentim';
import { categories, type Category } from '../lib/categories';
import { formatBytes } from '../lib/format';
import { VersionTag } from './BrandMarks';
import { FileThumbnail } from './import/FileThumbnail';
import { ModePicker } from './import/ModePicker';

type Slot = 'a' | 'b' | 'extra';
interface HomeViewProps {
  loading: boolean;
  category: Exclude<Category, 'folder'>;
  slotA: DocumentVersion | null;
  slotB: DocumentVersion | null;
  extras: DocumentVersion[];
  compatibilityError: string | null;
  recentPresets: RecentPreset[];
  onPickSlot: (slot: Slot) => void;
  onDropFiles: (slot: Slot, files: FileList) => void;
  onClearSlot: (slot: 'a' | 'b' | number) => void;
  onSwapAB: () => void;
  onStartCompare: (mode: string) => void;
  onLoadSamplePreset: (preset: RecentPreset) => void;
  onFillSampleSlot: (slot: Slot) => void;
}

export function HomeView(props: HomeViewProps) {
  const { category, slotA, slotB, extras, compatibilityError } = props;
  const [modes, setModes] = useState({ text: 'split', image: 'curtain', document: 'original', table: 'aligned' });
  const [over, setOver] = useState<Slot | null>(null);
  const pixels = category === 'document' && (slotA?.family === 'pdf' || slotA?.family === 'presentation');
  const mode = modes[category] === 'pixels' && !pixels ? 'original' : modes[category];
  const info = categories[category];
  function slot(key: 'a' | 'b', file: DocumentVersion | null) {
    return <article data-import-slot={key} className="import-slot" data-over={over === key} data-filled={!!file}
      onDragOver={e => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver(null)}
      onDrop={e => { e.preventDefault(); setOver(null); if (e.dataTransfer.files.length) props.onDropFiles(key, e.dataTransfer.files); }}>
      <header><VersionTag letter={key.toUpperCase()} accent={key === 'b'}/><strong>{key === 'a' ? '基准版本' : '修订版本'}</strong>
        {!file && category === 'text' && <button className="link-button ml-auto" onClick={() => props.onFillSampleSlot(key)}>填入示例</button>}
        {file && <button className="icon-control ml-auto" aria-label={'移除 ' + file.name} onClick={() => props.onClearSlot(key)}><X size={15}/></button>}
      </header>
      <button className="import-slot-content" onClick={() => props.onPickSlot(key)} title={file?.name ?? '选择文件'}>
        {file ? <><FileThumbnail key={file.id} version={file}/><span className="min-w-0">
          <strong className="block truncate" title={file.name}>{file.name}</strong><small>{file.formatLabel} · {formatBytes(file.sizeBytes)}</small></span></>
          : <><FilePlus2 size={24} strokeWidth={1.75}/><span className="min-w-0"><strong className="block">拖入或选择文件</strong><small>{info.hint}</small></span></>}
      </button>
    </article>;
  }
  return <main className="home-grid"><section className="home-editor">
    <h1>比较{info.title === 'Excel' ? ' Excel 工作簿' : info.title}</h1>
    <div className="import-grid">{slot('a', slotA)}<button className="icon-control justify-self-center" onClick={props.onSwapAB} aria-label="交换两个版本"><ArrowLeftRight size={16}/></button>{slot('b', slotB)}</div>
    {extras.map((v, i) => <div className="extra-file" key={v.id}><VersionTag letter={String.fromCharCode(67+i)}/>
      <span className="truncate min-w-0" title={v.name}>{v.name}</span><small>{formatBytes(v.sizeBytes)}</small>
      <button className="icon-control ml-auto" aria-label={'移除 ' + v.name} onClick={() => props.onClearSlot(i)}><X size={14}/></button></div>)}
    {compatibilityError && <p role="alert" className="my-3 text-[13px] text-[var(--warn-ink)]">{compatibilityError}</p>}
    <h2>比较方式</h2><ModePicker category={category} pixels={pixels} value={mode} onChange={mode => setModes(old => ({ ...old, [category]: mode }))}/>
    <div className="my-5 flex items-center gap-3"><button className="action-primary" disabled={props.loading || !slotA || !slotB || !!compatibilityError}
      onClick={() => props.onStartCompare(mode)}>{props.loading ? '正在读取…' : '开始比较'}</button>
      {extras.length < 3 && <button className="control-button" onClick={() => props.onPickSlot('extra')}><Plus size={14}/>追加版本 {String.fromCharCode(67+extras.length)}</button>}
    </div>
    {category === 'text' && <section className="sample-list"><h2>示例比较</h2>{props.recentPresets.map(p => <button key={p.id} onClick={() => props.onLoadSamplePreset(p)}>
      <span className="truncate">{p.title}</span><small>{p.countLabel}</small></button>)}</section>}
    </section><aside className="home-aside"><h2>核对方式</h2>
      <p>{({ text: '逐行定位改动，展开后可核对词句。三份及以上文本可进入多版本总览。',
        document: '在左右原页核对改动，或切到正文逐字阅读。扫描 PDF 使用本机 OCR。',
        table: '在工作表间切换，查看原地址、新地址和单元格内容。',
        image: '并排查看原图，拖动卷帘检查局部，或直接查看像素变化。' })[category]}</p>
      <h2>快捷键</h2><dl><dt>打开文件</dt><dd><kbd>⌘O</kbd></dd><dt>新建比较窗口</dt><dd><kbd>⌘T</kbd></dd>
      <dt>偏好设置</dt><dd><kbd>⌘,</kbd></dd></dl>
    </aside></main>;
}
