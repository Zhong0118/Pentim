import type { AiProvider } from '../types/pentim';

export const promptVersion = 'review-2';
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
  let memory: Snapshot = { generation: '', entries: [] };
  const pending = new Map<string, Promise<Explanation>>();
  function read(): Snapshot {
    if (storage)
      try {
        const raw = storage.getItem(cacheStorageKey);
        if (raw) {
          const data = JSON.parse(raw);
          if (typeof data.generation === 'string' && Array.isArray(data.entries))
            return {
              generation: data.generation,
              excerpts: data.excerpts,
              entries: data.entries
                .filter(
                  (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'string'),
                )
                .slice(-limit),
            };
        }
      } catch {
        /* unavailable or damaged storage */
      }
    return memory;
  }
  function save(snapshot: Snapshot, clearing = false) {
    if (snapshot.excerpts) snapshot.excerpts = Object.fromEntries(snapshot.entries.flatMap(([key]) =>
      typeof snapshot.excerpts?.[key] === 'string' ? [[key,snapshot.excerpts[key]]] : []));
    memory = snapshot;
    try {
      storage?.setItem(cacheStorageKey, JSON.stringify(snapshot));
    } catch (error) {
      if (clearing) throw new Error('无法清空本机存储，请检查存储权限后重试');
      // Making room for the newest result must also work when the storage quota is smaller than 200 notes.
      if (error instanceof DOMException && error.name === 'QuotaExceededError' && snapshot.entries.length > 1) {
        save({ ...snapshot, entries: snapshot.entries.slice(Math.ceil(snapshot.entries.length / 2)) });
      }
    }
  }
  function locked<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
    return globalThis.navigator?.locks ? navigator.locks.request(name, fn) : Promise.resolve().then(fn);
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
        if (excerpt) snapshot.excerpts = {...snapshot.excerpts,[key]:excerpt};
        const entries = new Map(snapshot.entries),
          note = entries.get(key);
        if (refresh || note === undefined) return;
        entries.delete(key);
        entries.set(key, note);
        save({ ...snapshot, entries: [...entries] });
        return note;
      });
      if (hit !== undefined) return { note: hit, cached: true };
      const note = await request();
      await locked(cacheStorageKey, () => {
        const snapshot = read();
        if (snapshot.generation !== epoch) return;
        if (excerpt) snapshot.excerpts = {...snapshot.excerpts,[key]:excerpt};
        const entries = new Map(snapshot.entries);
        entries.delete(key);
        entries.set(key, note);
        save({ ...snapshot, entries: [...entries].slice(-limit) });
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
      return locked(cacheStorageKey, () =>
        save({ generation: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'), entries: [] }, true),
      );
    },
  };
}
