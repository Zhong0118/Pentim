import { Menu } from '@base-ui/react/menu';
import { Switch } from '@base-ui/react/switch';
import { ArrowLeftRight, Check, ChevronDown } from 'lucide-react';
import type { DocumentVersion, OverviewResult, TextCompareMode } from '../types/pentim';
import { FileLabel } from './FileLabel';
import { OriginalButton } from './original/OriginalButton';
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
  const tracking = current.path && versions.length === 2 && versions[0].path === versions[1].path;
  const canPick = versions.length > 2;
  const letter = versionLetter(versions, current.id);

  if (!canPick) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <VersionTag letter={letter} accent={accent} />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
          <FileLabel name={current.name} path={current.path ?? current.displayPath}/>
        </span>
        <span
          title={current.source}
          className="max-w-[30%] shrink-0 truncate text-[12px]"
          style={{ color: 'var(--text-3)' }}
        >
          {tracking ? current === versions[0] ? '导入快照' : '跟踪修改' : current.source}
        </span>
      </div>
    );
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`${label}版本：${current.name}，点击更换`}
        className="inline-flex h-7 max-w-full min-w-0 flex-1 items-center gap-2 rounded-[6px] px-1.5 transition-colors hover:bg-[var(--surface-hover)]"
      >
        <VersionTag letter={letter} accent={accent} />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
          <FileLabel name={current.name} path={current.path ?? current.displayPath}/>
        </span>
        <span
          className="hidden max-w-[30%] shrink-0 truncate text-[12px] lg:inline"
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
            className="w-[290px] rounded-[9px] p-1"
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
                  <span className="min-w-0 flex-1 font-medium"><FileLabel name={ver.name} path={ver.path ?? ver.displayPath}/></span>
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
  preview: (id: string) => void;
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
  preview,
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
                <span className="max-w-[120px] min-w-0"><FileLabel name={ver.name} path={ver.path ?? ver.displayPath}/></span>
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

        <OriginalButton preview={() => preview(baseId)} version={versions.find(v => v.id === baseId)!} label="基准"/>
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
              className="block h-3 w-3 rounded-full bg-[var(--on-blue)] shadow transition-transform"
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

  const leftVer = versions.find((v) => v.id === leftId) ?? versions[0];
  const rightVer = versions.find((v) => v.id === rightId) ?? versions[1];
  const unified = mode === 'uni';
  const snapshot = (v: DocumentVersion) => !!v.snapshot || !!v.path && versions.slice(versions.indexOf(v) + 1).some(other => other.path === v.path);
  const leftPicker = (
    <VersionPicker versions={versions} selectedId={leftVer.id} otherId={rightVer.id} label="左侧" onSelect={onSelectLeft} />
  );
  const rightPicker = (
    <VersionPicker versions={versions} selectedId={rightVer.id} otherId={leftVer.id} label="右侧" accent onSelect={onSelectRight} />
  );
  const swap = (
    <button
      type="button"
      onClick={onSwap}
      title="交换左右版本"
      aria-label="交换左右版本"
      className={`inline-grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[5px] border transition-colors hover:text-[var(--blue)] active:scale-95 ${
        unified ? '' : 'absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2'
      }`}
      style={{ background: 'var(--surface-elev)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
    >
      <ArrowLeftRight size={12} strokeWidth={1.75} />
    </button>
  );
  const shortcuts = versions.length > 2 && (
    <div role="group" aria-label="切换对照版本" className="flex shrink-0 items-center gap-1">
      <span className="text-[11px] text-[var(--text-3)]">对照</span>
      {versions.filter(v => v.id !== leftVer.id).map(v => {
        const letter = versionLetter(versions, v.id);
        return (
          <button key={v.id} type="button" aria-pressed={v.id === rightVer.id}
            aria-label={`切换到版本 ${letter}`} title={v.path ?? v.displayPath ?? v.name}
            className="grid h-5 w-5 place-items-center rounded-[4px] text-[11px] font-medium text-[var(--text-3)] hover:bg-[var(--surface-hover)] aria-pressed:bg-[var(--surface-elev)] aria-pressed:text-[var(--blue-ink)] aria-pressed:inset-ring aria-pressed:inset-ring-[var(--blue)]"
            style={{ fontFamily: 'var(--mono)' }} onClick={() => onSelectRight(v.id)}>
            {letter}
          </button>
        );
      })}
    </div>
  );
  const barStyle = { background: 'var(--surface-sub)', borderColor: 'var(--border)' };

  if (unified) {
    return (
      <div className="pentim-step-corner flex h-[38px] shrink-0 items-center gap-2.5 border-b pl-3.5 pr-5" style={barStyle}>
        {leftPicker}
        <OriginalButton preview={() => preview(leftVer.id)} snapshot={snapshot(leftVer)} version={leftVer} label="左侧"/>
        {swap}
        {rightPicker}
        <OriginalButton preview={() => preview(rightVer.id)} snapshot={snapshot(rightVer)} version={rightVer} label="右侧"/>
        {shortcuts}
      </div>
    );
  }

  return (
    <div className="relative grid h-[38px] shrink-0 grid-cols-2 border-b" style={barStyle}>
      <div className="flex h-full min-w-0 items-center gap-2 pl-3.5 pr-5">
        {leftPicker}
        <OriginalButton preview={() => preview(leftVer.id)} snapshot={snapshot(leftVer)} version={leftVer} label="左侧"/>
        {mode === 'image' && (
          <span className="ml-auto shrink-0 text-[11.5px] tabular-nums"
            style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}>
            {formatBytes(leftVer.sizeBytes)}
          </span>
        )}
      </div>
      {swap}
      <div className="pentim-step-corner flex h-full min-w-0 items-center gap-2 border-l px-5"
        style={{ borderColor: 'var(--border)' }}>
        {rightPicker}
        {mode === 'image' && (
          <span className="ml-auto shrink-0 pr-2 text-[11.5px] tabular-nums"
            style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}>
            {formatBytes(rightVer.sizeBytes)}
          </span>
        )}
        {shortcuts}
        <OriginalButton preview={() => preview(rightVer.id)} snapshot={snapshot(rightVer)} version={rightVer} label="右侧"/>
      </div>
    </div>
  );
}
