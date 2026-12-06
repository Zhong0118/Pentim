import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import test from 'node:test';
import { compareFolders } from '../../src/lib/folders.ts';
import { openDesktop } from './desktop-fixture.mjs';

async function snapshot(root) {
  const entries = new Map();
  for (const item of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(item.parentPath, item.name);
    entries.set(relative(root, path), item.isDirectory() ? null : new File([await readFile(path)], item.name));
  }
  return { name: root, entries };
}

async function directories(desktop) {
  const roots = ['原目录', '修订目录'].map(name => join(desktop.dir, name));
  await Promise.all(roots.map(path => mkdir(path)));
  desktop.dialogs.push(roots);
  return roots;
}

test('切回桌面后更新嵌套文件的增删改，读取失败保留清单，返回目录会赶上文件视图中的保存', async t => {
  let scans = 0;
  const desktop = await openDesktop(t, async ({ left, right }) => {
    scans++;
    return compareFolders(await snapshot(left), await snapshot(right));
  });
  const { page, button, focus } = desktop;
  const [a, b] = await directories(desktop);
  for (const root of [a, b]) {
    await mkdir(join(root, '稿件'));
    await writeFile(join(root, '稿件', '报价.md'), '100');
    await writeFile(join(root, '旧稿.md'), '正文');
  }
  await button('打开文件夹').click();
  await page.getByText('已比较的项目全部相同').waitFor();
  const listing = page.locator('.folder-list');
  const row = name => listing.locator('.folder-row').filter({ has: page.getByLabel(name, { exact: true }) });
  await writeFile(join(b, '稿件', '新稿.md'), '新稿');
  await rm(join(b, '旧稿.md'));
  await writeFile(join(b, '稿件', '报价.md'), '120');
  await focus();
  await row('稿件/新稿.md').getByText('新增', { exact: true }).waitFor();
  await row('旧稿.md').getByText('删除', { exact: true }).waitFor();
  await row('稿件/报价.md').getByText('修改', { exact: true }).waitFor();
  const counts = () => page.locator('aside dl').first().locator('dd').allTextContents();
  assert.deepEqual(await counts(), ['1', '1', '1', '1']);

  await rename(b, b + '-moved');
  await focus();
  await page.getByRole('alert').getByText(/保留/).waitFor();
  assert.equal(await listing.locator('.folder-row').count(), 3);
  assert.deepEqual(await counts(), ['1', '1', '1', '1']);
  await rename(b + '-moved', b);
  await button('重试').click();
  await page.getByRole('alert').waitFor({ state: 'hidden' });

  await row('稿件/报价.md').click();
  await button('返回文件夹').waitFor();
  const before = scans;
  await writeFile(join(b, '稿件', '报价.md'), '100');
  await focus();
  await page.getByText('已判断 0 / 0', { exact: true }).waitFor();
  assert.equal(scans, before);
  await button('返回文件夹').click();
  await row('稿件/报价.md').waitFor({ state: 'detached' });
  assert.deepEqual(await counts(), ['1', '1', '0', '2']);
});

test('连续焦点事件合并，扫描中和恢复后保留筛选与滚动，页数缩减时回到有效页', { timeout: 20_000 }, async t => {
  let rows = Array.from({ length: 240 }, (_, i) => ({
    path: String(i).padStart(3, '0') + '.md', status: 'modified', directory: false, filePair: true, contentStamp: 'pair-' + i,
  }));
  const requests = [];
  let active = 0, peak = 0, gate;
  const desktop = await openDesktop(t, async ({ previous }) => {
    requests.push(previous);
    peak = Math.max(peak, ++active);
    const result = rows;
    const hold = gate;
    gate = undefined;
    try { if (hold) await hold.promise; return result; }
    finally { active--; }
  });
  const { page, button, focus } = desktop;
  await directories(desktop);
  await button('打开文件夹').click();
  await page.getByRole('switch', { name: '只看改动' }).click();
  await button('下一页').click();
  const list = page.locator('.folder-list');
  const scroll = () => list.evaluate(el => el.scrollTop);
  await list.evaluate(el => { el.scrollTop = 440; });
  const saved = await scroll();
  assert.ok(saved > 0);
  const before = requests.length;
  const wait = Promise.withResolvers();
  gate = wait;
  try {
    await Promise.all([focus(), focus(), focus()]);
    await t.waitFor(() => assert.equal(requests.length, before + 1), { timeout: 4500 });
    assert.deepEqual(requests.at(-1)['130.md'], ['pair-130', false]);
    assert.equal(await list.locator('.folder-row').count(), 100);
    assert.equal(await scroll(), saved);
    // Request a newer scan while the old snapshot is still in flight.
    rows = rows.map((r, i) => i === 130 ? { ...r, status: 'same', contentStamp: 'saved-130' } : r);
    await focus();
  } finally { wait.resolve(); }
  await list.locator('.folder-row').filter({ has: page.getByLabel('130.md', { exact: true }) })
    .getByText('相同', { exact: true }).waitFor();
  assert.equal(await scroll(), saved);
  assert.match(await page.locator('.result-pager').innerText(), /2\s*\/\s*3/);
  assert.equal(await page.getByRole('switch', { name: '只看改动' }).getAttribute('aria-checked'), 'false');
  assert.equal(peak, 1);
  assert.equal(requests.length, before + 2);
  rows = rows.slice(0, 3);
  await focus();
  await list.getByLabel('000.md', { exact: true }).waitFor();
  assert.deepEqual(requests.at(-1)['130.md'], ['saved-130', true]);
  assert.equal(await list.locator('.folder-row').count(), 3);
  assert.equal(await page.locator('.result-pager').count(), 0);
});
