const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function middleEllipsis(value: string, width: number, measure: (s: string) => number) {
  if (measure(value) <= width) return value;
  const chars = Array.from(segmenter.segment(value), (part) => part.segment);
  const clipped = (count: number) => {
    const tail = Math.ceil(count * 0.55);
    return chars.slice(0, count - tail).join('') + '…' + (tail ? chars.slice(-tail).join('') : '');
  };
  let lo = 0,
    hi = chars.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(clipped(mid)) <= width) lo = mid;
    else hi = mid - 1;
  }
  return clipped(lo);
}
