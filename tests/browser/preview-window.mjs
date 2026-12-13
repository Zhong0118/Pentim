import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';
import { measureContrast } from './contrast.mjs';

const fixture = name => fileURLToPath(new URL('../fixtures/' + name, import.meta.url));
const shots = process.env.PENTIM_SCREENSHOTS;

for (const engine of [webkit, chromium]) test(engine.name() + ' 独立窗口预览导入快照', async t => {
  const site = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => site.close());
  const browser = await engine.launch(engine === chromium ? { channel: process.env.PENTIM_BROWSER_CHANNEL || undefined } : {});
  t.after(() => browser.close());
  const ctx = await browser.newContext({ colorScheme: engine === webkit ? 'light' : 'dark', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(9000);
  if (engine === chromium) await ctx.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {value:'Windows NT 10.0'}));
  const page = await ctx.newPage();
  const errors = [];
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  async function open(action) {
    const [viewer] = await Promise.all([ctx.waitForEvent('page'), action()]);
    await viewer.setViewportSize({width: 940, height: 740});
    await viewer.locator('.preview-window').waitFor();
    return viewer;
  }
  const capture = (viewer, name) => shots && viewer.screenshot({ path: join(shots, engine.name() + '-' + name + '.png') });
  const close = viewer => Promise.all([viewer.waitForEvent('close'), viewer.keyboard.down('Escape').catch(e => { if (!viewer.isClosed()) throw e; })]);
  await page.goto(site.resolvedUrls.local[0]);
  await page.getByRole('button', {name:/双稿校对/}).click();
  const left = page.getByRole('button', {name:/快速查看原件 · 左侧/});
  await left.waitFor();
  const popup = await open(() => page.keyboard.press('Space'));
  const original = await popup.locator('pre').innerText();
  assert.ok(original.length > 10);
  assert.ok(!popup.url().includes('md'));
  await popup.keyboard.press('ArrowRight');
  await popup.getByRole('button', { name: 'B', exact: true, pressed: true }).waitFor();
  assert.notEqual(await popup.locator('pre').innerText(), original);
  await popup.getByRole('button', {name:'放大'}).click();
  await popup.getByText('125%', {exact:true}).waitFor();
  await popup.keyboard.press('0');
  await popup.getByText('100%', {exact:true}).waitFor();
  assert.ok((await popup.locator('footer').innerText()).includes(engine === chromium ? 'Ctrl+' : '⌘'));
  assert.deepEqual((await popup.evaluate(measureContrast)).failures, []);
  await capture(popup, 'text');
  await popup.setViewportSize({width:540, height:380});
  assert.ok(await popup.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth));
  await close(popup);
  await left.waitFor();
  for (const [ext, selector] of [['docx','.word-frame'], ['pdf','.pdf-page canvas'], ['pptx','.slide-image'], ['xlsx','.preview-grid td'], ['png','.preview-image']]) {
    await t.test(ext, async () => {
      await page.goto(site.resolvedUrls.local[0]);
      const path = ext === 'png' ? fixture('../../src-tauri/icons/128x128.png') : fixture('base.' + ext);
      await page.locator('input[type=file]').first().setInputFiles([path]);
      const viewer = await open(() => page.getByRole('button', {name:'快速查看版本 A'}).click());
      const content = viewer.locator(selector).first();
      await content.waitFor();
      if (ext === 'docx') await content.contentFrame().locator('article p').first().waitFor();
      if (ext === 'xlsx') assert.ok((await viewer.locator('tbody').innerText()).trim());
      if (ext === 'pptx' || ext === 'png') await content.evaluate(img => img.decode());
      if (ext === 'png') {
        const bounds = await content.boundingBox();
        assert.ok(Math.abs(bounds.y + bounds.height / 2 - 380) < 3);
      }
      await capture(viewer, ext);
      const next = viewer.getByRole('button', {name:'下一页'});
      if (await next.count()) {
        await next.click();
        await viewer.locator('.preview-pages span', {hasText: /2 \/ /}).waitFor();
      }
      await close(viewer);
    });
  }
  await page.goto(site.resolvedUrls.local[0]);
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', {name:'选择版本 B 文件'}).click()]);
  await picker.setFiles(fixture('base.xlsx'));
  const b = await open(() => page.getByRole('button', {name:'快速查看版本 B'}).click());
  await b.getByRole('button', {name:'B', exact:true, pressed:true}).waitFor();
  await close(b);
  assert.deepEqual(errors, []);
});
