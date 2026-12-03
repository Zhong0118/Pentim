import { formatSemantic } from './semantic.ts';
import type { AppSettings } from '../types/pentim';
import { excerptKey, explanationKey, promptVersion, type createAiCache } from './aiCache.ts';
import type { ReportItem } from './report';

export async function addCachedNotes(
  items: ReportItem[],
  snapshot: ReturnType<ReturnType<typeof createAiCache>['snapshot']>,
  providers: AppSettings['providers'] | { provider: AppSettings['provider']; model: string }[],
) {
  const known = new Map<string, string[]>();
  const legacy = new Map<string, string>();
  for (const [key, note] of snapshot.entries) {
    const excerpt = snapshot.excerpts?.[key];
    if (excerpt) known.set(excerpt, [...(known.get(excerpt) ?? []), note]);
    else legacy.set(key, note);
  }
  if (!known.size && !legacy.size) return;
  const models = Array.isArray(providers)
    ? providers
    : Object.entries(providers).map(([provider, c]) => ({
        provider: provider as AppSettings['provider'],
        model: c.model,
      }));
  for (const item of items) {
    if (item.structural) continue;
    const notes = new Set(known.size ? known.get(await excerptKey(item.before, item.after)) : []);
    // Older cache entries only contain the provider/model-specific digest.
    if (legacy.size)
      for (const { provider, model } of models) {
        for (const version of [promptVersion, 'review-2']) {
          const note = legacy.get(await explanationKey(provider, model, version, item.before, item.after));
          if (note) notes.add(note);
        }
      }
    if (notes.size) item.note = [...notes].map(formatSemantic).join('\n\n');
  }
}
