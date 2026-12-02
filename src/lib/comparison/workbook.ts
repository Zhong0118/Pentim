import type { SheetCell, SheetRow, WorkbookSheet } from '../../types/workbook';
import { alignSheetRows } from './sheetRows.ts';

export interface CellChange {
  before?: SheetCell;
  after?: SheetCell;
}

export interface SheetDiff {
  name: string;
  status: 'paired' | 'added' | 'removed';
  changes: CellChange[];
  shiftedRows: number;
  shifts: { from: number; to: number; length: number }[];
}

function compareRow(before: SheetRow | undefined, after: SheetRow | undefined, changes: CellChange[]) {
  const original = before?.cells ?? [];
  const revised = after?.cells ?? [];
  let i = 0;
  let j = 0;
  while (i < original.length || j < revised.length) {
    const left = original[i];
    const right = revised[j];
    if (!right || (left && left.column < right.column)) {
      changes.push({ before: left });
      i++;
    } else if (!left || left.column > right.column) {
      changes.push({ after: right });
      j++;
    } else {
      if (left.type !== right.type || left.value !== right.value) changes.push({ before: left, after: right });
      i++;
      j++;
    }
  }
}

function rowsByNumber(before: SheetRow[], after: SheetRow[]) {
  const a = new Map(before.map(r => [r.number, r])), b = new Map(after.map(r => [r.number, r]));
  return [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x-y).map(n => ({ before: a.get(n), after: b.get(n) }));
}

function compareSheet(before?: WorkbookSheet, after?: WorkbookSheet, byAddress = false): SheetDiff {
  const changes: CellChange[] = [];
  let shiftedRows = 0;
  const shifts: SheetDiff['shifts'] = [];
  const align = byAddress ? rowsByNumber : alignSheetRows;
  for (const row of align(before?.rows ?? [], after?.rows ?? [])) {
    if (row.before && row.after && row.before.number !== row.after.number) {
      shiftedRows++;
      const from = row.before.number;
      const to = row.after.number;
      const last = shifts.at(-1);
      if (last && last.from + last.length === from && last.to + last.length === to) last.length++;
      else shifts.push({ from, to, length: 1 });
    }
    compareRow(row.before, row.after, changes);
  }
  return {
    name: (after ?? before)!.name,
    status: !before ? 'added' : !after ? 'removed' : 'paired',
    changes, shiftedRows, shifts,
  };
}

export function compareWorkbooks(before: WorkbookSheet[], after: WorkbookSheet[], byAddress = false): SheetDiff[] {
  const unmatched = new Map(before.map(sheet => [sheet.name.toLowerCase(), sheet]));
  const sheets = after.map(sheet => {
    const name = sheet.name.toLowerCase();
    const original = unmatched.get(name);
    unmatched.delete(name);
    return compareSheet(original, sheet, byAddress);
  });
  for (const removed of unmatched.values()) sheets.push(compareSheet(removed));
  return sheets;
}
