import { Button } from '@base-ui/react/button';
import { Dialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { askModel } from '../lib/ai';
import { activeModel, viewChoices, viewLabels } from '../lib/preferences';
import type { AppSettings, DefaultViews, ProviderConfig } from '../types/pentim';
import { ChoiceGroup } from './ChoiceGroup';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: AppSettings;
  clearCache: () => Promise<void>;
  onSave: (s: AppSettings) => void;
}
const familyLabels = { text: '文本', document: '文档', table: '表格', image: '图片' };

export function SettingsDialog({ open, onOpenChange, settings, onSave, clearCache }: Props) {
  const [draft, setDraft] = useState(settings);
  const [probe, setProbe] = useState('');
  const request = useRef(0);
  const config = draft.providers[draft.provider];
  function update(value: AppSettings) {
    request.current++;
    setProbe('');
    setDraft(value);
  }
  function edit(patch: Partial<ProviderConfig>) {
    update({ ...draft, providers: { ...draft.providers, [draft.provider]: { ...config, ...patch } } });
  }
  async function testConnection() {
    const id = ++request.current;
    setProbe('正在测试…');
    try {
      await askModel(activeModel(draft), 'Reply with OK.', true);
      if (id === request.current) setProbe('连接成功 · 模型已回复');
    } catch (err) {
      if (id === request.current) setProbe(err instanceof Error ? err.message : String(err));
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
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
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
              <Tabs.Tab value="appearance">外观</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="ai" className="settings-panel">
              <ChoiceGroup
                label="模型提供方"
                value={draft.provider}
                values={['claude', 'openai', 'ollama']}
                names={{ claude: 'Claude', openai: 'OpenAI / 中转', ollama: '本地 Ollama' }}
                select={(provider) => update({ ...draft, provider })}
              />
              <label>
                接口地址（Base URL）
                <input
                  value={config.baseUrl}
                  placeholder="https://…"
                  onChange={(e) => edit({ baseUrl: e.target.value })}
                />
              </label>
              <label>
                模型名称
                <input
                  value={config.model}
                  placeholder="输入服务商提供的模型名"
                  onChange={(e) => edit({ model: e.target.value })}
                />
              </label>
              <label>
                API Key（仅存本机）
                <input
                  type="password"
                  autoComplete="off"
                  value={config.apiKey}
                  placeholder="输入密钥"
                  onChange={(e) => edit({ apiKey: e.target.value })}
                />
              </label>
              {draft.provider === 'claude' && (
                <div className="setting-row">
                  <strong>认证方式</strong>
                  <ChoiceGroup
                    label="Claude 认证方式"
                    value={config.auth ?? 'x-api-key'}
                    values={['x-api-key', 'bearer']}
                    names={{ 'x-api-key': 'x-api-key', bearer: 'Bearer' }}
                    select={(auth) => edit({ auth })}
                  />
                </div>
              )}
              <div className="flex items-center gap-3">
                <Button className="control-button" disabled={probe === '正在测试…'} onClick={testConnection}>
                  测试连接
                </Button>
                <span role="status">{probe}</span>
              </div>
              <p>测试仅发送探测消息。点击解读时发送选中的改动。</p>
              <Button className="control-button justify-self-start" onClick={()=>void clearCache()}>清空解读缓存</Button>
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
            </Tabs.Panel>
          </Tabs.Root>
          <footer>
            <Dialog.Close className="control-button">取消</Dialog.Close>
            <Button
              className="action-primary"
              onClick={() => {
                onSave(draft);
                onOpenChange(false);
              }}
            >
              保存设置
            </Button>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
