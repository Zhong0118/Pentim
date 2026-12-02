// Map against the entire slide transcript so repeated words keep their occurrence.
export function markSlideText(svg: string, lines: string[], changed: Set<number>, color: string) {
  if (!lines.length) return svg;
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const normalize = (text: string) => text.replace(/\s+/gu, '');
  const ends: number[] = [];
  let transcript = '';
  for (const line of lines) { transcript += normalize(line); ends.push(transcript.length); }
  let position = 0, line = 0;
  for (const el of doc.querySelectorAll('text')) {
    const text = normalize(el.textContent ?? '');
    const start = text ? transcript.indexOf(text, position) : -1;
    if (start < 0) continue;
    while (line < ends.length && ends[line] <= start) line++;
    position = start + text.length;
    el.setAttribute('data-pentim-line', String(line));
    if (changed.has(line)) {
      el.setAttribute('stroke', color);
      el.setAttribute('stroke-width', '4');
      el.setAttribute('stroke-linejoin', 'round');
      el.setAttribute('paint-order', 'stroke fill');
    }
  }
  return new XMLSerializer().serializeToString(doc);
}
