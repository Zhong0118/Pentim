import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePreferences } from '../src/lib/presets.ts';
import { loadPreferences, requestKey, savePreferences, settingsKey } from '../src/lib/presetStorage.ts';

import { askModel } from '../src/lib/ai.ts';

function fixture(initial) {
  const disk = new Map([[settingsKey, JSON.stringify(initial)]]),
    secrets = new Map();
  const storage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  const vault = {
    read: async (id) => secrets.get(id) ?? '',
    write: async (id, key) => {
      secrets.set(id, key);
    },
    remove: async (id) => {
      secrets.delete(id);
    },
  };
  return { storage, vault, disk, secrets };
}
test('首次迁移旧的独立协议密钥，保存多套同协议配置，只将元信息写回磁盘', async () => {
  const f = fixture({
    provider: 'openai',
    providers: {
      openai: { model: 'm1', baseUrl: 'https://relay.test', apiKey: 'sentinel-first' },
      claude: { apiKey: 'sentinel-second', auth: 'bearer' },
    },
    theme: 'dark',
  });
  const s = await loadPreferences(f.storage, f.vault);
  const first = s.presets.find((p) => p.id === s.activeId);
  assert.equal(first.provider, 'openai');
  assert.equal(first.model, 'm1');
  assert.equal(s.theme, 'dark');
  assert.equal(await f.vault.read(first.id), 'sentinel-first');
  const second = { ...first, id: 'backup', name: '备用', model: 'm2' };
  const changed = { ...s, activeId: 'backup', presets: [...s.presets, second] };
  await savePreferences(f.storage, f.vault, s, changed, { backup: 'sentinel-backup' });
  assert.doesNotMatch(f.disk.get(settingsKey), /sentinel|apiKey/);
  const restored = await loadPreferences(f.storage, f.vault);
  assert.equal(restored.activeId, 'backup');
  assert.equal(restored.presets.length, 4);
  assert.equal(await f.vault.read(first.id), 'sentinel-first');
  assert.equal(await f.vault.read('backup'), 'sentinel-backup');
  await savePreferences(
    f.storage,
    f.vault,
    restored,
    { ...restored, activeId: first.id, presets: s.presets },
    {},
  );
  assert.equal(await f.vault.read('backup'), '');
});

test('旧密钥迁移失败或钥匙串项目丢失后仍能使用配置，并可重新填写', async () => {
  const f = fixture({ provider: 'openai', model: 'old-model', apiKey: 'migration-sentinel' });
  const put = f.vault.write;
  f.vault.write = async () => { throw Error('locked'); };
  const s = await loadPreferences(f.storage, f.vault);
  assert.equal(s.presets.find(p => p.id === s.activeId).hasKey, false);
  assert.doesNotMatch(f.disk.get(settingsKey), /apiKey|migration-sentinel/);
  f.vault.write = put;
  const restarted = await loadPreferences(f.storage, { ...f.vault });
  assert.equal(restarted.presets.find(p => p.id === s.activeId).model, 'old-model');
  assert.equal(restarted.presets.find(p => p.id === s.activeId).hasKey, false);
  await savePreferences(f.storage, f.vault, restarted, restarted, { [s.activeId]: 're-entered' });
  assert.equal(await f.vault.read(s.activeId), 're-entered');
  f.secrets.clear();
  const lost = await loadPreferences(f.storage, f.vault);
  assert.equal(lost.presets.find(p => p.id === s.activeId).hasKey, false);
  assert.equal(JSON.parse(f.disk.get(settingsKey)).presets.find(p => p.id === s.activeId).hasKey, false);
});

test('连接探测与保存后的请求均按 origin 取密钥，同源改路径可沿用', async t => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push([url.origin, init.headers.Authorization]);
    return Response.json({ choices: [{ message: { content: 'OK' } }] });
  });
  for (const [url, edit, expected] of [
    ['https://relay.test:443/new', {}, 'Bearer old-fixture'],
    ['https://backup.test/api', {}, undefined],
    ['http://relay.test/api', {}, undefined],
    ['https://relay.test:8443/api', {}, undefined],
    ['https://backup.test/api', { 'legacy-openai': 'new-fixture' }, 'Bearer new-fixture'],
  ]) {
    const f = fixture({ provider: 'openai', baseUrl: 'https://relay.test/old', apiKey: 'old-fixture' });
    const s = await loadPreferences(f.storage, f.vault);
    const draft = { ...s, presets: s.presets.map(p => p.id === s.activeId ? { ...p, baseUrl: url } : p) };
    const target = draft.presets.find(p => p.id === s.activeId);
    const original = s.presets.find(p => p.id === s.activeId);
    const actualKey = (p, edited) => requestKey(f.storage, f.vault, p, edited);
    await askModel({ ...target, apiKey: await actualKey(target, edit[target.id]) }, '合成探测', true);
    assert.deepEqual(sent.at(-1), [new URL(url).origin, expected]);
    await savePreferences(f.storage, f.vault, s, draft, edit);
    const restored = await loadPreferences(f.storage, f.vault);
    const preset = restored.presets.find(p => p.id === s.activeId);
    assert.equal(preset.hasKey, !!expected);
    await askModel({ ...preset, apiKey: await actualKey(preset) }, '合成请求');
    assert.deepEqual(sent.at(-1), [new URL(url).origin, expected]);
    assert.equal(await f.vault.read(preset.id), expected?.slice(7) ?? '');
    if (new URL(url).origin !== new URL(original.baseUrl).origin)
      assert.equal(await actualKey(original), '', '过期窗口也不能取得新 origin 的密钥');
  }
});

