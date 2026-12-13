import { pathParts } from '../lib/platform';
import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { ArrowLeftRight, History, X } from 'lucide-react';
import type { useHistory } from '../workspace/useHistory';
import { relativeTime, type HistoryEntry } from '../lib/history';
import { FileLabel } from './FileLabel';

const labels = {
  folder: '文件夹',
  text: '文本',
  word: 'Word',
  pdf: 'PDF',
  presentation: 'PPT',
  table: '表格',
  image: '图片',
};
function RecentFiles({ entry }: { entry: HistoryEntry }) {
  const [first, second] = entry.versions;
  if (entry.versions.length === 2 && first.family !== 'folder' && first.path && first.path === second.path) {
    return <span className="recent-tracked">
      <History size={15} /><FileLabel name={first.name} path={first.path} />
      <span>{first.snapshot ? '继续跟踪 · 保留起点' : '从当前内容重新跟踪'}</span>
    </span>;
  }
  if (first.snapshot && second.snapshot && !first.path && !second.path)
    return <span className="recent-tracked"><History size={15}/><FileLabel name={first.name}/><span>快照对比</span></span>;
  if (entry.versions.length > 2) return <FileLabel name={entry.title} />;
  const name = (source: typeof first) => first.name === second.name && source.path
    ? pathParts(source.path).slice(-2).join('/') : source.name;
  return <span className="recent-pair">
    <FileLabel name={name(first)} path={first.path} />
    <ArrowLeftRight size={14} />
    <FileLabel name={name(second)} path={second.path} />
  </span>;
}

export function RecentHistory({
  history,
  open,
  busy,
  desktop,
}: {
  history: ReturnType<typeof useHistory>;
  open: (entry: HistoryEntry) => void;
  busy: boolean;
  desktop: boolean;
}) {
  const [remove, setRemove] = useState<string>();
  if (!history.entries.length) return null;
  return (
    <section className="sample-list recent-list">
      <header>
        <h2>最近比较</h2>
        <button className="link-button" title="同时删除审阅判断与批注，保留版本时间线" onClick={() => setRemove('')}>
          清空历史
        </button>
      </header>
      {history.entries.map((entry) => (
        <div key={entry.id} className="recent-entry">
          <button disabled={busy} onClick={() => open(entry)} title={entry.title}>
            <RecentFiles entry={entry} />
            <small>
              {[...new Set(entry.versions.map((v) => labels[v.family]))].join(' / ')} ·{' '}
              {relativeTime(entry.opened)}
              {(!desktop || entry.versions.some((v) => !v.path && !v.snapshot)) && ' · 需重新选择'}
            </small>
          </button>
          <button
            className="icon-control"
            aria-label={'删除记录 ' + entry.title}
            title="删除记录、审阅判断与批注" onClick={() => setRemove(entry.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <Dialog.Root open={remove !== undefined} onOpenChange={open => { if (!open) setRemove(undefined); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40 bg-[var(--scrim)]"/>
          <Dialog.Popup className="settings-dialog" aria-modal="true">
            <header><Dialog.Title>{remove ? '删除这组比较' : '清空比较历史'}</Dialog.Title></header>
            <Dialog.Description className="p-4">
              {remove ? '同时删除这组比较的判断和批注。' : '同时删除本机所有审阅判断和批注。'}原文件与时间线快照会保留。
            </Dialog.Description>
            <footer><Dialog.Close className="control-button">取消</Dialog.Close>
              <button className="control-button" onClick={() => {
                if (remove) history.remove(remove);
                else history.clear();
                setRemove(undefined);
              }}>确认删除</button>
            </footer>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
