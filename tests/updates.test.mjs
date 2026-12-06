import assert from 'node:assert/strict';
import test from 'node:test';
import {compareRelease, downloadPage, publishedVersion} from '../src/lib/updates.ts';

test('官网稳定版按数字比较，支持本机测试版和构建编号', () => {
  assert.equal(compareRelease('0.10.0', '0.9.12'), 1);
  assert.equal(compareRelease('0.1.1', '0.1.2'), -1);
  assert.equal(compareRelease('0.1.2', '0.1.2+local.17'), 0);
  assert.equal(compareRelease('0.1.2', '0.1.2-rc.1'), 1);
  assert.throws(() => compareRelease('0.1.2', 'unknown'), /当前应用版本/);
});

test('读取版本元信息和旧官网下载链接，无法确认的响应可重试', async t => {
  let response;
  const fetch = t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(url, downloadPage);
    assert.equal(options.credentials, 'omit');
    return Promise.resolve(response);
  });
  const signal = new AbortController().signal;
  for (const html of ['<meta name="pentim-version" content="0.2.3">',
    '<a href="https://pentim.moclab.top/downloads/Pentim-0.2.3-arm64.dmg">下载</a>',
    '<a href="https://www.moclab.top/pentim/downloads/Pentim-0.2.3-arm64.dmg">下载</a>']) {
    response = new Response(html, {status: 206});
    assert.equal(await publishedVersion(signal), '0.2.3');
  }
  for (const html of ['<meta name="pentim-version" content="bad">', '<a href="https://elsewhere.example/Pentim-8.0.0-arm64.dmg">']) {
    response = new Response(html);
    await assert.rejects(publishedVersion(signal), /无法识别官网/);
  }
  response = new Response(null, {status: 503});
  await assert.rejects(publishedVersion(signal), /官网暂时不可用/);
  assert.equal(fetch.mock.callCount(), 6);
});
