import { useState } from 'react';
import { SplitDiffView } from './SplitDiffView';
import type { PairDiffResult } from '../types/pentim';

const pageSize = 80;
interface Props {
  sides: { id: string; lines: string[] }[];
  diff: PairDiffResult;
  index: number;
  nonce: number;
  select: (i: number) => void;
}
export function PagedSheetText({ sides, diff, index, nonce, select }: Props) {
  const [cursor, setCursor] = useState<{ page: number; index: number; nonce: number }>();
  const first = diff.changes[index]?.rows[0] ?? 0;
  const page = cursor?.index === index && cursor.nonce === nonce ? cursor.page : Math.floor(first / pageSize);
  const total = Math.ceil(diff.rows.length / pageSize);
  return (
    <>
      <SplitDiffView
        key={page}
        left={sides[0]}
        right={sides[1]}
        diff={{ ...diff, rows: diff.rows.slice(page * pageSize, (page + 1) * pageSize) }}
        markdownHeadings={false}
        activeChangeIdx={index}
        flashNonce={nonce}
        onSelectChange={select}
      />
      {total > 1 && (
        <div className="result-pager">
          <button disabled={!page} onClick={() => setCursor({ page: page - 1, index, nonce })}>
            上一页
          </button>
          <span>
            {page + 1} / {total}
          </span>
          <button disabled={page + 1 >= total} onClick={() => setCursor({ page: page + 1, index, nonce })}>
            下一页
          </button>
        </div>
      )}
    </>
  );
}
