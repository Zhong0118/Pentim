import type { SearchHit } from '../lib/search';
import { useState, useEffect, useEffectEvent, useMemo } from 'react';
import { SplitDiffView } from './SplitDiffView';
import type { PairDiffResult } from '../types/pentim';

const pageSize = 80;
interface Props {
  hit?: SearchHit;
  prefix: string;
  onlyChanges: boolean;
  sync: boolean;
  sides: { id: string; lines: string[] }[];
  diff: PairDiffResult;
  index: number;
  nonce: number;
  select: (i: number) => void;
}
export function PagedSheetText({ sides, diff, index, nonce, select, hit, prefix, onlyChanges, sync }: Props) {
  const [cursor, setCursor] = useState<{ page: number; index: number; nonce: number }>();
  const rows = useMemo(
    () => (onlyChanges ? diff.rows.filter((r) => r.kind !== 's') : diff.rows),
    [diff, onlyChanges],
  );
  const first = Math.max(
    0,
    rows.findIndex((r) => r.changeIdx === index),
  );
  const reveal = useEffectEvent(() => {
    if (hit && JSON.stringify(hit.sheet) === prefix)
      setCursor({ page: Math.floor((hit.row ?? 0) / pageSize), index, nonce });
  });
  useEffect(() => {
    reveal();
  }, [hit, prefix]);
  const cursorPage =
    cursor?.index === index && cursor.nonce === nonce ? cursor.page : Math.floor(first / pageSize);
  const total = Math.ceil(rows.length / pageSize);
  const page = Math.max(0, Math.min(cursorPage, total - 1));
  return (
    <>
      <SplitDiffView
        prefix={prefix}
        sync={sync}
        key={page}
        left={sides[0]}
        right={sides[1]}
        diff={{ ...diff, rows: rows.slice(page * pageSize, (page + 1) * pageSize) }}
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
