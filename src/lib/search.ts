export interface SearchField {
  id: string;
  text: string;
  sheet?: string;
  page?: string;
  row?: number;
  col?: number;
}
export interface SearchHit extends SearchField {
  start: number;
  end: number;
}

// Offsets are UTF-16 offsets, as expected by DOM Range.
export function searchFields(fields: Iterable<SearchField>, query: string): SearchHit[] {
  if (!query) return [];
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(literal, 'giu');
  const hits: SearchHit[] = [];
  for (const field of fields)
    for (const hit of field.text.matchAll(pattern)) {
      hits.push({ ...field, start: hit.index, end: hit.index + hit[0].length });
    }
  return hits;
}
export function stepMatch(index: number, count: number, delta: number) {
  return count ? (index + delta + count) % count : -1;
}
export const lineField = (side: 'a' | 'b', index: number | null, prefix = '') => prefix + side + index;
