import { lineOperations, restoreBlankLines } from './lineAlignment.ts';
import { comparable, type DiffOptions } from './options.ts';
import { diffArrays } from 'diff';
import type {
  DiffChange,
  DiffRow,
  DocumentVersion,
  InlineSegment,
  PairDiffResult,
} from '../../types/pentim';

function tokenize(line: string): string[] {
  return line.match(/[A-Za-z0-9_.]+|\s+|[^]/gu) || [];
}

function similarity(aLine: string, bLine: string): number {
  const a = tokenize(aLine);
  const b = tokenize(bLine);
  const total = a.length + b.length;
  if (!total) return 1;
  const parts = diffArrays(a, b);
  let equal = 0;
  for (const part of parts) {
    if (!part.added && !part.removed) equal += part.value.length;
  }
  return (2 * equal) / total;
}

export function buildInlineDiff(aLine: string, bLine: string, options: DiffOptions = {}): {
  segsA: InlineSegment[];
  segsB: InlineSegment[];
  merged: InlineSegment[];
} {
  if (options.ignoreSpace || options.ignoreCase) {
    // Compare normalized units but take the rendered characters from each original.
    const units = (line: string) => options.ignoreSpace ? line.match(/\s*\S|\s+$/gu) ?? [] : tokenize(line);
    const a = units(aLine), b = units(bLine);
    const segsA: InlineSegment[] = [], segsB: InlineSegment[] = [], merged: InlineSegment[] = [];
    let i = 0, j = 0;
    for (const part of diffArrays(a.map(t => comparable(t,options)), b.map(t => comparable(t,options)))) {
      const n = part.count;
      const old = part.added ? '' : a.slice(i,i+n).join('');
      const next = part.removed ? '' : b.slice(j,j+n).join('');
      if (!part.added) i += n;
      if (!part.removed) j += n;
      const type = part.added ? 'a' : part.removed ? 'd' : 'e';
      if (old) segsA.push({type: comparable(old,options) ? type : 'e', text:old});
      if (next) segsB.push({type: comparable(next,options) ? type : 'e', text:next});
      if (next || (part.removed && comparable(old,options))) merged.push({type: comparable(next || old,options) ? type : 'e', text:next || old});
    }
    return {segsA,segsB,merged};
  }
  const a = tokenize(aLine);
  const b = tokenize(bLine);
  const raw = diffArrays(a, b);

  const runs: InlineSegment[] = [];
  for (const part of raw) {
    const type: InlineSegment['type'] = part.added ? 'a' : part.removed ? 'd' : 'e';
    const text = part.value.join('');
    const last = runs[runs.length - 1];
    if (last && last.type === type) last.text += text;
    else runs.push({ type, text });
  }

  // Merge single-character noise islands between adjacent changes
  const smoothed: InlineSegment[] = [];
  runs.forEach((run, idx) => {
    if (
      run.type === 'e' &&
      idx > 0 &&
      idx < runs.length - 1 &&
      [...run.text.trim()].length <= 1 &&
      runs[idx - 1].type !== 'e' &&
      runs[idx + 1].type !== 'e'
    ) {
      smoothed.push({ type: 'd', text: run.text }, { type: 'a', text: run.text });
    } else {
      smoothed.push(run);
    }
  });

  const pushSeg = (arr: InlineSegment[], type: InlineSegment['type'], text: string) => {
    if (!text) return;
    const last = arr[arr.length - 1];
    if (last && last.type === type) last.text += text;
    else arr.push({ type, text });
  };

  const segsA: InlineSegment[] = [];
  const segsB: InlineSegment[] = [];
  const merged: InlineSegment[] = [];

  for (const seg of smoothed) {
    pushSeg(merged, seg.type, seg.text);
    if (seg.type !== 'a') pushSeg(segsA, seg.type, seg.text);
    if (seg.type !== 'd') pushSeg(segsB, seg.type, seg.text);
  }

  return { segsA, segsB, merged };
}

