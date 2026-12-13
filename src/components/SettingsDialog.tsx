import { Button } from '@base-ui/react/button';
import { Dialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ModelPresetPanel } from './ModelPresetPanel';
import { selectedPreset, type Preferences } from '../lib/presets';
import { viewChoices, viewLabels } from '../lib/preferences';
import type { DefaultViews } from '../types/pentim';
import { ChoiceGroup } from './ChoiceGroup';
import { UpdateCheck, type useUpdater } from './UpdateCheck';

interface Props {
  updater: ReturnType<typeof useUpdater>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Preferences;
  clearCache: () => Promise<void>;
  onSave: (s: Preferences, edits: Record<string, string>, previous: Preferences) => Promise<void>;
}
const familyLabels = { text: '文本', document: '文档', table: '表格', image: '图片' };

export function SettingsDialog({ updater, open, onOpenChange, settings, onSave, clearCache }: Props) {
  const [draft, setDraft] = useState(settings);
  const initial = useRef(settings);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (settings !== initial.current && draft === initial.current && !Object.keys(edits).length) {
      initial.current = settings;
      setDraft(settings);
    }
  }, [settings, draft, edits]);
  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const active = selectedPreset(draft);
      if (!active.baseUrl.trim() || !active.model.trim()) throw new Error('请填写当前连接的接口地址和模型名称');
      await onSave(draft, edits, initial.current);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }
  function defaultChoice(k: keyof DefaultViews) {
    return (
      <div className="setting-row" key={k}>
        <strong>{familyLabels[k]}</strong>
        <ChoiceGroup
          label={familyLabels[k] + '默认视图'}
          value={draft.defaultViews[k]}
          values={viewChoices[k]}
          names={viewLabels}
          select={(value) => setDraft({ ...draft, defaultViews: { ...draft.defaultViews, [k]: value } })}
        />
      </div>
    );
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-[var(--scrim)]" />
        <Dialog.Popup className="settings-dialog">
          <header>
            <Dialog.Title>偏好设置</Dialog.Title>
            <Dialog.Close className="icon-control" aria-label="关闭设置">
              <X size={15} strokeWidth={1.75} />
            </Dialog.Close>
          </header>
          <Tabs.Root defaultValue="ai">
            <Tabs.List className="settings-tabs" aria-label="偏好分区">
              <Tabs.Tab value="ai">模型与中转</Tabs.Tab>
              <Tabs.Tab value="views">默认视图</Tabs.Tab>
              <Tabs.Tab value="appearance">外观与更新</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="ai" className="settings-panel">
              <ModelPresetPanel
                draft={draft}
                saved={settings}
                update={setDraft}
                edits={edits}
                setKey={(id, key) => setEdits(prev => {
                  const next = { ...prev };
                  if (key === undefined) delete next[id];
                  else next[id] = key;
                  return next;
                })}
                clearCache={clearCache}
              />
            </Tabs.Panel>
            <Tabs.Panel value="views" className="settings-panel">
              {(Object.keys(familyLabels) as (keyof DefaultViews)[]).map(defaultChoice)}
              <p>三至五份文本自动进入总览。Word 的页面视觉回退为原件对照。</p>
            </Tabs.Panel>
            <Tabs.Panel value="appearance" className="settings-panel">
              <ChoiceGroup
                label="外观模式"
                value={draft.theme}
                values={['system', 'light', 'dark']}
                names={{ system: '跟随系统', light: '浅色', dark: '深色' }}
                select={(theme) => setDraft({ ...draft, theme })}
              />
              <UpdateCheck updater={updater} />
            </Tabs.Panel>
          </Tabs.Root>
          {error && (
            <p role="alert" className="preset-error">
              {error}
            </p>
          )}
          <footer>
            <Dialog.Close className="control-button">取消</Dialog.Close>
            <Button className="action-primary" disabled={saving} onClick={() => void save()}>
              保存设置
            </Button>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
