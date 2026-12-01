import type { DocumentVersion, FormatFamily } from '../types/pentim';

export interface FormatInfo {
  family: FormatFamily;
  label: string;
  engineHint: string;
}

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

export function detectFormat(name: string, magicMime?: string | null): FormatInfo {
  const ext = (name.includes('.') ? name.split('.').pop() || '' : '').toLowerCase();

  if (
    magicMime?.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)
  ) {
    const label = ext ? `${ext.toUpperCase()} 图片` : '图片';
    return { family: 'image', label, engineHint: '像素画布比对' };
  }

  if (magicMime === 'application/pdf' || ext === 'pdf') {
    return { family: 'pdf', label: 'PDF 文档', engineHint: '待接入 pdfjs-dist' };
  }

  if (ext === 'docx' || ext === 'doc') {
    return { family: 'word', label: 'Word 文档', engineHint: '待接入 mammoth' };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    return { family: 'table', label: 'Excel 表格', engineHint: '待接入 xlsx' };
  }

  if (ext === 'csv' || ext === 'tsv') {
    return { family: 'text', label: ext.toUpperCase(), engineHint: '文本 / 表格对比' };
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

export function checkCompatibility(versions: DocumentVersion[]): string | null {
  if (versions.length < 2) return null;
  const families = new Set(versions.map((v) => v.family));
  if (families.size > 1) {
    const labels = [...new Set(versions.map((v) => v.formatLabel))].join('、');
    return `检测到跨类型文件（${labels}），无法直接并排比对，请放入同一类文件。`;
  }
  const fam = versions[0].family;
  if (fam === 'pdf' || fam === 'word' || fam === 'table') {
    return `已自动识别为 ${versions[0].formatLabel}；当前脚手架已接通文本/Markdown/代码与图片对比，${versions[0].formatLabel} 专用解析引擎（${detectFormat(versions[0].name).engineHint}）将在下一阶段接入。`;
  }
  return null;
}
