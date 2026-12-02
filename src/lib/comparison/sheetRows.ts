import { diffArrays } from 'diff';
import type { SheetRow } from '../../types/workbook';

interface RowPair {
  before?: SheetRow;
  after?: SheetRow;
}

function firstCellKey(row: SheetRow) {
  const { column, type, value } = row.cells[0];
  return JSON.stringify([column, type, value]);
}

function occurrences(keys: string[]) {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

function* matchingRows(left: string[], right: string[]): Generator<[number, number]> {
  // Use jsdiff for repeats, bounding its search when two sheets differ widely.
  const parts = diffArrays(left, right, { maxEditLength: 512 });
  if (parts) {
    let i = 0;
    let j = 0;
    for (const part of parts) {
      if (part.added) j += part.count;
      else if (part.removed) i += part.count;
      else for (let n = 0; n < part.count; n++) yield [i++, j++];
    }
    return;
  }

  // Even after a large insertion, unique keys still identify surviving rows in linear time.
  const counts = occurrences(left);
  const positions = new Map<string, number>();
  right.forEach((key, i) => positions.set(key, positions.has(key) ? -1 : i));
  let previous = -1;
  for (let i = 0; i < left.length; i++) {
    const j = positions.get(left[i]);
    if (counts.get(left[i]) === 1 && j !== undefined && j > previous) {
      yield [i, j];
      previous = j;
    }
  }
}

export function alignSheetRows(before: SheetRow[], after: SheetRow[]): RowPair[] {
  if (!before.length) return after.map(row => ({ after: row }));
  if (!after.length) return before.map(row => ({ before: row }));
  if (before.length === after.length && before.every((row, i) => row.number === after[i].number)) {
    return before.map((row, i) => ({ before: row, after: after[i] }));
  }
  const beforeKeys = before.map(firstCellKey);
  const afterKeys = after.map(firstCellKey);
  const leftCounts = occurrences(beforeKeys);
  const rightCounts = occurrences(afterKeys);
  function keys(rows: SheetRow[], firstKeys: string[]) {
    return rows.map((row, i) => {
      const key = firstKeys[i];
      if (leftCounts.get(key) === 1 && rightCounts.get(key) === 1) return key;
      return JSON.stringify(row.cells.map(c => [c.column, c.type, c.value]));
    });
  }

  const result: RowPair[] = [];
  let left = 0;
  let right = 0;
  // Within an edited block, align remaining cells by row number relative to its neighbours.
  function appendGap(leftEnd: number, rightEnd: number, offset: number) {
    while (left < leftEnd || right < rightEnd) {
      if (right >= rightEnd || (left < leftEnd && before[left].number + offset < after[right].number)) {
        result.push({ before: before[left++] });
      } else if (left >= leftEnd || before[left].number + offset > after[right].number) {
        result.push({ after: after[right++] });
      } else {
        result.push({ before: before[left++], after: after[right++] });
      }
    }
  }

  let offset: number | undefined;
  for (const [i, j] of matchingRows(keys(before, beforeKeys), keys(after, afterKeys))) {
    const nextOffset = after[j].number - before[i].number;
    appendGap(i, j, offset ?? nextOffset);
    result.push({ before: before[left++], after: after[right++] });
    offset = nextOffset;
  }
  appendGap(before.length, after.length, offset ?? 0);
  return result;
}
