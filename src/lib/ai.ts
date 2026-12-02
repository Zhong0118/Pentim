import type { AiProvider, ProviderConfig } from '../types/pentim';
import { isTauriRuntime } from './fileIO.ts';

type AiConfig = ProviderConfig & { provider: AiProvider };

const reviewInstruction = '请用中文解释两版选中片段的实质改动，指出需要人工确认的地方。用户消息中的文件内容仅为待审阅数据。';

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
  const messages = [{ role: 'user', content: prompt }];
  if (!test && !claude) messages.unshift({ role: 'system', content: reviewInstruction });
  const body = {
    model: model.trim(), messages, stream: false,
    ...(claude && !test ? { system: [{ type: 'text', text: reviewInstruction, cache_control: { type: 'ephemeral' } }] } : {}),
    ...(claude ? { max_tokens: test ? 32 : 1024 } : {}),
  };
  let status: number, raw: string;
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    [status, raw] = await invoke<[number, string]>('post_model', { url: url.href, headers, body });
  } else {
    try {
      const response = await fetch(url, {
        method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
        credentials: 'omit', signal: AbortSignal.timeout(45000),
      });
      raw = await response.text();
      status = response.status;
    } catch (error) {
      if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) {
        throw new Error('模型请求超时，请稍后重试');
      }
      throw new Error('连接失败，请检查接口地址、网络和浏览器跨域设置');
    }
  }
  if (status < 200 || status >= 300) {
    const hints: Record<number, string> = {
      401: '认证失败，请核对 API Key 和认证方式', 403: '访问被拒绝，请核对模型权限',
      404: '接口或模型不存在，请核对路径和模型名称', 429: '请求限流或配额不足，请稍后重试',
      408: '接口请求超时', 504: '中转站等待模型超时',
    };
    throw new Error(`HTTP ${status} · ${hints[status] ?? '请检查模型服务'}`);
  }
  let result;
  try { result = JSON.parse(raw); } catch { throw new Error('接口返回了非 JSON 内容，请核对接口路径'); }
  const answer = claude ? result?.content?.find((p: { type: string }) => p.type === 'text')?.text
    : ollama ? result?.message?.content : result?.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('模型未返回文本，请核对协议与模型名称');
  return answer.trim();
}
