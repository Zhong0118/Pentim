import { ReviewPresetMenu } from './ReviewPresetMenu';
import { useMemo, useRef, useState } from 'react';
import type { DocumentVersion, OverviewResult } from '../../types/pentim';
import type { Review } from '../../workspace/useReview';
import { disagreementInput, parseDisagreement } from '../../lib/disagreement';
import type { Explanation } from '../../lib/aiCache';

interface Props {
  overview: OverviewResult;
  versions: DocumentVersion[];
  review: Review;
  jump: (key: string) => void;
}
export function DisagreementSummary({ overview, versions, review, jump }: Props) {
  const input = useMemo(() => disagreementInput(overview, versions), [overview, versions]);
  const [result, setResult] = useState<Explanation>(),
    [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    pending = useRef(false);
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
      setResult(await review.summarize(input.prompt, refresh));
    } catch (e) {
      setError(String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const findings = result ? parseDisagreement(result.note, input.anchors) : [];
  return (
    <section className="ai-action summary-action">
      <button
        className="link-button"
        aria-expanded={open}
        disabled={busy || !input.count}
        onClick={() => (open && result ? setOpen(false) : void load())}
      >
        {busy ? '正在汇总…' : open && result ? '收起汇总' : '汇总版本分歧'}
      </button>
      <ReviewPresetMenu review={review} />
      <small>
        {input.count} / {input.total} 处改动摘录
      </small>
      {open && result && (
        <>
          <div className="semantic-note">
            <small>{result.cached ? '已缓存' : '校对参考'} · 仅供参考</small>
            {findings.map((f, i) => (
              <div key={i}>
                {f.topic && <strong>{f.topic}</strong>}
                <p>{f.text}</p>
                {f.refs.map((ref) => (
                  <button
                    key={ref}
                    className="link-button summary-anchor"
                    onClick={() => jump(input.anchors.get(ref)!.key)}
                  >
                    {input.anchors.get(ref)!.label}
                  </button>
                ))}
              </div>
            ))}
            {!findings.some((f) => f.refs.length > 0) && (
              <details>
                <summary>对照摘录</summary>
                {[...input.anchors].map(([id, a]) => (
                  <button key={id} className="link-button summary-anchor" onClick={() => jump(a.key)}>
                    {a.label}
                  </button>
                ))}
              </details>
            )}
          </div>
          <button className="link-button" disabled={busy} onClick={() => void load(true)}>
            重新汇总
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="preset-error">
          {error}
        </p>
      )}
    </section>
  );
}
