import { Button } from '@base-ui/react/button';
import { useRef, useState } from 'react';
import { askModel } from '../lib/ai';
import { modelOrigin, newPreset, providerNames, selectedPreset, type ModelPreset, type Preferences } from '../lib/presets';
import { requestKey } from '../lib/presetStorage';
import { desktopVault, presetVault } from '../lib/presetVault';
import { ChoiceGroup } from './ChoiceGroup';
import { SectionPicker } from './SectionPicker';

interface Props {
  draft: Preferences;
  saved: Preferences;
  update: (s: Preferences) => void;
  edits: Record<string, string>;
  setKey: (id: string, key?: string) => void;
  clearCache: () => Promise<void>;
}
export function ModelPresetPanel({ draft, saved, update, edits, setKey, clearCache }: Props) {
  const p = selectedPreset(draft);
  const original = saved.presets.find(s => s.id === p.id);
  const hasSavedKey = original?.hasKey && modelOrigin(original.baseUrl) === modelOrigin(p.baseUrl);
  const [probe, setProbe] = useState(''),
    sequence = useRef(0);
  function reset() {
    sequence.current++;
    setProbe('');
  }
  function change(next: Preferences) {
    reset();
    update(next);
  }
  function edit(patch: Partial<ModelPreset>) {
    if (patch.baseUrl !== undefined && modelOrigin(p.baseUrl) !== modelOrigin(patch.baseUrl)) setKey(p.id, undefined);
    change({ ...draft, presets: draft.presets.map((v) => (v.id === p.id ? { ...v, ...patch } : v)) });
  }
  function add() {
    const next = newPreset(p.provider, crypto.randomUUID(), '新预设');
    change({ ...draft, presets: [...draft.presets, next], activeId: next.id });
  }
  function remove() {
    const presets = draft.presets.filter((v) => v.id !== p.id);
    if (presets.length) change({ ...draft, presets, activeId: presets[0].id });
  }
  async function test() {
    const seq = ++sequence.current;
    setProbe('正在测试…');
    try {
      const apiKey = await requestKey(localStorage, presetVault, p, edits[p.id]);
      await askModel({ ...p, apiKey }, 'Reply with OK.', true);
      if (seq === sequence.current) setProbe('连接成功 · 模型已回复');
    } catch (e) {
      if (seq === sequence.current) setProbe(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <>
      <div className="preset-selector">
        <SectionPicker
          inDialog
          label="预设"
          value={p.id}
          options={draft.presets.map((v) => ({
            key: v.id,
            label: v.name,
            detail: providerNames[v.provider],
          }))}
          select={(activeId) => change({ ...draft, activeId })}
        />
        <Button className="link-button" onClick={add}>
          新增
        </Button>
        <Button className="link-button" disabled={draft.presets.length === 1} onClick={remove}>
          删除
        </Button>
      </div>
      <label>
        预设名称
        <input value={p.name} onChange={(e) => edit({ name: e.target.value })} />
      </label>
      <ChoiceGroup
        label="接口协议"
        value={p.provider}
        values={['claude', 'openai', 'ollama']}
        names={providerNames}
        select={(provider) => {
          const defaults = newPreset(p.provider, p.id, p.name);
          const next = newPreset(provider, p.id, p.name);
          const baseUrl = p.baseUrl === defaults.baseUrl ? next.baseUrl : p.baseUrl;
          edit({
            provider,
            auth: next.auth,
            baseUrl,
            model: p.model === defaults.model ? next.model : p.model,
          });
        }}
      />
      <label>
        接口地址（Base URL）
        <input
          value={p.baseUrl}
          placeholder="https://…"
          onChange={(e) => edit({ baseUrl: e.target.value })}
        />
      </label>
      <label>
        模型名称
        <input
          value={p.model}
          placeholder="输入服务商提供的模型名"
          onChange={(e) => edit({ model: e.target.value })}
        />
      </label>
      <label>
        API Key
        <input
          type="password"
          autoComplete="off"
          value={edits[p.id] ?? ''}
          placeholder={hasSavedKey && edits[p.id] === undefined ? '已保存 · 输入以替换' : '未保存，可重新填写'}
          onChange={(e) => {
            reset();
            setKey(p.id, e.target.value);
          }}
        />
      </label>
      {(hasSavedKey || edits[p.id]) && edits[p.id] !== '' && (
        <button
          className="link-button justify-self-start"
          onClick={() => {
            reset();
            setKey(p.id, '');
          }}
        >
          清除这套预设的密钥
        </button>
      )}
      {p.provider === 'claude' && (
        <div className="setting-row">
          <strong>认证方式</strong>
          <ChoiceGroup
            label="Claude 认证方式"
            value={p.auth ?? 'x-api-key'}
            values={['x-api-key', 'bearer']}
            names={{ 'x-api-key': 'x-api-key', bearer: 'Bearer' }}
            select={(auth) => edit({ auth })}
          />
        </div>
      )}
      <p>
        {desktopVault ? '密钥存入 macOS 钥匙串。' : '浏览器密钥仅在当前页面会话内有效。'}
        测试连接仅发送探测消息。
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button className="control-button" disabled={probe === '正在测试…'} onClick={test}>
          测试连接
        </Button>
        <Button className="link-button" onClick={() => void clearCache()}>
          清空解读缓存
        </Button>
        <span role="status">{probe}</span>
      </div>
    </>
  );
}
