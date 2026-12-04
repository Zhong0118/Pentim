import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

async function openHome(t) {
  const app = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => new Promise(resolve => app.httpServer.close(resolve)));
  const browser = await chromium.launch({ channel: process.env.PENTIM_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(app.resolvedUrls.local[0]);
  await page.getByRole('button', { name: '选择版本 A 文件', exact: true }).waitFor();
  return page;
}

test('首页连续放入五份有效稿件，第六份零读取，关闭超额弹窗后比较前五份', async t => {
  const page = await openHome(t);
  await page.getByRole('button', { name:'显示或隐藏信息边栏' }).click();
  assert.match(await page.locator('.import-guide').innerText(), /2–5.*导入顺序/);
  const names = ['A.md', 'B.md', 'C.md', 'D.md', 'E.md'];
  await page.evaluate(names => {
    window.fileReads = [];
    for (const method of ['slice', 'arrayBuffer', 'text', 'stream']) {
      const read = File.prototype[method];
      File.prototype[method] = function (...args) {
        window.fileReads.push(this.name);
        return read.apply(this, args);
      };
    }
    for (const name of [...names, '第六份.pdf']) {
      const data = new DataTransfer();
      data.items.add(new File([name], name));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
    }
  }, names);
  const modal = page.getByRole('dialog', { name: '无法导入' });
  assert.match(await modal.innerText(), /最多.*5/);
  assert.deepEqual(await page.evaluate(() => [...new Set(window.fileReads)]), names);
  assert.equal(await page.locator('[data-import-slot=a]').count(), 1);
  await modal.getByRole('button', { name: '返回' }).click();
  await page.getByRole('button', { name: '基准版本：A.md，点击更换' }).click();
  const menu = page.getByRole('menuitem');
  await menu.first().waitFor();
  assert.deepEqual(await menu.locator('.file-label').evaluateAll(labels => labels.map(el => el.getAttribute('aria-label'))), names);
  await page.keyboard.press('Escape');
  const c = page.locator('button[title*="并排对照"]').filter({ has: page.getByLabel('C.md', {exact:true}) });
  await c.click();
  const leftA = page.getByRole('button', {name:'左侧版本：A.md，点击更换', exact:true});
  const rightC = page.getByRole('button', {name:'右侧版本：C.md，点击更换', exact:true});
  await leftA.waitFor();
  await rightC.waitFor();
  await page.getByRole('button', {name:'返回', exact:true}).click();
  await page.getByRole('button', {name:'继续比较'}).click();
  await leftA.waitFor();
  await rightC.waitFor();
});

test('导入失败后保留槽位、当前比较与目录位置，连续粘贴按顺序校验容量', async t => {
  const page = await openHome(t);
  const button = name => page.getByRole('button', { name, exact: true });
  const file = (name, bytes = '正文 ' + name) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  async function pick(name, files) {
    const chooser = page.waitForEvent('filechooser');
    await button(name).click();
    await (await chooser).setFiles(files);
  }
  async function dismiss(reason) {
    const modal = page.getByRole('dialog', { name: '无法导入' });
    assert.match(await modal.innerText(), reason);
    await modal.getByRole('button', { name: '返回' }).click();
    await modal.waitFor({ state: 'hidden' });
  }

  await pick('选择版本 A 文件', file('原稿'));
  await pick('替换版本 A 文件', file('合同.bin', [255]));
  await dismiss(/合同\.bin.*正文/);
  await page.locator('[data-import-slot=a] [aria-label=原稿]').waitFor();

  await pick('打开文件', [file('二'), file('三'), file('四')]);
  const version = name => page.locator('button[title*="并排对照"]').getByLabel(name, { exact: true });
  await version('四').first().waitFor();
  await pick('追加版本', file('追加失败.bin', [254]));
  await dismiss(/追加失败\.bin.*正文/);
  await version('四').first().waitFor();

  await page.evaluate(() => {
    window.startedReads = [];
    const slice = File.prototype.slice;
    File.prototype.slice = function (...args) { window.startedReads.push(this.name); return slice.apply(this, args); };
    const paste = name => {
      const data = new DataTransfer();
      data.items.add(new File(['正文'], name));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
    };
    paste('第五份');
    paste('排队时超额.pdf');
  });
  await dismiss(/最多.*5/);
  assert.deepEqual(await page.evaluate(() => window.startedReads), ['第五份']);
  await version('第五份').first().waitFor();

  await button('返回').click();
  await page.getByRole('button', { name: '继续比较', exact: true }).waitFor();
  await button('清空选择').click();
  // Synthetic directory handles exercise the real picker, comparison, pagination and drill-in.
  await page.evaluate(() => {
    let side = 0;
    window.showDirectoryPicker = async () => {
      const n = side++;
      return { name: '目录' + n, async *values() {
        for (let i = 0; i < 160; i++) {
          const name = String(i).padStart(3, '0') + (i === 144 ? '合同.bin' : '稿');
          const contents = i === 144 ? Uint8Array.of(n ? 254 : 255) : '正文' + n;
          yield { name, kind: 'file', getFile: async () => new File([contents], name) };
        }
      } };
    };
  });
  await button('为版本 A 选择文件夹').click();
  await page.locator('[data-import-slot=a] [aria-label=目录0]').waitFor();
  await button('为版本 B 选择文件夹').click();
  await button('下一页').click();
  const row = name => page.locator('button.folder-row').filter({ has: page.getByLabel(name, { exact: true }) });
  await row('144合同.bin').scrollIntoViewIfNeeded();
  const position = () => page.locator('.folder-list').evaluate(list => list.scrollTop);
  const saved = await position();
  assert.ok(saved > 0);
  await row('144合同.bin').click();
  await dismiss(/144合同\.bin.*正文/);
  assert.equal(await position(), saved);
  assert.match(await page.locator('.result-pager').innerText(), /2\s*\/\s*2/);
  await row('143稿').click();
  await button('返回文件夹').click();
  assert.equal(await position(), saved);
  await button('返回').click();
  await page.locator('[data-import-slot=a] [aria-label=目录0]').waitFor();
});
