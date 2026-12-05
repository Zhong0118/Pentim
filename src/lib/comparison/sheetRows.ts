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

function columnKeys(rows: SheetRow[], column: number, valueOnly: boolean) {
  return rows.map(row => {
    const cell = row.cells.find(c => c.column === column);
    return cell?.value.trim() ? JSON.stringify(valueOnly ? cell.value : [cell.type, cell.value]) : '';
  });
}

export function sharedUniqueKeys(before: SheetRow[], after: SheetRow[], left: number, right: number, valueOnly: boolean) {
  const a = occurrences(columnKeys(before, left, valueOnly));
  const b = occurrences(columnKeys(after, right, valueOnly));
  let total = 0;
  for (const [key, n] of a) if (key && n === 1 && b.get(key) === 1) total++;
  return total;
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

// Use descriptive values unique within this order on both sides. Quantities
// can change or trade places and aren't evidence of batch identity.
function batchRows(before: SheetRow[], after: SheetRow[], columns: Map<number, number>): RowPair[] {
  function uniqueValues(rows: SheetRow[], side: Map<number, number>) {
    const values = new Map<string, SheetRow | null>();
    for (const row of rows) for (const cell of row.cells) {
      const column = side.get(cell.column);
      if (column === undefined || cell.type !== 'text' || !cell.value.trim() || Number.isFinite(Number(cell.value))) continue;
      const key = JSON.stringify([column, cell.value]);
      values.set(key, values.has(key) ? null : row);
    }
    return values;
  }
  const a = uniqueValues(before, new Map([...columns.values()].map(i => [i, i])));
  const b = uniqueValues(after, columns);
  const peers = new Map<SheetRow, SheetRow | null>();
  function suggest(row: SheetRow, peer: SheetRow) {
    if (!peers.has(row)) peers.set(row, peer);
    else if (peers.get(row) !== peer) peers.set(row, null);
  }
  for (const [key, prev] of a) {
    const next = b.get(key);
    if (prev && next) { suggest(prev, next); suggest(next, prev); }
  }
  const paired = new Set<SheetRow>(), pairs: RowPair[] = [];
  for (const prev of before) {
    const next = peers.get(prev);
    if (next && peers.get(next) === prev) {
      pairs.push({ before: prev, after: next });
      paired.add(prev);
      paired.add(next);
    }
  }
  return pairs.concat(alignSheetRows(before.filter(row => !paired.has(row)), after.filter(row => !paired.has(row))));
}

export function alignKeyedRows(
  before: SheetRow[],
  after: SheetRow[],
  leftColumn: number,
  rightColumn: number,
  matchedColumns: Map<number, number>,
  valueOnly = false,
): RowPair[] {
  function groups(rows: SheetRow[], column: number) {
    const groups = new Map<string, SheetRow[]>();
    columnKeys(rows, column, valueOnly).forEach((key, i) => {
      const group = groups.get(key);
      if (group) group.push(rows[i]);
      else groups.set(key, [rows[i]]);
    });
    return groups;
  }
  const originals = groups(before, leftColumn);
  const sourceFor = new Map<SheetRow, SheetRow>();
  for (const [key, revised] of groups(after, rightColumn)) {
    const original = originals.get(key);
    if (!original) continue;
    if (key && original.length === 1 && revised.length === 1) sourceFor.set(revised[0], original[0]);
    else {
      const pairs = key ? batchRows(original, revised, matchedColumns) : alignSheetRows(original, revised);
      for (const pair of pairs) if (pair.before && pair.after) sourceFor.set(pair.after, pair.before);
    }
  }
  const surviving = new Set(sourceFor.values());
  const removedBefore = new Map<SheetRow, SheetRow[]>();
  let removed: SheetRow[] = [];
  for (const row of before) {
    if (!surviving.has(row)) removed.push(row);
    else if (removed.length) {
      removedBefore.set(row, removed);
      removed = [];
    }
  }
  const pairs: RowPair[] = [];
  for (const next of after) {
    const prev = sourceFor.get(next);
    if (prev) for (const row of removedBefore.get(prev) ?? []) pairs.push({ before: row });
    pairs.push({ before: prev, after: next });
  }
  for (const row of removed) pairs.push({ before: row });
  return pairs;
}
