import { comparePixels } from '../lib/comparison/pixels';
import { MoveHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DocumentVersion, ImageCompareMode, ImageStats } from '../types/pentim';

interface ImageDiffViewProps {
  left: DocumentVersion;
  right: DocumentVersion;
  mode: ImageCompareMode;
  onStats?: (stats: ImageStats | null) => void;
}

export function ImageDiffView({ left, right, mode, onStats }: ImageDiffViewProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);

  const [geometry, setGeometry] = useState<{ width:number; height:number; a:HTMLImageElement; b:HTMLImageElement }>();
  const pixelMode = mode === 'pixel';
  useEffect(() => {
    if (!left.dataUrl || !right.dataUrl) return;
    let live = true;
    const a = new Image(), b = new Image();
    a.src = left.dataUrl; b.src = right.dataUrl;
    void Promise.all([a.decode(), b.decode()]).then(() => {
      if (live) setGeometry({a, b, width:Math.max(a.naturalWidth,b.naturalWidth), height:Math.max(a.naturalHeight,b.naturalHeight)});
    }).catch(() => {});
    return () => { live = false; };
  }, [left.dataUrl, right.dataUrl]);

  const pair = geometry?.a.src === left.dataUrl && geometry?.b.src === right.dataUrl ? geometry : undefined;
  useEffect(() => {
    if (!pair) { onStats?.(null); return; }
    function pixels(img:HTMLImageElement) {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      canvas.width = canvas.height = 0;
      return data;
    }
    const output = pixelMode ? new ImageData(pair.width, pair.height) : undefined;
    const stats = comparePixels(pixels(pair.a), pixels(pair.b), output);
    const canvas = diffCanvasRef.current;
    if (canvas && output) {
      canvas.width = pair.width; canvas.height = pair.height;
      canvas.getContext('2d')?.putImageData(output, 0, 0);
    }
    onStats?.(stats);
  }, [pair, pixelMode, onStats]);

  const updatePointer = (clientX: number) => {
    const box = stageRef.current?.getBoundingClientRect();
    if (!box) return;
    const pct = Math.min(98, Math.max(2, ((clientX - box.left) / box.width) * 100));
    setSplitPct(pct);
  };

  if (mode === 'split') {
    return (
      <div className="media-checker grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-auto p-6">
        <div className="flex flex-col items-center justify-center">
          <img
            src={left.dataUrl}
            alt={left.name}
            className="max-h-[70vh] max-w-full rounded-[8px] border object-contain"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-elev)' }}
          />
        </div>
        <div className="flex flex-col items-center justify-center">
          <img
            src={right.dataUrl}
            alt={right.name}
            className="max-h-[70vh] max-w-full rounded-[8px] border object-contain"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-elev)' }}
          />
        </div>
      </div>
    );
  }

  if (mode === 'pixel') {
    return (
      <div className="media-checker flex min-h-0 flex-1 items-center justify-center overflow-auto p-6">
        <canvas
          ref={diffCanvasRef}
          hidden={!pair}
          className="max-h-[72vh] max-w-full rounded-[8px] border"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-elev)' }}
        />
      </div>
    );
  }

  // Interactive Curtain Mode
  return (
    <div
      className="media-checker flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6 select-none"
      onPointerMove={(e) => {
        if (dragging) updatePointer(e.clientX);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerLeave={() => setDragging(false)}
    >
      {pair && <div
        ref={stageRef}
        onPointerDown={(e) => {
          setDragging(true);
          updatePointer(e.clientX);
        }}
        className="relative cursor-ew-resize overflow-hidden rounded-[10px] border"
        style={{
          width: `min(100%, 780px, ${pair.width}px, ${72 * pair.width / pair.height}vh)`,
          aspectRatio: `${pair.width} / ${pair.height}`,
          borderColor: 'var(--border)',
          background: 'var(--surface-elev)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {[{version:right, image:pair.b}, {version:left, image:pair.a}].map(({version, image}, i) => (
          <div key={i} className="pointer-events-none absolute inset-0" style={{
            background:'var(--surface-elev)', clipPath:i ? `inset(0 ${100 - splitPct}% 0 0)` : undefined,
          }}>
            <img src={version.dataUrl} alt={version.name} draggable={false} className="block"
              style={{width:100 * image.naturalWidth / pair.width + '%', height:100 * image.naturalHeight / pair.height + '%'}}/>
          </div>
        ))}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px]"
          style={{ left: `${splitPct}%`, background: 'var(--blue)' }}
        >
          <div
            className="absolute top-1/2 left-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border"
            style={{
              background: 'var(--surface-elev)',
              borderColor: 'var(--blue)',
              color: 'var(--blue-ink)',
            }}
          >
            <MoveHorizontal size={14} strokeWidth={1.75} />
          </div>
        </div>
      </div>}
    </div>
  );
}
