import { X } from 'lucide-react';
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
  if (!history.entries.length) return null;
  return (
    <section className="sample-list recent-list">
      <header>
        <h2>最近比较</h2>
        <button className="link-button" onClick={history.clear}>
          清空历史
        </button>
      </header>
      {history.entries.map((entry) => (
        <div key={entry.id} className="recent-entry">
          <button disabled={busy} onClick={() => open(entry)} title={entry.title}>
            <FileLabel name={entry.title} />
            <small>
              {[...new Set(entry.versions.map((v) => labels[v.family]))].join(' / ')} ·{' '}
              {relativeTime(entry.opened)}
              {(!desktop || entry.versions.some((v) => !v.path)) && ' · 需重新选择'}
            </small>
          </button>
          <button
            className="icon-control"
            aria-label={'删除记录 ' + entry.title}
            onClick={() => history.remove(entry.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </section>
  );
}
