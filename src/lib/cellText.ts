import type { InlineSegment } from '../types/pentim';
import type { SheetCell } from '../types/workbook';
import type { CellChange, GridCell } from './comparison/workbook';

const typeNames = {
  text: '文本',
  number: '数值',
  boolean: '布尔值',
  date: '日期',
  error: '错误值',
  formula: '公式',
};

export function cellText(cell?: SheetCell) {
  if (!cell) return '—';
  return `${typeNames[cell.type]} · ${cell.value === '' ? '（空文本）' : cell.value}`;
}

export function changeAddress({ before, after }: CellChange) {
  if (before && after && before.address !== after.address) return `${before.address} → ${after.address}`;
  return (after ?? before)!.address;
}

export function gridCellSegments(cell: GridCell, wholeRow: boolean): InlineSegment[] {
  const { before, after, segments } = cell;
  if (wholeRow || cell.changeIndex === undefined)
    return [{ type: 'e', text: (after ?? before)?.value || '（空文本）' }];
  if (segments) return segments;
  const parts: InlineSegment[] = [];
  if (before) parts.push({ type: 'd', text: after ? cellText(before) : before.value || '（空文本）' });
  if (after) parts.push({ type: 'a', text: before ? cellText(after) : after.value || '（空文本）' });
  return parts;
}
