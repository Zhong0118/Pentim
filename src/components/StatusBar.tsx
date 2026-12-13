import { History } from 'lucide-react';
import type { ThemePref } from '../types/pentim';
import { PixelMiniMark } from './BrandMarks';

interface StatusBarProps {
  leftPrimary: string;
  leftSecondary: string;
  hintText?: string;
  onTimeline?: () => void;
  showAppendPrompt: boolean;
  onAppendVersion?: () => void;
  resolvedTheme: 'light' | 'dark';
  themePref: ThemePref;
  onCycleTheme: () => void;
}

export function StatusBar({
  leftPrimary,
  leftSecondary,
  hintText, onTimeline,
  showAppendPrompt,
  onAppendVersion,
  resolvedTheme,
  themePref,
  onCycleTheme,
}: StatusBarProps) {
  const themeLabel =
    themePref === 'system'
      ? `外观：跟随系统（${resolvedTheme === 'dark' ? '深色' : '浅色'}）`
      : themePref === 'dark'
        ? '外观：深色'
        : '外观：浅色';

  return (
    <footer
      className="flex h-7 shrink-0 items-center gap-3.5 border-t px-3.5 text-[11.5px] select-none"
      style={{
        background: 'var(--chrome)',
        borderColor: 'var(--border)',
        color: 'var(--text-3)',
      }}
    >
      <span className="truncate" title={leftPrimary} aria-live="polite">
        <strong className="font-medium" style={{ color: 'var(--text-2)' }}>
          {leftPrimary}
        </strong>
      </span>
      <span className="truncate tabular-nums">{leftSecondary}</span>
      {hintText && <span className="hidden truncate md:inline">{hintText}</span>}

      <div className="ml-auto flex shrink-0 items-center gap-2.5">
        {onTimeline && <button className="link-button" onClick={onTimeline}><History size={14} strokeWidth={1.75}/>版本时间线</button>}
        {showAppendPrompt && onAppendVersion && (
          <button
            type="button"
            onClick={onAppendVersion}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-1.5 py-0.5 transition-colors hover:bg-[var(--surface-hover)]"
            style={{ color: 'var(--text-2)' }}
          >
            <PixelMiniMark />
            <span>追加版本</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCycleTheme}
          title="点击切换外观（跟随系统 / 浅色 / 深色）"
          className="inline-flex h-5 items-center rounded-[4px] px-1.5 text-[11px] transition-colors hover:bg-[var(--surface-hover)]"
          style={{
            background: 'var(--surface-elev)',
            boxShadow: 'inset 0 0 0 1px var(--border)',
            color: 'var(--text-2)',
          }}
        >
          {themeLabel}
        </button>
      </div>
    </footer>
  );
}
