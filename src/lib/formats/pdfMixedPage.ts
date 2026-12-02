import { groupedImages, imagePlacements } from './pdfImageGroups.ts';
import { smallTextRegion } from './pdfSmallScan.ts';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import type { BBoxReader } from 'pdfjs-dist/types/src/display/canvas_dependency_tracker';
import type { PageBox, PdfCanvasFactory, PdfLine } from './pdfText';

const imageOps = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, ...groupedImages]);

export interface MixedScan {
  region: PageBox;
  areas: (PageBox & { single?: 'inline' | 'isolated' })[];
  ignoredImages: Set<number>;
  native: PdfLine[];
}

export function maskNativeText(ctx: CanvasRenderingContext2D, lines: PdfLine[], width: number, height: number) {
  ctx.fillStyle = 'white';
  for (const line of lines) {
    const x = Math.floor(line.left * width), y = Math.floor(line.top * height);
    ctx.fillRect(x, y, Math.ceil(line.right * width) - x, Math.ceil(line.bottom * height) - y);
  }
}

const fullPage: PageBox = { left: 0, right: 1, top: 0, bottom: 1 };
const hasInk = (pixels: ImageData) => pixels.data.some((v, k) => k % 4 !== 3 && v < 245);

function textRegion(ctx: CanvasRenderingContext2D, box: PageBox, native: PdfLine[]) {
  const { left, right, top, bottom } = box;
  const { width, height } = ctx.canvas;
  const screenForText = (right - left) * (bottom - top) < 0.08;
  const inset = (bottom - top) * 0.15;
  const hasNativeBody = native.some(line => line.bottom > top + inset && line.top < bottom - inset &&
    line.right > left && line.left < right);
  if (!screenForText && !hasNativeBody) return box;
  const x = Math.floor(left * width), y = Math.floor(top * height);
  const pixels = ctx.getImageData(x, y, Math.ceil(right * width) - x, Math.ceil(bottom * height) - y);
  if (!screenForText) return hasInk(pixels) ? box : undefined;
  const middle = (top + bottom) / 2;
  const inline = native.some(line => middle >= line.top && middle <= line.bottom &&
    Math.max(0, left - line.right, line.left - right) * width < (line.bottom - line.top) * height * 1.5 &&
    (bottom - top) <= (line.bottom - line.top) * 1.8);
  const inner = smallTextRegion(pixels, inline);
  if (!inner) return;
  return { single: inner.single, left: (x + inner.left) / width, right: (x + inner.right) / width,
    top: (y + inner.top) / height, bottom: (y + inner.bottom) / height };
}

// PDF.js records painted bounds after transforms and clipping (including nested forms).
export async function findPdfScan(page: PDFPageProxy, lines: PdfLine[], factory: PdfCanvasFactory): Promise<MixedScan | 'full-page' | undefined> {
  const ops = await page.getOperatorList({ annotationMode: 0 });
  if (!ops.fnArray.some(op => imageOps.has(op))) return lines.length ? undefined : 'full-page';
  const view = page.getViewport({ scale: 1 });
  const viewport = view.clone({ scale: 1100 / Math.max(view.width, view.height) });
  const surface = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    const render = { canvas: surface.canvas, viewport, annotationMode: 0 };
    // The display renderer batches repeated images. Its indices, rather than the
    // unoptimized getOperatorList indices, are the keys of recordedBBoxes.
    const images = new Map<number, PageBox[] | undefined>();
    await page.render({ ...render, recordOperations: true, operationsFilter: (i, list) => {
      const op = list.fnArray[i];
      if (imageOps.has(op)) {
        images.set(i, groupedImages.has(op) ? imagePlacements(op, list.argsArray[i], surface.context) : undefined);
      }
      return true;
    } }).promise;
    const bounds: BBoxReader = page.recordedBBoxes;
    const native = lines.filter(line => line.text.trim()).sort((a, b) => a.top - b.top || a.left - b.left);
    const { width, height } = surface.canvas;
    maskNativeText(surface.context, native, width, height);
    const areas: MixedScan['areas'] = [];
    const ignoredImages = new Set<number>();
    for (const [index, placements] of images) {
      if (bounds.isEmpty(index)) continue;
      const clip = { left: bounds.minX(index), right: bounds.maxX(index), top: bounds.minY(index), bottom: bounds.maxY(index) };
      const previousCount = areas.length;
      for (const rect of placements ?? [clip]) {
        const box = { left: Math.max(clip.left, rect.left), right: Math.min(clip.right, rect.right),
          top: Math.max(clip.top, rect.top), bottom: Math.min(clip.bottom, rect.bottom) };
        if (box.right <= box.left || box.bottom <= box.top) continue;
        const area = textRegion(surface.context, box, native);
        if (area) areas.push(area);
      }
      if (previousCount === areas.length) ignoredImages.add(index);
    }
    if (!native.length) {
      const coversPage = areas.some(b => b.left === 0 && b.top === 0 && b.right === 1 && b.bottom === 1);
      if (coversPage && !ignoredImages.size) return 'full-page';
      if (!coversPage) {
        // Outlined letters have no text layer. Check that drawing independently of the bitmaps.
        await page.render({ ...render, operationsFilter: (i, list) => !imageOps.has(list.fnArray[i]) }).promise;
        if (hasInk(surface.context.getImageData(0, 0, width, height))) areas.push(fullPage);
      }
    }
    if (!areas.length) return;
    const region = areas.reduce((a, b) => ({
      left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
      top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
    }));
    return { region, areas, ignoredImages, native };
  } finally {
    factory.destroy(surface);
  }
}
