import type { DocumentVersion } from '../types/pentim';
import { detectFormat } from './format';

interface TauriFilePayload {
  name: string;
  path: string;
  size: number;
  ext: string;
  magicMime: string | null;
  text: string | null;
  dataUrl: string | null;
}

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

export async function readTauriPath(filePath: string): Promise<DocumentVersion> {
  const { invoke } = await import('@tauri-apps/api/core');
  const payload = await invoke<TauriFilePayload>('read_local_file', { path: filePath });
  const fmt = detectFormat(payload.name, payload.magicMime);
  return {
    id: nextId(),
    name: payload.name,
    source: parentFolderHint(payload.path),
    sizeBytes: payload.size,
    ext: payload.ext,
    formatLabel: fmt.label,
    family: fmt.family,
    lines: payload.text != null ? normalizeLines(payload.text) : undefined,
    dataUrl: payload.dataUrl ?? undefined,
    path: payload.path,
  };
}

export async function pickLocalFilesTauri(multiple: boolean): Promise<DocumentVersion[]> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({ multiple, directory: false });
  if (!selected) return [];
  const paths = Array.isArray(selected) ? selected : [selected];
  return Promise.all(paths.map(readTauriPath));
}

export async function readBrowserFile(file: File): Promise<DocumentVersion> {
  const fmt = detectFormat(file.name, file.type || null);
  const ext = (file.name.includes('.') ? file.name.split('.').pop() || '' : '').toLowerCase();

  if (fmt.family === 'image') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('无法读取图片'));
      reader.readAsDataURL(file);
    });
    return {
      id: nextId(),
      name: file.name,
      source: '本地文件',
      sizeBytes: file.size,
      ext,
      formatLabel: fmt.label,
      family: 'image',
      dataUrl,
    };
  }

  if (fmt.family === 'text') {
    const text = await file.text();
    return {
      id: nextId(),
      name: file.name,
      source: '本地文件',
      sizeBytes: file.size,
      ext,
      formatLabel: fmt.label,
      family: 'text',
      lines: normalizeLines(text),
    };
  }

  return {
    id: nextId(),
    name: file.name,
    source: '本地文件',
    sizeBytes: file.size,
    ext,
    formatLabel: fmt.label,
    family: fmt.family,
  };
}

export function createPastedVersion(text: string, indexLabel: string): DocumentVersion {
  const looksMarkdown = /^#{1,6}\s|^\s*[-*]\s|\*\*[^*]+\*\*/m.test(text);
  const looksJson = /^\s*[\[{][\s\S]*[\]}]\s*$/.test(text);
  const ext = looksJson ? 'json' : looksMarkdown ? 'md' : 'txt';
  const name = `粘贴文本 ${indexLabel}.${ext}`;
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
