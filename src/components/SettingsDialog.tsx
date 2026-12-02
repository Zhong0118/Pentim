import { Dialog } from '@base-ui/react/dialog';
import { askModel } from '../lib/ai';
import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AiProvider, AppSettings, ThemePref } from '../types/pentim';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
}

const PROVIDER_DEFAULTS: Record<AiProvider, { model: string; baseUrl: string }> = {
  claude: { model: 'claude-sonnet-4-5', baseUrl: 'https://api.anthropic.com' },
  openai: { model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1' },
  ollama: { model: 'qwen2.5:14b', baseUrl: 'http://127.0.0.1:11434' },
};

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onSave,
}: SettingsDialogProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [tab, setTab] = useState<'ai' | 'appearance'>('ai');

  const [probe, setProbe] = useState('');
  const request = useRef(0);
  function updateDraft(value: AppSettings) {
    request.current++;
    setProbe('');
    setDraft(value);
  }
  async function testConnection() {
    const id = ++request.current;
    setProbe('正在测试…');
    try {
      await askModel(draft, 'Reply with OK.', true);
      if (id === request.current) setProbe('连接成功 · 模型已回复');
    } catch (err) {
      if (id === request.current) setProbe(err instanceof Error ? err.message : String(err));
    }
  }

  const handleOpenChange = (next: boolean) => {
    if (next) updateDraft(settings);
    onOpenChange(next);
  };

  const selectProvider = (provider: AiProvider) => {
    if (draft.provider === provider) return;
    updateDraft({
      ...draft,
      apiKey: '',
      provider,
      model: PROVIDER_DEFAULTS[provider].model,
      baseUrl: PROVIDER_DEFAULTS[provider].baseUrl,
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop
          className="fixed inset-0 z-40"
          style={{ background: 'var(--scrim)' }}
        />
        <Dialog.Popup
          className="fixed top-1/2 left-1/2 z-50 w-[488px] max-w-[92vw] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[11px]"
          style={{
            background: 'var(--chrome)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div
            className="flex h-11 items-center justify-between border-b px-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <Dialog.Title className="text-[13.5px] font-semibold">偏好设置</Dialog.Title>
            <Dialog.Close
              aria-label="关闭设置"
              className="grid h-6 w-6 place-items-center rounded-[5px] hover:bg-[var(--surface-hover)]"
              style={{ color: 'var(--text-3)' }}
            >
              <X size={15} strokeWidth={1.75} />
            </Dialog.Close>
          </div>

          <div
            className="flex gap-4 border-b px-4"
            style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
          >
            {(
              [
                ['ai', '模型解读'],
                ['appearance', '外观与阅读'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className="border-b-2 py-2 text-[12.5px]"
                style={{
                  borderColor: tab === k ? 'var(--blue)' : 'transparent',
                  color: tab === k ? 'var(--text)' : 'var(--text-3)',
                  fontWeight: tab === k ? 600 : 400,
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div
            className="flex flex-col gap-3.5 p-4"
            style={{ background: 'var(--surface)' }}
          >
            {tab === 'ai' ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                    接口提供方
                  </span>
                  <div
                    className="grid grid-cols-3 gap-0.5 rounded-[7px] p-0.5"
                    style={{ background: 'var(--seg-bg)' }}
                  >
                    {(
                      [
                        ['claude', 'Claude API'],
                        ['openai', 'OpenAI / 中转'],
                        ['ollama', '本地 Ollama'],
                      ] as const
                    ).map(([p, lbl]) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => selectProvider(p)}
                        className="grid h-[26px] place-items-center rounded-[5px] text-center text-[12px]"
                        style={{
                          background: draft.provider === p ? 'var(--surface-elev)' : 'transparent',
                          color: draft.provider === p ? 'var(--text)' : 'var(--text-2)',
                          fontWeight: draft.provider === p ? 500 : 400,
                          boxShadow: draft.provider === p ? 'var(--shadow-sm)' : 'none',
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.provider !== 'ollama' && (
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                      API Key（仅存本机）
                    </span>
                    <input
                      type="password"
                      value={draft.apiKey}
                      onChange={(e) => updateDraft({ ...draft, apiKey: e.target.value })}
                      placeholder={draft.provider === 'claude' ? 'sk-ant-...' : 'sk-...'}
                      className="h-8 rounded-[6px] border px-2.5 text-[12.5px] outline-none focus:border-[var(--blue)]"
                      style={{
                        fontFamily: 'var(--mono)',
                        background: 'var(--surface-sub)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                    模型名称
                  </span>
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) => updateDraft({ ...draft, model: e.target.value })}
                    className="h-8 rounded-[6px] border px-2.5 text-[12.5px] outline-none focus:border-[var(--blue)]"
                    style={{
                      fontFamily: 'var(--mono)',
                      background: 'var(--surface-sub)',
                      borderColor: 'var(--border)',
                      color: 'var(--text)',
                    }}
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                    接口地址（Base URL）
                  </span>
                  <input
                    type="text"
                    value={draft.baseUrl}
                    onChange={(e) => updateDraft({ ...draft, baseUrl: e.target.value })}
                    className="h-8 rounded-[6px] border px-2.5 text-[12.5px] outline-none focus:border-[var(--blue)]"
                    style={{
                      fontFamily: 'var(--mono)',
                      background: 'var(--surface-sub)',
                      borderColor: 'var(--border)',
                      color: 'var(--text)',
                    }}
                  />
                </label>

                <div className="flex items-center gap-3">
                  <button type="button" className="control-button" disabled={probe === '正在测试…'} onClick={testConnection}>测试连接</button>
                  <span role="status" className="text-[12px]">{probe}</span>
                </div>
                <p className="text-[12px] text-[var(--text-2)]">测试仅发送一条探测消息。点击解读时发送选中的原文和修订。</p>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                  外观模式
                </span>
                <div
                  className="grid grid-cols-3 gap-0.5 rounded-[7px] p-0.5"
                  style={{ background: 'var(--seg-bg)' }}
                >
                  {(
                    [
                      ['system', '跟随系统'],
                      ['light', '浅色'],
                      ['dark', '深色'],
                    ] as Array<[ThemePref, string]>
                  ).map(([t, lbl]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => updateDraft({ ...draft, theme: t })}
                      className="grid h-[28px] place-items-center rounded-[5px] text-center text-[12.5px]"
                      style={{
                        background: draft.theme === t ? 'var(--surface-elev)' : 'transparent',
                        color: draft.theme === t ? 'var(--text)' : 'var(--text-2)',
                        fontWeight: draft.theme === t ? 500 : 400,
                        boxShadow: draft.theme === t ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-3)' }}>
                  浅色与深色均使用全令牌驱动的微暖纸面与中性工具外壳，不铺半透明玻璃进阅读区。
                </p>
              </div>
            )}
          </div>

          <div
            className="flex justify-end gap-2 border-t px-4 py-3"
            style={{ background: 'var(--chrome)', borderColor: 'var(--border)' }}
          >
            <Dialog.Close
              className="h-[30px] rounded-[6px] border px-3 text-[12.5px]"
              style={{
                background: 'var(--surface-elev)',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }}
            >
              取消
            </Dialog.Close>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onOpenChange(false);
              }}
              className="h-[30px] rounded-[6px] px-3.5 text-[12.5px] font-medium text-white"
              style={{ background: 'var(--blue-btn)' }}
            >
              保存设置
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
