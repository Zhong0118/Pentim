import { useEffect, useState } from 'react';
import type { DocumentVersion } from '../../types/pentim';
import { SlideCanvas } from '../original/SlideCanvas';
import { PdfCanvas } from '../original/PdfCanvas';

export function FileThumbnail({ version: v }: { version: DocumentVersion }) {
  const [embedded, setEmbedded] = useState('');
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    if (v.file && ['word', 'presentation', 'table'].includes(v.family) && v.ext !== 'xls') {
      void (async () => {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(await v.file!.arrayBuffer());
        const entry = zip.file(/^docProps\/thumbnail\.(png|jpe?g)$/i)[0];
        if (!entry) return;
        const blob = await entry.async('blob');
        if (active) { url = URL.createObjectURL(blob); setEmbedded(url); }
      })().catch(() => {});
    }
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [v]);
  const rows = v.sheets?.[0]?.rows;
  return <div className="file-thumb" aria-label={'内容缩略图 · ' + v.name}>
    {v.dataUrl || embedded ? <img alt="" src={v.dataUrl || embedded}/>
      : v.family === 'pdf' && v.file ? <PdfCanvas file={v.file} page={0} width={180}/>
      : v.family === 'presentation' && v.file ? <SlideCanvas file={v.file} page={0}/>
      : rows ? <table aria-hidden="true"><tbody>{rows.slice(0, 6).map(r => <tr key={r.number}>{r.cells.slice(0, 4).map(c => <td key={c.address}>{c.value}</td>)}</tr>)}</tbody></table>
      : <pre aria-hidden="true">{(v.slides?.[0]?.lines ?? v.lines ?? []).slice(0, 8).join('\n')}</pre>}
  </div>;
}
