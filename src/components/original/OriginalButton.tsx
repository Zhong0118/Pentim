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
  return <><button className="link-button" title={version.name} onClick={open}><ExternalLink size={12}/>{version.path ? '预览' : '下载'}{label}原件</button>
    {error && <small role="alert">{error}</small>}</>;
}
