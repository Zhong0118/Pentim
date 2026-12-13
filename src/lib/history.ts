import type { FormatFamily } from '../types/pentim';

export type HistorySource = { name: string; path?: string; snapshot?: string; family: FormatFamily | 'folder' };
export interface HistorySelection {
  left: number;
  right: number;
  base: number;
}
export interface HistoryEntry {
  selection?: HistorySelection;
  id: string;
  title: string;
  versions: HistorySource[];
  view: string;
  opened: number;
}
export const historyKey = 'pentim.recent.v1';

export function recentEntry(
  sources: HistorySource[],
  view: string,
  opened = Date.now(),
  selection?: HistorySelection,
): HistoryEntry {
  const versions = sources.map(({ name, path, family, snapshot }) => ({ name, path, family, ...(snapshot && { snapshot }) }));
  const id = JSON.stringify(versions.map((v) => JSON.stringify([v.family, v.path || v.snapshot || v.name])).sort());
  const valid =
    selection &&
    [selection.left, selection.right, selection.base].every(
      (i) => Number.isInteger(i) && i >= 0 && i < versions.length,
    ) &&
    selection.left !== selection.right;
  return {
    ...(valid && { selection }),
    id,
    title: versions.map((v) => v.name).join(' ⇄ '),
    versions,
    view,
    opened,
  };
}

export function loadRecent(raw: string | null): HistoryEntry[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    const entries = new Map<string, HistoryEntry>();
    for (const item of data) {
      if (
        !item ||
        typeof item.view !== 'string' ||
        !Number.isFinite(item.opened) ||
        !Array.isArray(item.versions) ||
        item.versions.length < 2 ||
        item.versions.length > 5 ||
        !item.versions.every(
          (v: HistorySource) =>
            v &&
            typeof v.name === 'string' &&
            ['folder', 'text', 'word', 'presentation', 'pdf', 'image', 'table'].includes(v.family) &&
            (v.snapshot === undefined || (typeof v.snapshot === 'string' && /^[a-f0-9-]{36}$/.test(v.snapshot))) &&
            (v.path === undefined || typeof v.path === 'string'),
        )
      )
        continue;
      const entry = recentEntry(item.versions, item.view, item.opened, item.selection);
      if ((entries.get(entry.id)?.opened ?? -Infinity) < entry.opened) entries.set(entry.id, entry);
    }
    return [...entries.values()].sort((a, b) => b.opened - a.opened).slice(0, 20);
  } catch {
    return [];
  }
}

export function remember(entries: HistoryEntry[], entry: HistoryEntry) {
  return [entry, ...entries.filter((e) => e.id !== entry.id)].sort((a, b) => b.opened - a.opened).slice(0, 20);
}

export async function reopenRecent<T extends { kind: 'file' | 'folder' }>(
  entry: HistoryEntry,
  desktop: boolean,
  read: (paths: string[]) => Promise<T[]>,
) {
  if (!desktop) throw new Error('浏览器无法重新读取原磁盘路径，请重新选择原文件或文件夹');
  if (entry.versions.some((v) => !v.path)) throw new Error('这组比较包含未保存磁盘路径的版本，请重新选择');
  try {
    const items = await read(entry.versions.map((v) => v.path!));
    if (
      items.length !== entry.versions.length ||
      items.some((v, i) => (v.kind === 'folder') !== (entry.versions[i].family === 'folder'))
    )
      throw new Error('原路径的项目类型已改变');
    return items;
  } catch (error) {
    throw new Error(
      '无法重开最近比较，请检查原文件或文件夹是否已移动、删除或不可读取。' +
        (error instanceof Error ? error.message : String(error)),
    );
  }
}

export function relativeTime(timestamp: number, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60000));
  return minutes < 1
    ? '刚刚'
    : minutes < 60
      ? minutes + ' 分钟前'
      : minutes < 1440
        ? Math.floor(minutes / 60) + ' 小时前'
        : Math.floor(minutes / 1440) + ' 天前';
}
