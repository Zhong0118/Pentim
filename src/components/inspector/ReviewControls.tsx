import { Check, HelpCircle } from 'lucide-react';
import type { ReviewMark } from '../../types/pentim';

interface MarkButtonsProps {
  mark?: ReviewMark;
  onToggle: (mark: ReviewMark) => void;
}

export function MarkButtons({ mark, onToggle }: MarkButtonsProps) {
  return (
    <>
      <button
        type="button"
        onClick={() => onToggle('ok')}
        aria-pressed={mark === 'ok'}
        className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
        style={{
          background: mark === 'ok' ? 'var(--add-bg)' : 'var(--surface-sub)',
          color: mark === 'ok' ? 'var(--add-ink)' : 'var(--text-2)',
          boxShadow: `inset 0 0 0 1px ${
            mark === 'ok' ? 'var(--add-hl)' : 'var(--border)'
          }`,
        }}
      >
        <Check size={12} strokeWidth={1.75} />
        <span>认可</span>
      </button>
      <button
        type="button"
        onClick={() => onToggle('doubt')}
        aria-pressed={mark === 'doubt'}
        className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
        style={{
          background: mark === 'doubt' ? 'var(--warn-bg)' : 'var(--surface-sub)',
          color: mark === 'doubt' ? 'var(--warn-ink)' : 'var(--text-2)',
          boxShadow: `inset 0 0 0 1px ${
            mark === 'doubt' ? 'var(--warn-hl)' : 'var(--border)'
          }`,
        }}
      >
        <HelpCircle size={12} strokeWidth={1.75} />
        <span>存疑</span>
      </button>
    </>
  );
}

interface ProgressProps {
  total: number;
  okCount: number;
  doubtCount: number;
}

export function ReviewProgress({ total, okCount, doubtCount }: ProgressProps) {
  return (
    <div
      className="mt-2 flex h-[2px] overflow-hidden"
      style={{ background: 'var(--prog-bg)' }}
    >
      <i
        style={{
          width: `${total ? (okCount / total) * 100 : 0}%`,
          background: 'var(--prog-ok)',
        }}
      />
      <i
        style={{
          width: `${total ? (doubtCount / total) * 100 : 0}%`,
          background: 'var(--prog-doubt)',
        }}
      />
    </div>
  );
}
