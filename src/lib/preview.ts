import type { DocumentVersion } from '../types/pentim';
import { isTauriRuntime } from './fileIO.ts';

export type PreviewData = { versions: DocumentVersion[]; index: number; slots?: number[]; page: number; sheet?: string };
type Encoded = Omit<DocumentVersion, 'file'> & { bytes?: ArrayBuffer; mime?: string };
type Message = Omit<PreviewData, 'versions'> & { versions: Encoded[] };

// Share the imported snapshot, including clipboard and timeline versions. Never
// re-read a live path or put document contents in a URL, temp file or storage.
async function encode(v: DocumentVersion): Promise<Encoded> {
  const { id, name, sizeBytes, ext, formatLabel, family, source, lines, sheets, dataUrl } = v;
  const file = family === 'word' || family === 'presentation' || family === 'pdf' ? v.file : undefined;
  return { id, name, sizeBytes, ext, formatLabel, family, source, lines, sheets, dataUrl,
    bytes: await file?.arrayBuffer(), mime: file?.type,
    pages: (v.pages ?? v.slides)?.map(() => ({ lines: [] })) };
}

export async function openPreview(data: PreviewData) {
  if (!data.versions.length || !data.versions[data.index]) return;
  const token = crypto.randomUUID();
  const channel = new BroadcastChannel('pentim-preview-' + token);
  const timer = window.setTimeout(() => channel.close(), 30000);
  function finish() {
    clearTimeout(timer);
    channel.close();
  }
  channel.onmessage = async event => {
    if (event.data !== 'ready') return;
    channel.onmessage = null;
    try {
      const versions = await Promise.all(data.versions.map(encode));
      channel.postMessage({ ...data, versions });
    } catch {
      channel.postMessage('failed');
    } finally { finish(); }
  };
  try {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_preview_window', { token });
    } else {
      const popup = window.open('?preview=' + token, '_blank', 'popup,width=940,height=740');
      if (!popup) throw new Error('请允许弹出预览窗口');
      popup.opener = null;
    }
  } catch (error) {
    finish();
    throw error;
  }
}

export function receivePreview(token: string, show: (data: PreviewData) => void, failed: () => void) {
  const channel = new BroadcastChannel('pentim-preview-' + token);
  const timer = window.setTimeout(() => { channel.close(); failed(); }, 30000);
  function close() { clearTimeout(timer); channel.close(); }
  channel.onmessage = ({ data }: MessageEvent<Message | 'failed'>) => {
    close();
    if (data === 'failed') return failed();
    const versions = data.versions.map(({ bytes, mime, ...v }) =>
      ({ ...v, file: bytes && new File([bytes], v.name, { type: mime }) }));
    show({ ...data, versions });
  };
  channel.postMessage('ready');
  return close;
}

export async function closePreview() {
  if (!isTauriRuntime()) return window.close();
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().close();
}
