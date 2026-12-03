import type { GridCell, GridRow, SheetDiff } from './comparison/workbook';
import type { SearchField } from './search';
import { gridCellSegments } from './cellText.ts';

export const gridField = (sheet: string, row: GridRow | undefined, col: number) =>
  JSON.stringify([sheet, row?.fromRow, row?.toRow, col]);

function visibleValue(cell: GridCell, whole: boolean) {
  return gridCellSegments(cell, whole)
    .map((s) => s.text)
    .join('');
}
export function* gridFields(sheets: SheetDiff[], onlyChanged: boolean): Generator<SearchField> {
  for (const sheet of sheets) {
    const header = sheet.rows.find((r) => r.header);
    for (let col = 0; col < sheet.columns.length; col++) {
      const cell = header?.cells.get(col);
      yield {
        id: gridField(sheet.name, header, col),
        text: cell?.changeIndex !== undefined ? visibleValue(cell, false) : sheet.columns[col].label,
        sheet: sheet.name,
        row: 0,
        col,
      };
    }
    let row = 0;
    for (const record of sheet.rows) {
      if (record.header || (onlyChanged && record.status === 'same' && !record.moved)) continue;
      for (const [col, cell] of [...record.cells].sort(([a], [b]) => a - b)) {
        yield {
          id: gridField(sheet.name, record, col),
          text: visibleValue(cell, record.status === 'added' || record.status === 'removed'),
          sheet: sheet.name,
          row,
          col,
        };
      }
      row++;
    }
  }
}
