import { File, Folder, FolderOpen, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { compareFolders, folderFromFiles, pickBrowserDirectory, type FolderRow, type FolderSource } from '../../lib/folders';
import { isTauriRuntime, readBrowserFile, readTauriPath } from '../../lib/fileIO';
import { checkCompatibility, fileExtension } from '../../lib/format';
import type { DocumentVersion } from '../../types/pentim';

const labels = { added: '新增', removed: '删除', modified: '修改', same: '相同', unchecked: '待核对' };
const supported = /^(txt|mdx?|markdown|csv|tsv|json|yaml|yml|toml|xml|log|js|ts|tsx|jsx|rs|py|css|html|java|go|swift|sql|sh|c|h|cpp|docx|pptx|xlsx|xls|pdf|png|jpe?g|gif|svg|webp)$/;
interface Props { openRef: RefObject<(() => void) | null>; active: boolean; onCompare: (files: DocumentVersion[]) => void; onError: (message: string) => void }

export function FolderCompare({ openRef, active, onCompare, onError }: Props) {
  const [sources, setSources] = useState<(FolderSource | undefined)[]>([]);
  const [rows, setRows] = useState<FolderRow[]>();
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const side = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  function replace(i: number, folder?: FolderSource) {
    if (!folder) return;
    setSources(old => { const next = [...old]; next[i] = folder; return next; });
    setRows(undefined); setPage(0);
  }
  async function pick(i: number) {
    if (!isTauriRuntime()) {
      if ('showDirectoryPicker' in window) {
        try { replace(i, await pickBrowserDirectory()); return; }
        catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          if (!(e instanceof DOMException && e.name === 'SecurityError')) { onError(String(e)); return; }
        }
      }
      side.current = i;
      input.current!.value = '';
      input.current!.click();
      return;
    }
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const path = await open({ directory: true, multiple: false });
      if (path) replace(i, { name: path.split('/').pop() || path, path });
    } catch (e) { onError(String(e)); }
  }
  const openNext = useEffectEvent(() => { if (!busy) void pick(sources[0] ? 1 : 0); });
  useEffect(() => { openRef.current = () => openNext(); return () => { openRef.current = null; }; }, [openRef]);
  const dropped = useEffectEvent((paths: string[], position: {x: number; y: number}) => {
    if (busy) return;
    const hit = document.elementFromPoint(position.x / devicePixelRatio, position.y / devicePixelRatio);
    const slot = hit?.closest<HTMLElement>('[data-folder-slot]')?.dataset.folderSlot;
    const start = paths.length > 1 ? 0 : slot ? Number(slot) : sources[0] ? 1 : 0;
    paths.slice(0, 2-start).forEach((path, i) => replace(start+i, { name: path.split('/').pop() || path, path }));
  });
  useEffect(() => {
    if (!active || !isTauriRuntime()) return;
    let live = true;
    const subscription = import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent(({ payload }) => { if (live && payload.type === 'drop') dropped(payload.paths, payload.position); }));
    return () => { live = false; void subscription.then(stop => stop()).catch(() => {}); };
  }, [active]);
  async function compare() {
    if (!sources[0] || !sources[1]) return;
    setBusy(true);
    try { setRows(await compareFolders(sources[0], sources[1])); setPage(0); }
    catch (e) { setRows(undefined); onError(String(e)); }
    finally { setBusy(false); }
  }
  async function inspect(path: string) {
    setBusy(true);
    try {
      const pair = await Promise.all(sources.map(s => s!.path
        ? readTauriPath(s!.path + '/' + path) : readBrowserFile(s!.entries!.get(path)!)));
      const error = checkCompatibility(pair);
      if (error) throw new Error(error);
      onCompare(pair);
    } catch (e) { onError(String(e)); }
    finally { setBusy(false); }
  }
  const changed = rows?.filter(r => r.status !== 'same');
  const visible = (all ? rows : changed) ?? [];
  const pages = Math.ceil(visible.length / 100);
  return <section className="min-h-0 flex-1 overflow-auto px-8 py-6">
    <input ref={el => { input.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" hidden multiple
      onChange={e => e.target.files && replace(side.current, folderFromFiles(e.target.files))} />
    <h1 className="mb-4 text-[16px] font-semibold">比较两个文件夹</h1>
    <div className="grid grid-cols-2 gap-4">{[0, 1].map(i => <button key={i} data-folder-slot={i} disabled={busy} onClick={() => pick(i)}
      className="folder-slot" title={sources[i]?.path || sources[i]?.name}>
      <FolderOpen size={24} strokeWidth={1.75}/><span className="min-w-0"><small>版本 {i ? 'B' : 'A'}</small>
      <strong className="block truncate">{sources[i]?.name || '选择文件夹'}</strong></span></button>)}</div>
    <div className="my-4 flex items-center gap-4"><button className="action-primary" disabled={busy || !sources[0] || !sources[1]} onClick={compare}>
      {busy ? '正在读取…' : '比较文件夹'}</button>
      <span className="text-[12px] text-[var(--text-2)]">按相对路径与文件内容比较，包含子文件夹{sources.some(s => s?.filesOnly) ? '（此浏览器不提供空目录）' : ''}</span></div>
    {rows && <><div className="flex items-center justify-between border-y border-[var(--border)] py-2 text-[13px]">
      <strong>{changed!.length} 项差异 · 共 {rows.length} 项</strong>
      <label><input type="checkbox" checked={all} onChange={e => { setAll(e.target.checked); setPage(0); }} /> 显示相同项</label></div>
      {!changed!.length && !all && <p className="my-5 text-[13px]">{sources.some(s => s?.filesOnly) ? '已选文件内容相同（浏览器未提供空目录）' : '两个文件夹内容相同'}</p>}
      {visible.slice(page*100, (page+1)*100).map(row => <div key={row.path} className="folder-row">
        {row.directory ? <Folder size={15}/> : <File size={15}/>}<span className="truncate" title={row.path}>{row.path}</span>
        <span data-kind={row.status}>{labels[row.status]}</span>
        {row.filePair && supported.test(fileExtension(row.path)) && <button disabled={busy} onClick={() => inspect(row.path)} aria-label={'对比 ' + row.path}><ChevronRight size={16}/></button>}
      </div>)}
      {pages > 1 && <div className="result-pager"><button className="control-button" disabled={!page} onClick={() => setPage(page-1)}>上一页</button>
        <span>{page+1} / {pages}</span><button className="control-button" disabled={page+1>=pages} onClick={() => setPage(page+1)}>下一页</button></div>}</>}
  </section>;
}
