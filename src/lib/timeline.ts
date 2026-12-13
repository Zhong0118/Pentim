import { fileName } from './platform.ts';
import { createStore, get, promisifyRequest } from 'idb-keyval';
import type { DocumentVersion } from '../types/pentim';
import { readBrowserFile } from './fileIO.ts';

export interface Snapshot {
  id: string;
  path: string;
  time: number;
  size: number;
  digest: string;
}
const store = createStore('pentim-timeline', 'versions');
const maxBytes = 256 * 1024 * 1024;
export const snapshotTime = (time: number) => new Date(time).toLocaleString('zh-CN', { hour12: false });
export async function snapshots() {
  return (await get<Snapshot[]>('index', store)) ?? [];
}

// The index and bytes must commit together, even with multiple comparison windows.
function write(update: (all: Snapshot[], db: IDBObjectStore) => Snapshot[]) {
  return store('readwrite', db => new Promise<void>((resolve, reject) => {
    void promisifyRequest(db.transaction).then(() => resolve(), reject);
    const query = db.get('index');
    query.onsuccess = () => {
      try {
        const all: Snapshot[] = query.result ?? [];
        const next = update(all, db);
        const keep = new Set(next.map(s => s.id));
        for (const entry of all) if (!keep.has(entry.id)) db.delete(entry.id);
        db.put(next, 'index');
      } catch (error) {
        reject(error);
        db.transaction.abort();
      }
    };
  }));
}

export function removeSnapshots(ids: string[]) {
  const remove = new Set(ids);
  return write(all => all.filter(s => !remove.has(s.id)));
}

export async function capture(version: DocumentVersion, anchor?: string) {
  const { path, file } = version;
  if (!path || !file) throw new Error('只支持跟踪本地文件');
  const full = '快照空间上限为 256 MB，请先在版本时间线删除旧快照';
  if (file.size > maxBytes) throw new Error(full);
  const bytes = await file.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  let id = crypto.randomUUID() as string;
  await write((all, db) => {
    const same = all.filter(s => s.path === path);
    if (anchor && !same.some(s => s.id === anchor)) throw new Error('跟踪起点已删除，已停止保存快照');
    if (same[0]?.digest === digest) { id = same[0].id; return all; }
    const oldest = same.length >= 20 ? same.reverse().find(s => s.id !== anchor) : undefined;
    const next = [{ id, path, time: Date.now(), size: file.size, digest }, ...all.filter(s => s !== oldest)];
    if (next.reduce((n, s) => n + s.size, 0) > maxBytes) throw new Error(full);
    db.put(bytes, id);
    return next;
  });
  return id;
}

export async function readSnapshot(id: string, path?: string): Promise<DocumentVersion> {
  const item = (await snapshots()).find(s => s.id === id);
  const data = item && await get<ArrayBuffer>(id, store);
  if (!item || !data || (path && item.path !== path)) throw new Error('快照已删除，请重新选择跟踪文件或其他快照');
  const name = fileName(item.path);
  const version = await readBrowserFile(new File([data], name));
  return { ...version, snapshot: id, path, displayPath: item.path, source: snapshotTime(item.time) };
}
