import { Menu } from '@base-ui/react/menu';
import { Switch } from '@base-ui/react/switch';
import { ArrowLeftRight, Check, ChevronDown } from 'lucide-react';
import type { DocumentVersion, OverviewResult, TextCompareMode } from '../types/pentim';
import { formatBytes } from '../lib/format';
import { VersionTag, versionLetter } from './BrandMarks';

interface VersionPickerProps {
  versions: DocumentVersion[];
  selectedId: string;
  otherId?: string;
  accent?: boolean;
  label: string;
  onSelect: (id: string) => void;
}

function VersionPicker({
  versions,
  selectedId,
  otherId,
  accent = false,
  label,
  onSelect,
}: VersionPickerProps) {
  const current = versions.find((v) => v.id === selectedId) ?? versions[0];
  const canPick = versions.length > 2;
  const letter = versionLetter(versions, current.id);

  if (!canPick) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <VersionTag letter={letter} accent={accent} />
        <span className="min-w-0 shrink truncate text-[12.5px] font-semibold">
          {current.name}
        </span>
        <span
          className="min-w-0 shrink-[2] truncate text-[12px]"
          style={{ color: 'var(--text-3)' }}
        >
          {current.source}
        </span>
      </div>
    );
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`${label}版本：${current.name}，点击更换`}
        className="inline-flex h-7 max-w-full min-w-0 items-center gap-2 rounded-[6px] px-1.5 transition-colors hover:bg-[var(--surface-hover)]"
      >
        <VersionTag letter={letter} accent={accent} />
        <span className="min-w-0 shrink truncate text-[12.5px] font-semibold">
          {current.name}
        </span>
        <span
          className="hidden min-w-0 shrink-[2] truncate text-[12px] lg:inline"
          style={{ color: 'var(--text-3)' }}
        >
          {current.source}
        </span>
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          className="shrink-0"
          style={{ color: 'var(--text-3)' }}
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="z-30">
          <Menu.Popup
            className="min-w-[264px] rounded-[9px] p-1"
            style={{
              background: 'var(--surface-elev)',
              boxShadow: 'var(--shadow-menu)',
            }}
          >
            <div
              className="px-2.5 py-1.5 text-[11px] font-medium"
              style={{ color: 'var(--text-3)' }}
            >
              选择{label}版本
            </div>
            {versions.map((ver) => {
              const isSelected = ver.id === selectedId;
              const isOther = ver.id === otherId;
              return (
                <Menu.Item
                  key={ver.id}
                  onClick={() => onSelect(ver.id)}
                  className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-[12.5px] outline-none data-[highlighted]:bg-[var(--blue-tint)]"
                >
                  <span className="inline-grid w-3.5 shrink-0 place-items-center">
                    {isSelected && (
                      <Check size={13} strokeWidth={2} style={{ color: 'var(--blue)' }} />
                    )}
                  </span>
                  <VersionTag letter={versionLetter(versions, ver.id)} accent={isSelected && accent} />
                  <span className="truncate font-medium">{ver.name}</span>
                  <span
                    className="ml-auto shrink-0 pl-2 text-[11.5px]"
                    style={{ color: 'var(--text-3)' }}
                  >
                    {isOther ? '另一侧（选中交换）' : ver.source}
                  </span>
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

interface VersionBarProps {
  mode: TextCompareMode | 'image';
  versions: DocumentVersion[];
  leftId: string;
  rightId: string;
  baseId: string;
  overview?: OverviewResult | null;
  onlyChanged: boolean;
  onToggleOnlyChanged: (checked: boolean) => void;
  onSelectLeft: (id: string) => void;
  onSelectRight: (id: string) => void;
  onSelectBase: (id: string) => void;
  onSwap: () => void;
  onJumpPairFromOverview: (otherId: string) => void;
}

export function VersionBar({
  mode,
  versions,
  leftId,
  rightId,
  baseId,
  overview,
  onlyChanged,
  onToggleOnlyChanged,
  onSelectLeft,
  onSelectRight,
  onSelectBase,
  onSwap,
  onJumpPairFromOverview,
}: VersionBarProps) {
  if (mode === 'ov' && overview) {
    return (
      <div
        className="flex h-[38px] shrink-0 items-center gap-2 border-b px-3.5"
        style={{ background: 'var(--surface-sub)', borderColor: 'var(--border)' }}
      >
        <span className="shrink-0 text-[12px]" style={{ color: 'var(--text-3)' }}>
          基准
        </span>
        <div className="min-w-0 shrink">
          <VersionPicker
            versions={versions}
            selectedId={baseId}
            label="基准"
            onSelect={onSelectBase}
          />
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
          {overview.otherIds.map((vid, idx) => {
            const ver = versions.find((v) => v.id === vid);
            if (!ver) return null;
            const cnt = overview.perVersionChangeCount[vid] ?? 0;
            const isFirst = idx === 0;
            return (
              <button
                key={vid}
                type="button"
                onClick={() => onJumpPairFromOverview(vid)}
                title={`进入 ${versionLetter(versions, baseId)} ↔ ${versionLetter(versions, vid)} 并排对照`}
                className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-[5px] border px-2 pl-1.5 text-[12px] transition-colors hover:bg-[var(--blue-tint)] ${
                  isFirst ? 'pentim-step-corner-sm pr-4' : ''
                }`}
                style={{
                  background: 'var(--surface-elev)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-2)',
                }}
              >
                <VersionTag letter={versionLetter(versions, vid)} accent={isFirst} />
                <span className="max-w-[120px] truncate">{ver.name}</span>
                <span
                  className="text-[11px] tabular-nums"
                  style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}
                >
                  {cnt} 处
                </span>
              </button>
            );
          })}
        </div>

        <label
          className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 text-[12px] select-none"
          style={{ color: 'var(--text-2)' }}
        >
          <Switch.Root
            checked={onlyChanged}
            onCheckedChange={onToggleOnlyChanged}
            className="relative inline-flex h-[16px] w-[28px] shrink-0 items-center rounded-full transition-colors"
            style={{
              background: onlyChanged ? 'var(--blue)' : 'var(--border)',
            }}
          >
            <Switch.Thumb
              className="block h-3 w-3 rounded-full bg-white shadow transition-transform"
              style={{
                transform: onlyChanged ? 'translateX(14px)' : 'translateX(2px)',
              }}
            />
          </Switch.Root>
          <span className="whitespace-nowrap">只看改动行</span>
        </label>
      </div>
    );
  }

  if (mode === 'uni') {
    const others = versions.filter((v) => v.id !== leftId);
    return (
      <div
        className="pentim-step-corner flex h-[38px] shrink-0 items-center gap-2.5 border-b px-3.5"
        style={{ background: 'var(--surface-sub)', borderColor: 'var(--border)' }}
      >
        <VersionPicker
          versions={versions}
          selectedId={leftId}
          otherId={rightId}
          label="左侧"
          onSelect={onSelectLeft}
        />
        <button
          type="button"
          onClick={onSwap}
          title="交换左右版本"
          aria-label="交换左右版本"
          className="inline-grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[5px] border transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] active:scale-95"
          style={{
            background: 'var(--surface-elev)',
            borderColor: 'var(--border)',
            color: 'var(--text-2)',
          }}
        >
          <ArrowLeftRight size={12} strokeWidth={1.75} />
        </button>
        <VersionPicker
          versions={versions}
          selectedId={rightId}
          otherId={leftId}
          accent
          label="右侧"
          onSelect={onSelectRight}
        />
        {versions.length > 2 && (
          <div className="ml-auto flex shrink-0 items-center gap-1 pr-4">
            {others.map((v) => {
              const active = v.id === rightId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectRight(v.id)}
                  className="grid h-5 w-5 place-items-center rounded-[4px] text-[11px] font-medium"
                  style={{
                    fontFamily: 'var(--mono)',
                    background: active ? 'var(--surface-elev)' : 'transparent',
                    color: active ? 'var(--blue-ink)' : 'var(--text-3)',
                    boxShadow: active ? 'inset 0 0 0 1px var(--blue)' : 'none',
                  }}
                >
                  {versionLetter(versions, v.id)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Split & Image modes: 2-column header with centered swap button
  const leftVer = versions.find((v) => v.id === leftId) ?? versions[0];
  const rightVer = versions.find((v) => v.id === rightId) ?? versions[1];
  const others = versions.filter((v) => v.id !== leftId);

  return (
    <div
      className="relative grid h-[38px] shrink-0 grid-cols-2 border-b"
      style={{ background: 'var(--surface-sub)', borderColor: 'var(--border)' }}
    >
      <div className="flex h-full min-w-0 items-center gap-2 px-3.5">
        <VersionPicker
          versions={versions}
          selectedId={leftVer.id}
          otherId={rightVer.id}
          label="左侧"
          onSelect={onSelectLeft}
        />
        {mode === 'image' && (
          <span
            className="ml-auto shrink-0 text-[11.5px] tabular-nums"
            style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}
          >
            {formatBytes(leftVer.sizeBytes)}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={onSwap}
        title="交换左右版本"
        aria-label="交换左右版本"
        className="absolute top-1/2 left-1/2 z-10 inline-grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[5px] border transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] active:scale-95"
        style={{
          background: 'var(--surface-elev)',
          borderColor: 'var(--border)',
          color: 'var(--text-2)',
        }}
      >
        <ArrowLeftRight size={12} strokeWidth={1.75} />
      </button>

      <div
        className="pentim-step-corner flex h-full min-w-0 items-center gap-2 border-l pr-5 pl-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <VersionPicker
          versions={versions}
          selectedId={rightVer.id}
          otherId={leftVer.id}
          accent
          label="右侧"
          onSelect={onSelectRight}
        />
        {mode === 'image' ? (
          <span
            className="ml-auto shrink-0 pr-2 text-[11.5px] tabular-nums"
            style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}
          >
            {formatBytes(rightVer.sizeBytes)}
          </span>
        ) : (
          versions.length > 2 && (
            <div className="ml-auto flex shrink-0 items-center gap-1 pr-2">
              {others.map((v) => {
                const active = v.id === rightId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectRight(v.id)}
                    className="grid h-5 w-5 place-items-center rounded-[4px] text-[11px] font-medium"
                    style={{
                      fontFamily: 'var(--mono)',
                      background: active ? 'var(--surface-elev)' : 'transparent',
                      color: active ? 'var(--blue-ink)' : 'var(--text-3)',
                      boxShadow: active ? 'inset 0 0 0 1px var(--blue)' : 'none',
                    }}
                  >
                    {versionLetter(versions, v.id)}
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
