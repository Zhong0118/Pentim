import type { InlineSegment } from '../../types/pentim';
import type { PageBox, PdfLine, PdfTextRun } from '../../lib/formats/pdfText';

export function pdfChangedFragments(line: PdfLine, segments: InlineSegment[], measure: (text:string, font?:string) => number) {
  const fragments: PageBox[] = [];
  if (!line.runs?.length || !segments.some(seg => seg.type === 'e')) return undefined;
  function fraction(run: PdfTextRun, offset: number) {
    if (offset === 0) return 0;
    if (offset === run.text.length) return 1;
    const width = measure(run.text, run.font);
    return width ? Math.min(1, measure(run.text.slice(0, offset), run.font) / width) : offset / run.text.length;
  }
  let offset = 0;
  for (const {type, text} of segments) {
    const end = offset + text.length;
    if (type !== 'e') for (const run of line.runs) {
      const start = Math.max(offset - run.start, 0), stop = Math.min(end - run.start, run.text.length);
      if (start >= stop) continue;
      const a = fraction(run, start), b = fraction(run, stop);
      // The advance vector follows the text even when the PDF page is rotated or the run is RTL.
      fragments.push({
        left:run.left - Math.min(0,run.dx) + Math.min(a*run.dx,b*run.dx),
        right:run.right - Math.max(0,run.dx) + Math.max(a*run.dx,b*run.dx),
        top:run.top - Math.min(0,run.dy) + Math.min(a*run.dy,b*run.dy),
        bottom:run.bottom - Math.max(0,run.dy) + Math.max(a*run.dy,b*run.dy),
      });
    }
    offset = end;
  }
  // A changed space can fall between two positioned runs. Keep its line selectable and visible.
  return !fragments.length && segments.some(seg => seg.type !== 'e') ? undefined : fragments;
}
