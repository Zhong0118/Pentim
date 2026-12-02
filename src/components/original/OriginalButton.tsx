import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { DocumentVersion } from '../../types/pentim';
export function OriginalButton({ version, label }: { version: DocumentVersion; label: string }) {
  const [error, setError] = useState('');
  async function open() {
    try {
      if (version.path) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('preview_original', { path: version.path });
      } else if (version.file) {
        const url = URL.createObjectURL(version.file);
        const link = document.createElement('a');
        link.href = url; link.download = version.name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) { setError(String(err)); }
  }
  return <><button className="icon-control" title={(version.path ? '系统预览' : '下载') + label + '原件 · ' + (version.path ?? version.name)} aria-label={(version.path ? '预览' : '下载')+label+'原件'} onClick={open}><ExternalLink size={14} strokeWidth={1.75}/></button>
    {error && <small role="alert">{error}</small>}</>;
}
