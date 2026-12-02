import { slideTargets } from './slideTargets';
import { LineTargets, type LineBox, type LineFocus } from './LineTargets';
import { useEffect, useState } from 'react';
import type { loadPresentation } from '@office-kit/pptx';
import { markSlideText } from '../../lib/formats/slideMarks';
const cache = new WeakMap<File, ReturnType<typeof loadPresentation>>();
interface Props extends LineFocus { file: File; page: number; lines?: string[]; changed?: Set<number>; side?: string; onBitmap?: (url: string) => void; onFailure?: () => void }
export function SlideCanvas({ file, page, lines, changed, side, onBitmap, onFailure, active, nonce, selectLine, contextLine }: Props) {
  const [boxes,setBoxes] = useState<LineBox[]>([]);
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let url: string | undefined;
    setSrc(''); setError(''); setBoxes([]);
    void (async () => {
      const [{ loadPresentation, getSlides }, { renderSlideToSvg }] = await Promise.all([
        import('@office-kit/pptx'), import('@office-kit/pptx-preview'),
      ]);
      let deck = cache.get(file);
      if (!deck) {
        deck = file.arrayBuffer().then(bytes => loadPresentation(new Uint8Array(bytes)));
        cache.set(file, deck);
      }
      const pres = await deck;
      if (!live) return;
      let svg = renderSlideToSvg(pres, getSlides(pres)[page], { textLayout: 'svg' });
      if (lines && changed) {
        const color = getComputedStyle(document.documentElement).getPropertyValue(side === 'before' ? '--source-del-mark' : '--source-add-mark').trim();
        svg = markSlideText(svg, lines, changed, color);
        setBoxes(slideTargets(svg));
      }
      url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      if (!live) { URL.revokeObjectURL(url); return; }
      setSrc(url); onBitmap?.(url);
    })().catch(() => { if (live) { setError('此页无法渲染，可打开原件核对'); onFailure?.(); } });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [file, page, lines, changed, side, onBitmap, onFailure]);
  return src ? <div className="relative"><img className="slide-image" src={src} alt={'原幻灯片第 ' + (page+1) + ' 页'}/><LineTargets contextBox={boxes.find(b=>b.line===contextLine)} boxes={boxes.filter(b=>changed?.has(b.line))} side={side} active={active} nonce={nonce} selectLine={selectLine}/></div> : <small>{error || '正在绘制…'}</small>;
}
