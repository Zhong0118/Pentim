import type { DiffOptions } from '../lib/comparison/options';
import { useMemo, useState } from 'react';
import type { DocumentVersion } from '../types/pentim';
import { compareWorkbooks, type CellChange, type SheetDiff } from '../lib/comparison/workbook';

export {cellText, changeAddress} from '../lib/cellText';

type Side = 'before' | 'after';
type Versions = Record<Side, string | undefined>;
const sides: Side[] = ['before', 'after'];

function restoreCell(sheets: SheetDiff[], versions: Versions, previous?: {
  versions: Versions; sheet?: SheetDiff; index: number;
}) {
  const old = previous?.sheet;
  if (old && previous) {
    const shared = sides.flatMap(side => sides
      .filter(from => versions[side] && versions[side] === previous.versions[from])
      .map(from => ({side, from})));
    for (const {side, from} of shared) {
      if (!old[from]) continue;
      const sheet = sheets.find(s => s[side]?.name === old[from]?.name);
      const address = old.changes[previous.index]?.[from]?.address;
      if (sheet && address) {
        const index = sheet.changes.findIndex(c => c[side]?.address === address);
        if (index >= 0) return {sheet, index};
      }
    }
    if (shared.length) {
      const sheet = sheets.find(s => shared.some(({side, from}) => old[from] && s[side]?.name === old[from]?.name))
        ?? sheets.find(s => s.name.toLowerCase() === old.name.toLowerCase());
      if (sheet) return {sheet, index: 0};
    }
  }
  const sheet = sheets.find(s => s.changes.length || s.status !== 'paired' || s.shiftedRows) ?? sheets[0];
  return {sheet, index: 0};
}

export function useWorkbookComparison(left?: DocumentVersion, right?: DocumentVersion, byAddress = false, options?: DiffOptions) {
  const sheets = useMemo(() => left?.sheets && right?.sheets
    ? compareWorkbooks(left.sheets, right.sheets, byAddress, options) : [], [left, right, byAddress, options]);
  const versions = {before: left?.id, after: right?.id};
  const [selection, setSelection] = useState(() => ({sheets, versions, ...restoreCell(sheets, versions)}));
  if (selection.sheets !== sheets) {
    // Rebase on every switch, including switches without an intervening cell click.
    setSelection({sheets, versions, ...restoreCell(sheets, versions, selection)});
  }
  const {sheet, index} = selection;
  const total = sheet?.changes.length ?? 0;

  function selectChange(next: number) {
    if (sheet && next >= 0 && next < total) setSelection({...selection, index: next});
  }
  function reviewKey(name: string, change: CellChange) {
    return JSON.stringify(['cell', left?.id, right?.id, name, change.before?.address, change.after?.address]);
  }

  return {
    sheets, sheet, index, active: sheet?.changes[index], reviewKey, selectChange,
    selectSheet(name: string) {
      const next = sheets.find(s => s.name === name);
      if (next) setSelection({...selection, sheet: next, index: 0});
    },
    stepChange: (delta: 1 | -1) => selectChange(index + delta),
    pagerInfo: { show: total > 0, text: `${index + 1} / ${total}`, canPrev: index > 0, canNext: index + 1 < total },
  };
}

export type WorkbookComparison = ReturnType<typeof useWorkbookComparison>;
