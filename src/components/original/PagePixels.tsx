import { pixelPercent } from '../../lib/comparison/pixels';
import { useCallback, useState } from 'react';
import type { DocumentVersion, ImageStats } from '../../types/pentim';
import { ImageDiffView } from '../ImageDiffView';
import { PdfCanvas } from './PdfCanvas';
import { SlideCanvas } from './SlideCanvas';

export function PagePixels({ versions, pages }: { versions: [DocumentVersion,DocumentVersion]; pages: [number,number] }) {
  const [left, setLeft] = useState(''), [right, setRight] = useState('');
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState<ImageStats | null>(null);
  const onFailure = useCallback(() => setFailed(true), []);
  return <><div hidden>{versions.map((v,i) => {
    const View = v.family === 'pdf' ? PdfCanvas : SlideCanvas;
    return <View key={v.id} file={v.file!} page={pages[i]} onBitmap={i ? setRight : setLeft} onFailure={onFailure}/>;
  })}</div>{failed ? <p className="p-4 text-sm">无法绘制此页，请打开原件核对</p> : left && right ? <>
    <ImageDiffView left={{...versions[0], dataUrl:left}} right={{...versions[1], dataUrl:right}} mode="pixel" onStats={setStats}/>
    <div className="px-4 py-1 text-[12px] text-[var(--text-2)]">{stats ? `本组页面有 ${pixelPercent(stats)} 的像素不同` : '正在比较页面像素…'}</div>
  </> : <p className="p-4 text-[12px]">正在绘制原页…</p>}</>;
}
