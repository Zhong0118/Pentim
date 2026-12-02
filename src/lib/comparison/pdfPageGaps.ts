import { diffArrays } from 'diff';
import type { PageBody } from '../../types/pentim';

// A PDF has no persistent page identity across exports. Use neighbouring matched pages
// to place rewritten pages, and shared text when an insertion makes a gap ambiguous.
export function matchPdfPageGaps(
  left: PageBody[], right: PageBody[], leftToRight: Map<number, number>, rightToLeft: Map<number, number>,
) {
  function unmatched(pages: PageBody[], matched: Map<number, number>, start: number, end: number) {
    const candidates: { index: number; text: string }[] = [];
    for (let index = start; index < end; index++) {
      if (!matched.has(index)) candidates.push({ index, text: pages[index].lines.join('').replace(/\s/gu, '') });
    }
    return candidates;
  }
  function match(a: number, b: number) {
    leftToRight.set(a, b);
    rightToLeft.set(b, a);
  }

  let leftStart = 0;
  let rightStart = 0;
  const anchors = [...rightToLeft].sort(([a], [b]) => a - b);
  for (const [rightEnd, leftEnd] of [...anchors, [right.length, left.length]]) {
    if (leftEnd < leftStart) continue; // Already paired, but outside the current reading order.
    const a = unmatched(left, leftToRight, leftStart, leftEnd);
    const b = unmatched(right, rightToLeft, rightStart, rightEnd);
    if (a.length === b.length) {
      for (let i = 0; i < a.length; i++) match(a[i].index, b[i].index);
    } else if (a.length && b.length) {
      const fingerprints = [...a, ...b].map(({ text }) => {
        const chars = [...text];
        return new Set(chars.slice(1).map((c, i) => chars[i] + c));
      });
      const parts = diffArrays(a.map((_, i) => i), b.map((_, j) => a.length + j), {
        maxEditLength: 128,
        comparator(i, j) {
          const x = fingerprints[i], y = fingerprints[j];
          if (!x.size || !y.size) return a[i].text === b[j - a.length].text;
          let common = 0;
          for (const gram of x) if (y.has(gram)) common++;
          return 2 * common / (x.size + y.size) >= 0.55;
        },
      });
      let i = 0, j = 0;
      for (const part of parts ?? []) {
        if (part.added) j += part.count;
        else if (part.removed) i += part.count;
        else for (let k = 0; k < part.count; k++) match(a[i++].index, b[j++].index);
      }
    }
    leftStart = leftEnd + 1;
    rightStart = rightEnd + 1;
  }
}
