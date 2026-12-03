import type { DiffChange } from '../types/pentim';
import type { Explanation } from './aiCache';

export interface BatchJob {
  key: string;
  left: string;
  right: string;
  sigs: string[];
}
export async function planBatch(
  changes: Pick<DiffChange, 'sig' | 'leftText' | 'rightText'>[],
  keyFor: (a: string, b: string) => Promise<string>,
  entries: [string, string][],
  signal?: AbortSignal,
) {
  const cached = new Map(entries),
    unique = new Map<string, BatchJob>();
  const hits: { sig: string; note: string }[] = [];
  for (const { sig, leftText: left, rightText: right } of changes) {
    signal?.throwIfAborted();
    const key = await keyFor(left, right),
      note = cached.get(key);
    if (note !== undefined) hits.push({ sig, note });
    else {
      const job = unique.get(key);
      if (job) job.sigs.push(sig);
      else unique.set(key, { key, left, right, sigs: [sig] });
    }
  }
  return { total: changes.length, hits, jobs: [...unique.values()] };
}
export type BatchPlan = Awaited<ReturnType<typeof planBatch>>;
export async function runBatch(
  plan: BatchPlan,
  resolve: (job: BatchJob) => Promise<Explanation>,
  signal: AbortSignal,
  complete: (job: BatchJob, note: Explanation) => void,
) {
  // Wait for both slots before scheduling the next pair. First error stops the queue.
  for (let i = 0; i < plan.jobs.length && !signal.aborted; i += 2) {
    const results = await Promise.allSettled(
      plan.jobs.slice(i, i + 2).map(async (job) => {
        if (signal.aborted) return;
        const result = await resolve(job);
        complete(job, result);
      }),
    );
    const failed = results.find((r) => r.status === 'rejected');
    if (failed?.status === 'rejected' && !signal.aborted) throw failed.reason;
  }
}
