import { fileName } from '../lib/platform';
import { Dialog } from '@base-ui/react/dialog';
import { Clock3, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '../lib/format';
import { readSnapshot, removeSnapshots, snapshots, snapshotTime, type Snapshot } from '../lib/timeline';
import type { DocumentVersion } from '../types/pentim';

interface Props {
  path?: string;
  close: () => void;
  compare: (versions: DocumentVersion[]) => void;
}
export default function TimelineDialog({ path, close, compare }: Props) {
  const [all, setAll] = useState<Snapshot[]>();
  const [file, setFile] = useState(path);
  const [selected, setSelected] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paths = [...new Set(all?.map(s => s.path))];
  const current = file && paths.includes(file) ? file : paths[0];
  const versions = all?.filter(s => s.path === current) ?? [];
  useEffect(() => {
    snapshots().then(setAll).catch(() => setError('无法打开本机快照库'));
  }, []);
  async function run() {
    setBusy(true);
    setError('');
    try {
      if (removing.length) {
        await removeSnapshots(removing);
        setAll(await snapshots());
        setSelected([]);
        setRemoving([]);
      } else {
        const pair = await Promise.all(selected.map(id => readSnapshot(id)));
        compare(pair);
        close();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法读取或删除快照');
    } finally { setBusy(false); }
  }
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) close(); }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-40 bg-[var(--scrim)]"/>
      <Dialog.Popup className="settings-dialog timeline-dialog" aria-modal="true">
        <header><Dialog.Title>版本时间线</Dialog.Title>
          <Dialog.Close disabled={busy} className="icon-control" aria-label="关闭时间线"><X size={16} strokeWidth={1.75}/></Dialog.Close>
        </header>
        <Dialog.Description>选两份快照进行比较，先选的为 A。只在本机保存，每份文件最多 20 版</Dialog.Description>
        {!!paths.length && <div className="timeline-source">
          <select aria-label="跟踪文件" value={current} disabled={busy || !!removing.length}
            onChange={e => { setFile(e.target.value); setSelected([]); setError(''); }}>
            {paths.map(p => <option key={p} value={p}>{fileName(p)} · {p}</option>)}
          </select>
          <button className="link-button" disabled={busy || !!removing.length}
            onClick={() => setRemoving(versions.map(s => s.id))}>清空此文件</button>
        </div>}
        <div className="timeline-items">
          {!all?.length && !error && <p>{all ? '选择一份本地文件，点击「跟踪这份文件的修改」即可开始记录' : '正在读取快照…'}</p>}
          {versions.map((s, index) => {
            const order = selected.indexOf(s.id);
            return <div key={s.id} className="timeline-item">
              <button aria-pressed={order !== -1} disabled={busy || !!removing.length || (order === -1 && selected.length === 2)}
                onClick={() => setSelected(order === -1 ? [...selected, s.id] : selected.filter(id => id !== s.id))}>
                <span>{order === -1 ? <Clock3 size={15} strokeWidth={1.75}/> : 'AB'[order]}</span>
                <time>{snapshotTime(s.time)}</time>
                {index === 0 && <strong>最新</strong>}<small>{formatBytes(s.size)}</small>
              </button>
              <button className="icon-control" disabled={busy || !!removing.length} aria-label={'删除快照 ' + snapshotTime(s.time)}
                onClick={() => setRemoving([s.id])}><Trash2 size={14} strokeWidth={1.75}/></button>
            </div>;
          })}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          {removing.length ? <>
            <span>删除 {removing.length} 份快照？依赖它的记录将无法重开</span>
            <button disabled={busy} className="control-button" onClick={() => setRemoving([])}>取消</button>
            <button disabled={busy} className="control-button" onClick={run}>确认删除</button>
          </> : <>
            <span>共 {versions.length} 版 · 本机已用 {formatBytes(all?.reduce((n, s) => n + s.size, 0) ?? 0)} / 256 MB</span>
            <button className="action-primary" disabled={selected.length !== 2 || busy} onClick={run}>{busy ? '正在打开…' : '比较所选版本'}</button>
          </>}
        </footer>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
