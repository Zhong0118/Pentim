import { MoveHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DocumentVersion, ImageCompareMode } from '../types/pentim';

interface ImageDiffViewProps {
  left: DocumentVersion;
  right: DocumentVersion;
  mode: ImageCompareMode;
  onStats?: (stats: { width: number; height: number; diffPercent: number }) => void;
}

export function ImageDiffView({ left, right, mode, onStats }: ImageDiffViewProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!left.dataUrl || !right.dataUrl) return;
    let cancelled = false;
    const imgA = new Image();
    const imgB = new Image();

    const compute = () => {
      if (cancelled || !imgA.complete || !imgB.complete) return;
      const w = Math.max(imgA.naturalWidth, imgB.naturalWidth, 1);
      const h = Math.max(imgA.naturalHeight, imgB.naturalHeight, 1);
      const cA = document.createElement('canvas');
      const cB = document.createElement('canvas');
      cA.width = cB.width = w;
      cA.height = cB.height = h;
      const ctxA = cA.getContext('2d');
      const ctxB = cB.getContext('2d');
      if (!ctxA || !ctxB) return;
      ctxA.drawImage(imgA, 0, 0);
      ctxB.drawImage(imgB, 0, 0);
      const dA = ctxA.getImageData(0, 0, w, h).data;
      const dB = ctxB.getImageData(0, 0, w, h).data;

      let diffPixels = 0;
      const out = ctxA.createImageData(w, h);
      for (let i = 0; i < dA.length; i += 4) {
        const delta =
          Math.abs(dA[i] - dB[i]) +
          Math.abs(dA[i + 1] - dB[i + 1]) +
          Math.abs(dA[i + 2] - dB[i + 2]) +
          Math.abs(dA[i + 3] - dB[i + 3]);
        if (delta > 24) {
          diffPixels++;
          out.data[i] = 55;
          out.data[i + 1] = 107;
          out.data[i + 2] = 240;
          out.data[i + 3] = 225;
        } else {
          out.data[i] = dB[i];
          out.data[i + 1] = dB[i + 1];
          out.data[i + 2] = dB[i + 2];
          out.data[i + 3] = Math.round(dB[i + 3] * 0.28);
        }
      }

      const diffPercent = Number(((diffPixels / (w * h)) * 100).toFixed(2));
      onStats?.({ width: w, height: h, diffPercent });

      if (diffCanvasRef.current) {
        diffCanvasRef.current.width = w;
        diffCanvasRef.current.height = h;
        diffCanvasRef.current.getContext('2d')?.putImageData(out, 0, 0);
      }
    };

    imgA.onload = compute;
    imgB.onload = compute;
    imgA.src = left.dataUrl;
    imgB.src = right.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [left.dataUrl, right.dataUrl, mode, onStats]);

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
      <div
        ref={stageRef}
        onPointerDown={(e) => {
          setDragging(true);
          updatePointer(e.clientX);
        }}
        className="relative max-h-[72vh] max-w-[780px] cursor-ew-resize overflow-hidden rounded-[10px] border"
        style={{
          borderColor: 'var(--border)',
          background: 'var(--surface-elev)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <img
          src={right.dataUrl}
          alt={right.name}
          draggable={false}
          className="block max-h-[72vh] max-w-full object-contain"
        />
        <img
          src={left.dataUrl}
          alt={left.name}
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        />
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
      </div>
    </div>
  );
}
