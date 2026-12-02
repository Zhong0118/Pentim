import { ArrowLeft, ChevronDown, ChevronUp, PanelRight, Plus, Settings } from 'lucide-react';
import { BrandStepIcon } from './BrandMarks';
import { ChoiceGroup } from './ChoiceGroup';
import { viewChoices, viewLabels } from '../lib/preferences';
import type { Comparison } from '../workspace/useComparison';

interface Props {
  comparison: Comparison;
  inTauri: boolean;
  fromFolder: boolean;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onNew: () => void;
  onBack: () => void;
  onSettings: () => void;
}
function Modes({ c }: { c: Comparison }) {
  switch (c.activeFamily) {
    case 'text':
      return (
        <ChoiceGroup
          label="文本视图"
          values={c.versions.length > 2 ? ['ov', 'split', 'uni'] : viewChoices.text}
          names={viewLabels}
          value={c.textMode}
          select={c.changeTextMode}
        />
      );
    case 'image':
      return (
        <ChoiceGroup
          label="图片视图"
          values={viewChoices.image}
          names={viewLabels}
          value={c.imageMode}
          select={c.setImageMode}
        />
      );
    case 'table':
      return (
        <ChoiceGroup
          label="表格视图"
          values={['aligned', 'address', 'plain']}
          names={viewLabels}
          value={c.textMode === 'uni' ? 'plain' : c.byAddress ? 'address' : 'aligned'}
          select={(mode) => {
            if (mode !== 'plain') c.setByAddress(mode === 'address');
            c.changeTextMode(mode === 'plain' ? 'uni' : 'split');
          }}
        />
      );
    default:
      return (
        <ChoiceGroup
          label="文档视图"
          values={c.activeFamily === 'word' ? ['original', 'body'] : viewChoices.document}
          names={viewLabels}
          value={c.sourceMode}
          select={c.setSourceMode}
        />
      );
  }
}
export function Toolbar({
  comparison: c,
  inTauri,
  fromFolder,
  inspectorOpen,
  onToggleInspector,
  onNew,
  onBack,
  onSettings,
}: Props) {
  return (
    <header className="workspace-toolbar" data-tauri-drag-region data-native={inTauri}>
      <div className="toolbar-left">
        <BrandStepIcon />
        <strong className="brand-title">Pentim · 叠迹</strong>
        {c.view !== 'home' && (
          <>
            <span className="format-badge">{c.view === 'folder' ? '文件夹' : c.mixedBody ? '纯文本' : c.versions[0]?.formatLabel}</span>
            {fromFolder && (
              <button onClick={onBack}>
                <ArrowLeft size={14} strokeWidth={1.75} />
                返回文件夹
              </button>
            )}
            <button onClick={onNew}>
              <Plus size={14} strokeWidth={1.75} />
              新比较
            </button>
          </>
        )}
      </div>
      <div className="justify-self-center">{c.view === 'compare' && <Modes c={c} />}</div>
      <div className="toolbar-actions">
        {c.view === 'compare' && c.pagerInfo.show && (
          <div className="diff-stepper">
            <button
              className="icon-control"
              disabled={!c.pagerInfo.canPrev}
              onClick={() => c.stepChange(-1)}
              aria-label="上一处变化"
            >
              <ChevronUp size={15} strokeWidth={1.75} />
            </button>
            <span>{c.pagerInfo.text}</span>
            <button
              className="icon-control"
              disabled={!c.pagerInfo.canNext}
              onClick={() => c.stepChange(1)}
              aria-label="下一处变化"
            >
              <ChevronDown size={15} strokeWidth={1.75} />
            </button>
          </div>
        )}
        <button
          className="icon-control"
          onClick={onToggleInspector}
          aria-pressed={inspectorOpen}
          aria-label={c.view === 'compare' ? '显示或隐藏审阅边栏' : '显示或隐藏信息边栏'}
        >
          <PanelRight size={16} strokeWidth={1.75} />
        </button>
        <button className="icon-control" aria-label="偏好设置" title="偏好设置（⌘,）" onClick={onSettings}>
          <Settings size={16} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
