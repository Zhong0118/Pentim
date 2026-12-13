import { shortcut, windows } from '../lib/platform';
import {
  ArrowLeftRight, Eye, ChevronRight, ClipboardPaste, Columns2, FileCode2, FilePlus2, FileText,
  Folder, FolderOpen, History, Image, Layers, Sheet, X,
} from 'lucide-react';
import { useState } from 'react';
import type { RecentPreset } from '../types/pentim';
import { formatBytes } from '../lib/format';
import { PixelDropMark, VersionTag } from './BrandMarks';
import { FileThumbnail } from './import/FileThumbnail';
import { FileLabel } from './FileLabel';
import type { useVersionImport } from '../workspace/useVersionImport';
import type { useHistory } from '../workspace/useHistory';
import { RecentHistory } from './RecentHistory';
import { UpdateCheck, type useUpdater } from './UpdateCheck';

const formats = [
  [FileCode2, '文本与代码', 'TXT、Markdown、JSON 等'],
  [FileText, '文档', 'DOCX、PDF、PPTX'],
  [Sheet, '表格', 'Excel、CSV、TSV'],
  [Image, '图片', 'PNG、JPG、WebP 等'],
  [Folder, '文件夹', '逐层比较目录和文件内容'],
] as const;

interface Props {
  preview: (id: string) => void;
  onTimeline: () => void;
  history: ReturnType<typeof useHistory>;
  updater: ReturnType<typeof useUpdater>;
  desktop: boolean;
  imports: ReturnType<typeof useVersionImport>;
  presets: RecentPreset[];
  sidebar: boolean;
  onPreset: (preset: RecentPreset) => void;
}
export function HomeView({ preview, imports, presets, sidebar, onPreset, history, desktop, updater, onTimeline }: Props) {
  const [over, setOver] = useState<number | null>(null);
  const { stage, busy } = imports;
  const first = stage[0] ?? stage[1];
  const ready = !!stage[0] && !!stage[1] && !imports.error;
  const folder = first?.kind === 'folder';
  const canAddFile = !folder && stage.filter(Boolean).length < 5;
  const canTrack = desktop && !ready && first?.kind === 'file' && first.value.path;
  function slot(i: number) {
    const item = stage[i], letter = String.fromCharCode(65 + i);
    const target = i === 0 ? 'a' : i === 1 ? 'b' : i;
    const chooseFolder = folder;
    return (
      <div key={i} className={i === 1 ? 'pentim-slot-b-wrap min-w-0' : 'min-w-0'}>
        <article
          className={'import-slot ' + (i === 1 ? 'pentim-slot-b' : '')}
          data-import-slot={target} data-over={over === i} data-filled={!!item}
          onDragOver={e => { e.preventDefault(); setOver(i); }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
          onDrop={e => {
            e.preventDefault();
            e.stopPropagation();
            setOver(null);
            imports.drop(target, e.dataTransfer);
          }}
        >
          <header>
            <VersionTag letter={letter} accent={i === 1} />
            {item?.kind === 'file' && <button className="icon-control ml-auto" disabled={busy} title="快速查看原件（空格）"
              aria-label={'快速查看版本 ' + letter} onClick={() => preview(item.value.id)}><Eye size={15} strokeWidth={1.75}/></button>}
            {item && <button className={'icon-control ' + (item.kind === 'folder' ? 'ml-auto' : 'ml-1')} disabled={busy}
              aria-label={'清除版本 ' + letter} onClick={() => imports.clear(i)}>
              <X size={15} strokeWidth={1.75} />
            </button>}
          </header>
          <button className="import-slot-content" disabled={busy}
            aria-label={chooseFolder ? '为版本 ' + letter + (item ? ' 替换文件夹' : ' 选择文件夹') : (item ? '替换' : '选择') + '版本 ' + letter + ' 文件'}
            onClick={() => chooseFolder ? imports.openFolder(target) : imports.openFiles(target)}>
            {item ? (
              <>
                {item.kind === 'file' ? <FileThumbnail key={item.value.id} version={item.value} /> : <Folder size={31} strokeWidth={1.75} />}
                <span className="min-w-0 flex-1">
                  <strong><FileLabel name={item.value.name} path={item.value.path} /></strong>
                  <small>{item.kind === 'folder' ? '文件夹' : item.value.formatLabel + ' · ' + formatBytes(item.value.sizeBytes)}</small>
                </span>
              </>
            ) : (
              <>
                <PixelDropMark />
                <span>
                  <strong>{chooseFolder ? '选择另一个文件夹' : first ? '选择另一份文件' : '拖入文件或文件夹'}</strong>
                  <small>{chooseFolder ? '点击选择或拖到这里' : first?.kind === 'file'
                    ? '与 ' + (i === 1 ? 'A' : 'B') + ' 同类 · ' + first.value.formatLabel : '点击选择文件'}</small>
                </span>
              </>
            )}
          </button>
          {!first && <button className="link-button slot-folder" disabled={busy}
            onClick={() => imports.openFolder(target)} aria-label={'为版本 ' + letter + ' 选择文件夹'}>
            <FolderOpen size={14} strokeWidth={1.75} />选择文件夹
          </button>}
        </article>
      </div>
    );
  }
  return (
    <main className="workspace-shell" data-sidebar={sidebar}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); imports.drop('next', e.dataTransfer); }}>
      <section className="home-editor">
        <div className="mx-auto w-full max-w-[800px]">
          <div className="home-heading">
            <h1>{ready ? '已选版本' : '新建比较'}</h1>
            {first && <button className="link-button" disabled={busy} onClick={() => imports.reset()}>清空选择</button>}
          </div>
          <p className="import-guide">{first ? ready ? '可替换任一版本，或继续上次的比较' : '放入另一个版本后自动开始比较'
            : '一次选择 2–5 份同类文件，按导入顺序比较，或选择两个文件夹'}</p>
          <div className="import-grid">
            {slot(0)}
            <button className="icon-control justify-self-center" disabled={busy || !first}
              aria-label="交换版本 A 与 B" title="交换版本 A 与 B" onClick={imports.swap}>
              <ArrowLeftRight size={16} strokeWidth={1.75} />
            </button>
            {slot(1)}
          </div>
          {stage.length > 2 && <div className="extra-slots">{stage.slice(2).map((_, i) => slot(i + 2))}</div>}
          {imports.error && <p role="alert" className="import-error">{imports.error}</p>}
          <div className="import-actions">
            {ready && <button className="action-primary" disabled={busy} onClick={imports.resume}>继续比较</button>}
            {canAddFile && (
              <button className={ready ? 'control-button' : 'action-primary'} disabled={busy} onClick={() => imports.openFiles()}>
                <FilePlus2 size={15} strokeWidth={1.75} />{ready ? '追加版本' : '打开文件'}
              </button>
            )}
            {(!first || (folder && !ready)) && <button className={folder ? 'action-primary' : 'control-button'}
              disabled={busy} onClick={() => imports.openFolder()}>
              <FolderOpen size={15} strokeWidth={1.75} />打开文件夹
            </button>}
            {canAddFile && <button className="control-button" disabled={busy} onClick={() => imports.paste()}>
              <ClipboardPaste size={15} strokeWidth={1.75} />粘贴
            </button>}
            {desktop && <button className="control-button" disabled={busy} onClick={onTimeline}>
              <History size={15} strokeWidth={1.75}/>版本时间线
            </button>}
            {busy && <span role="status">{imports.ocrProgress || '正在读取…'}</span>}
          </div>
          {canTrack && <div className="track-file">
            <button className="link-button" disabled={busy} onClick={imports.trackFile}>
              <History size={15} strokeWidth={1.75} />跟踪这份文件的修改
            </button>
            <span>切回时自动记录新版本，原文件快照仅存本机，最多 20 版</span>
          </div>}
          <RecentHistory history={history} open={imports.reopen} desktop={desktop} busy={busy}/>
          <section className="sample-list">
            <h2>示例比较</h2>
            {presets.map(p => {
              const multi = p.versions.length > 2;
              const Icon = multi ? Layers : Columns2;
              return <button key={p.id} disabled={busy} onClick={() => onPreset(p)}>
                <Icon size={17} strokeWidth={1.75} />
                <strong>{multi ? '多版本总览' : '双稿校对'}</strong>
                <FileLabel name={multi ? p.versions[0].name : p.title} />
                <small>{p.countLabel}</small>
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>;
            })}
          </section>
        </div>
      </section>
      {sidebar && (
        <aside className="home-aside import-aside">
          <section>
            <h2>支持的格式</h2>
            <dl className="format-list">
              {formats.map(([Icon, label, info]) => (
                <div key={label}>
                  <dt><Icon size={16} strokeWidth={1.75}/>{label}</dt>
                  <dd>{info}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h2>常用快捷键</h2>
            <dl>
              <dt>快速预览</dt><dd><kbd>空格</kbd></dd>
              <dt>打开文件</dt><dd><kbd>{shortcut}O</kbd></dd>
              <dt>粘贴文本或文件</dt><dd><kbd>{shortcut}V</kbd></dd>
              <dt>新建比较</dt><dd><kbd>{shortcut}N</kbd></dd>
              {desktop && <><dt>{windows ? '新建窗口' : '新建标签页'}</dt><dd><kbd>{shortcut}T</kbd></dd></>}
              <dt>偏好设置</dt><dd><kbd>{shortcut},</kbd></dd>
            </dl>
          </section>
          {desktop && <UpdateCheck updater={updater} />}
        </aside>
      )}
    </main>
  );
}
