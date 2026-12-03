import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createAiCache, cacheStorageKey, explanationKey, excerptKey, promptVersion } from '../src/lib/aiCache.ts';
import { addCachedNotes } from '../src/lib/reportNotes.ts';
import { askModel } from '../src/lib/ai.ts';

function store() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}

test('SHA-256 键区分模型、协议、提示版本、片段边界和方向', async () => {
  const fields = ['claude', 'm', promptVersion, '合同 100', '合同 120'];
  const key = await explanationKey(...fields);
  assert.equal(key, createHash('sha256').update(JSON.stringify(fields)).digest('hex'));
  for (const other of [
    ['openai', ...fields.slice(1)],
    ['claude', 'n', ...fields.slice(2)],
    ['claude', 'm', 'older', ...fields.slice(3)],
    [...fields.slice(0, 3), fields[4], fields[3]],
    [...fields.slice(0, 3), '合同', ' 100合同 120'],
  ]) {
    assert.notEqual(await explanationKey(...other), key);
  }
});

test('缓存跨实例命中；并发去重，显式刷新，失败保留旧答复，清除阻止在途回填', async () => {
  const storage = store(),
    cache = createAiCache(storage),
    key = await explanationKey('claude', 'model', promptVersion, 'private A', 'private B');
  let calls = 0;
  const run = async () => '解读 ' + ++calls;
  const [a, b] = await Promise.all([cache.resolve(key, run), cache.resolve(key, run)]);
  assert.deepEqual(a, b);
  assert.equal(calls, 1);
  assert.doesNotMatch(storage.getItem(cacheStorageKey), /private/);
  const reopened = createAiCache(storage);
  assert.deepEqual(await reopened.resolve(key, run), { note: '解读 1', cached: true });
  assert.deepEqual(await reopened.resolve(key, run, true), { note: '解读 2', cached: false });
  await assert.rejects(
    reopened.resolve(
      key,
      async () => {
        throw Error('服务失败');
      },
      true,
    ),
    /服务失败/,
  );
  assert.deepEqual(await cache.resolve(key, run), { note: '解读 2', cached: true });
  const started = Promise.withResolvers(),
    reply = Promise.withResolvers();
  const pending = cache.resolve(
    key,
    () => {
      started.resolve();
      return reply.promise;
    },
    true,
  );
  await started.promise;
  await reopened.clear();
  reply.resolve('过期回包');
  await pending;
  assert.deepEqual(await cache.resolve(key, run), { note: '解读 3', cached: false });
});

test('持久化 LRU 在第 201 条时淘汰最久未使用项，命中会更新顺序', async () => {
  const storage = store(),
    cache = createAiCache(storage);
  for (let i = 0; i < 200; i++) await cache.resolve('k' + i, async () => String(i));
  await cache.resolve('k0', assert.fail);
  await cache.resolve('k200', async () => '200');
  const entries = JSON.parse(storage.getItem(cacheStorageKey)).entries;
  assert.equal(entries.length, 200);
  assert.equal(entries[0][0], 'k2');
  assert.deepEqual(
    entries.slice(-2).map(([k]) => k),
    ['k0', 'k200'],
  );
  assert.deepEqual(await createAiCache(storage).resolve('k1', async () => '补取'), {
    note: '补取',
    cached: false,
  });
});

