import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import type { ImageStats } from '../../types/pentim';
import type { PdfCanvasFactory } from './pdfText';
import { comparePixels } from '../comparison/pixels.ts';

export function pdfRenderViewport(page: PDFPageProxy, displayWidth?: number) {
  const base = page.getViewport({ scale:1 });
  return page.getViewport({ scale:Math.min(displayWidth === undefined ? 1.5 : displayWidth / base.width,
    3000 / base.height, 3000 / base.width) });
}

async function pagePixels(pdf: PDFDocumentProxy, index:number, signal:AbortSignal) {
  signal.throwIfAborted();
  const page = await pdf.getPage(index + 1);
  signal.throwIfAborted();
  const viewport = pdfRenderViewport(page);
  const factory = pdf.canvasFactory as PdfCanvasFactory;
  const surface = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    await page.render({ canvas:surface.canvas, viewport }).promise;
    signal.throwIfAborted();
    return surface.context.getImageData(0, 0, surface.canvas.width, surface.canvas.height);
  } finally {
    factory.destroy(surface);
    page.cleanup();
  }
}

export interface PdfVisualPair { key:string; left:number; right:number }
export type PdfVisualResult = ImageStats | 'failed';

export async function scanPdfVisuals(left:File, right:File, pairs:PdfVisualPair[], signal:AbortSignal,
  publish:(key:string, result:PdfVisualResult)=>void) {
  const { openPdfFile } = await import('./pdf.ts');
  const tasks: PDFDocumentLoadingTask[] = [];
  let closed = false;
  const close = () => {
    closed = true;
    return Promise.all(tasks.splice(0).map(task => task.destroy().catch(() => {})));
  };
  async function open(file:File) {
    const task = await openPdfFile(file);
    if (closed) { await task.destroy(); throw new Error('PDF 对照已结束'); }
    tasks.push(task);
    return task.promise;
  }
  signal.throwIfAborted();
  signal.addEventListener('abort', close, {once:true});
  try {
    const [a,b] = await Promise.all([open(left),open(right)]);
    for (const pair of pairs) {
      signal.throwIfAborted();
      let result:PdfVisualResult;
      try {
        const before = await pagePixels(a, pair.left, signal);
        const after = await pagePixels(b, pair.right, signal);
        result = comparePixels(before, after);
      } catch {
        signal.throwIfAborted();
        result = 'failed';
      }
      publish(pair.key, result);
    }
  } finally {
    signal.removeEventListener('abort', close);
    await close();
  }
}
