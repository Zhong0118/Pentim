/// <reference types="node" />
import Tesseract from 'tesseract.js';
import type { Worker, WorkerOptions } from 'tesseract.js';
import type { PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import { maskNativeText, type MixedScan } from './pdfMixedPage.ts';
import type { PageBox, PdfLine, PdfCanvasFactory } from './pdfText';
import type { PageBody } from '../../types/pentim';

function startWorker(options: Partial<WorkerOptions>): Promise<Worker> {
  // Language initialization errors are reported through errorHandler by Tesseract.js.
  return new Promise((resolve, reject) => {
    Tesseract.createWorker('eng+chi_sim', Tesseract.OEM.LSTM_ONLY, {
      ...options, cacheMethod: 'none', errorHandler: reject,
    }).then(resolve, reject);
  });
}

async function createOcrWorker(): Promise<Worker> {
  if (typeof document !== 'undefined') {
    const assets = new URL('ocr/', document.baseURI).href;
    return startWorker({ workerPath: assets + 'worker.min.js', corePath: assets, langPath: assets, workerBlobURL: false });
  }
  // Node reads both installed models through Tesseract's single language directory.
  const { mkdtemp, copyFile, rm } = process.getBuiltinModule('node:fs/promises');
  const { tmpdir } = process.getBuiltinModule('node:os');
  const { join } = process.getBuiltinModule('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'pentim-ocr-'));
  try {
    await Promise.all(['chi_sim', 'eng'].map(code => {
      const pkg = import.meta.resolve('@tesseract.js-data/' + code + '/package.json');
      const name = code + '.traineddata.gz';
      return copyFile(new URL('4.0.0_best_int/' + name, pkg), join(dir, name));
    }));
    return await startWorker({ langPath: dir });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function cleanLine(text: string) {
  // OCR segments Chinese into words; keep spaces around Latin text and numbers.
  return text.trim().replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '$1');
}

async function recognizePage(worker: Worker, page: PDFPageProxy, factory: PdfCanvasFactory, mixed?: MixedScan, onLayout?: (lines: PdfLine[]) => void): Promise<PageBody> {
  const { width, height } = page.getViewport({ scale: 1 });
  // Aim for 300 dpi and bound peak canvas memory for oversized pages.
  const scale = Math.min(300 / 72, 4000 / Math.max(width, height), Math.sqrt(8_000_000 / (width * height)));
  const viewport = page.getViewport({ scale });
  const region = mixed?.region ?? { left: 0, top: 0, right: 1, bottom: 1 };
  const x = Math.floor(region.left * viewport.width), y = Math.floor(region.top * viewport.height);
  const surface = factory.create(Math.ceil(region.right * viewport.width) - x, Math.ceil(region.bottom * viewport.height) - y);
  try {
    if (mixed && mixed.areas.length > 1) {
      // Leave the gaps between accepted scans white (they may contain icons).
      const ctx = surface.context;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, surface.canvas.width, surface.canvas.height);
      ctx.beginPath();
      for (const box of mixed.areas) {
        ctx.rect(box.left * viewport.width - x, box.top * viewport.height - y,
          (box.right - box.left) * viewport.width, (box.bottom - box.top) * viewport.height);
      }
      ctx.clip();
    }
    await page.render({
      canvas: surface.canvas, viewport, transform: [1, 0, 0, 1, -x, -y], annotationMode: 0,
      operationsFilter: mixed?.ignoredImages.size ? i => !mixed.ignoredImages.has(i) : undefined,
    }).promise;
    if (mixed) {
      surface.context.translate(-x, -y);
      maskNativeText(surface.context, mixed.native, viewport.width, viewport.height);
    }
    const image = typeof document === 'undefined' ? surface.canvas.toDataURL('image/png') : surface.canvas;
    const singles = mixed?.areas.filter(area => area.single) ?? [];
    const scans: PdfLine[] = [];
    const read = async (area?: MixedScan['areas'][number]) => {
      const left = area ? Math.max(0, Math.floor(area.left * viewport.width) - x) : 0;
      const top = area ? Math.max(0, Math.floor(area.top * viewport.height) - y) : 0;
      const rectangle = area ? { left, top, width: Math.ceil(area.right * viewport.width) - x - left,
        height: Math.ceil(area.bottom * viewport.height) - y - top } : undefined;
      const { data } = await worker.recognize(image, { rectangle }, { blocks: true });
      for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) {
        const text = cleanLine(line.text);
        if (!text) continue;
        if (area?.single === 'inline' && (!/^[\p{L}\p{N}]$/u.test(text) || line.confidence < 65)) continue;
        if (area?.single === 'isolated' && (!/^[\p{N}\p{Script=Han}]$/u.test(text) || line.confidence < 80)) continue;
        const bounds = (box: typeof line.bbox): PageBox => ({
          left:(x + box.x0) / viewport.width, right:(x + box.x1) / viewport.width,
          top:(y + box.y0) / viewport.height, bottom:(y + box.y1) / viewport.height,
        });
        let offset = 0;
        const runs = line.words.flatMap(word => {
          const token = cleanLine(word.text);
          const start = text.indexOf(token, offset);
          if (!token || start < 0) return [];
          offset = start + token.length;
          const box = bounds(word.bbox);
          return [{...box, start, text:token, dx:box.right-box.left, dy:0}];
        });
        scans.push({ text, ...bounds(line.bbox), runs });
      }
    };
    if (singles.length) {
      for (const area of mixed!.areas.filter(area => !area.single)) await read(area);
      try {
        await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_CHAR });
        for (const area of singles) await read(area);
      } finally {
        await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK });
      }
    } else await read();
    const ordered = mixed?.native.length ? [...mixed.native, ...scans].sort((a, b) => a.top - b.top || a.left - b.left) : scans;
    onLayout?.(ordered);
    const lines = ordered.map(line => line.text);
    return scans.length ? { lines, ocr: 'recognized', ...(mixed?.native.length ? { bodyTitle: scans[0].text } : {}) }
      : { lines, ocr: 'empty' };
  } finally {
    factory.destroy(surface);
  }
}

// Concurrent imports share one language model and rasterize one page at a time.
let readers = 0;
let worker: Promise<Worker> | undefined;
let queue = Promise.resolve();

export function openPdfOcr(factory: PdfCanvasFactory, onProgress?: (message: string | null) => void) {
  readers++;
  return {
    read(page: PDFPageProxy, message: string, mixed?: MixedScan, onLayout?: (lines: PdfLine[]) => void): Promise<PageBody> {
      const result = queue.then(async (): Promise<PageBody> => {
        onProgress?.(message);
        try {
          worker ??= createOcrWorker();
          return await recognizePage(await worker, page, factory, mixed, onLayout);
        } catch {
          onLayout?.(mixed?.native ?? []);
          return { lines: mixed?.native.map(line => line.text) ?? [], ocr: 'failed' };
        } finally {
          onProgress?.(null);
        }
      });
      queue = result.then(() => {}, () => {});
      return result;
    },
    async close() {
      if (--readers === 0) {
        const last = worker;
        worker = undefined;
        await last?.then(w => w.terminate(), () => {});
      }
    },
  };
}
