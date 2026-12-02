import { read, set_cptable, utils } from 'xlsx';
import type { CellObject, WorkSheet } from 'xlsx';
import type { SheetCell, WorkbookSheet } from '../../types/workbook';

function content(cell: CellObject): Pick<SheetCell, 'type' | 'value'> | undefined {
  if (cell.f !== undefined) {
    const range = cell.F ? ` [${cell.F}]` : '';
    return { type: 'formula', value: '=' + cell.f + range };
  }
  if (cell.F) return { type: 'formula', value: `数组公式 [${cell.F}]` };
  if (cell.v == null) return;
  switch (cell.t) {
    case 's': return { type: 'text', value: String(cell.v) };
    case 'n': return { type: 'number', value: String(cell.v) };
    case 'b': return { type: 'boolean', value: cell.v ? 'TRUE' : 'FALSE' };
    case 'd': return { type: 'date', value: (cell.v instanceof Date ? cell.v : new Date(String(cell.v))).toISOString() };
    case 'e': return { type: 'error', value: cell.w ?? String(cell.v) };
  }
}

function readSheet(name: string, sheet: WorkSheet): WorkbookSheet {
  const byRow = new Map<number, SheetCell[]>();
  // Walk populated addresses only. !ref can span the entire Excel grid.
  for (const address of Object.keys(sheet)) {
    if (address.startsWith('!')) continue;
    const value = content(sheet[address]);
    if (!value) continue;
    const { r, c } = utils.decode_cell(address);
    const cell = { address, column: c, ...value };
    const cells = byRow.get(r);
    if (cells) cells.push(cell);
    else byRow.set(r, [cell]);
  }
  const rows = Array.from(byRow, ([index, cells]) => ({
    number: index + 1, cells: cells.sort((a, b) => a.column - b.column),
  }));
  return { name, rows: rows.sort((a, b) => a.number - b.number) };
}

export async function readWorkbook(file: File): Promise<WorkbookSheet[]> {
  try {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'csv' || ext === 'tsv') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
        : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
      const text = new TextDecoder(encoding).decode(bytes).replace(/\r\n?/g, '\n');
      // An explicit separator directive keeps SheetJS from sniffing literal XML/HTML cells as a different format.
      const sep = ext === 'tsv' ? '\t' : ',';
      const input = /^sep=.\n/i.test(text) ? text : 'sep='+sep+'\n'+text;
      const book = read(input, { type: 'string', FS: sep, raw: true });
      return [{ ...readSheet('Sheet1', book.Sheets[book.SheetNames[0]] ?? {}), sourceLines: text.split('\n') }];
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
    const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((b, i) => bytes[i] === b);
    const biff = bytes[0] === 9 && [0, 2, 4, 8].includes(bytes[1]);
    // SheetJS also accepts arbitrary plain text as a CSV workbook.
    if (!zip && !ole && !biff) throw new Error('Invalid workbook header');
    if (!zip) set_cptable(await import('xlsx/dist/cpexcel.full.mjs'));
    const book = read(bytes, {
      type: 'array', cellFormula: true, cellDates: true, cellHTML: false, sheetStubs: true, UTC: true,
    });
    if (zip && book.bookType !== 'xlsx') throw new Error('Invalid XLSX package');
    const sheets = book.SheetNames.flatMap(name => {
      const sheet = book.Sheets[name];
      if (!sheet) throw new Error('Missing worksheet');
      return !sheet['!type'] || sheet['!type'] === 'sheet' ? [readSheet(name, sheet)] : [];
    });
    if (!sheets.length) throw new Error('No worksheets');
    return sheets;
  } catch {
    throw new Error(`无法读取「${file.name}」的 Excel 工作簿，请确认文件可打开且未加密，或另存为 .xlsx 后重试`);
  }
}