test('磁盘有旧快照且持续写满时，重开文稿和导出均复用会话解读', { timeout: 5000 }, async t => {
  const disk = store();
  const other = createAiCache(disk);
  await other.resolve('old', async () => '旧解读');
  const cache = createAiCache({ getItem: disk.getItem, setItem() { throw new DOMException('full', 'QuotaExceededError'); } });
  const config = { provider: 'openai', baseUrl: 'https://relay.test', model: 'm', apiKey: '' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content: '本次解读' } }] }));
  const key = await explanationKey('openai', 'm', promptVersion, '原', '新');
  const excerpt = await excerptKey('原', '新');
  const explain = () => cache.resolve(key, () => askModel(config, '合成摘录'), false, cache.generation(), excerpt);
  await explain();
  await other.resolve('parallel', async () => '另一窗口解读');
  const reopened = await explain();
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(reopened, { note: '本次解读', cached: true });
  const items = [{ before: '原', after: '新' }];
  await addCachedNotes(items, cache.snapshot(), []);
  assert.equal(items[0].note, '本次解读');
  assert.deepEqual(new Set(cache.snapshot().entries.map(([id]) => id)), new Set(['old', 'parallel', key]));
  await other.clear();
  assert.deepEqual(cache.snapshot().entries, []);
  await explain();
  assert.equal(fetch.mock.callCount(), 2);
  await assert.rejects(cache.clear(), /本次会话.*磁盘/);
  assert.deepEqual(cache.snapshot().entries, []);
  await other.resolve('later', async () => '另一窗口新增');
  assert.deepEqual(cache.snapshot().entries, [], '写入恢复前旧代磁盘数据不能覆盖本窗口的清空');
});

test('Claude 中转保留路径和认证；仅固定系统提示带 ephemeral，连接探针不带文档', async (t) => {
  const req = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    req.push([url.href, opts.headers, JSON.parse(opts.body)]);
    return Response.json({ content: [{ type: 'text', text: 'OK' }] });
  });
  const config = {
    provider: 'claude',
    model: 'M',
    apiKey: 'demo',
    auth: 'bearer',
    baseUrl: 'https://relay.test/gateway/v1/messages/',
  };
  await askModel(config, '选中的改动');
  await askModel(config, '连接测试', true);
  assert.equal(req[0][0], 'https://relay.test/gateway/v1/messages');
  assert.equal(req[0][1].Authorization, 'Bearer demo');
  assert.deepEqual(req[0][2].system[0].cache_control, { type: 'ephemeral' });
  assert.doesNotMatch(req[0][2].system[0].text, /选中的改动/);
  assert.deepEqual(req[0][2].messages, [{ role: 'user', content: '选中的改动' }]);
  assert.equal(req[1][2].system, undefined);
});

test('中转站分别显示认证、权限、路径、限流和超时错误', async (t) => {
  const config = { provider: 'openai', model: 'M', baseUrl: 'https://relay.test/gateway/v1', apiKey: '' };
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const [status, reason] of [
    [401, '认证'],
    [403, '权限'],
    [404, '路径'],
    [429, '限流'],
    [408, '超时'],
    [504, '超时'],
  ]) {
    fetch.mock.mockImplementation(async () => new Response('', { status }));
    await assert.rejects(askModel(config, 'test'), new RegExp(status + '.*' + reason));
  }
  fetch.mock.mockImplementation(async () => {
    throw new DOMException('deadline', 'TimeoutError');
  });
  await assert.rejects(askModel(config, 'test'), /超时/);
});

test('跨窗口清空后再解读，避开旧的在途响应；临时写入失败仍可清空磁盘', async () => {
  const storage = store(),
    a = createAiCache(storage),
    b = createAiCache(storage);
  const started = Promise.withResolvers(),
    first = Promise.withResolvers();
  const old = a.resolve('k', () => {
    started.resolve();
    return first.promise;
  });
  await started.promise;
  await b.clear();
  assert.equal((await a.resolve('k', async () => '新')).note, '新');
  first.resolve('旧');
  await old;
  assert.equal((await b.resolve('k', assert.fail)).note, '新');
  let reject = true;
  const quota = {
    getItem: storage.getItem,
    setItem: (k, v) => {
      if (reject) {
        reject = false;
        throw new DOMException('full', 'QuotaExceededError');
      }
      storage.setItem(k, v);
    },
  };
  const limited = createAiCache(quota);
  await limited.resolve('quota', async () => '大结果');
  await limited.clear();
  assert.equal((await createAiCache(storage).resolve('k', async () => '重取')).note, '重取');
});
