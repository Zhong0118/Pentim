import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { DocumentVersion } from '../../types/pentim';

// Isolate document styles and disable network resources, scripting and navigation.
const frameHtml = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><body style="margin:0"></body>`;
interface Props {
  version: DocumentVersion;
  changed: Set<number>;
  active: number | null;
  contextLine: number | null;
  side: string;
  nonce?: number;
  selectLine: (line: number) => void;
  onScroll: (el: Element) => void;
  onDrive: () => void;
}
export function WordPage({
  version,
  changed,
  active,
  contextLine,
  side,
  nonce,
  selectLine,
  onScroll,
  onDrive,
}: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<Document>();
  const [mapped, setMapped] = useState<Map<number, HTMLElement>>();
  const [error, setError] = useState(false);
  const navigate = useEffectEvent((event: Event) => {
    const el = (event.target as HTMLElement)?.closest?.('[data-pentim-line]');
    if (el) selectLine(Number(el.getAttribute('data-pentim-line')));
  });
  const drive = useEffectEvent(onDrive);
  const scroll = useEffectEvent(() => {
    if (doc?.scrollingElement) onScroll(doc.scrollingElement);
  });
  useEffect(() => {
    if (!doc) return;
    const key = (e: KeyboardEvent) => {
      drive();
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement)?.hasAttribute?.('data-pentim-line')) {
        navigate(e);
        e.preventDefault();
      }
    };
    doc.addEventListener('click', navigate);
    doc.addEventListener('scroll', scroll);
    doc.addEventListener('keydown', key);
    doc.addEventListener('wheel', drive);
    doc.addEventListener('pointerdown', drive);
    return () => {
      doc.removeEventListener('click', navigate);
      doc.removeEventListener('scroll', scroll);
      doc.removeEventListener('keydown', key);
      doc.removeEventListener('wheel', drive);
      doc.removeEventListener('pointerdown', drive);
    };
  }, [doc]);
  useEffect(() => {
    if (!doc || !version.file) return;
    let live = true;
    const root = doc.createElement('div');
    doc.body.replaceChildren(root);
    const prevent = (e: Event) => e.preventDefault();
    doc.addEventListener('click', prevent);
    let observer: ResizeObserver | undefined, themeObserver: MutationObserver | undefined;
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
        while (index >= 0 && !parts.every((t, i) => t === normalized[index + i]))
          index = normalized.indexOf(parts[0], index + 1);
        if (index >= 0) {
          cursor = index;
          for (let j = 0; j < count; j++) mapping.set(cursor + j, el);
          cursor += count;
        }
      }
      const paint = doc.createElement('style');
      paint.textContent =
        '[data-pentim-change] { box-shadow: inset 0 0 0 999px var(--pentim-mark); } [aria-current=true] { outline:2px solid var(--pentim-outline); }';
      const theme = () => {
        const css = getComputedStyle(document.documentElement);
        root.style.setProperty(
          '--pentim-mark',
          css.getPropertyValue(side === 'before' ? '--source-del-mark' : '--source-add-mark'),
        );
        root.style.setProperty('--pentim-outline', css.getPropertyValue('--blue'));
      };
      theme();
      themeObserver = new MutationObserver(theme);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      root.append(paint);
      setMapped(mapping);
      const first = root.querySelector<HTMLElement>('section');
      if (first) {
        const resize = () => {
          root.style.zoom = String(Math.min(1, (doc.documentElement.clientWidth - 4) / (first.offsetWidth || 1)));
        };
        resize();
        observer = new ResizeObserver(resize);
        observer.observe(ref.current!);
      }
    })().catch(() => {
      if (live) setError(true);
    });
    return () => {
      live = false;
      observer?.disconnect();
      themeObserver?.disconnect();
      doc.removeEventListener('click', prevent);
      root.remove();
    };
  }, [doc, version, side]);
  useEffect(() => {
    if (!mapped) return;
    for (const el of new Set(mapped.values())) {
      el.removeAttribute('data-pentim-change');
      el.removeAttribute('data-pentim-line');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-current');
    }
    for (const i of changed) {
      const el = mapped.get(i);
      if (!el) continue;
      el.setAttribute('data-pentim-change', '');
      el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('data-pentim-line') || active === i) el.setAttribute('data-pentim-line', String(i));
    }
    if (active !== null) mapped.get(active)?.setAttribute('aria-current', 'true');
    const line = active ?? contextLine;
    if (line !== null) mapped.get(line)?.scrollIntoView({ block: 'nearest' });
  }, [changed, active, contextLine, mapped, side, nonce]);
  return (
    <>
      {error && <p>无法绘制此文档，可打开原件核对</p>}
      <iframe
        ref={ref}
        title={version.name + ' 排版预览'}
        sandbox="allow-same-origin"
        srcDoc={frameHtml}
        onLoad={() => setDoc(ref.current?.contentDocument ?? undefined)}
        className="word-frame"
      />
    </>
  );
}
