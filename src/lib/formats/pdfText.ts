import { Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextContent } from 'pdfjs-dist/types/src/display/api';
import type { PageViewport } from 'pdfjs-dist/types/src/display/page_viewport';

// Fractions of the displayed page, measured from its top left (after PDF rotation).
export interface PageBox { left: number; top: number; right: number; bottom: number }
export interface PdfTextRun extends PageBox {
  start: number;
  text: string;
  font?: string;
  dx: number;
  dy: number;
}
export interface PdfLine extends PageBox { text: string; runs?: PdfTextRun[] }
export interface PdfCanvasFactory {
  create(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
  destroy(surface: { canvas: HTMLCanvasElement }): void;
}

export function pdfTextLines({ items, styles }: TextContent, view: PageViewport): PdfLine[] {
  const lines: PdfLine[] = [];
  let text = '';
  let runs: PdfTextRun[] = [];
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  function endLine() {
    lines.push({ text, runs, left: box[0] / view.width, top: box[1] / view.height,
      right: box[2] / view.width, bottom: box[3] / view.height });
    text = '';
    runs = [];
    box = [Infinity, Infinity, -Infinity, -Infinity];
  }
  for (const item of items) {
    if (!('str' in item)) continue;
    const start = text.length;
    text += item.str;
    if (item.str.trim()) {
      const matrix = Util.transform(view.transform, item.transform);
      const width = item.width * view.scale * view.userUnit / (Math.hypot(matrix[0], matrix[1]) || 1);
      const font = styles[item.fontName];
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      Util.axialAlignedBoundingBox([0, Math.min(font?.descent ?? -0.25, -0.25), width,
        Math.max(font?.ascent ?? 1, 1)], matrix, bounds);
      box[0] = Math.min(box[0], bounds[0]); box[1] = Math.min(box[1], bounds[1]);
      box[2] = Math.max(box[2], bounds[2]); box[3] = Math.max(box[3], bounds[3]);
      const direction = item.dir === 'rtl' ? -1 : 1;
      runs.push({ start, text:item.str, font:font?.fontFamily,
        left:bounds[0]/view.width, top:bounds[1]/view.height, right:bounds[2]/view.width, bottom:bounds[3]/view.height,
        dx:font?.vertical ? 0 : direction * width * matrix[0] / view.width,
        dy:font?.vertical ? (bounds[3] - bounds[1]) / view.height : direction * width * matrix[1] / view.height });
    }
    if (item.hasEOL) endLine();
  }
  if (text) endLine();
  return lines.some(line => line.text.trim()) ? lines : [];
}
