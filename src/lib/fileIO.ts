import type { DocumentVersion } from '../types/pentim';
import { detectFormat, fileExtension, sniffMime, unsupportedFile } from './format.ts';
import { readImageUrl } from './formats/image.ts';
import { readFileText } from './fileText.ts';

type ImportProgress = (message: string | null) => void;

let seq = 1;
const nextId = () => `ver-${Date.now().toString(36)}-${seq++}`;

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function normalizeLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

function parentFolderHint(fullPath: string): string {
  const parts = fullPath.split(/[\\/]/).filter(Boolean);
  if (parts.length >= 2) return `本地文件 · ${parts[parts.length - 2]}`;
  return '本地文件';
}

export async function readTauriPath(filePath: string, onProgress?: ImportProgress): Promise<DocumentVersion> {
  const { invoke } = await import('@tauri-apps/api/core');
  const name = filePath.split('/').pop() || '未命名文件';
  const unsupported = unsupportedFile(name);
  if (unsupported) throw new Error(unsupported);
  const bytes = await invoke<ArrayBuffer | number[]>('read_local_file', { path: filePath }).catch(reason => {
    throw new Error(`无法读取「${name}」：${reason}`);
  });
  const buffer = Array.isArray(bytes) ? Uint8Array.from(bytes) : bytes;
  const version = await readBrowserFile(new File([buffer], name), onProgress);
  return { ...version, source: parentFolderHint(filePath), path: filePath };
}

export async function readBrowserFile(file: File, onProgress?: ImportProgress): Promise<DocumentVersion> {
  try {
    return await parseFile(file, onProgress);
  } catch (err) {
    if (err instanceof Error && err.message.includes(file.name)) throw err;
    throw new Error(`无法读取「${file.name}」：${err instanceof Error ? err.message : String(err)}`);
  }
}

async function parseFile(file: File, onProgress?: ImportProgress): Promise<DocumentVersion> {
  const unsupported = unsupportedFile(file.name);
  if (unsupported) throw new Error(unsupported);
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const mime = sniffMime(header) ?? file.type;
  const fmt = detectFormat(file.name, mime);
  const ext = fileExtension(file.name);
  const version: DocumentVersion = {
    file,
    id: nextId(),
    name: file.name,
    source: '本地文件',
    sizeBytes: file.size,
    ext,
    formatLabel: fmt.label,
    family: fmt.family,
  };

  if (fmt.family === 'word') {
    const { readWordBody } = await import('./formats/word.ts');
    version.lines = await readWordBody(file, version);
  } else if (fmt.family === 'pdf') {
    const { readPdfPages } = await import('./formats/pdf.ts');
    const layout: NonNullable<DocumentVersion['pdfLayout']> = [];
    version.pages = await readPdfPages(file, onProgress, boxes => layout.push(boxes));
    version.pdfLayout = layout;
  } else if (fmt.family === 'presentation') {
    const { readSlides } = await import('./formats/presentation.ts');
    version.slides = await readSlides(file);
  } else if (fmt.family === 'table') {
    const { readWorkbook } = await import('./formats/workbook.ts');
    version.sheets = await readWorkbook(file);
  } else if (fmt.family === 'image') {
    version.dataUrl = await readImageUrl(file.slice(0, file.size, fmt.imageMime));
    const image = new Image();
    image.src = version.dataUrl;
    await image.decode().catch(() => { throw new Error(`「${file.name}」无法解码为图片，请确认格式受支持且文件完整。`); });
  } else if (fmt.family === 'text') {
    if (mime === 'application/zip') {
      throw new Error(`「${file.name}」是压缩包，请解压后选择其中的文件。`);
    }
    version.lines = normalizeLines(await readFileText(file));
  }
  return version;
}

export function pastedFilename(text: string, indexLabel: string) {
  const looksMarkdown = /^#{1,6}\s|^\s*[-*]\s|\*\*[^*]+\*\*/m.test(text);
  const looksJson = /^\s*[\[{][\s\S]*[\]}]\s*$/.test(text);
  const ext = looksJson ? 'json' : looksMarkdown ? 'md' : 'txt';
  return `粘贴文本 ${indexLabel}.${ext}`;
}

export function createPastedVersion(text: string, indexLabel: string): DocumentVersion {
  const name = pastedFilename(text, indexLabel);
  const ext = fileExtension(name);
  const fmt = detectFormat(name);
  return {
    id: nextId(),
    name,
    source: '来自剪贴板',
    sizeBytes: new TextEncoder().encode(text).length,
    ext,
    formatLabel: fmt.label,
    family: 'text',
    lines: normalizeLines(text),
  };
}

export async function openNewNativeWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('open_new_compare_window');
  return true;
}
