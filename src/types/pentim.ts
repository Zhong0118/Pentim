import type { WorkbookSheet } from './workbook';

export type FormatFamily = 'text' | 'image' | 'pdf' | 'word' | 'presentation' | 'table';

export interface BodyStructure {
  headings?: Record<number, number>;
  paragraphs?: Record<number, number>;
}

export interface PageBody extends BodyStructure {
  /** Persistent identity, when supplied by the file format. */
  id?: number;
  creationId?: string;
  /** Embedded pictures in drawing order, stable across slide and media renumbering. */
  imageKey?: string;
  lines: string[];
  ocr?: 'recognized' | 'empty' | 'failed';
  /** Distinctive slide title or first scanned body line on mixed PDFs. */
  bodyTitle?: string;
}

export interface SlideBody extends PageBody { id: number }

export type TextCompareMode = 'ov' | 'split' | 'uni';
export type ImageCompareMode = 'split' | 'curtain' | 'pixel';
export type FilterKind = 'all' | 'm' | 'a' | 'd';
export type ReviewMark = 'ok' | 'doubt';
export type ThemePref = 'system' | 'light' | 'dark';
export type AiProvider = 'claude' | 'openai' | 'ollama';

export interface DocumentVersion extends BodyStructure {
  id: string;
  /** A new snapshot in the same desktop comparison slot keeps its id. */
  revision?: string;
  contentHash?: string;
  snapshot?: string;
  name: string;
  source: string;
  sizeBytes: number;
  ext: string;
  formatLabel: string;
  family: FormatFamily;
  lines?: string[];
  slides?: SlideBody[];
  pages?: PageBody[];
  sheets?: WorkbookSheet[];
  dataUrl?: string;
  path?: string;
  displayPath?: string;
  file?: File;
  pdfLayout?: import('../lib/formats/pdfText').PdfLine[][];
}

export interface ImageStats {
  width: number;
  height: number;
  changedPixels: number;
  diffPercent: number;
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
  /** Identifies this occurrence within an ordered pair of imported versions. */
  sig: string;
  rows: number[];
  summary: string;
  changeTag?: 'punct' | 'whitespace' | 'rewrite' | 'edit';
  removedSnippet?: string;
  addedSnippet?: string;
  lineCount?: number;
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

/** Zero-based, half-open line interval in a target version. */
export interface SourceLineRange { start: number; end: number }

export interface OverviewRow {
  key: string;
  reviewKey: string;
  type: 'line' | 'insert';
  baseLineIdx: number; // -1 for insert before first line
  baseText: string;
  isHeading: boolean;
  changed: boolean;
  allChanged: boolean;
  statuses: Record<string, 's' | 'm' | 'd' | 'a'>;
  groups: OverviewVariantGroup[];
  insertRanges?: Record<string, SourceLineRange>;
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

export interface ProviderConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  auth?: 'x-api-key' | 'bearer';
}

export interface DefaultViews {
  text: 'split' | 'uni';
  document: 'original' | 'redline' | 'body' | 'pixels';
  table: 'aligned' | 'address';
  image: ImageCompareMode;
}

export interface AppSettings {
  provider: AiProvider;
  providers: Record<AiProvider, ProviderConfig>;
  defaultViews: DefaultViews;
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
