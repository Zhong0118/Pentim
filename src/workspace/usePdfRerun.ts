import { useRef, useState, type RefObject } from 'react';
import type { DocumentVersion, PageBody } from '../types/pentim';
import type { PdfLine } from '../lib/formats/pdfText';

export function pageSource(page: PageBody) {
  if (!page.ocr) return page.lines.length ? '原生文字层' : '空白页';
  const mixed = page.bodyTitle || (page.ocr !== 'recognized' && page.lines.length);
  const source = mixed ? '原生文字层 + 本机 OCR' : '本机 OCR';
  return source + (page.ocr === 'failed' ? '（失败）' : page.ocr === 'empty' ? '（未识别到文字）' : '');
}
export function usePdfRerun(
  latest: RefObject<DocumentVersion[]>,
  update: (v: DocumentVersion[]) => void,
  notify: (s: string) => void,
) {
  const jobs = useRef(new Set<string>());
  const [busy, setBusy] = useState<string[]>([]);
  const key = (v: DocumentVersion, i: number) => JSON.stringify([v.revision ?? v.id, i]);
  async function rerun(v: DocumentVersion, i: number) {
    const id = key(v, i);
    if (!v.file || !v.pages?.[i]?.ocr || jobs.current.has(id)) return;
    const sameSnapshot = (source: DocumentVersion) => source.id === v.id && source.file === v.file;
    jobs.current.add(id);
    setBusy([...jobs.current]);
    try {
      const { readPdfPages } = await import('../lib/formats/pdf');
      let boxes: PdfLine[] = [];
      const [page] = await readPdfPages(
        v.file,
        undefined,
        (b) => {
          boxes = b;
        },
        i,
      );
      if (!latest.current.some(sameSnapshot)) return;
      if (page.ocr === 'failed') throw new Error('本机 OCR 重试失败，已保留原识别结果');
      if (page.ocr === 'empty' && v.pages[i].ocr === 'recognized')
        throw new Error('重跑未识别到文字，已保留原识别结果');
      const next = latest.current.map((source) => {
        if (!sameSnapshot(source) || !source.pages) return source;
        const pages = [...source.pages],
          pdfLayout = [...(source.pdfLayout ?? [])];
        pages[i] = page;
        pdfLayout[i] = boxes;
        return { ...source, pages, pdfLayout };
      });
      latest.current = next;
      update(next);
      notify(`第 ${i + 1} 页已重新识别`);
    } catch (e) {
      if (latest.current.some(sameSnapshot)) notify(e instanceof Error ? e.message : String(e));
    } finally {
      jobs.current.delete(id);
      setBusy([...jobs.current]);
    }
  }
  return { rerun, isBusy: (v: DocumentVersion, i: number) => busy.includes(key(v, i)) };
}
