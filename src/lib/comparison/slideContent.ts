import type { PageBody } from '../../types/pentim';

export function slideContent(pages: PageBody[]) {
  const lines = pages.map(p => p.lines.map(s => s.trim()).filter(Boolean));
  const frequency = new Map<string, number>();
  for (const page of lines) for (const line of new Set(page)) frequency.set(line, (frequency.get(line) ?? 0) + 1);
  return pages.map((page, i) => {
    const distinctive = lines[i].filter(line => frequency.get(line) === 1);
    return { title: page.bodyTitle ?? distinctive[0], lines: distinctive };
  });
}

type Rank = { index: number; best: number; next: number };

function rank(items: Map<number, Rank>, i: number, candidate: number, score: number) {
  const previous = items.get(i);
  if (!previous || score > previous.best) items.set(i, { index: candidate, best: score, next: previous?.best ?? 0 });
  else previous.next = Math.max(previous.next, score);
}

// Common template text carries no identity. Only accept a close match that is unambiguous in both decks.
export function matchRelatedSlides(left: PageBody[], right: PageBody[], a: Map<number, number>, b: Map<number, number>,
  words: Map<PageBody, string[]>) {
  function grams(page: PageBody) {
    const result = new Set<string>();
    for (const line of words.get(page) ?? []) {
      const chars = [...line.toLowerCase().replace(/[\s\p{P}]/gu, '')];
      for (let i = 1; i < chars.length; i++) result.add(chars[i - 1] + chars[i]);
    }
    return result;
  }
  const rightSizes = new Map<number, number>(), postings = new Map<string, number[]>();
  right.forEach((p, j) => {
    if (b.has(j)) return;
    const tokens = grams(p);
    rightSizes.set(j, tokens.size);
    for (const token of tokens) {
      const bucket = postings.get(token);
      if (bucket) bucket.push(j);
      else postings.set(token, [j]);
    }
  });
  const from = new Map<number, Rank>(), to = new Map<number, Rank>();
  left.forEach((p, i) => {
    if (a.has(i)) return;
    const tokens = grams(p), counts = new Map<number, number>();
    for (const token of tokens) for (const j of postings.get(token) ?? []) counts.set(j, (counts.get(j) ?? 0) + 1);
    for (const [j, shared] of counts) {
      if (shared < 2 || (p.creationId && right[j].creationId && p.creationId !== right[j].creationId)) continue;
      const score = 2 * shared / (tokens.size + rightSizes.get(j)!);
      rank(from, i, j, score);
      rank(to, j, i, score);
    }
  });
  for (const [i, x] of from) {
    const y = to.get(x.index)!;
    if (y.index === i && x.best >= 0.55 && x.best - x.next >= 0.1 && y.best - y.next >= 0.1) {
      a.set(i, x.index);
      b.set(x.index, i);
    }
  }
}
