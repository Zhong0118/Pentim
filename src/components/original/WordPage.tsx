import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { DocumentVersion, InlineSegment } from '../../types/pentim';

import { LineTargets, type LineBox } from './LineTargets';
import { mapWordLines, markWordEdits, wordChangeBoxes, type WordLines } from './wordLayout';

// Isolate document styles and disable network resources, scripting and navigation.
const frameHtml = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><body style="margin:0"></body>`;
interface Props {
  version: DocumentVersion;
  standalone?: boolean;
  changed: Set<number>;
  active: number | null;
  contextLine: number | null;
  side: string;
  nonce?: number;
  selectLine: (line: number) => void;
  edits: Map<number, InlineSegment[]>;
  onLayout: (mapped: WordLines | null) => void;
}
export function WordPage({
  version,
  standalone,
  changed,
  active,
  contextLine,
  side,
  nonce,
  selectLine,
  edits,
  onLayout,
}: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<Document>();
  const [mapped, setMapped] = useState<WordLines>();
  const [boxes, setBoxes] = useState<LineBox[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!doc || !version.file) return;
    let live = true;
    const root = doc.createElement('div');
    doc.body.replaceChildren(root);
    let themeObserver: MutationObserver | undefined;
    void (async () => {
      const { renderAsync } = await import('docx-preview');
      if (!live) return;
      await renderAsync(version.file, root, root, {
        renderAltChunks: false,
        renderComments: false,
        inWrapper: false,
        useBase64URL: true,
        ignoreLastRenderedPageBreak: false,
      });
      if (!live) return;
      if (standalone) {
        for (const page of root.querySelectorAll<HTMLElement>('section.docx')) {
          if (!page.style.paddingLeft && !page.style.paddingTop) page.style.padding = '36pt';
          if (!page.style.minHeight && !page.style.height) page.style.minHeight = '560pt';
        }
      }
      for (const link of root.querySelectorAll('a[href]')) link.removeAttribute('href');
      const mapping = mapWordLines(root, version.lines ?? []);
      const paint = doc.createElement('style');
      paint.textContent = `
        html, body { overflow:hidden; }
        mark[data-pentim-inline] { background:var(--pentim-inline-bg); color:var(--pentim-inline-ink); text-decoration:${side === 'before' ? 'line-through' : 'underline'}; text-decoration-thickness:1.5px; }
      `;
      const theme = () => {
        const css = getComputedStyle(document.documentElement);
        const kind = side === 'before' ? 'del' : 'add';
        root.style.setProperty('--pentim-inline-bg', css.getPropertyValue('--' + kind + '-bg'));
        root.style.setProperty('--pentim-inline-ink', css.getPropertyValue('--' + kind + '-ink'));
      };
      theme();
      themeObserver = new MutationObserver(theme);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      root.append(paint);
      setMapped(mapping);
      onLayout(mapping);
    })().catch(() => {
      if (live) setError(true);
    });
    return () => {
      live = false;
      themeObserver?.disconnect();
      onLayout(null);
      root.remove();
    };
  }, [doc, version, side, onLayout, standalone]);
  useEffect(() => {
    const frame = ref.current, root = doc?.body.firstElementChild as HTMLElement | null;
    const first = root?.querySelector<HTMLElement>('section');
    if (!mapped || !frame || !root || !first) return;
    const clearEdits = markWordEdits(mapped, edits);
    // WebKit blocks click handlers in a scriptless frame. Place the accessible buttons
    // in the host, over the measured lines, so the document can stay sandboxed.
    const resize = () => {
      root.style.zoom = String(Math.min(1, (frame.clientWidth - 4) / (first.offsetWidth || 1)));
      const height = Math.ceil(root.getBoundingClientRect().height) + 1;
      if (height > 1 && frame.offsetHeight !== height) frame.style.height = height + 'px';
      setBoxes(wordChangeBoxes(mapped, changed, frame.clientWidth, frame.clientHeight));
    };
    resize();
    // Changing the observed iframe height inside the callback causes a WebKit resize loop.
    let pending = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(resize);
    });
    observer.observe(frame);
    observer.observe(root);
    return () => { observer.disconnect(); cancelAnimationFrame(pending); clearEdits(); };
  }, [doc, mapped, changed, edits]);
  const scrollToSelection = useEffectEvent(() => {
    const line = active ?? contextLine;
    if (line === null) return;
    const button = ref.current?.parentElement?.querySelector('button[aria-current=true]');
    (button ?? mapped?.get(line)?.paragraph)?.scrollIntoView({ block: 'nearest' });
  });
  const ready = boxes.length > 0;
  useEffect(() => {
    if (mapped) scrollToSelection();
  }, [mapped, ready, nonce]);
  return (
    <div className="word-page">
      {error && <p>无法绘制此文档，可打开原件核对</p>}
      <iframe
        ref={ref}
        title={version.name + ' 排版预览'}
        sandbox="allow-same-origin"
        srcDoc={frameHtml}
        onLoad={() => setDoc(ref.current?.contentDocument ?? undefined)}
        className="word-frame"
      />
      <LineTargets boxes={boxes} side={side} active={active} selectLine={selectLine} scrollToActive={false} />
    </div>
  );
}
