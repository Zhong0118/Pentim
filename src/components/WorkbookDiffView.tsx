import { useEffect, useRef } from 'react';
import type { ReviewMark } from '../types/pentim';
import type { SheetDiff } from '../lib/comparison/workbook';
import { cellText, changeAddress, type WorkbookComparison } from '../workspace/useWorkbookComparison';

import { SectionPicker } from './SectionPicker';

const pageSize = 80;
const rowRange = (start: number, length: number) => length === 1 ? String(start) : `${start}–${start + length - 1}`;
const sheetStatus = (s: SheetDiff) => s.status === 'added' ? '新增工作表' : s.status === 'removed' ? '删除工作表' : '';

interface WorkbookViewProps {
  comparison: WorkbookComparison;
  plain: boolean;
  marks: Record<string, ReviewMark>;
}

export function WorkbookDiffView({ comparison, plain, marks }: WorkbookViewProps) {
  const { sheets, sheet, index, selectSheet, selectChange, reviewKey } = comparison;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sheet, index, plain]);
  if (!sheet) return null;
  const start = Math.floor(index / pageSize) * pageSize;
  const { changes, shiftedRows } = sheet;

  const visible = changes.slice(start, start + pageSize);

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-sub)] px-4 py-2 text-[12px]">
        <SectionPicker label="工作表" value={sheet.name} select={selectSheet} options={sheets.map(s => ({
          key: s.name, label: s.name, detail: [sheetStatus(s), s.changes.length + ' 个单元格改动'].filter(Boolean).join(' · ') }))}/>
        {shiftedRows > 0 && (
          <details className="text-[var(--text-2)]">
            <summary className="cursor-pointer">{shiftedRows} 行地址发生移动</summary>
            <ul className="mt-1 max-h-28 overflow-y-auto">
              {sheet.shifts.map(({ from, to, length }) => (
                <li key={from}>原第 {rowRange(from, length)} 行 → 新第 {rowRange(to, length)} 行</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-auto">
        {!changes.length ? (
          <p className="p-4 text-[13px] text-[var(--text-2)]">
            {sheet.status === 'paired' ? '本表单元格内容相同' : `${sheetStatus(sheet)} · 空表`}
          </p>
        ) : plain ? (
          <pre aria-label="工作表改动纯文本" className="min-w-max p-3 font-mono text-[12px] leading-6">
            {'原地址\t新地址\t原内容\t新内容\n'}
            {visible.map((change, i) => {
              const fields = [change.before?.address ?? '—', change.after?.address ?? '—',
                cellText(change.before), cellText(change.after)];
              const line = fields.map(field => /[\t\r\n"]/.test(field) ? '"' + field.replaceAll('"', '""') + '"' : field).join('\t');
              return (
                <span key={start + i} aria-current={start + i === index || undefined}
                  className="aria-current:bg-[var(--blue-tint)]" onClick={() => selectChange(start + i)}>
                  {line + '\n'}
                </span>
              );
            })}
          </pre>
        ) : (
          <table className="w-full table-fixed text-left text-[12.5px]">
            <thead className="sticky top-0 z-10 bg-[var(--surface-sub)] text-[var(--text-2)]">
              <tr>
                <th className="w-[25%] px-3 py-2">单元格</th>
                <th className="px-3 py-2">原内容</th>
                <th className="px-3 py-2">新内容</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((change, i) => {
                const selected = start + i === index;
                const key = reviewKey(sheet.name, change);
                const mark = marks[key];
                const kind = !change.before ? '+ 新增' : !change.after ? '− 删除' : '~ 修改';
                const address = changeAddress(change);
                return (
                  <tr key={key} onClick={() => selectChange(start + i)}
                    className={`cursor-pointer align-top border-t border-[var(--border-soft)] ${selected ? 'bg-[var(--blue-tint)]' : 'hover:bg-[var(--surface-hover)]'}`}>
                    <td className="px-3 py-2">
                      <button type="button" aria-current={selected || undefined}
                        className="text-left text-[var(--blue-ink)]" onClick={e => { e.stopPropagation(); selectChange(start + i); }}>
                        {address}
                      </button>
                      <span className="block text-[11px] text-[var(--text-2)]">{kind}{mark && (mark === 'ok' ? ' · 已认可' : ' · 存疑')}</span>
                    </td>
                    <td className={`whitespace-pre-wrap break-words px-3 py-2 ${change.before ? 'bg-[var(--del-bg)] text-[var(--del-ink)] line-through' : ''}`}>{cellText(change.before)}</td>
                    <td className={`whitespace-pre-wrap break-words px-3 py-2 ${change.after ? 'bg-[var(--add-bg)] text-[var(--add-ink)]' : ''}`}>{cellText(change.after)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {changes.length > pageSize && (
        <div className="result-pager">
          <button type="button" disabled={start === 0} onClick={() => selectChange(start - pageSize)} className="control-button">上一页</button>
          <span>{start + 1}–{Math.min(start + pageSize, changes.length)} / {changes.length}</span>
          <button type="button" disabled={start + pageSize >= changes.length} onClick={() => selectChange(start + pageSize)} className="control-button">下一页</button>
        </div>
      )}
    </>
  );
}
