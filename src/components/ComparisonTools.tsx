import { shortcut } from '../lib/platform';
import { Popover } from '@base-ui/react/popover';
import { Switch } from '@base-ui/react/switch';
import { Search, SlidersHorizontal, ChevronUp, ChevronDown, X } from 'lucide-react';
import type { Comparison } from '../workspace/useComparison';
import type { useDiffSearch } from '../workspace/useDiffSearch';

type Find = ReturnType<typeof useDiffSearch>;
export function FindBar({ find: f }: { find: Find }) {
  return (
    <div role="search" aria-label="差异内搜索" className="diff-find">
      <Search size={15} />
      <input
        ref={f.input}
        type="search"
        aria-label="搜索差异"
        placeholder="搜索差异"
        value={f.query}
        onChange={(e) => f.setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            f.step(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <output>
        {f.position + 1} / {f.count}
      </output>
      <button aria-label="上一项匹配" disabled={!f.count} onClick={() => f.step(-1)}>
        <ChevronUp size={14} />
      </button>
      <button aria-label="下一项匹配" disabled={!f.count} onClick={() => f.step(1)}>
        <ChevronDown size={14} />
      </button>
      <button aria-label="关闭搜索" onClick={f.close}>
        <X size={14} />
      </button>
    </div>
  );
}
function Toggle({ label, checked, set }: { label: string; checked: boolean; set: (v: boolean) => void }) {
  return (
    <label className="filter-switch">
      <Switch.Root checked={checked} onCheckedChange={set}>
        <Switch.Thumb />
      </Switch.Root>
      {label}
    </label>
  );
}
export function ComparisonTools({ c, find }: { c: Comparison; find: Find }) {
  const tune =
    c.activeFamily === 'text' ||
    c.activeFamily === 'table' ||
    c.sourceMode === 'body';
  return (
    <div className="comparison-tools">
      <button className="picker-trigger" onClick={find.show} aria-label={'差异内搜索（' + shortcut + 'F）'}>
        <Search size={14} />
        搜索
      </button>
      {tune && (
        <Popover.Root>
          <Popover.Trigger className="picker-trigger">
            <SlidersHorizontal size={14} />
            比对选项
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="top" align="end" sideOffset={6} className="z-30">
              <Popover.Popup className="picker-menu tune-menu">
                <Toggle label="忽略空白差异" checked={c.options.ignoreSpace} set={c.setIgnoreSpace} />
                <Toggle label="忽略大小写" checked={c.options.ignoreCase} set={c.setIgnoreCase} />
                {(c.activeFamily !== 'table' || c.tableText) && (
                  <Toggle label="只看改动行" checked={c.changedLinesOnly} set={c.setChangedLinesOnly} />
                )}
                {(c.activeFamily === 'table' ? !!c.tableText : c.textMode === 'split') && (
                  <Toggle label="左右同步滚动" checked={c.syncScroll} set={c.setSyncScroll} />
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}
