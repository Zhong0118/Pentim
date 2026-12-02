import type { DocumentVersion, FormatFamily } from '../types/pentim';

export interface FormatInfo {
  family: FormatFamily;
  label: string;
  engineHint: string;
  imageMime?: string;
}

const IMAGE_MIMES = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp'], ['gif', 'image/gif'], ['svg', 'image/svg+xml'],
]);

const CODE_LABELS: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  jsx: 'JSX',
  rs: 'Rust',
  py: 'Python',
  go: 'Go',
  java: 'Java',
  swift: 'Swift',
  css: 'CSS',
  html: 'HTML',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  toml: 'TOML',
  sql: 'SQL',
  sh: 'Shell',
  c: 'C',
  cpp: 'C++',
  h: 'C/C++ Header',
};

export function sniffMime(header: Uint8Array): string | undefined {
  const prefix = String.fromCharCode(...header);
  if (prefix.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (prefix.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (prefix.startsWith('GIF87a') || prefix.startsWith('GIF89a')) return 'image/gif';
  if (prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP') return 'image/webp';
  if (prefix.startsWith('%PDF-')) return 'application/pdf';
  if (prefix.startsWith('PK\x03\x04')) return 'application/zip';
}

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export function detectFormat(name: string, magicMime?: string | null): FormatInfo {
  const ext = fileExtension(name);
  const imageMime = magicMime?.startsWith('image/') ? magicMime : IMAGE_MIMES.get(ext);
  if (imageMime) {
    const label = ext ? `${ext.toUpperCase()} 图片` : '图片';
    return { family: 'image', label, imageMime, engineHint: '像素画布比对' };
  }

  if (magicMime === 'application/pdf' || ext === 'pdf') {
    return { family: 'pdf', label: 'PDF 正文', engineHint: 'PDF.js 逐页提取正文' };
  }

  if (ext === 'docx' || ext === 'doc') {
    return { family: 'word', label: 'Word 正文', engineHint: 'Mammoth 正文提取' };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    return { family: 'table', label: 'Excel 表格', engineHint: '按工作表比较单元格' };
  }

  if (ext === 'pptx' || ext === 'ppt') {
    return { family: 'presentation', label: 'PPT 正文', engineHint: '按页对比' };
  }

  if (ext === 'csv' || ext === 'tsv') {
    return { family: 'table', label: ext.toUpperCase(), engineHint: '按表头与单元格比较' };
  }

  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') {
    return { family: 'text', label: 'Markdown', engineHint: 'jsdiff 实时比对' };
  }

  if (CODE_LABELS[ext]) {
    return { family: 'text', label: CODE_LABELS[ext], engineHint: 'jsdiff 实时比对' };
  }

  return { family: 'text', label: '纯文本', engineHint: 'jsdiff 实时比对' };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function usesMixedBody(versions: DocumentVersion[]) {
  return versions.some(v => v.family !== versions[0].family) &&
    versions.every(v => ['word', 'presentation', 'pdf', 'text'].includes(v.family) || !!v.sheets?.[0]?.sourceLines);
}

export function comparisonVersions(versions: DocumentVersion[]): DocumentVersion[] {
  if (!usesMixedBody(versions)) return versions;
  return versions.map(v => ({
    ...v, family: 'text', lines: v.lines ?? v.sheets?.[0]?.sourceLines ?? (v.pages ?? v.slides ?? []).flatMap(page => page.lines),
  }));
}

export function checkCompatibility(versions: DocumentVersion[]): string | null {
  if (versions.length < 2) return null;
  const families = new Set(versions.map((v) => v.family));
  if (usesMixedBody(versions)) {
    for (const version of versions) {
      const index = version.pages?.findIndex(page => page.ocr === 'failed' || page.ocr === 'empty') ?? -1;
      if (index >= 0) return `「${version.name}」第 ${index+1} 页的扫描正文未能完整提取，请核对原件后再进行跨格式比较。`;
    }
    return null;
  }
  if (families.size > 1) {
    const labels = [...new Set(versions.map((v) => v.formatLabel))].join('、');
    return `检测到跨类型文件（${labels}），无法直接并排比对，请放入同一类文件。`;
  }
  return null;
}

export function isPagedFormat(family: FormatFamily): family is 'presentation' | 'pdf' {
  return family === 'presentation' || family === 'pdf';
}
