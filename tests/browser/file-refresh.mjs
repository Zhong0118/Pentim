import assert from 'node:assert/strict';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { openDesktop } from './desktop-fixture.mjs';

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

test('只选一份文件即可跟踪修改，A 保留导入内容，B 切回时更新', async t => {
  const { page, dir, dialogs, reads, focus, button } = await openDesktop(t);
  const path = join(dir, '预算.md');
  await writeFile(path, '预算 8000 元');
  dialogs.push([path]);
  await button('选择版本 A 文件').click();
  await button('跟踪这份文件的修改').click();
  await page.getByText('已判断 0 / 0', {exact:true}).waitFor();
  assert.deepEqual(reads, [path]);
  await writeFile(path, '预算 9200 元');
  await focus();
  await page.getByText('已判断 0 / 1', {exact:true}).waitFor();
  assert.match(await page.locator('.split-cell[data-side=a]').first().textContent(), /8000/);
  assert.match(await page.locator('.split-cell[data-side=b]').first().textContent(), /9200/);
  await button('交换左右版本').click();
  await writeFile(path, '预算 9500 元');
  await focus();
  await page.waitForFunction(() => document.querySelector('.split-cell[data-side=a]')?.textContent.includes('9500'));
  assert.match(await page.locator('.split-cell[data-side=b]').first().textContent(), /8000/);
});
