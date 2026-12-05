import { pixelPercent } from '../../lib/comparison/pixels';
import type { ImageStats } from '../../types/pentim';

export function ImageInspector({ imageStats }: { imageStats: ImageStats | null }) {
  return (
    <aside
      className="flex min-h-0 flex-col border-l"
      style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="border-b px-3.5 py-3" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-baseline justify-between">
          <strong className="text-[12.5px] font-semibold">视觉差异概况</strong>
          <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            像素比对
          </span>
        </div>
      </div>
      <div
        className="grid grid-cols-2 gap-2 border-b px-3.5 py-2.5"
        style={{ background: 'var(--surface-sub)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            画布尺寸
          </div>
          <div
            className="mt-0.5 text-[13px] font-semibold tabular-nums"
            style={{ fontFamily: 'var(--mono)' }}
          >
            {imageStats ? `${imageStats.width} × ${imageStats.height}` : '计算中…'}
          </div>
        </div>
        <div>
          <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            像素变化占比
          </div>
          <div
            className="mt-0.5 text-[13px] font-semibold tabular-nums"
            style={{ fontFamily: 'var(--mono)' }}
          >
            {imageStats ? pixelPercent(imageStats) : '—'}
          </div>
        </div>
      </div>
      <div className="p-3.5 text-[12px] leading-[1.6]" style={{ color: 'var(--text-2)' }}>
        支持在顶栏切换「并排」「卷帘」和「像素差异」视角。像素差异视图中蓝色区域表示 RGBA 差值超过阈值的像素点。
      </div>
    </aside>
  );
}
