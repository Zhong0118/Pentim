import type { LineBox } from './LineTargets';
import type { InlineSegment, PairDiffResult } from '../../types/pentim';

export type WordLines = Map<number, { paragraph: HTMLElement; part: number }>;

function textLines(paragraph: HTMLElement) {
  const lines: Text[][] = [[]];
  const walker = paragraph.ownerDocument.createTreeWalker(paragraph, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeType === Node.TEXT_NODE) lines[lines.length - 1].push(node as Text);
    else if (node.nodeName === 'BR') lines.push([]);
  }
  return lines;
}

export function mapWordLines(root: HTMLElement, lines: string[]): WordLines {
  const normalize = (text: string) => text.replace(/\s+/gu, ' ').trim();
  const normalized = lines.map(normalize);
  const mapped: WordLines = new Map();
  let cursor = 0;
  for (const paragraph of root.querySelectorAll<HTMLElement>('article p')) {
    const parts = textLines(paragraph).map(nodes => normalize(nodes.map(n => n.data).join('')));
    let index = normalized.indexOf(parts[0], cursor);
    while (index >= 0 && !parts.every((part, i) => part === normalized[index + i]))
      index = normalized.indexOf(parts[0], index + 1);
    if (index < 0) continue;
    parts.forEach((_, part) => mapped.set(index + part, { paragraph, part }));
    cursor = index + parts.length;
  }
  return mapped;
}

// The extractor and the layout engine may use different whitespace for the same Word run.
function textOffsets(source: string, rendered: string) {
  const offsets: number[] = [];
  let i = 0, j = 0;
  while (i < source.length || j < rendered.length) {
    if (/\s/u.test(source.charAt(i)) || /\s/u.test(rendered.charAt(j))) {
      const a = i, b = j;
      while (i < source.length && /\s/u.test(source[i])) i++;
      while (j < rendered.length && /\s/u.test(rendered[j])) j++;
      for (let k = a; k < i; k++) offsets[k] = b + Math.floor((k - a) * (j - b) / (i - a));
    } else {
      if (source[i] !== rendered[j]) return null;
      offsets[i++] = j++;
    }
  }
  offsets[i] = j;
  return offsets;
}

function markLine(nodes: Text[], segments: InlineSegment[]) {
  const source = segments.map(s => s.text).join('');
  const rendered = nodes.map(node => node.data).join('');
  const offsets = source === rendered ? undefined : textOffsets(source, rendered);
  if (offsets === null) return;
  let index = 0;
  const edits = segments.flatMap(segment => {
    const start = index;
    index += segment.text.length;
    return segment.type === 'e' ? [] : [[offsets?.[start] ?? start, offsets?.[index] ?? index]];
  });
  let base = 0, edit = 0;
  for (const node of nodes) {
    const end = base + node.length;
    const fragment = node.ownerDocument.createDocumentFragment();
    let cursor = base;
    while (edit < edits.length && edits[edit][0] < end) {
      const [start, stop] = edits[edit];
      const from = Math.max(cursor, start), to = Math.min(stop, end);
      if (from < to) {
        fragment.append(node.data.slice(cursor - base, from - base));
        const mark = node.ownerDocument.createElement('mark');
        mark.dataset.pentimInline = '';
        mark.textContent = node.data.slice(from - base, to - base);
        fragment.append(mark);
        cursor = to;
      }
      if (stop > end) break;
      edit++;
    }
    if (fragment.childNodes.length) {
      fragment.append(node.data.slice(cursor - base));
      node.replaceWith(fragment);
    }
    base = end;
  }
}

export function markWordEdits(mapped: WordLines, edits: Map<number, InlineSegment[]>) {
  const sections = new Map<HTMLElement, Text[][]>();
  for (const [line, segments] of edits) {
    const item = mapped.get(line);
    if (!item) continue;
    let parts = sections.get(item.paragraph);
    if (!parts) {
      parts = textLines(item.paragraph);
      sections.set(item.paragraph, parts);
    }
    markLine(parts[item.part], segments);
  }
  return () => {
    for (const p of sections.keys()) {
      for (const mark of p.querySelectorAll('mark[data-pentim-inline]')) mark.replaceWith(...mark.childNodes);
      p.normalize();
    }
  };
}

// Measure in iframe coordinates. A manual break may separate different review items inside one paragraph.
export function wordChangeBoxes(mapped: WordLines, changed: Set<number>, width: number, height: number): LineBox[] {
  if (!width || !height) return [];
  const boxes: LineBox[] = [];
  const parts = new Map<HTMLElement, Text[][]>();
  for (const line of changed) {
    const item = mapped.get(line);
    if (!item) continue;
    const { paragraph, part } = item;
    const rect = paragraph.getBoundingClientRect();
    let bounds: DOMRect = rect;
    if (part || mapped.get(line + 1)?.paragraph === paragraph) {
      if (!parts.has(paragraph)) parts.set(paragraph, textLines(paragraph));
      const nodes = parts.get(paragraph)![part];
      if (nodes.length) {
        const range = paragraph.ownerDocument.createRange();
        range.setStartBefore(nodes[0]);
        range.setEndAfter(nodes[nodes.length - 1]);
        bounds = range.getBoundingClientRect();
      } else {
        const breaks = paragraph.querySelectorAll('br');
        const br = breaks[part] ?? breaks[part - 1];
        if (!br) continue;
        bounds = br.getBoundingClientRect();
      }
    }
    if (bounds.height > 0 && rect.width > 0) boxes.push({
      line, left: rect.left / width, right: rect.right / width, top: bounds.top / height, bottom: bounds.bottom / height,
    });
  }
  return boxes;
}

type Anchor = [HTMLElement, HTMLElement];
export function pairedWordParagraphs(diff: PairDiffResult | null, left: WordLines | null, right: WordLines | null) {
  const anchors: Anchor[] = [];
  if (left && right) for (const { leftIdx, rightIdx } of diff?.rows ?? []) {
    const a = leftIdx === null ? undefined : left.get(leftIdx)?.paragraph;
    const b = rightIdx === null ? undefined : right.get(rightIdx)?.paragraph;
    if (a && b && anchors.at(-1)?.[0] !== a && anchors.at(-1)?.[1] !== b) anchors.push([a, b]);
  }
  return anchors;
}

export function correspondingScroll(anchors: Anchor[], side: number, source: Element, peer: Element) {
  const frameOrigin = (box: Element) => box.scrollTop + box.querySelector('iframe')!.getBoundingClientRect().top - box.getBoundingClientRect().top;
  const y = source.scrollTop - frameOrigin(source);
  const top = (index: number, column: number) => anchors[index][column].getBoundingClientRect().top;
  let low = 0, high = anchors.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (top(mid, side) <= y) low = mid + 1;
    else high = mid;
  }
  const prev = Math.max(0, low - 1), other = 1 - side;
  let offset = y - top(prev, side);
  if (low > 0 && low < anchors.length) {
    const span = top(low, side) - top(prev, side);
    if (span > 0) offset *= (top(low, other) - top(prev, other)) / span;
  }
  return frameOrigin(peer) + top(prev, other) + offset;
}
