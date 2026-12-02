import type { DocumentVersion, InlineSegment, OverviewResult, OverviewRow, OverviewVariantGroup } from '../../types/pentim';
import { computePairDiff } from './pairDiff.ts';

export function computeOverview(
  versions: DocumentVersion[],
  baseId: string,
): OverviewResult {
  const base = versions.find((v) => v.id === baseId) ?? versions[0];
  const others = versions.filter((v) => v.id !== base.id);
  const reviewScope = JSON.stringify([base.id, ...others.map(v => v.id)]);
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
      key: `${reviewScope}:ins:${afterBaseIdx}`,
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
        key: `${reviewScope}:line:${idx}`,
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