function describeFragment(text: string): string {
  if (!text) return '空行';
  if (text.trim()) return text;
  if (/^ +$/.test(text)) return `${text.length} 个空格`;
  if (/^\t+$/.test(text)) return `${text.length} 个制表符`;
  return Array.from(text, ch => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
}

function changedSnippet(segments: InlineSegment[], type: 'a' | 'd'): string {
  const start = segments.findIndex(segment => segment.type === type);
  if (start === -1) return '';
  const end = segments.map(segment => segment.type).lastIndexOf(type);
  return describeFragment(segments.slice(start, end + 1).map(segment => segment.text).join(''));
}

const cleanPrefix = (s: string) => s.replace(/^(#{1,6}|-|\d+\.)\s*/, '').trim();
const truncate = (s: string, max: number) => {
  const chars = [...s];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : s;
};

export function computePairDiff(
  left: Pick<DocumentVersion, 'id' | 'lines'>,
  right: Pick<DocumentVersion, 'id' | 'lines'>,
  options: DiffOptions = {},
): PairDiffResult {
  const a = left.lines ?? [];
  const b = right.lines ?? [];
  const ops = lineOperations(a,b,options);
  let rows: DiffRow[] = [];
  let cursor = 0;
  while (cursor < ops.length) {
    if (ops[cursor].op === 'e') {
      rows.push({
        kind: 's',
        leftIdx: ops[cursor].li,
        rightIdx: ops[cursor].ri,
        changeIdx: null,
      });
      cursor++;
      continue;
    }

    const dels: number[] = [];
    const adds: number[] = [];
    while (cursor < ops.length && ops[cursor].op !== 'e') {
      const item = ops[cursor];
      if (item.op === 'd' && item.li != null) dels.push(item.li);
      else if (item.op === 'a' && item.ri != null) adds.push(item.ri);
      cursor++;
    }

    const pairs = new Map<number, number>();
    const nonBlankDels = dels.filter((idx) => a[idx].trim().length > 0);
    const nonBlankAdds = adds.filter((idx) => b[idx].trim().length > 0);

    if (nonBlankDels.length === 1 && nonBlankAdds.length === 1) {
      pairs.set(nonBlankDels[0], adds.indexOf(nonBlankAdds[0]));
    } else {
      let from = 0;
      for (const di of dels) {
        if (!a[di].trim()) continue;
        for (let q = from; q < adds.length; q++) {
          if (b[adds[q]].trim() && similarity(comparable(a[di], options), comparable(b[adds[q]], options)) >= 0.35) {
            pairs.set(di, q);
            from = q + 1;
            break;
          }
        }
      }
    }

    let j = 0;
    for (const di of dels) {
      if (pairs.has(di)) {
        const q = pairs.get(di)!;
        while (j < q) {
          rows.push({ kind: 'a', leftIdx: null, rightIdx: adds[j], changeIdx: null });
          j++;
        }
        const inline = buildInlineDiff(a[di], b[adds[q]], options);
        rows.push({
          kind: 'm',
          leftIdx: di,
          rightIdx: adds[q],
          segsA: inline.segsA,
          segsB: inline.segsB,
          mergedSegs: inline.merged,
          changeIdx: null,
        });
        j = q + 1;
      } else {
        rows.push({ kind: 'd', leftIdx: di, rightIdx: null, changeIdx: null });
      }
    }
    while (j < adds.length) {
      rows.push({ kind: 'a', leftIdx: null, rightIdx: adds[j], changeIdx: null });
      j++;
    }
  }

  if (options.ignoreSpace) rows = restoreBlankLines(rows,a.length,b.length);

  // Group contiguous non-empty change blocks; ignore trailing blank-only noise in labels
  const changes: DiffChange[] = [];
  let active: { kind: 'm' | 'a' | 'd'; rows: number[] } | null = null;

  rows.forEach((row, idx) => {
    if (row.kind === 's') {
      if (!options.ignoreSpace || (row.leftIdx !== null && a[row.leftIdx].trim())) active = null;
      return;
    }
    if (row.kind === 'm' || !active || active.kind !== row.kind) {
      active = { kind: row.kind, rows: [] };
      changes.push({
        index: changes.length,
        kind: row.kind,
        sig: '',
        rows: active.rows,
        summary: '',
        lineLabel: '',
        leftText: '',
        rightText: '',
      });
    }
    active.rows.push(idx);
    row.changeIdx = changes.length - 1;
    if (row.kind === 'm') active = null;
  });

  for (const ch of changes) {
    const first = rows[ch.rows[0]];
    const leftText = ch.rows
      .map((i) => (rows[i].leftIdx != null ? a[rows[i].leftIdx!] : ''))
      .join('\n');
    const rightText = ch.rows
      .map((i) => (rows[i].rightIdx != null ? b[rows[i].rightIdx!] : ''))
      .join('\n');

    ch.leftText = leftText;
    ch.rightText = rightText;
    ch.sig = JSON.stringify([left.id, right.id, ch.kind, first.leftIdx, first.rightIdx, leftText, rightText]);
    ch.lineCount = ch.rows.length;
    if (ch.kind === 'm') {
      const sameWithout = (pattern: RegExp) => leftText.replace(pattern, '') === rightText.replace(pattern, '');
      ch.changeTag = sameWithout(/\s/gu) ? 'whitespace' : sameWithout(/\p{P}/gu) ? 'punct'
        : first.segsA?.some(s => s.type === 'e') ? 'edit' : 'rewrite';
      ch.removedSnippet = changedSnippet(first.segsA ?? [], 'd');
      ch.addedSnippet = changedSnippet(first.segsB ?? [], 'a');
    } else {
      const block = ch.kind === 'a' ? rightText : leftText;
      const content = block.trim();
      ch.changeTag = !content ? 'whitespace' : /^\p{P}+$/u.test(content) ? 'punct' : 'edit';
      const lines = block.split('\n');
      if (content) {
        while (!lines[lines.length - 1].trim()) lines.pop();
      }
      const snippet = lines.slice(0, 2).map(describeFragment).join('\n');
      if (ch.kind === 'a') ch.addedSnippet = snippet;
      else ch.removedSnippet = snippet;
    }

    if (ch.kind === 'm' && first.segsA && first.segsB) {
      const delText = first.segsA
        .filter((s) => s.type === 'd')
        .map((s) => describeFragment(s.text))
        .join('…');
      const addText = first.segsB
        .filter((s) => s.type === 'a')
        .map((s) => describeFragment(s.text))
        .join('…');
      ch.summary =
        delText && addText
          ? `“${truncate(delText, 14)}”改为“${truncate(addText, 14)}”`
          : addText
            ? `补充“${truncate(addText, 24)}”`
            : `删去“${truncate(delText, 24)}”`;
      ch.lineLabel = `第 ${(first.rightIdx ?? 0) + 1} 行`;
    } else {
      const meaningfulRows = ch.rows.filter((i) => {
        const text = ch.kind === 'a' ? b[rows[i].rightIdx!] : a[rows[i].leftIdx!];
        return text.trim().length > 0;
      });
      const usedRows = meaningfulRows.length > 0 ? meaningfulRows : ch.rows;
      const lines = usedRows.map((i) => (ch.kind === 'a' ? b[rows[i].rightIdx!] : a[rows[i].leftIdx!]));
      const snippet = cleanPrefix(lines[0]) || describeFragment(lines[0]);
      ch.summary = `${ch.kind === 'a' ? '新增' : '删除'} ${lines.length} 行：“${truncate(snippet, 18)}”`;
      const nums = usedRows.map((i) => (ch.kind === 'a' ? rows[i].rightIdx! : rows[i].leftIdx!) + 1);
      ch.lineLabel = `${ch.kind === 'd' ? '原第 ' : '第 '}${nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : nums[0]} 行`;
    }
  }

  return { rows, changes };
}
