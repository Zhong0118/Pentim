import { disagreementInput, formatDisagreement } from '../lib/disagreement';
import { useState } from 'react';
import type { Preferences } from '../lib/presets';
import type { ReviewMark } from '../types/pentim';
import type { ReportFormat } from '../lib/report';
import { useReviewModel } from './useReviewModel';
import type { Comparison } from './useComparison';

export function useReview(
  comparison: Comparison,
  settings: Preferences,
  ready: boolean,
  activatePreset: (id: string) => void,
  showToast: (message: string) => void,
) {
  const { leftVer, rightVer, pairDiff, activeChangeIdx, jumpToChange } = comparison;
  const [marks, setMarks] = useState<Record<string, ReviewMark>>({});
  const model = useReviewModel(settings, ready, leftVer?.id ?? '', rightVer?.id ?? '', showToast);

  const handleToggleMark = (sig: string, mark: ReviewMark) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (next[sig] === mark) delete next[sig];
      else next[sig] = mark;
      return next;
    });
  };

  async function exportReport(format: ReportFormat) {
    try {
      const [{ compileReport }, { addCachedNotes }, { saveReport }] = await Promise.all([
        import('../lib/reviewReport'),
        import('../lib/reportNotes'),
        import('../lib/saveReport'),
      ]);
      const report = compileReport(comparison, marks);
      const snapshot = model.notes();
      if (comparison.textMode === 'ov' && comparison.overview && snapshot.entries.length) {
        const input = disagreementInput(comparison.overview, comparison.versions);
        const note = new Map(snapshot.entries).get(await model.summaryKey(input.prompt));
        if (note) report.disagreement = formatDisagreement(note, input.anchors);
      }
      await addCachedNotes(report.items, snapshot, settings.presets);
      if (await saveReport(report, format)) showToast('已导出审阅报告');
    } catch (error) {
      showToast('导出失败 · ' + (error instanceof Error ? error.message : String(error)));
    }
  }

  const handleCopySummary = async () => {
    const [{ compileReport }, { renderSummary }] = await Promise.all([import('../lib/reviewReport'), import('../lib/report')]);
    const report = compileReport(comparison, marks);
    try {
      await navigator.clipboard.writeText(renderSummary(report));
      showToast('已复制审阅摘要');
    } catch {
      showToast('当前环境不允许访问剪贴板');
    }
  };

  const handleJumpNextUnjudged = () => {
    if (!pairDiff) return;
    const total = pairDiff.changes.length;
    for (let offset = 1; offset <= total; offset++) {
      const idx = (activeChangeIdx + offset) % total;
      if (!marks[pairDiff.changes[idx].sig]) {
        jumpToChange(idx, true);
        return;
      }
    }
  };

  return {
    presets: settings.presets,
    activePreset: settings.activeId,
    activatePreset,
    ...model,
    exportReport,
    reportPending: comparison.pageComparison.visualPending > 0,
    marks,
    handleToggleMark,
    handleCopySummary,
    handleJumpNextUnjudged,
  };
}

export type Review = ReturnType<typeof useReview>;
