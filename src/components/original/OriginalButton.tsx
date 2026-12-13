import { Download, Eye } from 'lucide-react';
import { useState } from 'react';
import type { DocumentVersion } from '../../types/pentim';
export function OriginalButton({ version, label, snapshot }: { snapshot?: boolean; version: DocumentVersion; label: string }) {
  const [error, setError] = useState('');
  async function open() {
    try {
      if (version.path && !snapshot) {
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
  const action = snapshot ? '保存导入快照' : version.path ? '快速查看原件' : '下载原件';
  const Icon = version.path && !snapshot ? Eye : Download;
  return <><button className="original-action" title={action + ' · ' + (version.path ?? version.name)}
    aria-label={action + ' · ' + label + ' ' + version.name} onClick={open}>
    <Icon size={14} strokeWidth={1.75} />{action}
  </button>{error && <small role="alert">{error}</small>}</>;
}
