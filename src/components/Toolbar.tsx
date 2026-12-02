import { isPagedFormat } from '../lib/format';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FilePlus2,
  PanelRight,
  Plus,
  Settings,
} from 'lucide-react';
import type { FormatFamily, ImageCompareMode, TextCompareMode } from '../types/pentim';
import { BrandStepIcon } from './BrandMarks';

interface ToolbarProps {
  view: 'home' | 'compare';
  inTauri: boolean;
  folderHome: boolean;
  formatLabel: string;
  formatFamily: FormatFamily;
  versionCount: number;
  textMode: TextCompareMode;
  imageMode: ImageCompareMode;
  onTextModeChange: (mode: TextCompareMode) => void;
  onImageModeChange: (mode: ImageCompareMode) => void;
  pagerText: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  showPager: boolean;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onNewCompare: () => void;
  onOpenFiles: () => void;
  onPasteClipboard: () => void;
  onOpenSettings: () => void;
}

export function Toolbar({
  view,
  inTauri, folderHome,
  formatLabel,
  formatFamily,
  versionCount,
  textMode,
  imageMode,
  onTextModeChange,
  onImageModeChange,
  pagerText,
  canPrev,
  canNext,
  onPrev,
  onNext,
  showPager,
  inspectorOpen,
  onToggleInspector,
  onNewCompare,
  onOpenFiles,
  onPasteClipboard,
  onOpenSettings,
}: ToolbarProps) {
  return (
    <header
      data-tauri-drag-region
      className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b px-3.5 select-none"
      style={{
        background: 'var(--chrome)',
        borderColor: 'var(--border)',
        paddingLeft: inTauri ? '78px' : '14px',
      }}
    >
      {/* Left: Brand & contextual entry */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold">
          <BrandStepIcon size={16} />
          <span>Pentim · 叠迹</span>
        </div>

        {view === 'compare' && (
          <>
            <span className="h-3.5 w-px shrink-0" style={{ background: 'var(--border)' }} />
            <span
              className="whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[11px]"
              style={{
                fontFamily: 'var(--mono)',
                background: 'var(--seg-bg)',
                color: 'var(--text-2)',
              }}
            >
              {formatLabel}
            </span>
            <button
              type="button"
              onClick={onNewCompare}
              title="返回起步页 / 新比较（⌘N）"
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-[12.5px] transition-colors hover:bg-[var(--surface-hover)] active:scale-[0.97]"
              style={{ color: 'var(--text-2)' }}
            >
              <Plus size={15} strokeWidth={1.75} />
              <span>新比较</span>
            </button>
          </>
        )}
      </div>

      {/* Center: Segmented mode switcher */}
      <div className="flex justify-center">
        {view === 'home' ? (
          <span className="text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            新比较窗口
          </span>
        ) : isPagedFormat(formatFamily) ? (
          <span className="text-[12.5px] text-[var(--text-2)]">逐页对照</span>
        ) : formatFamily === 'image' ? (
          <ToggleGroup
            value={[imageMode]}
            onValueChange={(next) => {
              const first = next[0] as ImageCompareMode | undefined;
              if (first) onImageModeChange(first);
            }}
            aria-label="图片比较视角"
            className="inline-flex gap-0.5 rounded-[7px] p-0.5"
            style={{ background: 'var(--seg-bg)' }}
          >
            {(
              [
                ['split', '并排'],
                ['curtain', '卷帘'],
                ['pixel', '像素差异'],
              ] as const
            ).map(([val, label]) => (
              <Toggle
                key={val}
                value={val}
                className="inline-flex h-6 items-center rounded-[5px] px-3 text-[12.5px] transition-colors data-[pressed]:font-medium"
                style={{
                  background: imageMode === val ? 'var(--surface-elev)' : 'transparent',
                  color: imageMode === val ? 'var(--text)' : 'var(--text-2)',
                  boxShadow: imageMode === val ? 'var(--shadow-sm)' : 'none',
                }}
              >
                {label}
              </Toggle>
            ))}
          </ToggleGroup>
        ) : (
          <ToggleGroup
            value={[textMode]}
            onValueChange={(next) => {
              const first = next[0] as TextCompareMode | undefined;
              if (first) onTextModeChange(first);
            }}
            aria-label="文档比较视图"
            className="inline-flex gap-0.5 rounded-[7px] p-0.5"
            style={{ background: 'var(--seg-bg)' }}
          >
            {versionCount >= 3 && formatFamily !== 'table' && (
              <Toggle
                value="ov"
                className="inline-flex h-6 items-center rounded-[5px] px-3 text-[12.5px] transition-colors data-[pressed]:font-medium"
                style={{
                  background: textMode === 'ov' ? 'var(--surface-elev)' : 'transparent',
                  color: textMode === 'ov' ? 'var(--text)' : 'var(--text-2)',
                  boxShadow: textMode === 'ov' ? 'var(--shadow-sm)' : 'none',
                }}
              >
                总览
              </Toggle>
            )}
            <Toggle
              value="split"
              className="inline-flex h-6 items-center rounded-[5px] px-3 text-[12.5px] transition-colors data-[pressed]:font-medium"
              style={{
                background: textMode === 'split' ? 'var(--surface-elev)' : 'transparent',
                color: textMode === 'split' ? 'var(--text)' : 'var(--text-2)',
                boxShadow: textMode === 'split' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              {formatFamily === 'table' ? '单元格表' : '并排'}
            </Toggle>
            <Toggle
              value="uni"
              className="inline-flex h-6 items-center rounded-[5px] px-3 text-[12.5px] transition-colors data-[pressed]:font-medium"
              style={{
                background: textMode === 'uni' ? 'var(--surface-elev)' : 'transparent',
                color: textMode === 'uni' ? 'var(--text)' : 'var(--text-2)',
                boxShadow: textMode === 'uni' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              {formatFamily === 'table' ? '纯文本' : '合并校对'}
            </Toggle>
          </ToggleGroup>
        )}
      </div>

      {/* Right: Actions / Pager / Inspector / Settings */}
      <div className="flex items-center justify-end gap-2">
        {view === 'home' ? (
          <>
            <button
              type="button"
              onClick={onOpenFiles}
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] transition-colors hover:bg-[var(--surface-hover)] active:scale-[0.97]"
              style={{ color: 'var(--text-2)' }}
            >
              <FilePlus2 size={15} strokeWidth={1.75} />
              <span>{folderHome ? '打开文件夹' : '打开文件'}</span>
            </button>
            {!folderHome && <button
              type="button"
              onClick={onPasteClipboard}
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] transition-colors hover:bg-[var(--surface-hover)] active:scale-[0.97]"
              style={{ color: 'var(--text-2)' }}
            >
              <ClipboardPaste size={15} strokeWidth={1.75} />
              <span>粘贴文本</span>
            </button>}
          </>
        ) : (
          <>
            {showPager && (
              <div
                className="inline-flex h-7 items-center overflow-hidden rounded-[6px]"
                style={{
                  background: 'var(--surface-elev)',
                  boxShadow: 'inset 0 0 0 1px var(--border)',
                }}
              >
                <button
                  type="button"
                  disabled={!canPrev}
                  onClick={onPrev}
                  title="上一处变化（⌥↑）"
                  aria-label="上一处变化"
                  className="inline-grid h-full place-items-center px-1.5 hover:bg-[var(--surface-hover)] disabled:cursor-default disabled:opacity-40"
                  style={{ color: 'var(--text-2)' }}
                >
                  <ChevronUp size={14} strokeWidth={1.75} />
                </button>
                <span
                  className="inline-flex h-full min-w-[48px] items-center justify-center border-x px-2 text-[12px] font-medium tabular-nums"
                  style={{
                    fontFamily: 'var(--mono)',
                    borderColor: 'var(--border-soft)',
                    color: 'var(--text)',
                  }}
                >
                  {pagerText}
                </span>
                <button
                  type="button"
                  disabled={!canNext}
                  onClick={onNext}
                  title="下一处变化（⌥↓）"
                  aria-label="下一处变化"
                  className="inline-grid h-full place-items-center px-1.5 hover:bg-[var(--surface-hover)] disabled:cursor-default disabled:opacity-40"
                  style={{ color: 'var(--text-2)' }}
                >
                  <ChevronDown size={14} strokeWidth={1.75} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleInspector}
              aria-pressed={inspectorOpen}
              aria-label="显示或隐藏审阅边栏"
              title="显示或隐藏审阅边栏"
              className="inline-grid h-7 w-7 place-items-center rounded-[6px] transition-colors active:scale-[0.97]"
              style={{
                background: inspectorOpen ? 'var(--blue-tint)' : 'transparent',
                color: inspectorOpen ? 'var(--blue-ink)' : 'var(--text-2)',
              }}
            >
              <PanelRight size={15} strokeWidth={1.75} />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="偏好设置"
          title="偏好设置（⌘,）"
          className="inline-grid h-7 w-7 place-items-center rounded-[6px] transition-colors hover:bg-[var(--surface-hover)] active:scale-[0.97]"
          style={{ color: 'var(--text-2)' }}
        >
          <Settings size={15} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
