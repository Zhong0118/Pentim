import { diffArrays } from 'diff';
import type { DiffRow } from '../../types/pentim';
import { comparable, type DiffOptions } from './options.ts';

export function lineOperations(a: string[], b: string[], options: DiffOptions) {
  const nonblank = (lines: string[]) =>
    options.ignoreSpace ? lines.flatMap((s, i) => (s.trim() ? [i] : [])) : undefined;
  const left = nonblank(a),
    right = nonblank(b);
  const values = (lines: string[], indices?: number[]) =>
    indices
      ? indices.map((i) => comparable(lines[i], options))
      : options.ignoreCase
        ? lines.map((s) => comparable(s, options))
        : lines;
  const parts = diffArrays(values(a, left), values(b, right));
  const ops: { op: 'e' | 'd' | 'a'; li: number | null; ri: number | null }[] = [];
  let i = 0,
    j = 0;
  for (const part of parts)
    for (let k = 0; k < part.count; k++) {
      ops.push({
        op: part.added ? 'a' : part.removed ? 'd' : 'e',
        li: part.added ? null : (left?.[i] ?? i),
        ri: part.removed ? null : (right?.[j] ?? j),
      });
      if (!part.added) i++;
      if (!part.removed) j++;
    }
  return ops;
}

// Reinsert ignored blank lines after matching meaningful rows, so a moved
// empty line can never masquerade as a deletion and reinsertion of real text.
export function restoreBlankLines(rows: DiffRow[], leftLength: number, rightLength: number) {
  const result: DiffRow[] = [];
  let left = 0,
    right = 0;
  function gap(a: number, b: number) {
    while (left < a || right < b) {
      result.push({
        kind: 's',
        changeIdx: null,
        leftIdx: left < a ? left++ : null,
        rightIdx: right < b ? right++ : null,
      });
    }
  }
  for (const row of rows) {
    gap(row.leftIdx ?? left, row.rightIdx ?? right);
    result.push(row);
    if (row.leftIdx !== null) left = row.leftIdx + 1;
    if (row.rightIdx !== null) right = row.rightIdx + 1;
  }
  gap(leftLength, rightLength);
  return result;
}
