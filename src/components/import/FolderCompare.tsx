import { childPath, shortcut } from '../../lib/platform';
import { Switch } from '@base-ui/react/switch';
import { ChevronRight, File as FileIcon, Folder } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FolderRow } from '../../lib/folders';
import { useFolderRows } from '../../workspace/useFolderRows';
import type { FolderPair } from '../../lib/importSources';
import { readBrowserFile, readTauriPath } from '../../lib/fileIO';
import { checkCompatibility } from '../../lib/format';
import type { DocumentVersion } from '../../types/pentim';
import { FileLabel } from '../FileLabel';
import { VersionTag } from '../BrandMarks';

const labels = { added: '新增', removed: '删除', modified: '修改', same: '相同', unchecked: '待核对' };
interface Props {
  sources: FolderPair;
  initialRows?: FolderRow[];
  active: boolean;
  sidebar: boolean;
  onCompare: (files: DocumentVersion[]) => void;
  onError: (message: string) => void;
}

export function FolderCompare({ sources, initialRows, active, sidebar, onCompare, onError }: Props) {
  const { rows, error, refreshing, retry } = useFolderRows(sources, initialRows, active);
  const [onlyChanges, setOnlyChanges] = useState(true);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const savedScrollTop = useRef(0);
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = active;
    if (active && list.current) list.current.scrollTop = savedScrollTop.current;
    return () => {
      live.current = false;
    };
  }, [active]);
  const counts = useMemo(() => {
    const c = { added: 0, removed: 0, modified: 0, same: 0, unchecked: 0 };
    for (const r of rows ?? []) c[r.status]++;
    return c;
  }, [rows]);
  const visible = useMemo(
    () => (onlyChanges ? rows?.filter((r) => r.status !== 'same') : rows),
    [rows, onlyChanges],
  );
  const lastPage = Math.max(0, Math.ceil((visible?.length ?? 0) / 100) - 1);
  useLayoutEffect(() => {
    if (visible && page > lastPage) {
      setPage(lastPage);
      savedScrollTop.current = 0;
      if (list.current) list.current.scrollTop = 0;
    }
  }, [page, lastPage, visible]);
  async function inspect(path: string) {
    setBusy(true);
    try {
      const files = await Promise.all(
        sources.map(async (source) => {
          if (source.path) return readTauriPath(childPath(source.path, path));
          const file = source.entries?.get(path);
          if (!file) throw new Error(`「${path}」已不可用，请重新选择文件夹`);
          return { ...(await readBrowserFile(file)), displayPath: source.name + '/' + path };
        }),
      );
      const reason = checkCompatibility(files);
      if (reason) throw new Error(reason);
      if (live.current) {
        // Capture the final position even if the WebView has not dispatched its scroll event yet.
        if (list.current) savedScrollTop.current = list.current.scrollTop;
        onCompare(files);
      }
    } catch (err) {
      if (live.current) onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  function move(next: number) {
    setPage(next);
    list.current?.scrollTo(0, 0);
  }
  return (
    <main className="workspace-shell" data-sidebar={sidebar}>
      <section className="flex min-w-0 min-h-0 flex-col">
        <div className="folder-versions">
          {sources.map((s, i) => (
            <div key={i}>
              <VersionTag letter={i ? 'B' : 'A'} accent={!!i} />
              <FileLabel name={s.name} path={s.path} />
            </div>
          ))}
        </div>
        <div ref={list} className="folder-list min-h-0 flex-1 overflow-auto" aria-busy={refreshing}
          onScroll={event => { if (active) savedScrollTop.current = event.currentTarget.scrollTop; }}>
          {!rows ? (
            !error && <p role="status">正在比较文件夹…</p>
          ) : (
            !visible?.length && <p>{rows.length ? '已比较的项目全部相同' : '两个文件夹均为空'}</p>
          )}
          {visible?.slice(page * 100, (page + 1) * 100).map((row) => {
            const root = sources[row.status === 'removed' ? 0 : 1];
            const content = (
              <>
                {row.directory ? (
                  <Folder size={15} strokeWidth={1.75} />
                ) : (
                  <FileIcon size={15} strokeWidth={1.75} />
                )}
                <FileLabel name={row.path} path={childPath(root.path ?? root.name, row.path)} />
                <span data-kind={row.status}>{labels[row.status]}</span>
                {row.filePair && <ChevronRight size={14} strokeWidth={1.75} />}
              </>
            );
            return row.filePair ? (
              <button key={row.path} className="folder-row" disabled={busy} onClick={() => inspect(row.path)}>
                {content}
              </button>
            ) : (
              <div key={row.path} className="folder-row">
                {content}
              </div>
            );
          })}
        </div>
        {error && <p role="alert" className="shrink-0 px-3.5 py-2 text-[12px] text-[var(--warn-ink)]">
          {rows && '已保留上次比较结果。'}{error}{' '}
          <button className="link-button" onClick={retry} disabled={refreshing}>重试</button>
        </p>}
        {visible && visible.length > 100 && (
          <div className="result-pager">
            <button disabled={!page} onClick={() => move(page - 1)}>
              上一页
            </button>
            {page + 1} / {Math.ceil(visible.length / 100)}
            <button disabled={(page + 1) * 100 >= visible.length} onClick={() => move(page + 1)}>
              下一页
            </button>
          </div>
        )}
      </section>
      {sidebar && (
        <aside className="home-aside">
          <h2>目录差异{refreshing && rows && <small className="ml-2 font-normal">正在刷新…</small>}</h2>
          <dl>
            {Object.entries(labels).map(
              ([k, v]) =>
                (k !== 'unchecked' || counts.unchecked > 0) && (
                  <div className="contents" key={k}>
                    <dt>{v}</dt>
                    <dd>{counts[k as keyof typeof counts]}</dd>
                  </div>
                ),
            )}
          </dl>
          <label className="filter-switch">
            <Switch.Root
              checked={onlyChanges}
              onCheckedChange={(checked) => {
                setOnlyChanges(checked);
                move(0);
              }}
            >
              <Switch.Thumb />
            </Switch.Root>
            只看改动
          </label>
          {sources.some((s) => s.filesOnly) && <p>此浏览器文件选择器仅提供文件，空目录未计入。</p>}
          <h2>快捷键</h2>
          <dl>
            <dt>打开选中项</dt>
            <dd>
              <kbd>Enter</kbd>
            </dd>
            <dt>新比较</dt>
            <dd>
              <kbd>{shortcut}N</kbd>
            </dd>
          </dl>
        </aside>
      )}
    </main>
  );
}
