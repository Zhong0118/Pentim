import type { Comparison } from '../workspace/useComparison';
import type { Decision } from './journal';
import type { ReviewMark } from '../types/pentim';
import { cellText, changeAddress } from './cellText.ts';
import { computePairDiff } from './comparison/pairDiff.ts';
import { pixelPercent } from './comparison/pixels.ts';
import { sheetTextLines } from './comparison/workbook.ts';
import { isPagedFormat, formatBytes } from './format.ts';
import { viewLabels } from './preferences.ts';
import type { ReportItem, ReviewReport } from './report';

export function compileReport(c: Comparison, marks: Record<string, ReviewMark>, decision?: (key: string) => Decision | undefined): ReviewReport {
  const { leftVer: left, rightVer: right } = c;
  const items: ReportItem[] = [];
  function add(key: string, location: string, before: string, after: string, structural = false) {
    const saved = !structural ? decision?.(key) : undefined;
    items.push({ key, location, before, after, mark: saved?.mark ?? marks[key], ...(saved?.comment && {comment: saved.comment}), structural });
  }
  const versions =
    c.textMode === 'ov' ? c.sources : [left, right].flatMap((v) => c.sources.filter((s) => s.id === v?.id));
  const name = (id: string) => versions.find((v) => v.id === id)?.name ?? id;
  if (c.textMode === 'ov' && c.overview) {
    for (const row of c.overview.rows.filter((r) => r.changed))
      for (const group of row.groups) {
        const location =
          row.type === 'line'
            ? '第 ' + (row.baseLineIdx + 1) + ' 行'
            : row.baseLineIdx < 0
              ? '文首插入'
              : '第 ' + (row.baseLineIdx + 1) + ' 行后插入';
        const targets = group.versionIds.map(id => {
          const range = row.insertRanges?.[id];
          if (!range) return name(id);
          const first = range.start + 1;
          const lines = first === range.end ? String(first) : first + '–' + range.end;
          return name(id) + '（第 ' + lines + ' 行）';
        });
        add(
          row.reviewKey,
          location + ' · ' + name(c.overview.baseId) + ' → ' + targets.join(' / '),
          group.kind === 'a' ? '' : row.baseText,
          group.kind === 'd' ? '' : group.text,
        );
      }
  } else if (isPagedFormat(c.activeFamily)) {
    for (const page of c.pageComparison.changes) {
      const pixels = typeof page.visual === 'object' && page.visual.changedPixels > 0 ? pixelPercent(page.visual) : '';
      const prefix = page.location + ' · ' + page.status + (pixels && !page.visualChange ? ' · 像素差异 ' + pixels : '');
      const a = page.before?.lines ?? [],
        b = page.after?.lines ?? [];
      const changes = page.missingText
        ? []
        : computePairDiff({ id: 'A', lines: a }, { id: 'B', lines: b },c.pageComparison.options).changes;
      if (!changes.length && page.visualChange && !page.missingText)
        add(page.key, prefix, left!.name + ' · 第 ' + (page.leftIndex! + 1) + ' 页',
          right!.name + ' · 第 ' + (page.rightIndex! + 1) + ' 页，' + pixels + ' 的像素不同');
      else if (!changes.length)
        add(page.key, prefix + (page.missingText ? ' · 缺少文字，请核对原件' : ''), a.join('\n'), b.join('\n'));
      for (const ch of changes) add(page.key, prefix + ' · ' + ch.lineLabel, ch.leftText, ch.rightText);
    }
  } else if (c.activeFamily === 'table') {
    for (const sheet of c.workbook.sheets) {
      if (c.tableText) {
        const diff = computePairDiff(
          { id: JSON.stringify([left!.id, sheet.name]), lines: sheetTextLines(sheet.before) },
          { id: JSON.stringify([right!.id, sheet.name]), lines: sheetTextLines(sheet.after) },
          c.options,
        );
        for (const ch of diff.changes) add(ch.sig, sheet.name + ' · ' + ch.lineLabel, ch.leftText, ch.rightText);
      } else {
        for (const ch of sheet.changes)
          add(
            c.workbook.reviewKey(sheet.name, ch),
            sheet.name + '!' + changeAddress(ch),
            cellText(ch.before),
            cellText(ch.after),
          );
        for (const row of sheet.rows.filter((r) => r.moved)) {
          add(
            JSON.stringify(['move', sheet.name, row.fromRow]),
            sheet.name + ' · 行调序',
            '原第 ' + row.fromRow + ' 行',
            '新第 ' + row.toRow + ' 行',
            true,
          );
        }
      }
      if (sheet.status !== 'paired')
        add(
          JSON.stringify(['sheet', sheet.name]),
          sheet.name + (sheet.before ? ' · 删除工作表' : ' · 新增工作表'),
          sheet.before?.name ?? '',
          sheet.after?.name ?? '',
          true,
        );
    }
  } else for (const ch of c.pairDiff?.changes ?? []) add(ch.sig, ch.lineLabel, ch.leftText, ch.rightText);
  const view = viewLabels[c.currentMode];
  return {
    title: '审阅报告 · ' + versions.map((v) => v.name).join(' ⇄ '),
    date: new Date().toISOString(),
    view,
    files: versions.map((v) => [v.name, v.formatLabel, formatBytes(v.sizeBytes), v.path || v.source].join(' · ')),
    items,
  };
}
