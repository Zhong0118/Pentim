import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfStructure } from './pdfStructure.ts';
import { pdfTextLines, type PdfLine, type PdfCanvasFactory } from './pdfText.ts';
import { findPdfScan } from './pdfMixedPage.ts';
import type { PageBody } from '../../types/pentim';
import type { openPdfOcr } from './pdfOcr';

export async function openPdfFile(file: File) {
  // Vite serves these packaged assets in both the desktop webview and browser.
  const browser = typeof document !== 'undefined';
  const assets = browser ? new URL('pdfjs/', document.baseURI).href
    : process.getBuiltinModule('node:url').fileURLToPath(new URL('.', import.meta.resolve('pdfjs-dist/package.json')));
  if (browser) GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs';
  return getDocument({
    data: await file.arrayBuffer(), cMapUrl: assets + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/', wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/',
    useWorkerFetch: false, stopAtErrors: true,
  });
}

export async function readPdfPages(file: File, onProgress?: (message: string | null) => void,
  onLayout?: (boxes: PdfLine[]) => void, pageIndex?: number): Promise<PageBody[]> {
  const task = await openPdfFile(file);
  let ocr: ReturnType<typeof openPdfOcr> | undefined;
  try {
    const pdf = await task.promise;
    const pages: PageBody[] = [];
    const factory = pdf.canvasFactory as PdfCanvasFactory;
    const first = pageIndex === undefined ? 1 : pageIndex + 1;
    const last = pageIndex === undefined ? pdf.numPages : first;
    if (first < 1 || last > pdf.numPages) throw new Error('页码超出范围');
    for (let i = first; i <= last; i++) {
      const page = await pdf.getPage(i);
      try {
        // A damaged text layer can still have a readable rendered page.
        const text = await page.getTextContent({includeMarkedContent:true}).catch(() => undefined);
        const native = text ? pdfTextLines(text,page.getViewport({scale:1})) : [];
        const structure = text?.items.some(item => 'id' in item && item.id)
          ? pdfStructure(await page.getStructTree().catch(() => null),text.items) : {};
        let scan: Awaited<ReturnType<typeof findPdfScan>>;
        try {
          scan = await findPdfScan(page, native, factory);
        } catch {
          // A broken image stream must not discard the readable text or the other pages.
          if (native.length) {
            onLayout?.(native);
            pages.push({ ...structure, lines: native.map(line => line.text), ocr: 'failed' });
            continue;
          }
          scan = 'full-page';
        }
        if (!scan) {
          onLayout?.(native);
          pages.push({ ...structure, lines: native.map(line => line.text) });
        } else {
          ocr ??= (await import('./pdfOcr.ts')).openPdfOcr(factory, onProgress);
          const message = `正在识别「${file.name}」第 ${i} / ${pdf.numPages} 页`;
          let layout:PdfLine[] = [];
          const body = await ocr.read(page, message, scan === 'full-page' ? undefined : scan, boxes => {layout=boxes; onLayout?.(boxes);});
          if (structure.paragraphs) {
            const nativeIndex = new Map(native.map((box,n) => [box,n]));
            layout.forEach((box,n) => {
              const i = nativeIndex.get(box);
              if (i === undefined) return;
              if (structure.headings?.[i]) (body.headings ??= {})[n] = structure.headings[i];
              if (structure.paragraphs?.[i] !== undefined) (body.paragraphs ??= {})[n] = structure.paragraphs[i];
            });
          }
          pages.push(body);
        }
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error(`「${file.name}」需要打开密码，请先解锁并保存副本后比较`);
    }
    throw new Error(`无法读取「${file.name}」的 PDF 正文，请确认文件可打开，或重新导出 PDF 后重试`);
  } finally {
    await ocr?.close();
    await task.destroy();
  }
}
