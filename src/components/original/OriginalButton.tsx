import { Download, Eye } from 'lucide-react';
import { useState } from 'react';
import { isTauriRuntime } from '../../lib/fileIO';
import type { DocumentVersion } from '../../types/pentim';

export function OriginalButton({ version, label, snapshot, preview }: {
  snapshot?: boolean; version: DocumentVersion; label: string; preview: () => void;
}) {
  const [error, setError] = useState('');
  const desktop = isTauriRuntime();
  const action = snapshot ? '保存导入快照' : '下载原件';
  async function save() {
    if (!version.file) return;
    try {
      if (desktop) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const path = await save({ defaultPath: '快照-' + version.name });
        if (!path) return;
        const { writeFile } = await import('@tauri-apps/plugin-fs');
        await writeFile(path, new Uint8Array(await version.file.arrayBuffer()));
      } else {
        const url = URL.createObjectURL(version.file);
        const link = document.createElement('a');
        link.href = url; link.download = version.name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) { setError(String(err)); }
  }
  return <div className="original-actions">
    <button className="original-action" title={'快速查看原件 · ' + (version.path ?? version.name) + '（空格）'}
      aria-label={'快速查看原件 · ' + label + ' ' + version.name} onClick={preview}>
      <Eye size={14} strokeWidth={1.75}/>{desktop && <span>快速查看原件</span>}
    </button>
    {version.file && (!desktop || snapshot) && <button className="original-action" title={action}
      aria-label={action + ' · ' + label + ' ' + version.name} onClick={save}>
      <Download size={14} strokeWidth={1.75}/>{!desktop && <span>{action}</span>}
    </button>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
