import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { ReviewMark } from '../types/pentim';

export interface Decision { mark?: ReviewMark; comment?: string }
export interface Journal { cursor?: string; sheet?: string; items: Record<string, Decision> }

export function fingerprint(parts: unknown) {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify(parts))));
}

const prefix = 'pentim.review.v1.';
export const journalKey = (id: string) => prefix + fingerprint(id);
export function readJournal(key: string): Journal {
  const raw = localStorage.getItem(key);
  if (!raw) return { items: {} };
  const data = JSON.parse(raw);
  if (!data?.items || typeof data.items !== 'object') throw new Error('无法读取审阅记录');
  const items: Journal['items'] = {};
  for (const [id, entry] of Object.entries(data.items) as [string, Decision][]) {
    if (!/^[a-f0-9]{64}$/.test(id) || !entry) continue;
    const mark = entry.mark === 'ok' || entry.mark === 'doubt' ? entry.mark : undefined;
    const comment = typeof entry.comment === 'string' ? entry.comment : undefined;
    if (mark || comment) items[id] = { mark, comment };
  }
  return { items, cursor: data.cursor, sheet: data.sheet };
}

export function forgetReviews(id?: string) {
  if (id) localStorage.removeItem(journalKey(id));
  else for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
}
