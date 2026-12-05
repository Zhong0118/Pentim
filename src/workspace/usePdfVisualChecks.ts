import { useEffect, useState } from 'react';
import { scanPdfVisuals, type PdfVisualPair, type PdfVisualResult } from '../lib/formats/pdfVisual';

export function usePdfVisualChecks(left:File | undefined, right:File | undefined, pairs:PdfVisualPair[]) {
  const [batch, setBatch] = useState<{pairs:PdfVisualPair[]; results:Map<string,PdfVisualResult>}>();
  useEffect(() => {
    if (!left || !right || !pairs.length) return;
    const controller = new AbortController();
    const results = new Map<string,PdfVisualResult>();
    let lastUpdate = 0;
    const update = () => {
      lastUpdate = performance.now();
      setBatch({pairs, results:new Map(results)});
    };
    void scanPdfVisuals(left, right, pairs, controller.signal, (key, result) => {
      results.set(key, result);
      if (results.size === pairs.length || performance.now() - lastUpdate >= 120) update();
    }).catch(() => {
      if (controller.signal.aborted) return;
      for (const pair of pairs) if (!results.has(pair.key)) results.set(pair.key, 'failed');
      update();
    });
    return () => controller.abort();
  }, [left, right, pairs]);
  return batch?.pairs === pairs ? batch.results : undefined;
}
