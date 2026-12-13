import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { webkit } from 'playwright';
import { preview } from 'vite';
import { openDesktop } from './desktop-fixture.mjs';

test('手动检查更新能提示新版、确认当前版并在断网后重试', async t => {
  const site = await preview({preview:{host:'127.0.0.1', port:0, open:false}});
  t.after(() => site.close());
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const official = 'https://pentim.moclab.top/';
  const {version} = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  let remote = '99.0.0', requests = 0;
  await page.route(official, route => {
    requests++;
    return remote ? route.fulfill({contentType:'text/html', headers:{'Access-Control-Allow-Origin':'*'},
      body:'<meta name="pentim-version" content="' + remote + '">'}) : route.abort();
  });
  await page.goto(site.resolvedUrls.local[0]);
  await page.getByRole('button', {name:'偏好设置'}).click();
  await page.getByRole('tab', {name:'外观'}).click();
  const check = page.getByRole('button', {name:'检查更新', exact:true});
  const link = page.getByRole('link', {name:'打开官网下载页'});
  await check.waitFor();
  assert.equal(requests, 0);
  await check.click();
  await page.getByText('发现新版本 99.0.0，当前版本 ' + version).waitFor();
  assert.equal(await link.getAttribute('href'), official);
  remote = '';
  await check.click();
  await page.getByText('无法连接官网，请检查网络后重试').waitFor();
  remote = version;
  await check.click();
  await page.getByText('已是最新版本 ' + version).waitFor();
  assert.equal(await link.count(), 0);
  assert.equal(requests, 3);
});

test('桌面端只在点击后下载，验签失败可重试，安装后等待用户重启', async t => {
  const { page, button } = await openDesktop(t);
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__, invoke = api.invoke;
    window.requests = [];
    api.invoke = async (cmd, args) => {
      if (cmd === 'restart_updated_pentim') { window.requests.push(cmd); return; }
      if (cmd !== 'update_pentim') return invoke(cmd, args);
      window.requests.push(cmd);
      if (window.requests.length === 1) throw '更新包签名或版本校验失败，未安装';
      if (window.requests.length === 2) return null;
      const pending = Promise.withResolvers();
      window.finish = () => pending.resolve('99.0.0');
      window.progress = phase => args.progress.onmessage({phase, bytes: 40, total: 100, version:'99.0.0'});
      window.progress('download');
      return pending.promise;
    };
  });
  const check = button('检查并更新');
  await check.waitFor();
  assert.deepEqual(await page.evaluate(() => window.requests), []);
  await check.click();
  await page.getByText('更新包签名或版本校验失败，未安装').waitFor();
  assert.equal(await button('立即重启').count(), 0);
  await check.click();
  await page.getByText(/已是最新版本/).waitFor();
  await check.click();
  await page.getByText(/正在下载 99.0.0 · 40%/).waitFor();
  assert.ok(await button('更新中…').isDisabled());
  await button('偏好设置').click();
  await page.getByRole('tab', {name:'外观与更新'}).click();
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('progressbar').getAttribute('value'), '40');
  await page.evaluate(() => window.progress('verify'));
  await dialog.getByText('正在校验签名…').waitFor();
  await button('关闭设置').click();
  await page.evaluate(() => window.progress('install'));
  await page.getByText('正在安装 99.0.0…').waitFor();
  await page.evaluate(() => window.finish());
  await page.getByText(/99.0.0 已安装/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.requests), Array(3).fill('update_pentim'));
  await button('立即重启').click();
  assert.equal(await page.evaluate(() => window.requests.at(-1)), 'restart_updated_pentim');
});

test('Windows 更新在验签后等待确认再启动安装程序', async t => {
  const {page, button} = await openDesktop(t);
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {value: 'Windows NT 10.0'}));
  await page.reload();
  await button('检查并更新').waitFor();
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__, invoke = api.invoke;
    window.requests = [];
    api.invoke = async (cmd, args) => {
      if (cmd !== 'update_pentim' && cmd !== 'restart_updated_pentim') return invoke(cmd, args);
      window.requests.push(cmd);
      return '99.0.0';
    };
  });
  await button('检查并更新').click();
  await page.getByText(/已下载并验签/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.requests), ['update_pentim']);
  await button('安装并重启').click();
  assert.deepEqual(await page.evaluate(() => window.requests), ['update_pentim','restart_updated_pentim']);
});
