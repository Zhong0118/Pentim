import { parseSemantic } from '../../lib/semantic';
import { useRef, useState } from 'react';
import type { Explanation } from '../../lib/aiCache';
import type { Review } from '../../workspace/useReview';

type Props = {
  review: Review;
  left: string;
  right: string;
  value?: Explanation;
  onResult?: (note: Explanation) => void;
};
export function ExcerptExplanation(props: Props) {
  return <Note key={JSON.stringify([props.review.aiScope, props.left, props.right])} {...props} />;
}
function Note({ review, left, right, value, onResult }: Props) {
  const [localResult, setLocalResult] = useState<Explanation>();
  const result = value ?? localResult;
  const setResult = onResult ?? setLocalResult;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function load(refresh = false) {
    if (pending.current) return;
    setOpen(true);
    setError('');
    if (result && !refresh) {
      setResult({ ...result, cached: true });
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      setResult(await review.explain(left, right, refresh));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const semantic = result && parseSemantic(result.note);
  return (
    <div className="py-2 text-[12px]">
      <div className="flex items-center gap-2">
        <button
          className="link-button"
          disabled={busy}
          aria-expanded={open}
          onClick={() => (open && result ? setOpen(false) : void load())}
        >
          {busy ? '解读中…' : open && result ? '收起解读' : '解读这处'}
        </button>
        {!open && semantic?.tag && <span className="semantic-tag">{semantic.tag}</span>}
        {open && result && (
          <>
            <span className="text-[var(--text-3)]">{result.cached ? '已缓存' : '校对参考'} · 仅供参考</span>
            <button className="link-button ml-auto" disabled={busy} onClick={() => void load(true)}>
              重新解读
            </button>
          </>
        )}
      </div>
      {open && semantic && (
        <div className="semantic-note">
          {semantic.tag && <span className="semantic-tag">{semantic.tag}</span>}
          {semantic.impact && (
            <>
              <strong>实质影响</strong>
              <p>{semantic.impact}</p>
            </>
          )}
          {semantic.check && (
            <>
              <strong>值得确认</strong>
              <p>{semantic.check}</p>
            </>
          )}
        </div>
      )}
      {open && error && (
        <p role="alert" className="text-[var(--warn-ink)]">
          {error}
        </p>
      )}
    </div>
  );
}
