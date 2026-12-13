import { fileName } from './platform.ts';
import type { DocumentVersion } from '../types/pentim';
import { folderFromFiles, type FolderSource } from './folders.ts';
import { readBrowserFile, readTauriPath } from './fileIO.ts';
import { checkCompatibility, fileIdentity, matchingExtensions, unsupportedFile } from './format.ts';

export type Source = { kind: 'file'; value: DocumentVersion } | { kind: 'folder'; value: FolderSource };
export type Target = 'next' | 'a' | 'b' | number;
export type Stage = (Source | null)[];
export type FolderPair = [FolderSource, FolderSource];
export const asFile = (value: DocumentVersion): Source => ({ kind: 'file', value });
export const asFolder = (value: FolderSource): Source => ({ kind: 'folder', value });

export function placeSources<T>(stage: (T | null)[], incoming: T[], target: Target): (T | null)[] {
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
export interface ImportCandidate {
  kind: Source['kind'];
  file?: ReturnType<typeof fileIdentity>;
  read: (progress: Progress) => Promise<Source>;
}

export async function readImport(stage: Stage, target: Target, incoming: ImportCandidate[], progress: Progress, appendOnly = false) {
  const existing = stage.map(s => s && ({ kind: s.kind, file: s.kind === 'file' ? s.value : undefined }));
  const slots = placeSources(existing, incoming.map(({ kind, file }) => ({ kind, file })), target);
  const folders = slots.filter(s => s?.kind === 'folder').length;
  if (folders > 2) throw new Error('文件夹按两份比较，请替换现有文件夹');
  if (appendOnly && folders) throw new Error('文件比较中只能追加文件');
  if (folders && slots.some(s => s?.kind === 'file')) throw new Error('文件和文件夹无法互比，请替换为同一类型');
  for (const item of incoming) {
    const reason = item.file && unsupportedFile(item.file.name);
    if (reason) throw new Error(reason);
  }
  const known = slots.flatMap(s => s?.file ? [s.file] : []);
  const mismatch = checkCompatibility(known);
  if (mismatch) throw new Error(mismatch);
  const read = await Promise.all(incoming.map(item => item.read(progress)));
  // Clipboard text and files with misleading extensions acquire their final type during reading.
  const actual = stagedComparison(placeSources(stage, read, target));
  if (actual.error) throw new Error(actual.error);
  return read;
}

export async function nativeCandidates(paths: string[]): Promise<ImportCandidate[]> {
  if (paths.length > 5) throw new Error('一组最多比较 5 个版本');
  if (!paths.length) return [];
  const { invoke } = await import('@tauri-apps/api/core');
  const kinds = await invoke<('file' | 'directory')[]>('inspect_paths', { paths });
  return paths.map((path, i) => kinds[i] === 'directory'
    ? { kind: 'folder', read: async () => asFolder({ name: fileName(path), path }) }
    : { kind: 'file', file: fileIdentity(fileName(path)), read: async progress => asFile(await readTauriPath(path, progress)) });
}

export async function pickNativeCandidates(directory: boolean, peer?: DocumentVersion) {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const extensions = peer && matchingExtensions(peer);
  const filters = peer && extensions?.length ? [{ name: peer.formatLabel, extensions }] : undefined;
  const selected = await open({ multiple: true, directory, filters });
  return nativeCandidates(selected ? [selected].flat() : []);
}

export function fileCandidate(file: File): ImportCandidate {
  return { kind: 'file', file: fileIdentity(file.name, file.type), read: async progress => asFile(await readBrowserFile(file, progress)) };
}

// webkitdirectory provides files with relative paths, possibly from multiple roots.
export function directoryCandidates(files: FileList): ImportCandidate[] {
  const roots = new Map<string, File[]>();
  for (const file of files) {
    const root = file.webkitRelativePath.split('/')[0];
    const group = roots.get(root);
    if (group) group.push(file);
    else roots.set(root, [file]);
  }
  return [...roots.values()].map(group => ({ kind: 'folder', read: async () => asFolder(folderFromFiles(group)) }));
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

export function droppedCandidates(transfer: DataTransfer): ImportCandidate[] {
  // Entries and File handles must be captured during the drop event.
  const items = Array.from(transfer.items).filter((item) => item.kind === 'file');
  if (!items.length) return Array.from(transfer.files, fileCandidate);
  return items.map(item => {
    const entry = item.webkitGetAsEntry?.();
    if (entry) return { kind: entry.isDirectory ? 'folder' : 'file', file: entry.isFile ? fileIdentity(entry.name) : undefined, read: progress => readEntry(entry, progress) };
    const file = item.getAsFile();
    if (!file) throw new Error('无法读取拖入项目，请使用打开文件或打开文件夹');
    return fileCandidate(file);
  });
}
