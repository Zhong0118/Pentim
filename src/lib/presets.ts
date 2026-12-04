import { readSettings } from './preferences.ts';
import type { AiProvider, AppSettings, ProviderConfig } from '../types/pentim';

export interface ModelPreset extends Omit<ProviderConfig, 'apiKey'> {
  id: string;
  name: string;
  provider: AiProvider;
  hasKey: boolean;
}
export interface Preferences extends Pick<AppSettings, 'theme' | 'defaultViews'> {
  schema: 2;
  revision: number;
  presets: ModelPreset[];
  activeId: string;
}
export const providerNames = { claude: 'Claude', openai: 'OpenAI / 中转', ollama: '本地 Ollama' };
const protocols = Object.keys(providerNames) as AiProvider[];
export function newPreset(provider: AiProvider, id: string, name: string): ModelPreset {
  const { baseUrl, model, auth } = readSettings(null).providers[provider];
  return { id, name, provider, baseUrl, model, ...(auth && { auth }), hasKey: false };
}
export function decodePreferences(raw: string | null) {
  let data;
  try {
    data = JSON.parse(raw ?? 'null');
  } catch {
    /* damaged settings */
  }
  const { theme, defaultViews, provider, providers } = readSettings(raw);
  let presets: ModelPreset[] = [];
  const keys = new Map<string, string>();
  if (data?.schema === 2 && Array.isArray(data.presets)) {
    const ids = new Set<string>();
    for (const p of data.presets) {
      if (
        !p ||
        typeof p.id !== 'string' ||
        !/^[\w-]{1,80}$/.test(p.id) ||
        ids.has(p.id) ||
        !protocols.includes(p.provider)
      )
        continue;
      ids.add(p.id);
      const preset = newPreset(
        p.provider,
        p.id,
        (typeof p.name === 'string' && p.name.trim()) || providerNames[p.provider as AiProvider],
      );
      // Older builds kept the factory name after a built-in connection changed protocol.
      const factory = protocols.find(protocol => p.id === 'legacy-' + protocol);
      if (factory && preset.name === providerNames[factory]) preset.name = providerNames[preset.provider];
      if (typeof p.model === 'string') preset.model = p.model;
      if (typeof p.baseUrl === 'string') preset.baseUrl = p.baseUrl;
      if (p.provider === 'claude') preset.auth = p.auth === 'bearer' ? 'bearer' : 'x-api-key';
      preset.hasKey = p.hasKey === true;
      presets.push(preset);
    }
  }
  if (!presets.length)
    presets = protocols.map((proto) => {
      const { apiKey, ...config } = providers[proto];
      const id = 'legacy-' + proto;
      if (apiKey) keys.set(id, apiKey);
      return { ...config, id, name: providerNames[proto], provider: proto, hasKey: !!apiKey };
    });
  const desiredId = data?.activeId;
  const activeId =
    presets.find((p) => p.id === desiredId)?.id ??
    presets.find((p) => p.provider === provider)?.id ??
    presets[0].id;
  const settings: Preferences = {
    schema: 2,
    revision: Number.isSafeInteger(data?.revision) ? data.revision : 0,
    activeId,
    presets,
    theme,
    defaultViews,
  };
  return { settings, keys };
}
export const selectedPreset = (s: Preferences) => s.presets.find((p) => p.id === s.activeId) ?? s.presets[0];

export function modelEndpoint(value: string): URL {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('请填写完整的接口地址');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.password || url.username || url.hash || url.search)
    throw new Error('请填写 HTTP(S) 接口地址，密钥请填在 API Key 一栏');
  return url;
}

export function modelOrigin(value: string): string {
  try {
    return modelEndpoint(value).origin;
  } catch {
    return '';
  }
}
