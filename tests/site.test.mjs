import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createPentimHandler } from '../api/pentim.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const release = { version: '0.1.3', bytes: 17000000, sha256: 'a'.repeat(64) };

async function request({ file, method = 'GET', range, fetcher = async () => Response.json(release) } = {}) {
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body?.toString(); },
  };
  await createPentimHandler(fetcher)({ method, headers: { range }, query: { file } }, res);
  return res;
}

test('官网模板构建与动态入口共同提供子域名页面、下载跳转与更新元信息', async () => {
  execFileSync(process.execPath, ['site/build.mjs', '--release-template'], { cwd: root });
  assert.ok((await stat(new URL('../site/dist/release-template.html', import.meta.url))).size > 0);

  const page = await request();
  assert.equal(page.code, 200);
  assert.doesNotMatch(page.body, /\{\{publishedVersion\}\}/);
  assert.ok(page.body.includes('<link rel="canonical" href="https://pentim.moclab.top/">'));
  for (const suffix of ['', '.sha256']) {
    const file = `Pentim-0.1.3-arm64.dmg${suffix}`;
    assert.ok(page.body.includes(`href="https://pentim.moclab.top/downloads/${file}"`));
    const alias = await request({ file: 'latest.dmg' + suffix });
    assert.equal(alias.code, 307);
    assert.equal(alias.headers.Location, '/downloads/' + file);
    const pinned = await request({ file, fetcher: () => assert.fail('pinned URL consulted latest') });
    assert.equal(pinned.code, 307);
    assert.equal(pinned.headers.Location, `https://github.com/Zhong0118/Pentim/releases/download/v0.1.3/${file}`);
  }
  assert.doesNotMatch(page.body, /x64-setup/);
  assert.equal((await request({ file: 'latest.exe' })).code, 404);
  const exe = 'Pentim-0.3.0-x64-setup.exe';
  const url = 'https://github.com/Zhong0118/Pentim/releases/download/v0.3.0/' + exe;
  const fetcher = async () => Response.json({ ...release, version: '0.3.0',
    platforms: { 'windows-x86_64': { ...release, url, signature: 'signed' } } });
  const desktop = await request({ fetcher });
  for (const suffix of ['', '.sha256']) {
    assert.ok(desktop.body.includes(`href="https://pentim.moclab.top/downloads/${exe}${suffix}"`));
    assert.equal((await request({ fetcher, file: 'latest.exe' + suffix })).headers.Location, '/downloads/' + exe + suffix);
    assert.equal((await request({ file: exe + suffix })).headers.Location, url + suffix);
  }
  assert.equal((await request({ file: 'Pentim-0.3.0-x64-setup.exe.bat' })).code, 404);
  const prefix = await request({ range: 'bytes=0-131071' });
  assert.equal(prefix.code, 206);
  assert.match(prefix.headers['Content-Range'], /^bytes 0-131071\//);
  assert.match(prefix.body, /<meta name="pentim-version" content="0.1.3">/);
  assert.equal(prefix.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(prefix.headers['Cache-Control'], 'no-store');
  assert.equal((await request({ method: 'HEAD' })).body, undefined);
});

test('发布清单不可用或不完整时拒绝返回版本元信息并拒绝跳转', async () => {
  for (const fetcher of [
    async () => Response.json({ ...release, sha256: '' }),
    async () => Response.json({ ...release, version: '1.0.0-beta.1' }),
    async () => { throw new Error('offline'); },
  ]) {
    const response = await request({ fetcher });
    assert.equal(response.code, 503);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.doesNotMatch(response.body, /pentim-version/);
    assert.equal((await request({ fetcher, file: 'latest.dmg' })).headers.Location, undefined);
  }
  assert.equal((await request({ file: '../test.dmg' })).code, 404);
  assert.equal((await request({ method: 'POST' })).code, 405);
});
