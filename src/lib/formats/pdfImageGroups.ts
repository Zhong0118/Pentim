import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageBox } from './pdfText';

export const groupedImages = new Set<number>([OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup,
  OPS.paintImageMaskXObjectRepeat, OPS.paintImageMaskXObjectGroup]);

// Batched draws have a shared operation index but each bitmap occupies its
// own transformed unit square. Screen each placement, including repeated icons.
export function imagePlacements(op: number, args: unknown[], ctx: CanvasRenderingContext2D): PageBox[] {
  const { a, b, c, d, e, f } = ctx.getTransform();
  const matrix = [a, b, c, d, e, f];
  const { width, height } = ctx.canvas;
  function box(transform: number[]) {
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    Util.axialAlignedBoundingBox([0, 0, 1, 1], Util.transform(matrix, transform), bounds);
    return { left: bounds[0] / width, top: bounds[1] / height, right: bounds[2] / width, bottom: bounds[3] / height };
  }
  if (op === OPS.paintInlineImageXObjectGroup || op === OPS.paintImageMaskXObjectGroup) {
    const entries = args[op === OPS.paintInlineImageXObjectGroup ? 1 : 0] as { transform: number[] }[];
    return entries.map(entry => box(entry.transform));
  }
  const mask = op === OPS.paintImageMaskXObjectRepeat;
  const linear = mask ? args.slice(1, 5) as number[] : [Number(args[1]), 0, 0, Number(args[2])];
  const positions = args[mask ? 5 : 3] as ArrayLike<number>;
  const boxes: PageBox[] = [];
  for (let i = 0; i < positions.length; i += 2) boxes.push(box([...linear, positions[i], positions[i + 1]]));
  return boxes;
}
