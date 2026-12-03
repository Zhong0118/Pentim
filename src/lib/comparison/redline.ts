import type { DocumentVersion, InlineSegment, PageBody, PairDiffResult } from '../../types/pentim';
import { computePairDiff } from './pairDiff.ts';
import { hasMissingPdfText } from './pages.ts';

type Body = Pick<DocumentVersion, 'lines' | 'headings' | 'paragraphs'> & Pick<PageBody, 'ocr'>;
interface RedlineBlock {
  level: number;
  segments: InlineSegment[];
  change: number | null;
  paragraph?: string;
}
interface RedlineSection {
  missing: boolean;
  blocks: RedlineBlock[];
  available: string[][];
}

export function compileRedline(
  key: string,
  before?: Body,
  after?: Body,
  diff?: PairDiffResult,
  paged = false,
): RedlineSection {
  const missing =
    paged &&
    (hasMissingPdfText(before && { ...before, lines: before.lines ?? [] }) ||
      hasMissingPdfText(after && { ...after, lines: after.lines ?? [] }));
  if (missing) return { missing: true, blocks: [], available: [before?.lines ?? [], after?.lines ?? []] };
  const pair =
    diff ?? computePairDiff({ id: key + '/A', lines: before?.lines }, { id: key + '/B', lines: after?.lines });
  const blocks = pair.rows.map((row) => {
    const i = row.leftIdx,
      j = row.rightIdx;
    const level = j !== null ? (after?.headings?.[j] ?? 0) : i !== null ? (before?.headings?.[i] ?? 0) : 0;
    const text = j !== null ? after?.lines?.[j] : i !== null ? before?.lines?.[i] : '';
    const segments: InlineSegment[] = row.mergedSegs ?? [
      { type: row.kind === 's' ? 'e' : row.kind === 'd' ? 'd' : 'a', text: text ?? '' },
    ];
    const side = j !== null ? after : before,
      index = j ?? i;
    const paragraph = index !== null ? side?.paragraphs?.[index] : undefined;
    return {
      level,
      segments,
      change: row.changeIdx,
      paragraph: paragraph === undefined ? undefined : (j !== null ? 'B' : 'A') + paragraph,
    };
  });
  return { missing: false, blocks, available: [] };
}

export function redlineParagraphs(blocks: ReturnType<typeof compileRedline>['blocks']) {
  const paragraphs: (typeof blocks)[] = [];
  for (const block of blocks) {
    const current = paragraphs.at(-1);
    if (
      current &&
      block.paragraph !== undefined &&
      current[0].paragraph === block.paragraph &&
      current[0].level === block.level
    )
      current.push(block);
    else paragraphs.push([block]);
  }
  return paragraphs;
}
