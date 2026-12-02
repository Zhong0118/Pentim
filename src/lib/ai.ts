import type { AiProvider, ProviderConfig } from '../types/pentim';
import { isTauriRuntime } from './fileIO.ts';

type AiConfig = ProviderConfig & { provider: AiProvider };

export async function askModel(config: AiConfig, prompt: string, test = false): Promise<string> {
  const { provider, model } = config;
  let url: URL;
  try { url = new URL(config.baseUrl.trim()); }
  catch { throw new Error('请填写完整的接口地址'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.password || url.username || url.hash || url.search)
    throw new Error('请填写 HTTP(S) 接口地址，密钥请填在 API Key 一栏');
  if (!model.trim()) throw new Error('请填写中转站提供的模型名称');
  const key = config.apiKey.trim();
  if (!key && ['api.anthropic.com', 'api.openai.com'].includes(url.hostname))
    throw new Error('请先在偏好设置里填写 API Key，或选择已配置的中转站');
  if (/[\r\n]/.test(key)) throw new Error('API Key 含有换行');
  const claude = provider === 'claude', ollama = provider === 'ollama';
  const suffix = claude ? '/messages' : ollama ? '/api/chat' : '/chat/completions';
  let path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith(suffix)) {
    if (!ollama && !path) path = '/v1';
    path += suffix;
  }
  url.pathname = path;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (claude) {
    headers['anthropic-version'] = '2023-06-01';
    if (key && config.auth === 'bearer') headers.Authorization = 'Bearer ' + key;
    else if (key) headers['x-api-key'] = key;
  } else if (key) headers.Authorization = 'Bearer ' + key;
  const body = { model: model.trim(), messages: [{ role: 'user', content: prompt }], stream: false,
    ...(claude ? { max_tokens: test ? 32 : 1024 } : {}) };
  let status: number, raw: string;
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    [status, raw] = await invoke<[number, string]>('post_model', { url: url.href, headers, body });
  } else {
    let response: Response;
    try {
      response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
        credentials: 'omit', signal: AbortSignal.timeout(45000) });
    } catch { throw new Error('连接失败，请检查接口地址、网络和浏览器跨域设置'); }
    status = response.status;
    raw = await response.text();
  }
  if (status < 200 || status >= 300) {
    const hint = status === 401 || status === 403 ? '请核对 API Key 与模型权限' : status === 404 ? '请核对接口路径和模型名称' : '请检查模型服务';
    throw new Error(`HTTP ${status} · ${hint}`);
  }
  let result;
  try { result = JSON.parse(raw); } catch { throw new Error('接口返回了非 JSON 内容，请核对接口路径'); }
  const answer = claude ? result?.content?.find((p: { type: string }) => p.type === 'text')?.text
    : ollama ? result?.message?.content : result?.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('模型未返回文本，请核对协议与模型名称');
  return answer.trim();
}
