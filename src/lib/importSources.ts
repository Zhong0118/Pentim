import type { DocumentVersion } from '../types/pentim';
import type { FolderSource } from './folders';
import { readBrowserFile, readTauriPath } from './fileIO.ts';
import { checkCompatibility } from './format.ts';

export type Source = { kind: 'file'; value: DocumentVersion } | { kind: 'folder'; value: FolderSource };
export type Target = 'next' | 'a' | 'b' | number;
export type Stage = (Source | null)[];
export type FolderPair = [FolderSource, FolderSource];
export const asFile = (value: DocumentVersion): Source => ({ kind: 'file', value });
export const asFolder = (value: FolderSource): Source => ({ kind: 'folder', value });

export function placeSources(stage: Stage, incoming: Source[], target: Target): Stage {
  if (!incoming.length) return stage;
  if (incoming.length > 5) throw new Error('一组最多比较 5 个版本');
  if (!stage.some(Boolean) && incoming.length > 1) return [...incoming];
  const next = [...stage];
  for (let i = 0; i < incoming.length; i++) {
    const slot = i === 0 ? target : 'next';
    const free = next.findIndex((value) => !value);
    const index = slot === 'next' ? (free < 0 ? next.length : free) : slot === 'a' ? 0 : slot === 'b' ? 1 : slot;
    if (index >= 5) throw new Error('一组最多比较 5 个版本，请替换现有版本');
    next[index] = incoming[i];
  }
  return next;
}

export function removeSource(stage: Stage, index: number): Stage {
  const next = [...stage];
  if (next.length > 2) next.splice(index, 1);
  else next[index] = null;
  return next;
}

export function stagedComparison(stage: Stage) {
  const items = stage.filter((s): s is Source => !!s);
  const files = items.flatMap((s) => (s.kind === 'file' ? [s.value] : []));
  const folders = items.flatMap((s) => (s.kind === 'folder' ? [s.value] : []));
  if (folders.length && files.length) return { error: '文件和文件夹无法互比，请替换为同一类型' };
  if (folders.length > 2) return { error: '文件夹按两份比较，请移除多余文件夹' };
  const error = checkCompatibility(files);
  if (error) return { error };
  if (!stage[0] || !stage[1]) return {};
  if (folders.length === 2) return { folders: folders as FolderPair };
  return { files };
}

type Progress = (message: string | null) => void;

export async function nativeSources(paths: string[], progress: Progress): Promise<Source[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  const kinds = await invoke<('file' | 'directory')[]>('inspect_paths', { paths });
  return Promise.all(
    paths.map(async (path, i) =>
      kinds[i] === 'directory'
        ? asFolder({ name: path.split('/').pop() || path, path })
        : asFile(await readTauriPath(path, progress)),
    ),
  );
}

async function readEntry(entry: FileSystemEntry, progress: Progress): Promise<Source> {
  const file = (e: FileSystemEntry) => new Promise<File>((ok, fail) => (e as FileSystemFileEntry).file(ok, fail));
  if (entry.isFile) return asFile(await readBrowserFile(await file(entry), progress));
  const entries = new Map<string, File | null>();
  async function visit(dir: FileSystemEntry, prefix: string) {
    const reader = (dir as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const children = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
      if (!children.length) return;
      for (const child of children) {
        const path = prefix + child.name;
        if (child.isDirectory) {
          entries.set(path, null);
          await visit(child, path + '/');
        } else entries.set(path, await file(child));
      }
    }
  }
  await visit(entry, '');
  return asFolder({ name: entry.name, entries });
}

export function droppedSources(transfer: DataTransfer, progress: Progress) {
  // Entries and File handles must be captured during the drop event.
  const items = Array.from(transfer.items).filter((item) => item.kind === 'file');
  if (!items.length)
    return Promise.all(Array.from(transfer.files, async (file) => asFile(await readBrowserFile(file, progress))));
  return Promise.all(
    items.map(async (item) => {
      const entry = item.webkitGetAsEntry?.();
      if (entry) return readEntry(entry, progress);
      const file = item.getAsFile();
      if (!file) throw new Error('无法读取拖入项目，请使用打开文件或打开文件夹');
      return asFile(await readBrowserFile(file, progress));
    }),
  );
}
