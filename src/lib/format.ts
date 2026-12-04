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

  const label = ['', 'txt', 'text', 'log'].includes(ext) ? '纯文本' : ext.toUpperCase() + ' 文本';
  return { family: 'text', label, engineHint: 'jsdiff 实时比对' };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ComparedFile = Pick<DocumentVersion, 'name' | 'family' | 'formatLabel'>;

export function fileIdentity(name: string, mime?: string) {
  const { family, label } = detectFormat(name, mime);
  return { name, family, formatLabel: label };
}

const pickerExtensions: Record<FormatFamily, string[]> = {
  word: ['docx'], pdf: ['pdf'], presentation: ['pptx'],
  table: ['xlsx', 'xls', 'csv', 'tsv'], image: [...IMAGE_MIMES.keys()], text: [],
};

export function matchingExtensions(file: ComparedFile): string[] {
  if (file.family !== 'text') return pickerExtensions[file.family];
  if (file.formatLabel === 'Markdown') return ['md', 'mdx', 'markdown'];
  if (file.formatLabel === '纯文本') return [];
  const known = Object.keys(CODE_LABELS).filter(ext => CODE_LABELS[ext] === file.formatLabel);
  return known.length ? known : [fileExtension(file.name)].filter(Boolean);
}

export function unsupportedFile(name: string) {
  const ext = fileExtension(name);
  if (ext === 'doc' || ext === 'ppt')
    return `「${name}」是旧版 Office 文件，请另存为 .${ext}x 后比较。`;
  if (['bin', 'dmg', 'exe', 'mp3', 'mp4', 'mov'].includes(ext))
    return `「${name}」是二进制文件，无法作为正文比较。请选择文档、表格、图片或文本。`;
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext))
    return `「${name}」是压缩包，请解压后选择其中的文件。`;
  return null;
}

export function checkCompatibility(files: ComparedFile[]): string | null {
  const first = files[0];
  if (!first) return null;
  const other = files.find(file => file.family !== first.family ||
    (first.family === 'text' && file.formatLabel !== first.formatLabel));
  if (!other) return null;
  return `无法跨类型比较「${first.name}」（${first.formatLabel}）和「${other.name}」（${other.formatLabel}）。请选择与「${first.name}」同类的文件。`;
}

export function isPagedFormat(family: FormatFamily): family is 'presentation' | 'pdf' {
  return family === 'presentation' || family === 'pdf';
}
