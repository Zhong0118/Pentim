import { comparable, type DiffOptions } from './options.ts';
import type { SheetCell, SheetRow, WorkbookSheet } from '../../types/workbook';
import { alignKeyedRows, alignSheetRows, sharedUniqueKeys } from './sheetRows.ts';
import { buildInlineDiff } from './pairDiff.ts';
import type { InlineSegment } from '../../types/pentim';

export interface CellChange {
  before?: SheetCell;
  after?: SheetCell;
}
export interface GridCell extends CellChange {
  changeIndex?: number;
  segments?: InlineSegment[];
}
export interface GridRow {
  fromRow?: number;
  toRow?: number;
  status: 'same' | 'modified' | 'added' | 'removed';
  moved: boolean;
  header: boolean;
  cells: Map<number, GridCell>;
}
export interface GridColumn {
  before?: number;
  after?: number;
  label: string;
}
export interface SheetDiff {
  name: string;
  before?: WorkbookSheet;
  after?: WorkbookSheet;
  status: 'paired' | 'added' | 'removed';
  changes: CellChange[];
  shiftedRows: number;
  shifts: { from: number; to: number; length: number }[];
  columns: GridColumn[];
  rows: GridRow[];
}

export function columnLetter(index: number): string {
  let n = index + 1,
    label = '';
  while (n) {
    n--;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

function columnIndexes(rows: SheetRow[]) {
  const set = new Set<number>();
  for (const row of rows) for (const cell of row.cells) set.add(cell.column);
  return Array.from(set).sort((a, b) => a - b);
}
function headerNames(row?: SheetRow) {
  const names = new Map<string, number>();
  for (const cell of row?.cells ?? []) {
    const name = cell.value.trim();
    if (!name || cell.type !== 'text') continue;
    names.set(name, names.has(name) ? -1 : cell.column);
  }
  return names;
}

function sheetColumns(before: SheetRow[], after: SheetRow[], byAddress: boolean, valueOnly: boolean) {
  const left = columnIndexes(before),
    right = columnIndexes(after);
  const namesA = headerNames(before[0]),
    namesB = headerNames(after[0]);
  const matched = new Map<number, number>(),
    used = new Set<number>();
  if (!byAddress)
    for (const [name, a] of namesA) {
      const b = namesB.get(name);
      if (a >= 0 && b !== undefined && b >= 0) {
        matched.set(b, a);
        used.add(a);
      }
    }
  const labels = new Map(after[0]?.cells.map((c) => [c.column, c.value]));
  const pairs = [...matched];
  const ids = pairs.filter(([b]) => /(?:^id$|编号$|编码$)/iu.test(labels.get(b)!.trim()));
  let key = ids[0] ?? pairs.find(([b]) => labels.get(b)!.trim() === '序号')
    ?? pairs.find(([, a]) => a === before[0]?.cells[0]?.column);
  if (ids.length > 1) {
    const rowsA = before.slice(1), rowsB = after.slice(1);
    let best = -1;
    for (const pair of ids) {
      const score = sharedUniqueKeys(rowsA, rowsB, pair[1], pair[0], valueOnly);
      if (score > best) { best = score; key = pair; }
    }
  }
  const header = matched.size > 0;
  const leftSet = new Set(left);
  const oldLabels = new Map(before[0]?.cells.map((c) => [c.column, c.value]));
  const columns: GridColumn[] = right.map((b) => {
    const a = matched.get(b) ?? (!used.has(b) && leftSet.has(b) ? b : undefined);
    if (a !== undefined) used.add(a);
    return { before: a, after: b, label: (header && labels.get(b)) || columnLetter(b) };
  });
  for (const a of left)
    if (!used.has(a)) columns.push({ before: a, label: (header && oldLabels.get(a)) || columnLetter(a) });
  if (!header) columns.sort((x, y) => (x.after ?? x.before!) - (y.after ?? y.before!));
  return { columns, key, header, matched };
}

function rowsByNumber(before: SheetRow[], after: SheetRow[]) {
  const a = new Map(before.map((r) => [r.number, r])),
    b = new Map(after.map((r) => [r.number, r]));
  return [...new Set([...a.keys(), ...b.keys()])]
    .sort((x, y) => x - y)
    .map((n) => ({ before: a.get(n), after: b.get(n) }));
}

function markReorderedRows(rows: GridRow[]) {
  type PairedRow = GridRow & { fromRow: number; toRow: number };
  const paired = rows.filter((row): row is PairedRow => row.fromRow !== undefined && row.toRow !== undefined);
  if (paired.every((row, i) => i === 0 || paired[i - 1].fromRow < row.fromRow)) return;

  // In revised order, group rows by the length of the LIS ending there.
  // The last entry in each group has the smallest original row for that length.
  const groups: PairedRow[][] = [];
  for (const row of paired) {
    let low = 0, high = groups.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (groups[mid].at(-1)!.fromRow < row.fromRow) low = mid + 1;
      else high = mid;
    }
    (groups[low] ??= []).push(row);
    row.moved = true;
  }

  // Recover one longest sequence. For equally long alternatives, prefer
  // keeping a row at its original address when it fits the chosen suffix.
  let nextFrom = Infinity, nextTo = Infinity;
  for (const group of groups.reverse()) {
    const fits = (row: PairedRow) => row.fromRow < nextFrom && row.toRow < nextTo;
    const stable = group.find(row => row.fromRow === row.toRow && fits(row)) ?? group.find(fits)!;
    stable.moved = false;
    nextFrom = stable.fromRow;
    nextTo = stable.toRow;
  }
}

function compareSheet(before?: WorkbookSheet, after?: WorkbookSheet, byAddress = false, options: DiffOptions = {}): SheetDiff {
  const a = before?.rows ?? [],
    b = after?.rows ?? [];
  // Match normalized keys without replacing the original values shown in cells or reports.
  const originals = new Map<SheetRow,SheetRow>();
  function normalized(rows:SheetRow[]) {
    if (!options.ignoreSpace && !options.ignoreCase) return rows;
    return rows.map(row => {
      const copy = {...row, cells:row.cells.map(cell=>({...cell,value:comparable(cell.value,options)}))};
      originals.set(copy,row);
      return copy;
    });
  }
  const na = normalized(a), nb = normalized(b);
  const mixedCellTypes = !!before?.sourceLines !== !!after?.sourceLines;
  const { columns, key, header, matched } = sheetColumns(na, nb, byAddress, mixedCellTypes);
  if (header && (na !== a || nb !== b)) {
    const labelsA = new Map(a[0]?.cells.map(c => [c.column,c.value]));
    const labelsB = new Map(b[0]?.cells.map(c => [c.column,c.value]));
    for (const col of columns) col.label = labelsB.get(col.after!) || labelsA.get(col.before!) || col.label;
  }
  const aligned = byAddress
    ? rowsByNumber(na, nb)
    : key
      ? [{ before: na[0], after: nb[0] }, ...alignKeyedRows(na.slice(1), nb.slice(1), key[1], key[0], matched, mixedCellTypes)]
      : alignSheetRows(na, nb);
  const pairs = originals.size ? aligned.map(p => ({
    before:p.before && originals.get(p.before), after:p.after && originals.get(p.after),
  })) : aligned;
  const leftCols = new Map<number, number>(),
    rightCols = new Map<number, number>();
  columns.forEach((col, i) => {
    if (col.before !== undefined) leftCols.set(col.before, i);
    if (col.after !== undefined) rightCols.set(col.after, i);
  });
  const changes: CellChange[] = [],
    shifts: SheetDiff['shifts'] = [];
  let shiftedRows = 0;
  const rows = pairs.map((pair): GridRow => {
    const fromRow = pair.before?.number,
      toRow = pair.after?.number;
    if (fromRow !== undefined && toRow !== undefined && fromRow !== toRow) {
      shiftedRows++;
      const last = shifts.at(-1);
      if (last && last.from + last.length === fromRow && last.to + last.length === toRow) last.length++;
      else shifts.push({ from: fromRow, to: toRow, length: 1 });
    }
    const cells = new Map<number, GridCell>();
    for (const cell of pair.before?.cells ?? []) cells.set(leftCols.get(cell.column)!, { before: cell });
    for (const cell of pair.after?.cells ?? []) {
      const col = rightCols.get(cell.column)!;
      const entry = cells.get(col);
      if (entry) entry.after = cell;
      else cells.set(col, { after: cell });
    }
    const start = changes.length;
    for (const [, cell] of [...cells].sort(([x], [y]) => x - y)) {
      const { before: l, after: r } = cell;
      const single = l ?? r;
      if (options.ignoreSpace && pair.before && pair.after && (!l || !r) && single?.type === 'text' && !single.value.trim()) continue;
      if (l && r && comparable(l.value,options) === comparable(r.value,options) && (mixedCellTypes || l.type === r.type)) continue;
      cell.changeIndex = changes.length;
      changes.push(cell);
      if (l && r && l.value !== r.value) cell.segments = buildInlineDiff(l.value, r.value,options).merged;
    }
    return {
      fromRow,
      toRow,
      moved: false,
      cells,
      header: header && pair.before === a[0] && pair.after === b[0],
      status: !pair.before ? 'added' : !pair.after ? 'removed' : changes.length > start ? 'modified' : 'same',
    };
  });
  if (shiftedRows) markReorderedRows(rows);
  return {
    before,
    after,
    name: (after?.sourceLines && before ? before : (after ?? before))!.name,
    status: !before ? 'added' : !after ? 'removed' : 'paired',
    changes,
    rows,
    columns,
    shiftedRows,
    shifts,
  };
}

export function compareWorkbooks(before: WorkbookSheet[], after: WorkbookSheet[], byAddress = false, options: DiffOptions = {}): SheetDiff[] {
  // A delimited file has no worksheet name. Pair it with the first tab when
  // the workbook does not have a matching sheet; keep the remaining tabs visible.
  if (
    before[0]?.sourceLines &&
    !after.some((s) => s.name.toLowerCase() === before[0].name.toLowerCase()) &&
    after.length
  )
    return after.map((sheet, i) => compareSheet(i === 0 ? before[0] : undefined, sheet, byAddress, options));
  if (
    after[0]?.sourceLines &&
    !before.some((s) => s.name.toLowerCase() === after[0].name.toLowerCase()) &&
    before.length
  )
    return before.map((sheet, i) => compareSheet(sheet, i === 0 ? after[0] : undefined, byAddress, options));
  const unmatched = new Map(before.map((sheet) => [sheet.name.toLowerCase(), sheet]));
  const sheets = after.map((sheet) => {
    const name = sheet.name.toLowerCase(),
      original = unmatched.get(name);
    unmatched.delete(name);
    return compareSheet(original, sheet, byAddress, options);
  });
  for (const removed of unmatched.values()) sheets.push(compareSheet(removed, undefined, byAddress, options));
  return sheets;
}

// Excel has no literal text stream. Serialize occupied rows as tab-separated fields.
export function sheetTextLines(sheet?: WorkbookSheet): string[] {
  if (!sheet) return [];
  if (sheet.sourceLines) return sheet.sourceLines;
  return sheet.rows.flatMap((row) => {
    const fields: string[] = [];
    for (const cell of row.cells) {
      fields[cell.column] = /[\t\r\n"]/.test(cell.value)
        ? '"' + cell.value.replaceAll('"', '""') + '"'
        : cell.value;
    }
    return fields.join('\t').split(/\r\n?|\n/);
  });
}