test('浏览器会话之间仅同步预设，各自的临时密钥不会反复改写元信息', async () => {
  const f = fixture(null);
  f.vault.sessionOnly = true;
  const a = await loadPreferences(f.storage, f.vault);
  const b = await savePreferences(f.storage, f.vault, a, a, { [a.activeId]: 'session-sentinel' });
  assert.equal(b.presets.find((p) => p.id === b.activeId).hasKey, true);
  const metadata = f.disk.get(settingsKey);
  const empty = await loadPreferences(f.storage, { ...fixture(null).vault, sessionOnly: true });
  assert.equal(empty.presets.find((p) => p.id === b.activeId).hasKey, false);
  const back = await loadPreferences(f.storage, f.vault);
  assert.equal(back.presets.find((p) => p.id === b.activeId).hasKey, true);
  assert.equal(f.disk.get(settingsKey), metadata);
  assert.doesNotMatch(metadata, /session-sentinel|apiKey/);
});

test('其他窗口保存新主机后，本窗口的临时密钥不会随元信息换主机', async () => {
  const { presetVault } = await import('../src/lib/presetVault.ts');
  const f = fixture({ provider: 'openai', baseUrl: 'https://primary.test', apiKey: 'local-fixture' });
  const local = await loadPreferences(f.storage, presetVault);
  const before = local.presets.find(p => p.id === local.activeId);
  assert.equal(await requestKey(f.storage, presetVault, before), 'local-fixture');
  const other = { ...fixture(null).vault, sessionOnly: true };
  const remote = await loadPreferences(f.storage, other);
  const draft = { ...remote, presets: remote.presets.map(p => p.id === before.id ? { ...p, baseUrl: 'https://backup.test' } : p) };
  const saved = await savePreferences(f.storage, other, remote, draft, { [before.id]: 'remote-fixture' });
  const after = saved.presets.find(p => p.id === before.id);
  assert.equal(await requestKey(f.storage, presetVault, before), '');
  assert.equal(await requestKey(f.storage, presetVault, after), '');
  assert.equal(await requestKey(f.storage, other, after), 'remote-fixture');
});

test('保存失败回滚已写密钥，其他窗口的过期草稿不能覆盖新配置', async () => {
  const f = fixture(null),
    s = await loadPreferences(f.storage, f.vault);
  const [a, b] = s.presets;
  f.vault.write = async (id, key) => {
    if (id === b.id) throw Error('locked');
    f.secrets.set(id, key);
  };
  await assert.rejects(savePreferences(f.storage, f.vault, s, s, { [a.id]: 'one', [b.id]: 'two' }), /locked/);
  assert.equal(f.secrets.size, 0);
  const next = { ...s, presets: s.presets.map((p) => (p.id === a.id ? { ...p, name: '新名称' } : p)) };
  await savePreferences(f.storage, f.vault, s, next, {});
  await assert.rejects(savePreferences(f.storage, f.vault, s, s, {}), /其他窗口/);
  assert.equal((await loadPreferences(f.storage, f.vault)).presets.find((p) => p.id === a.id).name, '新名称');
});

test('含内联凭据的中转地址不可写入元信息', async () => {
  const f = fixture(null),
    s = await loadPreferences(f.storage, f.vault);
  for (const baseUrl of ['https://user:url-secret@relay.test/v1', 'https://relay.test/v1?key=url-secret']) {
    const draft = { ...s, presets: s.presets.map((p) => (p.id === s.activeId ? { ...p, baseUrl } : p)) };
    await assert.rejects(savePreferences(f.storage, f.vault, s, draft, {}), /接口地址/);
    assert.doesNotMatch(f.disk.get(settingsKey), /url-secret/);
  }
});

test('旧内置连接改协议后显示实际服务，自定义连接保留作者命名', () => {
  const { settings } = decodePreferences(null);
  const first = settings.presets[0];
  first.provider = 'openai';
  settings.presets.push({ ...first, id:'custom-claude', name:'Claude' });
  const saved = decodePreferences(JSON.stringify(settings)).settings;
  assert.equal(saved.presets[0].name, 'OpenAI / 中转');
  assert.equal(saved.presets.at(-1).name, 'Claude');
});
