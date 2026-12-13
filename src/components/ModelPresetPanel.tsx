import { windows } from '../lib/platform';
import { Button } from '@base-ui/react/button';
import { useRef, useState } from 'react';
import { askModel } from '../lib/ai';
import { modelOrigin, newPreset, providerNames, selectedPreset, type ModelPreset, type Preferences } from '../lib/presets';
import { requestKey } from '../lib/presetStorage';
import { desktopVault, presetVault } from '../lib/presetVault';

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
    const next = { ...newPreset('openai', crypto.randomUUID(), '自定义连接'), baseUrl: '', model: '' };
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
        <label>当前连接
          <select value={p.id} onChange={e => change({ ...draft, activeId: e.target.value })}>
            {draft.presets.map(v => <option key={v.id} value={v.id}>{v.name}{v.model && ' · ' + v.model}</option>)}
          </select>
        </label>
        <Button className="link-button" onClick={add}>添加自定义连接</Button>
      </div>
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
        API Key{p.provider === 'ollama' && '（可选）'}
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
          清除此连接的密钥
        </button>
      )}
      <details key={p.id} className="connection-details">
        <summary>高级设置</summary>
        <label>连接名称
          <input value={p.name} onChange={e => edit({ name: e.target.value })}/>
        </label>
        <label>接口协议
          <select value={p.provider} onChange={e => {
            const provider = e.target.value as ModelPreset['provider'];
            const old = newPreset(p.provider, p.id, p.name), next = newPreset(provider, p.id, p.name);
            const builtinName = p.id.startsWith('legacy-') && p.name === providerNames[p.provider];
            edit({ provider, name: builtinName ? providerNames[provider] : p.name, auth: next.auth,
              baseUrl: p.baseUrl === old.baseUrl ? next.baseUrl : p.baseUrl,
              model: p.model === old.model ? next.model : p.model });
          }}>
            {Object.entries(providerNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {p.provider === 'claude' && <label>认证方式
          <select value={p.auth ?? 'x-api-key'} onChange={e => edit({ auth: e.target.value === 'bearer' ? 'bearer' : 'x-api-key' })}>
            <option value="x-api-key">x-api-key</option><option value="bearer">Bearer</option>
          </select>
        </label>}
        <Button className="link-button" disabled={draft.presets.length === 1} onClick={remove}>删除此连接</Button>
      </details>
      <p>
        {desktopVault ? windows ? '密钥存入 Windows 凭据管理器。' : '密钥存入 macOS 钥匙串。' : '浏览器密钥仅在当前页面会话内有效。'}
        保存后，审阅使用此连接。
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
