import { shortcut } from './platform.ts';
import { fileIdentity } from './format.ts';
import { createPastedVersion, pastedFilename, readBrowserFile } from './fileIO.ts';
import { asFile, fileCandidate, type ImportCandidate } from './importSources.ts';

// ClipboardItem may expose only the MIME type, whereas a pasted File retains its original name.
const clipboardExtensions: Record<string, string> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'text/csv': 'csv', 'text/tab-separated-values': 'tsv', 'image/svg+xml': 'svg',
};

export async function clipboardCandidates(letter: () => string, text?: string, files: File[] = []): Promise<ImportCandidate[]> {
  if (files.length) return files.map(fileCandidate);
  const plain = (readText: () => Promise<string>, known?: string): ImportCandidate => ({
    kind: 'file',
    file: known === undefined ? undefined : fileIdentity(pastedFilename(known, letter())),
    async read() {
      const contents = await readText();
      if (!contents.trim()) throw new Error('剪贴板里没有可比较的文本或文件');
      return asFile(createPastedVersion(contents, letter()));
    },
  });
  if (text !== undefined) return [plain(async () => text, text)];
  try {
    if (!navigator.clipboard.read) {
      const contents = await navigator.clipboard.readText();
      return [plain(async () => contents, contents)];
    }
    const items = await navigator.clipboard.read();
    const candidates: ImportCandidate[] = [];
    for (const item of items) {
      const type = item.types.find(t => t.startsWith('image/')) ??
        item.types.find(t => clipboardExtensions[t] || t.startsWith('application/'));
      if (!type) continue;
      const ext = clipboardExtensions[type] || type.split('/')[1];
      const name = (type.startsWith('image/') ? '粘贴图片.' : '粘贴文件.') + ext;
      candidates.push({ kind: 'file', file: fileIdentity(name, type), async read(progress) {
        const blob = await item.getType(type);
        return asFile(await readBrowserFile(blob instanceof File ? blob : new File([blob], name, { type }), progress));
      } });
    }
    if (candidates.length) return candidates;
    const item = items.find(item => item.types.includes('text/plain'));
    if (item) return [plain(async () => (await item.getType('text/plain')).text())];
  } catch {
    throw new Error('无法读取剪贴板，请按 ' + shortcut + 'V 粘贴文本或文件');
  }
  throw new Error('剪贴板里没有可比较的文本或文件');
}
