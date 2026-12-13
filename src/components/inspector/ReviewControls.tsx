import { useState } from 'react';
import type { Review } from '../../workspace/useReview';
import { ArrowRight, Check, HelpCircle, MessageSquare } from 'lucide-react';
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
  current: number;
  markAt: (index: number) => ReviewMark | undefined;
  select: (index: number) => void;
}

export function ReviewProgress({ total, okCount, doubtCount, current, markAt, select }: ProgressProps) {
  if (!total) return null;
  const pending = total - okCount - doubtCount;
  function next(mark?: ReviewMark) {
    for (let step = 1; step <= total; step++) {
      const index = (current + step) % total;
      if (markAt(index) === mark) {
        select(index);
        return;
      }
    }
  }

  return (
    <div className="review-progress">
      <div className="review-track" role="progressbar" aria-label="审阅进度"
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - pending}>
        <i style={{ width: (okCount / total) * 100 + '%', background: 'var(--prog-ok)' }} />
        <i style={{ width: (doubtCount / total) * 100 + '%', background: 'var(--prog-doubt)' }} />
      </div>
      <div className="review-jumps">
        <button disabled={!pending} onClick={() => next()} aria-label="下一处未判断" title="下一处未判断">
          待审 {pending}<ArrowRight size={13} strokeWidth={1.75} />
        </button>
        <button disabled={!doubtCount} onClick={() => next('doubt')} aria-label="下一处存疑" title="下一处存疑">
          存疑 {doubtCount}<ArrowRight size={13} strokeWidth={1.75} />
        </button>
        <span>认可 {okCount}</span>
      </div>
    </div>
  );
}

export function ReviewComment({ review, sig }: { review: Review; sig: string }) {
  const value = review.decision(sig)?.comment ?? '';
  const [open, setOpen] = useState(false);
  if (!open && !value) return (
    <button className="link-button mt-2 text-[11.5px]" onClick={() => setOpen(true)}>
      <MessageSquare size={13} strokeWidth={1.75}/>添加批注
    </button>
  );
  return <label className="review-comment">
    <span>批注 · {review.temporary ? '仅本次保留' : '自动保存到本机'}</span>
    <textarea aria-label="审阅批注" maxLength={2000} rows={2} autoFocus={open} value={value}
      placeholder="写下需要确认的事项" onChange={e => review.comment(sig, e.target.value)}
      onBlur={() => setOpen(false)} />
  </label>;
}
