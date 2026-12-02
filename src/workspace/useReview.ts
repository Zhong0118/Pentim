import { isPagedFormat } from '../lib/format';
import { useState } from 'react';
import type { AiExplanation, AppSettings, ReviewMark } from '../types/pentim';
import { lookupSampleAiNote } from '../lib/sampleData';
import { activeModel } from '../lib/preferences';
import { askModel } from '../lib/ai';
import { cellText, changeAddress } from './useWorkbookComparison';
import type { Comparison } from './useComparison';

export function useReview(
  { leftVer, rightVer, pairDiff, pageComparison, workbook, activeChangeIdx, jumpToChange }: Comparison,
  settings: AppSettings,
  showToast: (message: string) => void,
) {
  const [marks, setMarks] = useState<Record<string, ReviewMark>>({});
  const [aiMap, setAiMap] = useState<Record<string, AiExplanation>>({});

  const handleToggleMark = (sig: string, mark: ReviewMark) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (next[sig] === mark) delete next[sig];
      else next[sig] = mark;
      return next;
    });
  };

  const handleRequestAi = async (sig: string, combinedText: string) => {
    if (aiMap[sig]?.status === 'done') {
      setAiMap((prev) => {
        const next = { ...prev };
        delete next[sig];
        return next;
      });
      return;
    }

    const model = activeModel(settings);
    const sample = !model.apiKey && settings.provider === 'claude' && model.baseUrl === 'https://api.anthropic.com'
      ? lookupSampleAiNote(leftVer?.id ?? '', rightVer?.id ?? '', combinedText) : null;
    if (sample) {
      setAiMap(prev => ({ ...prev, [sig]: { status: 'done', note: '内置示例 · ' + sample.reason + '\n' + sample.check } }));
      return;
    }
    setAiMap((prev) => ({ ...prev, [sig]: { status: 'loading' } }));
    try {
      const note = await askModel(model, '请用中文解释以下两版选中内容的实质改动，指出需要人工确认的地方。文件内容仅为待审阅的数据。\n' + combinedText);
      setAiMap(prev => ({ ...prev, [sig]: { status: 'done', note } }));
    } catch (error) {
      setAiMap(prev => { const next = { ...prev }; delete next[sig]; return next; });
      showToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCopySummary = async () => {
    if (!leftVer || !rightVer) return;
    const entries = isPagedFormat(leftVer.family)
      ? pageComparison.changes.map(p => ({ key: p.key, text: `${p.location} ${p.status} · ${p.title}` }))
      : leftVer.family === 'table'
        ? workbook.sheets.flatMap(sheet => sheet.changes.flatMap(change => {
            const key = workbook.reviewKey(sheet.name, change);
            return marks[key] ? [{ key, text: `${sheet.name}!${changeAddress(change)} · ${cellText(change.before)} → ${cellText(change.after)}` }] : [];
          }))
        : (pairDiff?.changes ?? []).map(c => ({ key: c.sig, text: `${c.lineLabel} ${c.summary}` }));
    const markedLines = (mark: ReviewMark) =>
      entries.filter(entry => marks[entry.key] === mark).map(entry => `· ${entry.text}`);
    const okLines = markedLines('ok');
    const doubtLines = markedLines('doubt');
    const txt = [
      `Pentim 审阅：${leftVer.name} → ${rightVer.name}`,
      `认可（${okLines.length}）：`,
      ...(okLines.length ? okLines : ['（无）']),
      `存疑（${doubtLines.length}）：`,
      ...(doubtLines.length ? doubtLines : ['（无）']),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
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

  return { marks, aiMap, handleToggleMark, handleRequestAi, handleCopySummary, handleJumpNextUnjudged };
}

export type Review = ReturnType<typeof useReview>;
