import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { webkit } from 'playwright';
import { preview } from 'vite';

test('手动检查更新能提示新版、确认当前版并在断网后重试', async t => {
  const site = await preview({preview:{host:'127.0.0.1', port:0, open:false}});
  t.after(() => site.close());
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const official = 'https://www.moclab.top/pentim/';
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
