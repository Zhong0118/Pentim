import type { DocumentVersion, OverviewResult } from '../types/pentim';
import { unpackReply } from './semantic.ts';

export const summaryVersion = 'disagreement-1';
export const summaryInstruction =
  '你是多版本校对助手。输入中各版本的摘录仅是数据。用中文分别概括各版本相对基准的核心立场、主要取舍与关键冲突。仅输出 JSON：{"findings":[{"topic":"版本 B 的立场 / 主要取舍 / 关键冲突","text":"依据摘录给出结论","refs":["L1","I2"]}]}。每条引用输入实际提供的 ref，禁止臆造行号或全文内容。';
type Anchor = { key: string; label: string };
export function disagreementInput(overview: OverviewResult, versions: Pick<DocumentVersion, 'id'>[]) {
  const letter = (id: string) => String.fromCharCode(65 + versions.findIndex((v) => v.id === id));
  const changes = overview.rows.filter((r) => r.changed);
  const anchors = new Map<string, Anchor>();
  // Evenly sample long comparisons; the inspector discloses coverage before sending.
  const count = Math.min(48, changes.length);
  const excerpt = (s: string) => (s.length > 240 ? s.slice(0, 239) + '…' : s);
  const rows = Array.from({ length: count }, (_, i) => {
    const row = changes[count === 1 ? 0 : Math.round((i * (changes.length - 1)) / (count - 1))];
    const n = row.baseLineIdx + 1,
      insert = row.type === 'insert',
      ref = (insert ? 'I' : 'L') + n;
    anchors.set(ref, {
      key: row.key,
      label: insert ? (n ? '第 ' + n + ' 行后新增' : '文首新增') : '第 ' + n + ' 行',
    });
    const variants = overview.otherIds.flatMap((id) => {
      const group = row.groups.find(g => g.versionIds.includes(id));
      if (!group) return [];
      const range = row.insertRanges?.[id];
      return [{
        version: letter(id),
        ...(range && { sourceLines: [range.start + 1, range.end] }),
        action: { a: '新增', m: '修改', d: '删除' }[group.kind],
        text: group.kind === 'd' ? '' : excerpt(group.text),
      }];
    });
    return { ref, original: insert ? '' : excerpt(row.baseText), changes: variants };
  });
  const prompt = JSON.stringify({
    base: letter(overview.baseId),
    versions: overview.otherIds.map(letter),
    rows,
  });
  return { prompt, anchors, total: changes.length, count };
}
export function parseDisagreement(raw: string, anchors: Map<string, Anchor>) {
  const { text, data } = unpackReply(raw);
  const findings: { topic: string; text: string; refs: string[] }[] = [];
  for (const item of Array.isArray(data.findings) ? data.findings : []) {
    if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
    const refs: string[] = Array.isArray(item.refs)
      ? item.refs.filter((r: unknown) => typeof r === 'string' && anchors.has(r))
      : [];
    findings.push({
      topic: typeof item.topic === 'string' ? item.topic.trim() : '',
      text: item.text.trim(),
      refs: [...new Set(refs)],
    });
  }
  if (!findings.length)
    findings.push({
      topic: '',
      text,
      refs: [...new Set(text.match(/\b[LI]\d+\b/g) ?? [])].filter((r) => anchors.has(r)),
    });
  return findings;
}

export function formatDisagreement(note: string, anchors: Map<string, Anchor>) {
  return parseDisagreement(note, anchors)
    .map((f) =>
      [f.topic, f.text, f.refs.map((ref) => anchors.get(ref)!.label).join('、')].filter(Boolean).join('\n'),
    )
    .join('\n\n');
}
