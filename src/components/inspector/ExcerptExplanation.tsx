import type { Review } from '../../workspace/useReview';
export function ExcerptExplanation({ review, id, excerpt }: { review: Review; id: string; excerpt: () => string }) {
  const item = review.aiMap[id];
  return <div className="px-3.5 py-2">
    <button className="link-button" disabled={item?.status === 'loading'} onClick={() => review.handleRequestAi(id, excerpt())}>
      {item?.status === 'loading' ? '解读中…' : item?.status === 'done' ? '收起解读' : '解读这处'}</button>
    {item?.note && <p className="mt-2 whitespace-pre-wrap text-[12px] text-[var(--text-2)]">{item.note}</p>}
  </div>;
}
