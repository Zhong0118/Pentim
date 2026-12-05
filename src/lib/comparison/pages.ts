import { diffArrays } from 'diff';
import { slideContent, matchRelatedPages } from './slideContent.ts';
import { matchPdfPageGaps } from './pdfPageGaps.ts';
import type { PageBody } from '../../types/pentim';

export interface PagePair {
  left: number | null;
  right: number | null;
  kind: 'same' | 'modified' | 'added' | 'removed' | 'unreadable';
  moved: boolean;
}

export function hasMissingPdfText(page?: PageBody) {
  return page?.lines.length === 0 || page?.ocr === 'empty' || page?.ocr === 'failed';
}

export function comparePages(
  left: PageBody[], right: PageBody[], family: 'presentation' | 'pdf' = 'presentation',
): PagePair[] {
  const leftToRight = new Map<number, number>();
  const rightToLeft = new Map<number, number>();

  // Each pass consumes only unmatched slides. Repeated text is paired in reading order.
  function matchBy(key: (slide: PageBody) => string | undefined, uniqueOnly = true, respectIdentity = false) {
    function buckets(slides: PageBody[], matched: Map<number, number>) {
      const groups = new Map<string, number[]>();
      slides.forEach((slide, index) => {
        if (matched.has(index)) return;
        const value = key(slide);
        if (!value) return;
        const group = groups.get(value);
        if (group) group.push(index);
        else groups.set(value, [index]);
      });
      return groups;
    }
    const available = buckets(right, rightToLeft);
    for (const [value, from] of buckets(left, leftToRight)) {
      const to = available.get(value);
      if (!to || (uniqueOnly && (from.length !== 1 || to.length !== 1))) continue;
      for (let n = 0; n < Math.min(from.length, to.length); n++) {
        const a = left[from[n]].creationId, b = right[to[n]].creationId;
        if (respectIdentity && a && b && a !== b) continue;
        leftToRight.set(from[n], to[n]);
        rightToLeft.set(to[n], from[n]);
      }
    }
  }

  if (family === 'presentation') {
    matchBy(s => s.creationId);
    matchBy(s => JSON.stringify([s.id, s.lines, s.imageKey]));
  }
  matchBy(s => family === 'pdf' && !s.lines.length ? undefined : JSON.stringify([s.lines, s.imageKey]), false);
  // Re-exporting a deck can renumber its slides. Prefer surviving text over numeric IDs.
  matchBy(s => {
    const text = s.lines.join('').replace(/[\s\p{P}]/gu, '');
    return text ? JSON.stringify([text, s.imageKey]) : undefined;
  });
  const titles = new Map<PageBody, string | undefined>(), words = new Map<PageBody, string[]>();
  for (const deck of [left, right]) slideContent(deck).forEach((features, i) => {
    const page = deck[i];
    if (family === 'pdf') {
      // Repeated lines were removed across the whole document. A printed folio
      // distinguishes physical positions, but cannot identify a moved chapter.
      const footer = page.lines.at(-1)?.trim();
      const lines = features.lines.filter(line => line !== footer || !/^(?:(?:第\s*)?\d+\s*页?|page\s+\d+)$/iu.test(line));
      titles.set(page, page.bodyTitle && lines.includes(page.bodyTitle) ? page.bodyTitle : lines[0]);
      words.set(page, lines);
    } else {
      titles.set(page, features.title);
      words.set(page, features.lines);
    }
  });
  matchBy(s => titles.get(s), true, true);
  matchRelatedPages(left, right, leftToRight, rightToLeft, words);
  if (family === 'pdf') matchPdfPageGaps(left, right, leftToRight, rightToLeft);

  const originalOrder = [...leftToRight.keys()].sort((a, b) => a - b);
  const revisedOrder = right.flatMap((_, index) => {
    const original = rightToLeft.get(index);
    return original === undefined ? [] : [original];
  });
  const moved = new Set(diffArrays(originalOrder, revisedOrder)
    .filter(chunk => chunk.added).flatMap(chunk => chunk.value));

  // Place each removed page before its next surviving neighbour, or at the end.
  const removals = new Map<number, PagePair[]>();
  let next = right.length;
  for (let i = left.length - 1; i >= 0; i--) {
    const target = leftToRight.get(i);
    if (target !== undefined) next = target;
    else {
      const row: PagePair = { left: i, right: null, kind: 'removed', moved: false };
      const group = removals.get(next);
      if (group) group.push(row);
      else removals.set(next, [row]);
    }
  }

  const result: PagePair[] = [];
  right.forEach((slide, index) => {
    result.push(...(removals.get(index) ?? []).reverse());
    const from = rightToLeft.get(index);
    if (from === undefined) {
      result.push({ left: null, right: index, kind: 'added', moved: false });
    } else {
      const original = left[from].lines;
      const same = left[from].imageKey === slide.imageKey && original.length === slide.lines.length && original.every((s, i) => s === slide.lines[i]);
      const unreadable = family === 'pdf' && (hasMissingPdfText(left[from]) || hasMissingPdfText(slide));
      const kind = unreadable ? 'unreadable' : same ? 'same' : 'modified';
      result.push({ left: from, right: index, kind, moved: moved.has(from) });
    }
  });
  return result.concat((removals.get(right.length) ?? []).reverse());
}
