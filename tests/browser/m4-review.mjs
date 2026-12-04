// Run against the production build. All model traffic is answered inside this isolated browser context.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { measureContrast } from './contrast.mjs';
import { preview } from 'vite';

test('语义审阅、批量确认、跨稿定位与独立预设在浅深色工作台可用', async (t) => {
  const app = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
  t.after(() => new Promise((resolve) => app.httpServer.close(resolve)));
  const browser = await chromium.launch({ channel: process.env.PENTIM_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const calls = [],
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // This synthetic v1 setting exercises the real startup migration.
  await context.addInitScript(() => {
    if (!localStorage.getItem('pentim.settings.v1'))
      localStorage.setItem(
        'pentim.settings.v1',
        JSON.stringify({
          provider: 'openai',
          model: 'test-model',
          baseUrl: location.origin + '/fixture/v1',
          apiKey: 'browser-fixture',
        }),
      );
  });
  await context.route('**/fixture/v1/chat/completions', async (route) => {
    const messages = route.request().postDataJSON().messages;
    const prompt = messages.at(-1).content;
    calls.push(prompt);
    const data = prompt.startsWith('{')
      ? {
          findings: [
            {
              topic: '交付取舍',
              text: 'B 提前交付，C 保留原日期并增加复核。三份稿件需要统一验收安排。',
              refs: [JSON.parse(prompt).rows.at(-1).ref],
            },
          ],
        }
      : { tag: '数据变更', impact: '修订稿提高了交付预算。', check: '请确认调整后的金额已获批准。' };
    await route.fulfill({ json: { choices: [{ message: { content: JSON.stringify(data) } }] } });
  });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const present = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const snapshot = async (name) => {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().endTime < 3000)
          .map((animation) => animation.finished),
      ),
    );
    const contrast = await page.evaluate(measureContrast);
    assert.deepEqual(contrast.failures, [], name);
    t.diagnostic(name + ' minimum text contrast ' + contrast.minimum);
    if (process.env.PENTIM_SCREENSHOTS) {
      await mkdir(process.env.PENTIM_SCREENSHOTS, { recursive: true });
      await page.screenshot({
        path: join(process.env.PENTIM_SCREENSHOTS, name + '.png'),
        animations: 'disabled',
      });
    }
  };
  const base = [
    '交付与验收方案',
    '预算上限为八万元。',
    '由项目组统一验收。',
    '完成日期为周五。',
    '归档后保留复核记录。',
  ];
  const name = '交付与验收方案_' + '年度联合项目_'.repeat(12);
  const file = (suffix, lines) => ({
    name: name + suffix + '.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(lines.join('\n')),
  });
  const original = file('基准', base),
    edited = file('修订', [base[0], '预算上限为十万元。', base[2], '完成日期为周四。', base[4]]);
  await page.goto(app.resolvedUrls.local[0]);
  await present('打开文件');
  const assets = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname),
  );
  assert.deepEqual(
    assets.filter((p) => p.endsWith('.js') && !/\/(index|rolldown-runtime)-/.test(p)),
    [],
  );
  assert.doesNotMatch(
    await page.evaluate(() => localStorage.getItem('pentim.settings.v1')),
    /browser-fixture|apiKey/,
  );
  const upload = async (files) => page.locator('input[type=file]').first().setInputFiles(files);
  await upload([original, edited]);
  await btn('批量语义归类').waitFor();
  assert.equal(calls.length, 0);
  await btn('解读这处').click();
  await present('值得确认');
  assert.equal(calls.length, 1);
  for (const theme of ['light', 'dark'])
    for (const width of [960, 1280]) {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: width === 960 ? 700 : 800 });
      await page.waitForFunction((theme) => document.documentElement.dataset.theme === theme, theme);
      const geometry = await page.evaluate(() => ({
        sidebar: document.querySelector('main aside').getBoundingClientRect().width,
        top: document.querySelector('.workspace-toolbar').getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      assert.deepEqual(geometry, { sidebar: 296, top: 48, overflow: 0 });
      await snapshot('semantic-' + theme + '-' + width);
    }
  await btn('收起解读').click();
  await btn('解读这处').click();
  await present('已缓存 · 仅供参考');
  await btn('批量语义归类').click();
  await btn('确认并开始').waitFor();
  await page.getByText(/共 2 处改动，1 处已命中缓存/).waitFor();
  await snapshot('batch-confirm-dark-1280');
  assert.equal(calls.length, 1);
  await btn('取消').click();
  assert.equal(calls.length, 1);
  await btn('批量语义归类').click();
  await btn('确认并开始').click();
  await present('完成 · 2 / 2 处已归类');
  assert.equal(calls.length, 2);
  await btn('批量语义归类').click();
  await btn('显示缓存归类').click();
  assert.equal(calls.length, 2);
  await btn('返回').click();
  await btn('清空选择').click();
  await upload([
    original,
    edited,
    file('复核', [base[0], base[1], base[2], base[3], '归档前须增加独立复核。']),
  ]);
  await btn('汇总版本分歧').click();
  await present('交付取舍');
  assert.equal(calls.length, 3);
  assert.ok(!calls.at(-1).includes(base[2]));
  const anchor = page.locator('.summary-anchor').first();
  await anchor.click();
  const row = page.locator('[data-row-key][aria-current=true]');
  assert.match(await row.innerText(), /复核/);
  await snapshot('overview-dark-1280');
  await btn('导出审阅报告').click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: '独立 HTML（.html）' }).click();
  const report = await readFile(await (await download).path(), 'utf8');
  assert.match(report, /版本分歧汇总/);
  assert.match(report, /交付取舍/);
  assert.equal(calls.length, 3);
  await btn('收起汇总').click();
  await btn('汇总版本分歧').click();
  assert.equal(calls.length, 3);
  await btn('重新汇总').click();
  await page.waitForFunction(() => !document.querySelector('.summary-action button').disabled);
  assert.equal(calls.length, 4);
  await page.keyboard.press('Meta+,');
  await btn('添加自定义连接').click();
  await btn('保存设置').click();
  await present('请填写当前连接的接口地址和模型名称');
  await page.getByLabel('接口地址（Base URL）').fill('https://fixture.invalid/backup/v1');
  await page.getByLabel('模型名称').fill('fixture-backup');
  await page.getByText('高级设置', {exact:true}).click();
  await page.getByLabel('连接名称').fill('备用中转');
  await page.getByLabel('API Key', { exact: true }).fill('backup-fixture');
  await btn('保存设置').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.keyboard.press('Meta+,');
  await page.getByLabel('当前连接').selectOption('legacy-openai');
  await page.getByText('高级设置', {exact:true}).click();
  await page.getByLabel('连接名称').fill('主用中转');
  await btn('保存设置').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.keyboard.press('Meta+,');
  assert.match(await page.getByLabel('当前连接').locator('option:checked').innerText(), /主用中转/);
  await snapshot('presets-dark-1280');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 960, height: 700 });
  await snapshot('presets-light-960');
  const saved = await page.evaluate(() => localStorage.getItem('pentim.settings.v1'));
  assert.doesNotMatch(saved, /browser-fixture|backup-fixture|apiKey/);
  assert.ok(JSON.parse(saved).presets.some((p) => p.name === '备用中转'));
  await btn('关闭设置').click();
  await btn('切换模型连接，当前为主用中转').click();
  await page.getByRole('menuitem', { name: /备用中转/ }).click();
  await btn('切换模型连接，当前为备用中转').waitFor();
  await page.keyboard.press('Meta+,');
  assert.match(await page.getByLabel('当前连接').locator('option:checked').innerText(), /备用中转/);
  await btn('关闭设置').click();
  const switched = await page.evaluate(() => JSON.parse(localStorage.getItem('pentim.settings.v1')));
  assert.equal(switched.presets.find((p) => p.id === switched.activeId).name, '备用中转');
  const backup = page.waitForRequest('https://fixture.invalid/backup/v1/chat/completions');
  await context.route('https://fixture.invalid/backup/v1/chat/completions', route =>
    route.fulfill({ json: { choices: [{ message: { content: '{"findings":[]}' } }] } }));
  await btn('汇总版本分歧').click();
  const request = await backup;
  assert.equal(request.postDataJSON().model, 'fixture-backup');
  assert.equal(await request.headerValue('authorization'), 'Bearer backup-fixture');
  assert.equal(calls.length, 4);
  assert.deepEqual(errors, []);
});
