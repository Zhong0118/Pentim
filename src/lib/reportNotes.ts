import type { AppSettings } from '../types/pentim';
import { excerptKey, explanationKey, promptVersion, type createAiCache } from './aiCache.ts';
import type { ReportItem } from './report';

export async function addCachedNotes(
  items: ReportItem[],
  snapshot: ReturnType<ReturnType<typeof createAiCache>['snapshot']>,
  providers: AppSettings['providers'],
) {
  const known = new Map<string, string[]>();
  const legacy = new Map<string, string>();
  for (const [key, note] of snapshot.entries) {
    const excerpt = snapshot.excerpts?.[key];
    if (excerpt) known.set(excerpt, [...(known.get(excerpt) ?? []), note]);
    else legacy.set(key, note);
  }
  if (!known.size && !legacy.size) return;
  const models = Object.entries(providers) as [AppSettings['provider'], { model: string }][];
  for (const item of items) {
    if (item.structural) continue;
    const notes = new Set(known.size ? known.get(await excerptKey(item.before, item.after)) : []);
    // Older cache entries only contain the provider/model-specific digest.
    if (legacy.size)
      for (const [provider, config] of models) {
        const note = legacy.get(
          await explanationKey(provider, config.model, promptVersion, item.before, item.after),
        );
        if (note) notes.add(note);
      }
    if (notes.size) item.note = [...notes].join('\n\n');
  }
}
