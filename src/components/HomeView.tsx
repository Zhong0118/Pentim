import { ArrowLeftRight, FileText, Image as ImageIcon, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { DocumentVersion, RecentPreset } from '../types/pentim';
import { formatBytes } from '../lib/format';
import { PixelDropMark, VersionTag } from './BrandMarks';

interface HomeViewProps {
  slotA: DocumentVersion | null;
  slotB: DocumentVersion | null;
  extras: DocumentVersion[];
  compatibilityError: string | null;
  recentPresets: RecentPreset[];
  onPickSlot: (slot: 'a' | 'b' | 'extra') => void;
  onDropFiles: (slot: 'a' | 'b' | 'extra', files: FileList) => void;
  onClearSlot: (slot: 'a' | 'b' | number) => void;
  onSwapAB: () => void;
  onStartCompare: () => void;
  onLoadSamplePreset: (preset: RecentPreset) => void;
  onFillSampleSlot: (slot: 'a' | 'b' | 'extra') => void;
}

export function HomeView({
  slotA,
  slotB,
  extras,
  compatibilityError,
  recentPresets,
  onPickSlot,
  onDropFiles,
  onClearSlot,
  onSwapAB,
  onStartCompare,
  onLoadSamplePreset,
  onFillSampleSlot,
}: HomeViewProps) {
  const [dragOver, setDragOver] = useState<'a' | 'b' | null>(null);
  const validVersions = [slotA, slotB, ...extras].filter(Boolean) as DocumentVersion[];
  const canStart = Boolean(slotA && slotB && !compatibilityError);

  const renderSlot = (slot: 'a' | 'b', version: DocumentVersion | null) => {
    const isB = slot === 'b';
    const isOver = dragOver === slot;

    const card = (
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!version) onPickSlot(slot);
        }}
        onKeyDown={(e) => {
          if (!version && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onPickSlot(slot);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(slot);
        }}
        onDragLeave={() => setDragOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(null);
          if (e.dataTransfer.files.length > 0) {
            onDropFiles(slot, e.dataTransfer.files);
          }
        }}
        className={`flex h-[160px] flex-col rounded-[8px] border p-3.5 transition-colors ${
          isB ? 'pentim-slot-b' : ''
        }`}
        style={{
          background: version || isOver ? 'var(--surface-elev)' : 'var(--surface-sub)',
          borderStyle: version ? 'solid' : 'dashed',
          borderColor: isOver ? 'var(--blue)' : 'var(--border)',
          cursor: version ? 'default' : 'pointer',
        }}
      >
        <div
          className="flex items-center gap-2 text-[12px] font-semibold"
          style={{ color: 'var(--text-2)' }}
        >
          <VersionTag letter={isB ? 'B' : 'A'} accent={isB} />
          <span>{isB ? '版本 B' : '版本 A（基准）'}</span>
          {!version && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFillSampleSlot(slot);
              }}
              className={`ml-auto rounded-[4px] px-1.5 py-0.5 text-[11px] font-normal hover:bg-[var(--surface-hover)] ${
                isB ? 'mr-9' : ''
              }`}
              style={{ color: 'var(--blue-ink)' }}
            >
              填入示例
            </button>
          )}
        </div>

        {version ? (
          <div className="flex flex-1 items-center gap-3">
            <div
              className="grid h-11 w-[38px] shrink-0 place-items-center rounded-[6px] border"
              style={{
                background: 'var(--chrome)',
                borderColor: 'var(--border)',
                color: 'var(--blue-ink)',
              }}
            >
              {version.family === 'image' ? (
                <ImageIcon size={18} strokeWidth={1.75} />
              ) : (
                <FileText size={18} strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold">{version.name}</div>
              <div className="mt-0.5 truncate text-[12px]" style={{ color: 'var(--text-3)' }}>
                {version.formatLabel} · {formatBytes(version.sizeBytes)} · {version.source}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearSlot(slot);
              }}
              aria-label={`移除 ${version.name}`}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-[5px] hover:bg-[var(--surface-hover)]"
              style={{ color: 'var(--text-3)' }}
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center gap-3">
            {isB && <PixelDropMark />}
            <div>
              <div className="text-[13px] font-semibold">
                {isB ? '拖入第二个文件，或点击选择' : '拖入文件，或点击选择'}
              </div>
              <div className="mt-1 text-[12px]" style={{ color: 'var(--text-3)' }}>
                也可以按 <kbd>⌘V</kbd> 直接粘贴文本
              </div>
            </div>
          </div>
        )}
      </div>
    );

    return isB ? <div className="pentim-slot-b-wrap">{card}</div> : card;
  };

  return (
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_296px]">
      <section
        className="flex min-w-0 flex-col overflow-auto px-10 pt-7 pb-6"
        style={{ background: 'var(--surface)' }}
      >
        <div
          className="flex items-baseline justify-between gap-4 border-b pb-3.5"
          style={{ borderColor: 'var(--border-soft)' }}
        >
          <h1 className="text-[16px] font-semibold">放入版本开始比较</h1>
          <span className="text-[12px]" style={{ color: 'var(--text-3)' }}>
            按文件内容自动识别格式，支持 2–5 个版本同组对照
          </span>
        </div>

        <div className="mt-5 grid grid-cols-[1fr_30px_1fr] items-center">
          {renderSlot('a', slotA)}
          <div className="grid place-items-center">
            <button
              type="button"
              onClick={onSwapAB}
              title="交换版本 A 与版本 B"
              aria-label="交换版本 A 与版本 B"
              className="grid h-[24px] w-[24px] place-items-center rounded-[5px] border transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)]"
              style={{
                background: 'var(--surface-elev)',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }}
            >
              <ArrowLeftRight size={12} strokeWidth={1.75} />
            </button>
          </div>
          {renderSlot('b', slotB)}
        </div>

        {extras.length > 0 && (
          <div className="mt-2.5 flex flex-col gap-1.5">
            {extras.map((ver, idx) => (
              <div
                key={ver.id}
                className="flex h-10 items-center gap-2.5 rounded-[7px] border px-3"
                style={{
                  background: 'var(--surface-elev)',
                  borderColor: 'var(--border)',
                }}
              >
                <VersionTag letter={String.fromCharCode(67 + idx)} />
                <span className="truncate text-[13px] font-medium">{ver.name}</span>
                <span className="truncate text-[12px]" style={{ color: 'var(--text-3)' }}>
                  {ver.formatLabel} · {formatBytes(ver.sizeBytes)} · {ver.source}
                </span>
                <button
                  type="button"
                  onClick={() => onClearSlot(idx)}
                  aria-label={`移除 ${ver.name}`}
                  className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-[5px] hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--text-3)' }}
                >
                  <X size={14} strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}

        {compatibilityError && (
          <div
            className="mt-3 rounded-[7px] border px-3 py-2 text-[12.5px]"
            style={{
              background: 'var(--warn-bg)',
              borderColor: 'var(--warn-hl)',
              color: 'var(--warn-ink)',
            }}
          >
            {compatibilityError}
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canStart}
            onClick={onStartCompare}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-4 text-[13px] font-medium transition-transform active:scale-[0.98] disabled:cursor-default disabled:active:scale-100"
            style={{
              background: canStart ? 'var(--blue-btn)' : 'var(--btn-disabled-bg)',
              color: canStart ? '#FFFFFF' : 'var(--btn-disabled-ink)',
            }}
          >
            开始比较
          </button>

          {extras.length < 3 && (
            <button
              type="button"
              onClick={() => onPickSlot('extra')}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[12.5px] transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                background: 'var(--surface-elev)',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }}
            >
              <Plus size={14} strokeWidth={1.75} />
              <span>追加版本 {String.fromCharCode(67 + extras.length)}</span>
            </button>
          )}

          <span className="ml-auto text-[12px]" style={{ color: 'var(--text-3)' }}>
            {!slotA && !slotB
              ? '还差两个版本'
              : !slotA
                ? '还差版本 A（已追加版本保留）'
                : !slotB
                  ? '还差版本 B（已追加版本保留）'
                  : validVersions.length >= 3
                    ? `共 ${validVersions.length} 个版本，默认进入多版本总览`
                    : '以 A 为基准，标出 B 的改动'}
          </span>
        </div>

        <section className="mt-7 flex min-h-0 flex-1 flex-col">
          <div
            className="grid grid-cols-[minmax(0,1fr)_88px_88px_86px] border-b px-2.5 pb-2 text-[11.5px] font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-3)' }}
          >
            <span>快速试用与最近比较</span>
            <span>自动识别</span>
            <span>概况</span>
            <span className="text-right">来源</span>
          </div>

          {recentPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onLoadSamplePreset(preset)}
              className="grid h-[42px] w-full grid-cols-[minmax(0,1fr)_88px_88px_86px] items-center border-b px-2.5 text-[13px] transition-colors hover:bg-[var(--surface-hover)]"
              style={{ borderColor: 'var(--border-soft)' }}
            >
              <span className="truncate font-medium">{preset.title}</span>
              <span
                className="truncate text-[11.5px]"
                style={{ fontFamily: 'var(--mono)', color: 'var(--text-2)' }}
              >
                {preset.formatLabel}
              </span>
              <span className="text-[12px] tabular-nums" style={{ color: 'var(--text-2)' }}>
                {preset.countLabel}
              </span>
              <span
                className="text-right text-[12px] tabular-nums"
                style={{ color: 'var(--text-3)' }}
              >
                {preset.timeLabel}
              </span>
            </button>
          ))}
        </section>
      </section>

      <aside
        className="flex flex-col gap-5 border-l p-4"
        style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
      >
        <div>
          <h2
            className="border-b pb-2 text-[12px] font-semibold"
            style={{ borderColor: 'var(--border-soft)' }}
          >
            格式自动识别与可用视角
          </h2>
          <div className="mt-2.5 flex flex-col gap-2 text-[12px] leading-[1.5]">
            {[
              ['文本 / MD', '总览矩阵、并排对照、合并校对（已接通）'],
              ['代码文件', '逐行与词级 diff、多版本对比（已接通）'],
              ['图片', '并排查看、卷帘拉杆、像素差异（已接通）'],
              ['Word / PDF', '文本差异与排版预览（下阶段接入）'],
              ['Excel / CSV', 'CSV 文本对比已通，XLSX 表下阶段接入'],
            ].map(([name, desc]) => (
              <div key={name} className="grid grid-cols-[72px_minmax(0,1fr)] gap-2">
                <strong className="font-semibold">{name}</strong>
                <span style={{ color: 'var(--text-2)' }}>{desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2
            className="border-b pb-2 text-[12px] font-semibold"
            style={{ borderColor: 'var(--border-soft)' }}
          >
            常用快捷键
          </h2>
          <div className="mt-2 flex flex-col gap-1.5 text-[12px]" style={{ color: 'var(--text-2)' }}>
            <div className="flex items-center justify-between">
              <span>从剪贴板填入下一版本</span>
              <kbd>⌘V</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>打开本地文件</span>
              <kbd>⌘O</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>新建原生标签页比较</span>
              <kbd>⌘T</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>打开偏好设置</span>
              <kbd>⌘,</kbd>
            </div>
          </div>
        </div>

        <p
          className="mt-auto border-t pt-3 text-[11.5px] leading-[1.6]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-3)' }}
        >
          文件均在本机解析与比对；仅在手动点击解读时，才按设置发送选中片段至指定模型接口。
        </p>
      </aside>
    </main>
  );
}
