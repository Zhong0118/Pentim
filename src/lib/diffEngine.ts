import { diffArrays } from 'diff';
import type {
  DiffChange,
  DiffRow,
  DocumentVersion,
  InlineSegment,
  OverviewResult,
  OverviewRow,
  OverviewVariantGroup,
  PairDiffResult,
} from '../types/pentim';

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

function buildInlineDiff(aLine: string, bLine: string): {
  segsA: InlineSegment[];
  segsB: InlineSegment[];
  merged: InlineSegment[];
} {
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

const trimPunct = (s: string) => s.replace(/^[，。、；,.;\s]+|[，。、；,.;\s]+$/g, '');
const cleanPrefix = (s: string) => s.replace(/^(#{1,6}|-|\d+\.)\s*/, '').trim();
const truncate = (s: string, max: number) => {
  const trimmed = s.trim();
  const chars = [...trimmed];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : trimmed;
};

export function computePairDiff(left: DocumentVersion, right: DocumentVersion): PairDiffResult {
  const a = left.lines ?? [];
  const b = right.lines ?? [];
  const parts = diffArrays(a, b);

  // Convert jsdiff array chunks into indexed ops
  const ops: Array<{ op: 'e' | 'd' | 'a'; li: number | null; ri: number | null }> = [];
  let li = 0;
  let ri = 0;
  for (const part of parts) {
    if (part.removed) {
      for (let k = 0; k < part.value.length; k++) ops.push({ op: 'd', li: li++, ri: null });
    } else if (part.added) {
      for (let k = 0; k < part.value.length; k++) ops.push({ op: 'a', li: null, ri: ri++ });
    } else {
      for (let k = 0; k < part.value.length; k++) ops.push({ op: 'e', li: li++, ri: ri++ });
    }
  }

  const rows: DiffRow[] = [];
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
          if (b[adds[q]].trim() && similarity(a[di], b[adds[q]]) >= 0.35) {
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
        const inline = buildInlineDiff(a[di], b[adds[q]]);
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

  // Group contiguous non-empty change blocks; ignore trailing blank-only noise in labels
  const changes: DiffChange[] = [];
  let active: { kind: 'm' | 'a' | 'd'; rows: number[] } | null = null;

  rows.forEach((row, idx) => {
    if (row.kind === 's') {
      active = null;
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

    // Directional signature so swapping L <-> R never reuses opposite-direction marks/AI
    ch.sig = `${left.id}>${right.id}§${ch.kind}§${leftText}§${rightText}`;
    ch.leftText = leftText;
    ch.rightText = rightText;

    if (ch.kind === 'm' && first.segsA && first.segsB) {
      const delText = first.segsA
        .filter((s) => s.type === 'd')
        .map((s) => trimPunct(s.text))
        .filter(Boolean)
        .join('…');
      const addText = first.segsB
        .filter((s) => s.type === 'a')
        .map((s) => trimPunct(s.text))
        .filter(Boolean)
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
      ch.summary = `${ch.kind === 'a' ? '新增' : '删除'} ${lines.length} 行：“${truncate(cleanPrefix(lines[0] || '空行'), 18)}”`;
      const nums = usedRows.map((i) => (ch.kind === 'a' ? rows[i].rightIdx! : rows[i].leftIdx!) + 1);
      ch.lineLabel = `${ch.kind === 'd' ? '原第 ' : '第 '}${nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : nums[0]} 行`;
    }
  }

  return { rows, changes };
}

export function computeOverview(
  versions: DocumentVersion[],
  baseId: string,
): OverviewResult {
  const base = versions.find((v) => v.id === baseId) ?? versions[0];
  const others = versions.filter((v) => v.id !== base.id);
  const baseLines = base.lines ?? [];

  type PerLineEntry =
    | { kind: 's' }
    | { kind: 'd' }
    | { kind: 'm'; text: string; mergedSegs: InlineSegment[] };

  const perVersion: Record<
    string,
    { lineMap: Map<number, PerLineEntry>; inserts: Map<number, string[]> }
  > = {};
  const perVersionChangeCount: Record<string, number> = {};

  for (const other of others) {
    const diff = computePairDiff(base, other);
    perVersionChangeCount[other.id] = diff.changes.length;
    const lineMap = new Map<number, PerLineEntry>();
    const inserts = new Map<number, string[]>();
    let lastBaseIdx = -1;

    for (const r of diff.rows) {
      if (r.leftIdx != null) lastBaseIdx = r.leftIdx;
      if (r.kind === 's' && r.leftIdx != null) {
        lineMap.set(r.leftIdx, { kind: 's' });
      } else if (r.kind === 'm' && r.leftIdx != null && r.rightIdx != null) {
        lineMap.set(r.leftIdx, {
          kind: 'm',
          text: (other.lines ?? [])[r.rightIdx],
          mergedSegs: r.mergedSegs ?? [{ type: 'e', text: (other.lines ?? [])[r.rightIdx] }],
        });
      } else if (r.kind === 'd' && r.leftIdx != null) {
        lineMap.set(r.leftIdx, { kind: 'd' });
      } else if (r.kind === 'a' && r.rightIdx != null) {
        const txt = (other.lines ?? [])[r.rightIdx];
        if (txt.trim()) {
          const list = inserts.get(lastBaseIdx) ?? [];
          list.push(txt);
          inserts.set(lastBaseIdx, list);
        }
      }
    }
    perVersion[other.id] = { lineMap, inserts };
  }

  const rows: OverviewRow[] = [];
  let changedLineCount = 0;
  let insertBlockCount = 0;
  let allChangedCount = 0;

  const pushInsertsAfter = (afterBaseIdx: number) => {
    const grouped = new Map<string, string[]>();
    for (const other of others) {
      for (const text of perVersion[other.id].inserts.get(afterBaseIdx) ?? []) {
        const ids = grouped.get(text) ?? [];
        if (!ids.includes(other.id)) ids.push(other.id);
        grouped.set(text, ids);
      }
    }
    if (grouped.size === 0) return;

    insertBlockCount++;
    const statuses: Record<string, 's' | 'm' | 'd' | 'a'> = {};
    for (const other of others) {
      const hasAny = [...grouped.values()].some((ids) => ids.includes(other.id));
      statuses[other.id] = hasAny ? 'a' : 's';
    }
    const allChanged = others.length > 0 && others.every((o) => statuses[o.id] === 'a');
    if (allChanged) allChangedCount++;

    const groups: OverviewVariantGroup[] = [...grouped.entries()].map(([text, versionIds]) => ({
      key: `a|${text}`,
      kind: 'a',
      versionIds,
      text,
    }));

    rows.push({
      key: `ins:${afterBaseIdx}`,
      type: 'insert',
      baseLineIdx: afterBaseIdx,
      baseText:
        afterBaseIdx < 0
          ? '文首之前，其他版本在此新增'
          : `基准第 ${afterBaseIdx + 1} 行之后，其他版本在此新增`,
      isHeading: false,
      changed: true,
      allChanged,
      statuses,
      groups,
    });
  };

  pushInsertsAfter(-1);

  baseLines.forEach((line, idx) => {
    const statuses: Record<string, 's' | 'm' | 'd' | 'a'> = {};
    const groups: OverviewVariantGroup[] = [];

    for (const other of others) {
      const entry = perVersion[other.id].lineMap.get(idx) ?? { kind: 's' as const };
      statuses[other.id] = entry.kind;
      if (entry.kind !== 's') {
        const key = entry.kind === 'd' ? 'd|' : `m|${entry.text}`;
        let group = groups.find((g) => g.key === key);
        if (!group) {
          group = {
            key,
            kind: entry.kind,
            versionIds: [],
            text: entry.kind === 'm' ? entry.text : '删除了这一行',
            mergedSegs: entry.kind === 'm' ? entry.mergedSegs : undefined,
          };
          groups.push(group);
        }
        group.versionIds.push(other.id);
      }
    }

    const changed = groups.length > 0;
    const isBlank = line.trim().length === 0;
    if (!isBlank) {
      const allChanged = others.length > 0 && others.every((o) => statuses[o.id] !== 's');
      if (changed) {
        changedLineCount++;
        if (allChanged) allChangedCount++;
      }
      rows.push({
        key: `line:${idx}`,
        type: 'line',
        baseLineIdx: idx,
        baseText: line,
        isHeading: /^#{1,6}\s/.test(line),
        changed,
        allChanged,
        statuses,
        groups,
      });
    }

    pushInsertsAfter(idx);
  });

  return {
    baseId: base.id,
    otherIds: others.map((o) => o.id),
    rows,
    changedLineCount,
    insertBlockCount,
    allChangedCount,
    perVersionChangeCount,
  };
}
