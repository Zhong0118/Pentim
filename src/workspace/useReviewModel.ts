import { useEffect, useState } from 'react';
import { cacheStorageKey, createAiCache, explanationKey, excerptKey, promptVersion } from '../lib/aiCache';
import { askModel } from '../lib/ai';
import { reviewInstruction } from '../lib/semantic';
import { summaryInstruction, summaryVersion } from '../lib/disagreement';
import { planBatch } from '../lib/batchReview';
import { selectedPreset, type Preferences } from '../lib/presets';
import { presetVault } from '../lib/presetVault';
import { requestKey } from '../lib/presetStorage';
import { lookupSampleAiNote } from '../lib/sampleData';
import type { DiffChange } from '../types/pentim';

export function useReviewModel(
  settings: Preferences,
  ready: boolean,
  leftId: string,
  rightId: string,
  showToast: (s: string) => void,
) {
  const [cache] = useState(() => {
    try {
      return createAiCache(localStorage);
    } catch {
      return createAiCache();
    }
  });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key !== null && e.key !== cacheStorageKey) return;
      try {
        // A missing snapshot and the first ordinary write share the initial generation.
        const previous = e.oldValue === null ? '' : JSON.parse(e.oldValue).generation;
        if (e.newValue !== null && typeof previous === 'string' && JSON.parse(e.newValue).generation === previous) return;
      } catch {
        /* Discard views of corrupted or stale cache metadata. */
      }
      setGeneration((n) => n + 1);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const preset = selectedPreset(settings);
  const scope = JSON.stringify([preset.id, preset.baseUrl.trim(), preset.auth]);
  const keyFor = (a: string, b: string, version = promptVersion) =>
    explanationKey(preset.provider, preset.model, version + scope, a, b);
  const aiScope = JSON.stringify([scope, preset.model, preset.provider, generation, ready]);
  async function request(prompt: string, instruction: string, signal?: AbortSignal) {
    if (!ready) throw new Error('请先完成本机模型配置迁移');
    signal?.throwIfAborted();
    const apiKey = await requestKey(localStorage, presetVault, preset);
    return askModel({ ...preset, apiKey }, prompt, false, instruction, signal);
  }
  async function explain(
    left: string,
    right: string,
    refresh = false,
    signal?: AbortSignal,
    allowSample = true,
  ) {
    const prompt = '原文：\n' + left + '\n修订：\n' + right;
    const sample =
      allowSample &&
      !preset.hasKey &&
      preset.provider === 'claude' &&
      preset.baseUrl === 'https://api.anthropic.com'
        ? lookupSampleAiNote(leftId, rightId, prompt)
        : null;
    const epoch = cache.generation(),
      key = await keyFor(left, right);
    if (sample && !cache.snapshot().entries.some(([k]) => k === key))
      return {
        note: JSON.stringify({ tag: sample.tag, impact: '内置示例 · ' + sample.reason, check: sample.check }),
        cached: false,
      };
    return cache.resolve(
      key,
      () => request(prompt, reviewInstruction, signal),
      refresh,
      epoch,
      await excerptKey(left, right),
    );
  }
  async function summarize(prompt: string, refresh = false) {
    const epoch = cache.generation(),
      key = await keyFor('', prompt, summaryVersion);
    return cache.resolve(key, () => request(prompt, summaryInstruction), refresh, epoch);
  }
  async function clearCache() {
    try {
      await cache.clear();
      showToast('已清空解读缓存');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setGeneration((n) => n + 1);
    }
  }
  return {
    aiScope,
    modelName: preset.name,
    explain,
    summarize,
    clearCache,
    notes: cache.snapshot,
    summaryKey: (prompt: string) => keyFor('', prompt, summaryVersion),
    prepareBatch: (changes: DiffChange[], signal: AbortSignal) =>
      planBatch(changes, keyFor, cache.snapshot().entries, signal),
  };
}
