import { ReviewPresetMenu } from './ReviewPresetMenu';
import { useLayoutEffect, useRef, useState } from 'react';
import type { DiffChange } from '../../types/pentim';
import { runBatch, type BatchPlan } from '../../lib/batchReview';
import type { Explanation } from '../../lib/aiCache';
import type { Review } from '../../workspace/useReview';

interface Props {
  changes: DiffChange[];
  review: Review;
  publish: (updates: Record<string, Explanation>) => void;
}
export function BatchClassification({ changes, review, publish }: Props) {
  const [plan, setPlan] = useState<BatchPlan>(),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  const task = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      task.current?.abort();
      task.current = null;
    },
    [],
  );
  async function prepare() {
    if (task.current || !changes.length) return;
    const ticket = new AbortController();
    task.current = ticket;
    setBusy(true);
    setStatus('正在检查本地缓存…');
    try {
      const next = await review.prepareBatch(changes, ticket.signal);
      if (task.current === ticket) {
        setPlan(next);
        setStatus('');
      }
    } catch (e) {
      if (task.current === ticket && !ticket.signal.aborted) setStatus(String(e));
    } finally {
      if (task.current === ticket) {
        task.current = null;
        setBusy(false);
      }
    }
  }
  async function confirm() {
    if (!plan || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setPlan(undefined);
    publish(Object.fromEntries(plan.hits.map((hit) => [hit.sig, { note: hit.note, cached: true }])));
    let done = plan.hits.length;
    const progress = () => done + ' / ' + plan.total + ' 处已归类';
    setStatus(progress());
    try {
      await runBatch(
        plan,
        (job) => review.explain(job.left, job.right, false, controller.signal, false),
        controller.signal,
        (job, result) => {
          if (task.current !== controller || controller.signal.aborted) return;
          publish(Object.fromEntries(job.sigs.map((sig) => [sig, result])));
          done += job.sigs.length;
          setStatus(progress());
        },
      );
      if (task.current === controller)
        setStatus((controller.signal.aborted ? '已取消 · ' : '完成 · ') + progress());
    } catch (e) {
      if (task.current === controller) setStatus(progress() + ' · ' + String(e));
    } finally {
      if (task.current === controller) {
        task.current = null;
        setBusy(false);
      }
    }
  }
  function cancel() {
    task.current?.abort();
    setPlan(undefined);
    setStatus('已取消后续请求');
  }
  return (
    <div className="ai-action">
      {!plan && !busy && (
        <button className="link-button" disabled={!changes.length} onClick={() => void prepare()}>
          批量语义归类
        </button>
      )}
      {!plan && !busy && <ReviewPresetMenu review={review} />}
      {plan && (
        <>
          <p>
            共 {plan.total} 处改动，{plan.hits.length} 处已命中缓存。将向「{review.modelName}」发送{' '}
            {plan.jobs.length} 份不同的改动摘录。
          </p>
          <button className="control-button" onClick={() => void confirm()}>
            {plan.jobs.length ? '确认并开始' : '显示缓存归类'}
          </button>
        </>
      )}
      {(plan || busy) && (
        <button className="link-button" disabled={task.current?.signal.aborted} onClick={cancel}>
          取消
        </button>
      )}
      {status && <small role="status">{status}</small>}
    </div>
  );
}
