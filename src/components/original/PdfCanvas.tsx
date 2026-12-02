import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import type { PageBox } from '../../lib/formats/pdfText';

interface Props { file: File; page: number; width?: number; boxes?: PageBox[]; side?: 'before' | 'after'; onBitmap?: (url: string) => void; onFailure?: () => void }
export function PdfCanvas({ file, page, width = 1250, boxes, side, onBitmap, onFailure }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState(false);
  const [rendered, setRendered] = useState<number>();
  useEffect(() => {
    let live = true;
    let load: PDFDocumentLoadingTask | undefined;
    setPdf(undefined); setError(false);
    void (async () => {
      const { openPdfFile } = await import('../../lib/formats/pdf');
      if (!live) return;
      load = await openPdfFile(file);
      if (!live) { await load.destroy(); return; }
      const source = await load.promise;
      if (live) setPdf(source);
    })().catch(() => { if (live) { setError(true); onFailure?.(); } });
    return () => { live = false; void load?.destroy().catch(() => {}); };
  }, [file, onFailure]);
  useEffect(() => {
    if (!pdf) return;
    let live = true;
    let render: RenderTask | undefined;
    const host = mount.current!;
    setRendered(undefined); setError(false);
    void (async () => {
      const pdfPage = await pdf.getPage(page + 1);
      if (!live) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({ scale: Math.min(onBitmap ? 1.5 : width / base.width, 3000 / base.height, 3000 / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('aria-label', '原件第 ' + (page + 1) + ' 页');
      render = pdfPage.render({ canvas, viewport });
      await render.promise;
      if (live) { host.replaceChildren(canvas); setRendered(page); onBitmap?.(canvas.toDataURL()); pdfPage.cleanup(); }
    })().catch(() => { if (live) { setError(true); onFailure?.(); } });
    return () => { live = false; render?.cancel(); host.replaceChildren(); };
  }, [pdf, page, width, onBitmap, onFailure]);
  return <div className="pdf-page"><div ref={mount}/>{error && <span>此页无法预览</span>}
    {rendered === page && boxes?.filter(b => Number.isFinite(b.left)).map((b, i) =>
      <span key={i} className="pdf-mark" data-side={side} aria-label={side === 'before' ? '原文改动行' : '修订改动行'}
        style={{ left: 100*b.left+'%', top: 100*b.top+'%', width: 100*(b.right-b.left)+'%', height: 100*(b.bottom-b.top)+'%' }}/>)}</div>;
}
