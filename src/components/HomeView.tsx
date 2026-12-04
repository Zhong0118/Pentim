import { ArrowLeftRight, ClipboardPaste, FilePlus2, Folder, FolderOpen, X } from 'lucide-react';
import { useState } from 'react';
import type { RecentPreset } from '../types/pentim';
import { formatBytes } from '../lib/format';
import { PixelDropMark, VersionTag } from './BrandMarks';
import { FileThumbnail } from './import/FileThumbnail';
import { FileLabel } from './FileLabel';
import type { useVersionImport } from '../workspace/useVersionImport';

import type { useHistory } from '../workspace/useHistory';
import { RecentHistory } from './RecentHistory';

interface Props {
  history: ReturnType<typeof useHistory>; desktop: boolean;
  imports: ReturnType<typeof useVersionImport>;
  presets: RecentPreset[];
  sidebar: boolean;
  onPreset: (preset: RecentPreset) => void;
}
export function HomeView({ imports, presets, sidebar, onPreset, history, desktop }: Props) {
  const [over, setOver] = useState<number | null>(null);
  function slot(i: number) {
    const item = imports.stage[i],
      letter = String.fromCharCode(65 + i);
    const target = i === 0 ? 'a' : i === 1 ? 'b' : i;
    return (
      <div key={i} className={i === 1 ? 'pentim-slot-b-wrap min-w-0' : 'min-w-0'}>
        <article
          className={'import-slot ' + (i === 1 ? 'pentim-slot-b' : '')}
          data-import-slot={target}
          data-over={over === i}
          data-filled={!!item}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(i);
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(null);
            imports.drop(target, e.dataTransfer);
          }}
        >
          <header>
            <VersionTag letter={letter} accent={i === 1} />
            <strong>版本 {letter}</strong>
            {item && (
              <button
                className="icon-control ml-auto"
                disabled={imports.busy}
                aria-label={'清除版本 ' + letter}
                onClick={() => imports.clear(i)}
              >
                <X size={14} strokeWidth={1.75} />
              </button>
            )}
          </header>
          <button
            className="import-slot-content"
            disabled={imports.busy}
            aria-label={(item ? '替换' : '选择') + '版本 ' + letter + ' 文件'}
            onClick={() => imports.openFiles(target)}
          >
            {item ? (
              <>
                {item.kind === 'file' ? (
                  <FileThumbnail key={item.value.id} version={item.value} />
                ) : (
                  <Folder size={31} strokeWidth={1.75} />
                )}
                <span className="min-w-0 flex-1">
                  <strong>
                    <FileLabel name={item.value.name} path={item.value.path} />
                  </strong>
                  <small>
                    {item.kind === 'folder'
                      ? '文件夹'
                      : item.value.formatLabel + ' · ' + formatBytes(item.value.sizeBytes)}
                  </small>
                </span>
              </>
            ) : (
              <>
                <PixelDropMark />
                <span>
                  <strong>放入文件或文件夹</strong>
                  <small>拖放到此处，或点击选文件</small>
                </span>
              </>
            )}
          </button>
          <button
            className="link-button"
            disabled={imports.busy}
            onClick={() => imports.openFolder(target)}
            aria-label={'为版本 ' + letter + ' 选择文件夹'}
          >
            选择文件夹
          </button>
        </article>
      </div>
    );
  }
  return (
    <main
      className="workspace-shell"
      data-sidebar={sidebar}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        imports.drop('next', e.dataTransfer);
      }}
    >
      <section className="home-editor">
        <div className="mx-auto w-full max-w-[780px]">
          <h1>放入版本开始比较</h1>
          <p className="import-guide">一次可选 2–5 份同类文件，按导入顺序标为 A、B、C…，或放入两个文件夹。三份以上的文本会打开总览，其他格式可在顶栏切换对照版本。</p>
          <div className="import-grid">
            {slot(0)}
            <button
              className="icon-control justify-self-center"
              disabled={imports.busy}
              aria-label="交换版本 A 与 B"
              onClick={imports.swap}
            >
              <ArrowLeftRight size={15} strokeWidth={1.75} />
            </button>
            {slot(1)}
          </div>
          {imports.stage.length > 2 && (
            <div className="extra-slots">{imports.stage.slice(2).map((_, i) => slot(i + 2))}</div>
          )}
          {imports.error && (
            <p role="alert" className="import-error">
              {imports.error}
            </p>
          )}
          <div className="my-4 flex flex-wrap gap-2">
            {imports.stage[0] && imports.stage[1] && !imports.error && (
              <button className="action-primary" disabled={imports.busy} onClick={imports.resume}>继续比较</button>
            )}
            <button className="control-button" onClick={() => imports.openFiles()}>
              <FilePlus2 size={15} strokeWidth={1.75} />
              打开文件
            </button>
            <button className="control-button" onClick={() => imports.openFolder()}>
              <FolderOpen size={15} strokeWidth={1.75} />
              打开文件夹
            </button>
            <button className="control-button" onClick={() => imports.paste()}>
              <ClipboardPaste size={15} strokeWidth={1.75} />
              粘贴
            </button>
            {imports.stage.some(Boolean) && <button className="link-button" disabled={imports.busy} onClick={() => imports.reset()}>清空选择</button>}
          </div>
          <RecentHistory history={history} open={imports.reopen} desktop={desktop} busy={imports.busy}/>
          <section className="sample-list">
            <h2>示例比较</h2>
            {presets.map((p) => (
              <button key={p.id} disabled={imports.busy} onClick={() => onPreset(p)}>
                <FileLabel name={p.title} />
                <small>{p.countLabel}</small>
              </button>
            ))}
          </section>
        </div>
      </section>
      {sidebar && (
        <aside className="home-aside">
          <h2>导入方式</h2>
          <p>可以拖入文件、打开本地文件，或粘贴文字。选好两份同类文件后会自动进入比较。</p>
          <h2>快捷键</h2>
          <dl>
            <dt>打开文件</dt>
            <dd>
              <kbd>⌘O</kbd>
            </dd>
            <dt>粘贴文本或文件</dt>
            <dd>
              <kbd>⌘V</kbd>
            </dd>
            <dt>新比较</dt>
            <dd>
              <kbd>⌘N</kbd>
            </dd>
            <dt>偏好设置</dt>
            <dd>
              <kbd>⌘,</kbd>
            </dd>
          </dl>
        </aside>
      )}
    </main>
  );
}
