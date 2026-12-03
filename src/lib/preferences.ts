import type { AiProvider, AppSettings, DefaultViews, FormatFamily, ProviderConfig } from '../types/pentim';

export const viewLabels = {
  split: '并排',
  uni: '合并校对',
  ov: '总览',
  original: '原件对照',
  redline: '合稿红线',
  body: '纯文本',
  pixels: '页面视觉',
  aligned: '智能表格',
  address: '按行号',
  plain: '纯文本',
  curtain: '卷帘',
  pixel: '像素差异',
} as const;
export const viewChoices = {
  text: ['split', 'uni'],
  document: ['original', 'redline', 'body', 'pixels'],
  table: ['aligned', 'address'],
  image: ['curtain', 'split', 'pixel'],
} as const;
const defaults: DefaultViews = { text: 'split', document: 'original', table: 'aligned', image: 'curtain' };
const providers: AppSettings['providers'] = {
  claude: { model: 'claude-sonnet-4-5', baseUrl: 'https://api.anthropic.com', apiKey: '', auth: 'x-api-key' },
  openai: { model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1', apiKey: '' },
  ollama: { model: 'qwen2.5:14b', baseUrl: 'http://127.0.0.1:11434', apiKey: '' },
};
export function readSettings(raw: string | null): AppSettings {
  let saved;
  try {
    saved = JSON.parse(raw ?? '{}') ?? {};
  } catch {
    saved = {};
  }
  const provider: AiProvider = Object.hasOwn(providers, saved.provider) ? saved.provider : 'claude';
  const config = (id: AiProvider): ProviderConfig => {
    const v = saved.providers?.[id] ?? (id === provider ? saved : {});
    const str = (key: 'baseUrl' | 'apiKey' | 'model') =>
      typeof v[key] === 'string' ? v[key] : providers[id][key];
    return {
      baseUrl: str('baseUrl'),
      model: str('model'),
      apiKey: str('apiKey'),
      ...(id === 'claude' ? { auth: v.auth === 'bearer' ? 'bearer' : 'x-api-key' } : {}),
    };
  };
  const view = <K extends keyof DefaultViews>(k: K): DefaultViews[K] =>
    (viewChoices[k] as readonly string[]).includes(saved.defaultViews?.[k]) ? saved.defaultViews[k] : defaults[k];
  return {
    provider,
    providers: { claude: config('claude'), openai: config('openai'), ollama: config('ollama') },
    defaultViews: { text: view('text'), document: view('document'), table: view('table'), image: view('image') },
    theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system',
    sendContextOnly: saved.sendContextOnly !== false,
  };
}
export function documentViews(family: FormatFamily) {
  return viewChoices.document.filter(mode =>
    !(family === 'word' && mode === 'pixels') && !(family === 'presentation' && mode === 'redline'));
}
export function restoreView(family: FormatFamily, count: number, views: DefaultViews, saved?: string) {
  const choices: readonly string[] = family === 'text' ? (count > 2 ? ['ov', ...viewChoices.text] : viewChoices.text)
    : family === 'table' ? [...viewChoices.table, 'plain'] : family === 'image' ? viewChoices.image : documentViews(family);
  return saved && choices.includes(saved) ? saved : defaultView(family,count,views);
}
export function defaultView(family: FormatFamily, count: number, views: DefaultViews) {
  if (family === 'text') return count >= 3 ? 'ov' : views.text;
  if (family === 'table' || family === 'image') return views[family];
  return documentViews(family).includes(views.document) ? views.document : 'original';
}
export const activeModel = (settings: AppSettings) => ({
  provider: settings.provider,
  ...settings.providers[settings.provider],
});
