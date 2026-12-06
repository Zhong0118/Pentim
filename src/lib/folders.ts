export type FolderStatus = 'added' | 'removed' | 'modified' | 'same' | 'unchecked';
export interface FolderRow { path: string; directory: boolean; filePair: boolean; status: FolderStatus; contentStamp?: string }
export interface FolderSource { name: string; path?: string; filesOnly?: boolean; entries?: Map<string, File | null> }

interface Directory {
  kind: 'directory'; name: string;
  values(): AsyncIterable<Directory | { kind: 'file'; name: string; getFile(): Promise<File> }>;
}
export async function pickBrowserDirectory() {
  const pick = (window as Window & { showDirectoryPicker?: () => Promise<Directory> }).showDirectoryPicker;
  if (!pick) return;
  const root = await pick.call(window);
  return () => readDirectory(root);
}

async function readDirectory(root: Directory): Promise<FolderSource> {
  const entries = new Map<string, File | null>();
  async function visit(dir: Directory, prefix: string) {
    for await (const item of dir.values()) {
      const key = prefix + item.name;
      if (item.kind === 'file') entries.set(key, await item.getFile());
      else { entries.set(key, null); await visit(item, key + '/'); }
    }
  }
  await visit(root, '');
  return { name: root.name, entries };
}

export function folderFromFiles(files: File[]): FolderSource {
  const entries = new Map<string, File | null>();
  const name = files[0].webkitRelativePath.split('/')[0];
  for (const file of files) {
    const parts = file.webkitRelativePath.split('/').slice(1);
    for (let i = 1; i < parts.length; i++) entries.set(parts.slice(0, i).join('/'), null);
    entries.set(parts.join('/'), file);
  }
  return { name, entries, filesOnly: true };
}

async function equalFiles(a: File, b: File) {
  if (a.size !== b.size) return false;
  const chunk = 256 * 1024;
  for (let i = 0; i < a.size; i += chunk) {
    const [x, y] = await Promise.all([a, b].map(async f => new Uint8Array(await f.slice(i, i + chunk).arrayBuffer())));
    if (x.some((v, j) => v !== y[j])) return false;
  }
  return true;
}

export async function compareFolders(left: FolderSource, right: FolderSource, lastRows?: FolderRow[]): Promise<FolderRow[]> {
  if (left.path && right.path) {
    const { invoke } = await import('@tauri-apps/api/core');
    const previous = lastRows && Object.fromEntries(lastRows.filter(row => row.contentStamp)
      .map(row => [row.path, [row.contentStamp, row.status === 'same']]));
    return invoke('compare_folders', { left: left.path, right: right.path, previous });
  }
  if (!left.entries || !right.entries) throw new Error('请重新选择两个文件夹');
  const names = [...new Set([...left.entries.keys(), ...right.entries.keys()])].sort();
  const rows: FolderRow[] = [];
  for (const path of names) {
    const a = left.entries.get(path), b = right.entries.get(path);
    const status = a === undefined ? 'added' : b === undefined ? 'removed'
      : a === null || b === null ? a === b ? 'same' : 'modified' : await equalFiles(a, b) ? 'same' : 'modified';
    rows.push({ path, status, directory: (b === undefined ? a : b) === null, filePair: !!a && !!b });
  }
  return rows;
}
