import type {
  DocumentVersion, InlineSegment, OverviewResult, OverviewRow, OverviewVariantGroup, PairDiffResult, SourceLineRange,
} from '../../types/pentim';
import { computePairDiff } from './pairDiff.ts';

export function computeOverview(
  versions: DocumentVersion[],
  baseId: string,
): OverviewResult {
  const base = versions.find((v) => v.id === baseId) ?? versions[0];
  const others = versions.filter((v) => v.id !== base.id);
  const reviewScope = JSON.stringify([base.id, ...others.map(v => v.id)]);
  const followsDisk = versions.some(v => v.revision);
  const baseLines = base.lines ?? [];
  function rowKeys(location: string, text: string, groups: OverviewVariantGroup[]) {
    const key = reviewScope + ':' + location;
    const reviewKey = followsDisk && groups.length ? JSON.stringify([key, text, groups.map(g => [g.key, g.versionIds])]) : key;
    return { key, reviewKey };
  }

  type PerLineEntry =
    | { kind: 's' }
    | { kind: 'd' }
    | { kind: 'm'; text: string; mergedSegs: InlineSegment[] };

  const perVersion: Record<
    string,
    { lineMap: Map<number, PerLineEntry>; inserts: Map<number, SourceLineRange> }
  > = {};
  const perVersionChangeCount: Record<string, number> = {};

  for (const other of others) {
    const diff = computePairDiff(base, other);
    perVersionChangeCount[other.id] = diff.changes.length;
    const lineMap = new Map<number, PerLineEntry>();
    const inserts = new Map<number, SourceLineRange>();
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
        const range = inserts.get(lastBaseIdx);
        if (range) range.end = r.rightIdx + 1;
        else inserts.set(lastBaseIdx, { start: r.rightIdx, end: r.rightIdx + 1 });
      }
    }
    perVersion[other.id] = { lineMap, inserts };
  }

  const rows: OverviewRow[] = [];
  let changedLineCount = 0;
  let insertBlockCount = 0;
  let allChangedCount = 0;

  const pushInsertsAfter = (afterBaseIdx: number) => {
    const grouped = new Map<string, OverviewVariantGroup>();
    const insertRanges: Record<string, SourceLineRange> = {};
    const statuses: OverviewRow['statuses'] = {};
    for (const other of others) {
      const range = perVersion[other.id].inserts.get(afterBaseIdx);
      statuses[other.id] = range ? 'a' : 's';
      if (!range) continue;
      insertRanges[other.id] = range;
      const lines = (other.lines ?? []).slice(range.start, range.end);
      const key = JSON.stringify(lines);
      const group = grouped.get(key);
      if (group) group.versionIds.push(other.id);
      else grouped.set(key, { key, kind: 'a', versionIds: [other.id], text: lines.join('\n') });
    }
    if (!grouped.size) return;
    insertBlockCount++;
    const allChanged = others.every(other => statuses[other.id] === 'a');
    if (allChanged) allChangedCount++;

    const groups = [...grouped.values()];
    rows.push({
      ...rowKeys('ins:' + afterBaseIdx, '', groups),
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
      insertRanges,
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
    if (changed || !isBlank) {
      const allChanged = others.length > 0 && others.every((o) => statuses[o.id] !== 's');
      if (changed) {
        changedLineCount++;
        if (allChanged) allChangedCount++;
      }
      rows.push({
        ...rowKeys('line:' + idx, line, groups),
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

/** Resolve against the displayed pair, whose filters can change the change indices. */
export function overviewChangeIndex(row: OverviewRow, targetId: string, pair: PairDiffResult) {
  if (row.type === 'line') {
    return pair.rows.find(r => r.leftIdx === row.baseLineIdx && r.changeIdx !== null)?.changeIdx;
  }
  const range = row.insertRanges?.[targetId];
  if (!range) return;
  return pair.rows.find(r => r.kind === 'a' && r.rightIdx !== null &&
    r.rightIdx >= range.start && r.rightIdx < range.end)?.changeIdx;
}
