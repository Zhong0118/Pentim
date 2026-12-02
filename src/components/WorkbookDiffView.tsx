import { Switch } from '@base-ui/react/switch';
import { WorkbookGrid } from './WorkbookGrid';
import { useState, type ReactNode } from 'react';
import type { ReviewMark } from '../types/pentim';
import type { SheetDiff } from '../lib/comparison/workbook';
import type { WorkbookComparison } from '../workspace/useWorkbookComparison';

import { Tabs } from '@base-ui/react/tabs';
import { FileLabel } from './FileLabel';

const sheetStatus = (s: SheetDiff) =>
  s.status === 'added' ? '新增工作表' : s.status === 'removed' ? '删除工作表' : '';

interface WorkbookViewProps {
  comparison: WorkbookComparison;
  plain?: ReactNode;
  marks: Record<string, ReviewMark>;
}

export function WorkbookDiffView({ comparison, plain, marks }: WorkbookViewProps) {
  const { sheets, sheet, index, selectSheet, selectChange, reviewKey } = comparison;
  const [onlyChanges, setOnlyChanges] = useState(false);
  if (!sheet) return null;
  return (
    <>
      {plain ?? (
        <WorkbookGrid
          sheet={sheet}
          index={index}
          onlyChanges={onlyChanges}
          select={selectChange}
          mark={(cell) => marks[reviewKey(sheet.name, cell)]}
        />
      )}
      <div className="bottom-navigation sheet-nav">
        <Tabs.Root
          value={sheet.name}
          onValueChange={(name) => selectSheet(String(name))}
          className="min-w-0 flex-1"
        >
          <Tabs.List aria-label="工作表" className="sheet-tabs">
            {sheets.map((s) => (
              <Tabs.Tab key={s.name} value={s.name} title={s.name}>
                <FileLabel name={s.name} />
                <small>
                  {sheetStatus(s)} {s.changes.length}
                </small>
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.Root>
        {!plain && (
          <label className="filter-switch">
            <Switch.Root checked={onlyChanges} onCheckedChange={setOnlyChanges}>
              <Switch.Thumb />
            </Switch.Root>
            只看有改动行
          </label>
        )}
      </div>
    </>
  );
}
