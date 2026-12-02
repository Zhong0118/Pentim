import { useMemo, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import type { SheetCell } from '../types/workbook';
import { compareWorkbooks, type CellChange } from '../lib/comparison/workbook';

const typeNames = { text: '文本', number: '数值', boolean: '布尔值', date: '日期', error: '错误值', formula: '公式' };

export function cellText(cell?: SheetCell) {
  if (!cell) return '—';
  return `${typeNames[cell.type]} · ${cell.value === '' ? '（空文本）' : cell.value}`;
}

export function changeAddress({ before, after }: CellChange) {
  if (before && after && before.address !== after.address) return `${before.address} → ${after.address}`;
  return (after ?? before)!.address;
}

export function useWorkbookComparison(left?: DocumentVersion, right?: DocumentVersion, byAddress = false) {
  const [selection, setSelection] = useState({ pair: '', name: '', byAddress, index: 0 });
  const sheets = useMemo(() => left?.sheets && right?.sheets
    ? compareWorkbooks(left.sheets, right.sheets, byAddress) : [], [left, right, byAddress]);
  const pair = JSON.stringify([left?.id, right?.id]);
  const current = selection.pair === pair ? selection : undefined;
  const sheet = sheets.find(s => s.name === current?.name)
    ?? sheets.find(s => s.changes.length || s.status !== 'paired' || s.shiftedRows) ?? sheets[0];
  const total = sheet?.changes.length ?? 0;
  const index = Math.max(0, Math.min(current?.byAddress === byAddress ? current.index : 0, total - 1));

  function selectChange(next: number) {
    if (sheet && next >= 0 && next < total) setSelection({ pair, byAddress, name: sheet.name, index: next });
  }
  function reviewKey(name: string, change: CellChange) {
    return JSON.stringify(['cell', left?.id, right?.id, name, change.before?.address, change.after?.address]);
  }

  return {
    sheets, sheet, index, active: sheet?.changes[index], reviewKey, selectChange,
    selectSheet: (name: string) => setSelection({ pair, byAddress, name, index: 0 }),
    stepChange: (delta: 1 | -1) => selectChange(index + delta),
    pagerInfo: { show: total > 0, text: `${index + 1} / ${total}`, canPrev: index > 0, canNext: index + 1 < total },
  };
}

export type WorkbookComparison = ReturnType<typeof useWorkbookComparison>;
