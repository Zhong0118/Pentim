import type { AiProvider } from '../types/pentim';

export const promptVersion = 'review-3';
export const cacheStorageKey = 'pentim.ai.explanations.v1';
const limit = 200;
export interface Explanation {
  note: string;
  cached: boolean;
}
type Snapshot = { generation: string; entries: [string, string][]; excerpts?: Record<string,string> };
export async function explanationKey(
  provider: AiProvider,
  model: string,
  version: string,
  left: string,
  right: string,
) {
  return digest([provider,model.trim(),version,left,right]);
}
export const excerptKey = (left:string,right:string) => digest([left,right]);
async function digest(fields:string[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(fields));
  if (!globalThis.crypto?.subtle) throw new Error('请在桌面应用、localhost 或 HTTPS 页面中使用解读缓存');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createAiCache(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let disk: Snapshot = { generation: '', entries: [] };
  let diskRaw: string | null = null;
  let memory = disk;
  const pending = new Map<string, Promise<Explanation>>();

  function bounded(snapshot: Snapshot, entries: Snapshot['entries']): Snapshot {
    entries = entries.slice(-limit);
    const excerpts = Object.fromEntries(entries.flatMap(([key]) =>
      typeof snapshot.excerpts?.[key] === 'string' ? [[key, snapshot.excerpts[key]]] : []));
    return { generation: snapshot.generation, entries, excerpts };
  }
  function read(): Snapshot {
    if (!storage) return memory;
    try {
      const raw = storage.getItem(cacheStorageKey);
      if (raw === diskRaw) return memory;
      const data = raw === null ? { generation: '', entries: [] } : JSON.parse(raw);
      if (typeof data.generation !== 'string' || !Array.isArray(data.entries)) return memory;
      const incoming = bounded(data, data.entries.filter(
        (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'string'),
      ));
      if (raw === null || incoming.generation !== disk.generation || memory === disk) {
        memory = incoming;
      } else if (memory.generation === incoming.generation) {
        // Another window wrote in the same generation. Overlay only our unpersisted results.
        const previous = new Map(disk.entries);
        const entries = new Map(incoming.entries);
        const excerpts = { ...incoming.excerpts };
        for (const [key, note] of memory.entries) {
          if (note === previous.get(key) && memory.excerpts?.[key] === disk.excerpts?.[key]) continue;
          entries.delete(key);
          entries.set(key, note);
          if (memory.excerpts?.[key]) excerpts[key] = memory.excerpts[key];
        }
        memory = bounded({ ...incoming, excerpts }, [...entries]);
      }
      // A failed disk clear still invalidates the previous generation in this session.
      disk = incoming;
      diskRaw = raw;
    } catch { /* Keep the session copy if storage is unavailable or damaged. */ }
    return memory;
  }
  function save(snapshot: Snapshot, clearing = false) {
    memory = bounded(snapshot, snapshot.entries);
    if (!storage) return;
    let candidate = memory;
    for (;;) {
      try {
        const raw = JSON.stringify(candidate);
        storage.setItem(cacheStorageKey, raw);
        disk = candidate;
        diskRaw = raw;
        return;
      } catch (error) {
        if (clearing) throw new Error('已清空本次会话，磁盘缓存未能清空，请检查存储权限后重试');
        if (!(error instanceof DOMException && error.name === 'QuotaExceededError') || candidate.entries.length <= 1) return;
        candidate = bounded(candidate, candidate.entries.slice(Math.ceil(candidate.entries.length / 2)));
      }
    }
  }
  function locked<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
    return globalThis.navigator?.locks ? navigator.locks.request(name, async () => fn()) : Promise.resolve().then(fn);
  }
  function remember(snapshot: Snapshot, key: string, note: string, excerpt?: string) {
    const entries = new Map(snapshot.entries);
    entries.delete(key);
    entries.set(key, note);
    const excerpts = excerpt ? { ...snapshot.excerpts, [key]: excerpt } : snapshot.excerpts;
    save({ ...snapshot, entries: [...entries], excerpts });
  }
  const generation = () => read().generation;
  function resolve(
    key: string,
    request: () => Promise<string>,
    refresh = false,
    epoch = generation(),
    excerpt?:string,
  ): Promise<Explanation> {
    const slot = cacheStorageKey + ':' + epoch + ':' + key;
    const existing = pending.get(slot);
    if (existing) return existing;
    const task = locked(slot, async () => {
      const hit = await locked(cacheStorageKey, () => {
        const snapshot = read();
        if (snapshot.generation !== epoch) throw new Error('解读缓存已清空');
        const note = snapshot.entries.find(([id]) => id === key)?.[1];
        if (refresh || note === undefined) return;
        remember(snapshot, key, note, excerpt);
        return note;
      });
      if (hit !== undefined) return { note: hit, cached: true };
      const note = await request();
      await locked(cacheStorageKey, () => {
        const snapshot = read();
        if (snapshot.generation !== epoch) return;
        remember(snapshot, key, note, excerpt);
      });
      return { note, cached: false };
    });
    pending.set(slot, task);
    const release = () => {
      pending.delete(slot);
    };
    void task.then(release, release);
    return task;
  }
  return {
    snapshot: read,
    resolve,
    generation,
    clear() {
      return locked(cacheStorageKey, () => {
        read();
        save({ generation: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'), entries: [] }, true);
      });
    },
  };
}
