import assert from 'node:assert/strict';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { webkit } from 'playwright';
import { preview } from 'vite';

async function openDesktop(t) {
  const dir = await mkdtemp(join(tmpdir(), 'pentim-refresh-'));
  const site = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
  const browser = await webkit.launch();
  t.after(async () => { await browser.close(); await site.close(); await rm(dir, { recursive: true, force: true }); });
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  const dialogs = [], reads = [], checks = [];
  let delayedRead;
  await page.exposeFunction('desktopInvoke', async (cmd, args) => {
    if (cmd === 'plugin:dialog|open') return dialogs.shift();
    if (cmd === 'inspect_paths') return Promise.all(args.paths.map(async path => (await stat(path)).isFile() ? 'file' : 'directory'));
    if (cmd === 'local_file_stamp') {
      const s = await stat(args.path, { bigint: true });
      checks.push(args.path);
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join('/');
    }
    if (cmd === 'read_local_file') {
      reads.push(args.path);
      const bytes = await readFile(args.path);
      if (args.path === delayedRead?.path) {
        const wait = delayedRead;
        delayedRead = undefined;
        wait.started.resolve();
        await wait.release.promise;
      }
      return Array.from(bytes);
    }
    throw Error('Unexpected desktop command: ' + cmd);
  });
  await page.route('**/desktop-mocks.js', route => route.fulfill({
    contentType: 'text/javascript', body: readMocks,
  }));
  await page.route('**/assets/index-*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: "import {mockIPC, mockWindows} from '/desktop-mocks.js'; mockWindows('main'); mockIPC(window.desktopInvoke, {shouldMockEvents:true});\n" + await response.text() });
  });
  await page.goto(site.resolvedUrls.local[0]);
  const focus = () => page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'tauri://focus' }));
  const button = name => page.getByRole('button', { name, exact: true });
  function pauseRead(path) {
    const wait = { path, started: Promise.withResolvers(), release: Promise.withResolvers() };
    delayedRead = wait;
    return wait;
  }
  return { page, dir, dialogs, reads, checks, focus, button, pauseRead };
}

const readMocks = await readFile(new URL(import.meta.resolve('@tauri-apps/api/mocks')), 'utf8');

test('外部保存后回到窗口，沿用当前视角，保留未改条目的判断，新的差异可归零', async t => {
  const { page, dir, dialogs, reads, checks, focus, button } = await openDesktop(t);
  const a = join(dir, '基准.md'), b = join(dir, '文章.md');
  const original = '交付时间为周一。\n保持这一段。\n提交两份稿件。';
  const draft = original.replace('周一', '周五');
  await writeFile(a, original);
  await writeFile(b, draft);
  dialogs.push([a, b]);
  await button('打开文件').click();
  await page.getByText('已判断 0 / 1', { exact: true }).waitFor();
  await button('认可').click();
  await page.getByText('合并校对', { exact: true }).click();
  await t.waitFor(() => assert.ok(checks.length >= 4));
  assert.equal(reads.length, 2);

  await writeFile(b + '.tmp', draft.replace('两份', '三份'));
  await rename(b + '.tmp', b);
  await focus();
  await page.getByText('已判断 1 / 2', { exact: true }).waitFor();
  assert.match(await page.locator('.comparison-results').innerText(), /三/);
  assert.equal(await button('合并校对').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(reads.slice(2), [b]);

  await writeFile(b, original.replace('周一', '周日'));
  await focus();
  await page.getByText('已判断 0 / 1', { exact: true }).waitFor();
  await rm(b);
  await focus();
  await page.locator('footer').getByText(/文章\.md.*保留/).waitFor();
  await page.getByText('已判断 0 / 1', { exact: true }).waitFor();
  await writeFile(b, original);
  await focus();
  await page.getByText('已判断 0 / 0', { exact: true }).waitFor();
  assert.equal(await page.locator('footer').getByText(/文章\.md.*保留/).count(), 0);
});

test('同一路径的两个版本只刷新最后放入的一份', async t => {
  const { page, dir, dialogs, reads, focus, button } = await openDesktop(t);
  const path = join(dir, '文章.md');
  await writeFile(path, '原稿的结尾。');
  dialogs.push([path]);
  await button('选择版本 A 文件').click();
  await button('替换版本 A 文件').waitFor();
  await writeFile(path, '第二版结尾。');
  dialogs.push([path]);
  await button('选择版本 B 文件').click();
  await page.getByText('已判断 0 / 1', { exact: true }).waitFor();
  await writeFile(path, '第三版结尾。');
  await focus();
  await page.waitForFunction(() => document.querySelector('.comparison-results')?.textContent.includes('第三版结尾。'));
  assert.match(await page.locator('.comparison-results').innerText(), /原稿的结尾/);
  assert.equal(reads.length, 3);
  await writeFile(path, '原稿的结尾。');
  await focus();
  await page.getByText('已判断 0 / 0', { exact: true }).waitFor();
});

test('Word 外部保存后，原件排版与审阅列表一起更新', async t => {
  const { page, dir, dialogs, checks, focus, button } = await openDesktop(t);
  const a = join(dir, '原稿.docx'), b = join(dir, '改稿.docx');
  const base = await readFile(new URL('../fixtures/base.docx', import.meta.url));
  const revised = await readFile(new URL('../fixtures/revised.docx', import.meta.url));
  await Promise.all([writeFile(a, base), writeFile(b, revised)]);
  dialogs.push([a, b]);
  await button('打开文件').click();
  await page.getByText('已判断 0 / 2', { exact: true }).waitFor();
  const original = page.frameLocator('iframe[title="改稿.docx 排版预览"]');
  await original.locator('mark[data-pentim-inline]').first().waitFor();
  await t.waitFor(() => assert.ok(checks.length >= 4));
  await writeFile(b, base);
  await focus();
  await page.getByText('已判断 0 / 0', { exact: true }).waitFor();
  await original.getByText('交付日期：周一', { exact: true }).first().waitFor();
  assert.equal(await original.locator('mark[data-pentim-inline]').count(), 0);
});

test('读取旧稿期间离开比较，延迟完成的刷新不会改动新开的一组', { timeout: 20_000 }, async t => {
  const { page, dir, dialogs, checks, focus, button, pauseRead } = await openDesktop(t);
  const paths = ['A.md', 'B.md', 'C.md', 'D.md'].map(name => join(dir, name));
  await Promise.all(paths.map((path, i) => writeFile(path, i === 0 ? '第一稿' : '第二稿')));
  dialogs.push(paths.slice(0, 2));
  await button('打开文件').click();
  await page.getByText('已判断 0 / 1', { exact: true }).waitFor();
  await t.waitFor(() => assert.ok(checks.length >= 4));
  const wait = pauseRead(paths[1]);
  await writeFile(paths[1], '延迟读取的新稿');
  await focus();
  await wait.started.promise;
  try {
    await button('返回').click();
    await button('清空选择').click();
    dialogs.push(paths.slice(2));
    await button('打开文件').click();
    await page.locator('main').getByLabel('D.md', { exact: true }).waitFor();
  } finally {
    wait.release.resolve();
  }
  await t.waitFor(() => assert.ok(checks.filter(p => p === paths[3]).length >= 2));
  await page.getByText('已判断 0 / 0', { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator('main').innerText(), /延迟读取的新稿/);
  assert.equal(await page.getByText(/已刷新.*B\.md/).count(), 0);
});
