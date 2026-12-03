import { cacheStorageKey, createAiCache, excerptKey, explanationKey, promptVersion } from '../lib/aiCache';
import { compileReport } from '../lib/reviewReport';
import type { ReportFormat } from '../lib/report';
import { addCachedNotes } from '../lib/reportNotes';
import { saveReport } from '../lib/saveReport';
import { useEffect, useState } from 'react';
import type { AppSettings, ReviewMark } from '../types/pentim';
import { lookupSampleAiNote } from '../lib/sampleData';
import { activeModel } from '../lib/preferences';
import { askModel } from '../lib/ai';
import type { Comparison } from './useComparison';

export function useReview(
  comparison: Comparison,
  settings: AppSettings,
  showToast: (message: string) => void,
) {
  const { leftVer, rightVer, pairDiff, activeChangeIdx, jumpToChange } = comparison;
  const [marks, setMarks] = useState<Record<string, ReviewMark>>({});
  const [cache] = useState(() => {
    try { return createAiCache(localStorage); } catch { return createAiCache(); }
  });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const changed = (e:StorageEvent) => {
      if (e.key !== cacheStorageKey) return;
      try {
        if ((JSON.parse(e.newValue ?? '{}').generation ?? '') !== (JSON.parse(e.oldValue ?? '{}').generation ?? ''))
          setGeneration(g=>g+1);
      } catch { setGeneration(g=>g+1); }
    };
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  }, []);
  const model = activeModel(settings);
  const aiScope = JSON.stringify([model.provider, model.model, model.baseUrl, generation]);
  async function clearCache() {
    try { await cache.clear(); setGeneration(g=>g+1); showToast('已清空解读缓存'); }
    catch(error) { showToast(error instanceof Error ? error.message : String(error)); }
  }

  const handleToggleMark = (sig: string, mark: ReviewMark) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (next[sig] === mark) delete next[sig];
      else next[sig] = mark;
      return next;
    });
  };

  async function explain(left:string,right:string,refresh=false) {
    const prompt = '原文：\n'+left+'\n修订：\n'+right;
    const sample = !model.apiKey && model.provider === 'claude' && model.baseUrl === 'https://api.anthropic.com'
      ? lookupSampleAiNote(leftVer?.id ?? '', rightVer?.id ?? '', prompt) : null;
    if (sample) return {note:'内置示例 · '+sample.reason+'\n'+sample.check,cached:false};
    const epoch = cache.generation();
    const key = await explanationKey(model.provider,model.model,promptVersion,left,right);
    return cache.resolve(key,()=>askModel(model,prompt),refresh,epoch,await excerptKey(left,right));
  }

  async function exportReport(format:ReportFormat) {
    try {
      const report = compileReport(comparison,marks);
      await addCachedNotes(report.items,cache.snapshot(),settings.providers);
      if (await saveReport(report,format)) showToast('已导出审阅报告');
    } catch(error) { showToast('导出失败 · '+(error instanceof Error ? error.message : String(error))); }
  }

  const handleCopySummary = async () => {
    const report = compileReport(comparison,marks);
    const lines = (mark:ReviewMark) => report.items.filter(i=>i.mark===mark).map(i=>'· '+i.location+' · '+i.before+' → '+i.after);
    const ok = lines('ok'), doubt = lines('doubt');
    const txt = [report.title,'认可（'+ok.length+'）',...(ok.length ? ok : ['（无）']),'存疑（'+doubt.length+'）',...(doubt.length ? doubt : ['（无）'])].join('\n');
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

  return { exportReport, marks, aiScope, explain, clearCache, handleToggleMark, handleCopySummary, handleJumpNextUnjudged };
}

export type Review = ReturnType<typeof useReview>;
