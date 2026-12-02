import { useEffect, useRef, useState } from 'react';
import type { DocumentVersion } from '../../types/pentim';

// Isolate document styles and disable network resources, scripting and navigation.
const frameHtml = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><body style="margin:0"></body>`;
export function WordPage({ version, changed, active, side }: { version: DocumentVersion; changed: Set<number>; active: number | null; side: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<Document>();
  const [mapped, setMapped] = useState<Map<number, HTMLElement>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!doc || !version.file) return;
    let live = true;
    const root = doc.createElement('div');
    doc.body.replaceChildren(root);
    const prevent = (e: Event) => e.preventDefault();
    doc.addEventListener('click', prevent);
    let observer: ResizeObserver | undefined;
    void (async () => {
      const { renderAsync } = await import('docx-preview');
      if (!live) return;
      await renderAsync(version.file, root, root, { renderAltChunks: false, renderComments: false, inWrapper: false,
        useBase64URL: true, ignoreLastRenderedPageBreak: false });
      if (!live) return;
      const paragraphs = Array.from(root.querySelectorAll<HTMLElement>('article p'));
      const lines = version.lines ?? [];
      const mapping = new Map<number, HTMLElement>();
      const normalize = (t: string) => t.replace(/\s+/gu, ' ').trim();
      const normalized = lines.map(normalize);
      let cursor = 0;
      for (const el of paragraphs) {
        const copy = el.cloneNode(true) as HTMLElement;
        for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
        const parts = (copy.textContent ?? '').split('\n').map(normalize);
        const count = parts.length;
        let index = normalized.indexOf(parts[0], cursor);
        while (index >= 0 && !parts.every((t, i) => t === normalized[index+i])) index = normalized.indexOf(parts[0], index+1);
        if (index >= 0) {
          cursor = index;
          for (let j=0; j<count; j++) mapping.set(cursor+j, el);
          cursor += count;
        }
      }
      const paint = doc.createElement('style');
      const color = getComputedStyle(document.documentElement).getPropertyValue(side === 'before' ? '--del-hl' : '--add-hl');
      paint.textContent = '[data-pentim-change] { box-shadow: inset 0 0 0 999px ' + color + '; }';
      root.append(paint);
      setMapped(mapping);
      const first = root.querySelector<HTMLElement>('section');
      if (first) {
        const resize = () => { root.style.zoom = String(Math.min(1, (doc.documentElement.clientWidth-4) / (first.offsetWidth || 1))); };
        resize(); observer = new ResizeObserver(resize); observer.observe(ref.current!);
      }
    })().catch(() => { if (live) setError(true); });
    return () => { live = false; observer?.disconnect(); doc.removeEventListener('click', prevent); root.remove(); };
  }, [doc, version, side]);
  useEffect(() => {
    if (!mapped) return;
    for (const el of new Set(mapped.values())) el.removeAttribute('data-pentim-change');
    for (const i of changed) mapped.get(i)?.setAttribute('data-pentim-change', '');
    if (active !== null) mapped.get(active)?.scrollIntoView({ block: 'nearest' });
  }, [changed, active, mapped, side]);
  return <>{error && <p>无法绘制此文档，可打开原件核对</p>}<iframe ref={ref} title={version.name + ' 排版预览'}
    sandbox="allow-same-origin" srcDoc={frameHtml} onLoad={() => setDoc(ref.current?.contentDocument ?? undefined)} className="word-frame"/></>;
}
