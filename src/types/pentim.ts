export type FormatFamily = 'text' | 'image' | 'pdf' | 'word' | 'table';

export type TextCompareMode = 'ov' | 'split' | 'uni';
export type ImageCompareMode = 'split' | 'curtain' | 'pixel';
export type FilterKind = 'all' | 'm' | 'a' | 'd';
export type ReviewMark = 'ok' | 'doubt';
export type ThemePref = 'system' | 'light' | 'dark';
export type AiProvider = 'claude' | 'openai' | 'ollama';

export interface DocumentVersion {
  id: string;
  name: string;
  source: string;
  sizeBytes: number;
  ext: string;
  formatLabel: string;
  family: FormatFamily;
  lines?: string[];
  dataUrl?: string;
  path?: string;
}

export interface InlineSegment {
  type: 'e' | 'a' | 'd';
  text: string;
}

export interface DiffRow {
  kind: 's' | 'm' | 'a' | 'd';
  leftIdx: number | null;
  rightIdx: number | null;
  segsA?: InlineSegment[];
  segsB?: InlineSegment[];
  mergedSegs?: InlineSegment[];
  changeIdx: number | null;
}

export interface DiffChange {
  index: number;
  kind: 'm' | 'a' | 'd';
  /** Directional signature: `${leftId}>${rightId}§...` so swapping sides never collides */
  sig: string;
  rows: number[];
  summary: string;
  lineLabel: string;
  leftText: string;
  rightText: string;
}

export interface PairDiffResult {
  rows: DiffRow[];
  changes: DiffChange[];
}

export interface OverviewVariantGroup {
  key: string;
  kind: 'm' | 'd' | 'a';
  versionIds: string[];
  text: string;
  mergedSegs?: InlineSegment[];
}

export interface OverviewRow {
  key: string;
  type: 'line' | 'insert';
  baseLineIdx: number; // -1 for insert before first line
  baseText: string;
  isHeading: boolean;
  changed: boolean;
  allChanged: boolean;
  statuses: Record<string, 's' | 'm' | 'd' | 'a'>;
  groups: OverviewVariantGroup[];
}

export interface OverviewResult {
  baseId: string;
  otherIds: string[];
  rows: OverviewRow[];
  changedLineCount: number;
  insertBlockCount: number;
  allChangedCount: number;
  perVersionChangeCount: Record<string, number>;
}

export interface AiExplanation {
  status: 'loading' | 'done';
  reason?: string;
  check?: string;
  note?: string;
}

export interface AppSettings {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  sendContextOnly: boolean;
  theme: ThemePref;
}

export interface RecentPreset {
  id: string;
  title: string;
  formatLabel: string;
  countLabel: string;
  timeLabel: string;
  versions: DocumentVersion[];
}
