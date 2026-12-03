import { gridField } from '../lib/gridSearch';
import type { SearchHit } from '../lib/search';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { GridCell, GridRow, SheetDiff } from '../lib/comparison/workbook';
import { gridCellSegments, changeAddress } from '../lib/cellText';
import type { ReviewMark } from '../types/pentim';

const rowLimit = 80,
  columnLimit = 24;
function CellText({ cell, wholeRow = false }: { cell: GridCell; wholeRow?: boolean }) {
  return gridCellSegments(cell,wholeRow).map((s,i) => {
    if (s.type === 'a') return <ins key={i} className="hl-add">{s.text}</ins>;
    if (s.type === 'd') return <del key={i} className="hl-del">{s.text}</del>;
    return s.text;
  });
}

interface Props {
  sheet: SheetDiff;
  hit?: SearchHit;
  onlyChanges: boolean;
  index: number;
  select: (n: number) => void;
  mark: (cell: GridCell) => ReviewMark | undefined;
}
export function WorkbookGrid({ sheet, onlyChanges, index, select, mark, hit }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<{
    sheet: SheetDiff;
    index: number;
    filtered: boolean;
    row: number;
    col: number;
  }>();
  const rows = useMemo(
    () => sheet.rows.filter((r) => !r.header && (!onlyChanges || r.moved || r.status !== 'same')),
    [sheet, onlyChanges],
  );
  const header = sheet.rows.find((r) => r.header);
  const active = useMemo(() => {
    const change = sheet.changes[index];
    if (!change) return { row: 0, col: 0 };
    const from = Number(change.before?.address.match(/\d+$/)?.[0]),
      to = Number(change.after?.address.match(/\d+$/)?.[0]);
    const row = rows.findIndex((r) => r.fromRow === from || r.toRow === to);
    const cell = (rows[row] ?? header)?.cells;
    const col = cell && Array.from(cell).find(([, c]) => c.changeIndex === index)?.[0];
    return { row: Math.floor(Math.max(0, row) / rowLimit), col: Math.floor((col ?? 0) / columnLimit) };
  }, [sheet, rows, header, index]);
  const page =
    cursor?.sheet === sheet && cursor.index === index && cursor.filtered === onlyChanges ? cursor : active;
  const columns = sheet.columns.slice(page.col * columnLimit, (page.col + 1) * columnLimit);
  function move(row: number, col: number) {
    setCursor({ sheet, index, filtered: onlyChanges, row, col });
    viewport.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    setCursor(undefined);
    viewport.current
      ?.querySelector('[aria-current=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index, sheet, onlyChanges]);
  const reveal = useEffectEvent(() => {
    if (hit?.sheet === sheet.name) setCursor({sheet,index,filtered:onlyChanges,row:Math.floor((hit.row ?? 0)/rowLimit),col:Math.floor((hit.col ?? 0)/columnLimit)});
  });
  useEffect(() => { reveal(); }, [hit,sheet]);
  function content(row: GridRow, col: number) {
    const cell = row.cells.get(col);
    if (!cell) return null;
    const n = cell.changeIndex;
    if (n === undefined) return <CellText cell={cell} />;
    const status = mark(cell);
    return (
      <button
        type="button"
        title={changeAddress(cell)}
        aria-label={changeAddress(cell)}
        aria-current={index === n || undefined}
        onClick={() => select(n)}
      >
        <CellText cell={cell} wholeRow={row.status === 'added' || row.status === 'removed'} />
        {status && <small>{status === 'ok' ? ' ✓' : ' ?'}</small>}
      </button>
    );
  }
  return (
    <>
      <div className="sheet-grid-scroll" ref={viewport}>
        <table className="sheet-grid">
          <thead>
            <tr>
              <th scope="col">原行</th>
              <th scope="col">新行</th>
              {columns.map((column, i) => (
                <th key={i} scope="col" data-find={gridField(sheet.name,header,i + page.col * columnLimit)}>
                  {header?.cells.get(i + page.col * columnLimit)?.changeIndex !== undefined
                    ? content(header, i + page.col * columnLimit)
                    : column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(page.row * rowLimit, (page.row + 1) * rowLimit).map((row) => (
              <tr
                key={row.fromRow + '-' + row.toRow}
                data-status={row.status}
                data-moved={row.moved}
                title={row.moved ? `调序：原第 ${row.fromRow} 行 → 新第 ${row.toRow} 行` : undefined}
              >
                <th scope="row">{row.fromRow ?? '+'}</th>
                <th scope="row">{row.toRow ?? '−'}</th>
                {columns.map((_, i) => (
                  <td key={i} data-find={gridField(sheet.name,row,i + page.col * columnLimit)}>{content(row, i + page.col * columnLimit)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-3 text-[12px]">{onlyChanges ? '没有符合筛选条件的数据行' : '此工作表没有数据行'}</p>
        )}
      </div>
      {(rows.length > rowLimit || sheet.columns.length > columnLimit) && (
        <div className="result-pager">
          {rows.length > rowLimit && (
            <>
              <button disabled={!page.row} onClick={() => move(page.row - 1, page.col)}>
                上一页
              </button>
              <span>
                行 {page.row + 1} / {Math.ceil(rows.length / rowLimit)}
              </span>
              <button
                disabled={(page.row + 1) * rowLimit >= rows.length}
                onClick={() => move(page.row + 1, page.col)}
              >
                下一页
              </button>
            </>
          )}
          {sheet.columns.length > columnLimit && (
            <>
              <button disabled={!page.col} onClick={() => move(page.row, page.col - 1)}>
                前一组列
              </button>
              <span>
                列 {page.col + 1} / {Math.ceil(sheet.columns.length / columnLimit)}
              </span>
              <button
                disabled={(page.col + 1) * columnLimit >= sheet.columns.length}
                onClick={() => move(page.row, page.col + 1)}
              >
                后一组列
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
