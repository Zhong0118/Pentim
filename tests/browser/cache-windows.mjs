import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

test('双窗口共享缓存时，首次普通写入保留批量任务，首次显式清空取消旧任务', async t => {
  const app = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
  t.after(() => new Promise(resolve => app.httpServer.close(resolve)));
  const browser = await chromium.launch({ channel: process.env.PENTIM_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());

  for (const clear of [false, true]) {
    await t.test(clear ? 'B 清空后 A 停止派发且旧回复不回填' : 'B 首次写入后 A 完成 4/4', { timeout: 25000 }, async t => {
      const context = await browser.newContext();
      t.after(() => context.close());
      context.setDefaultTimeout(8000);
      await context.addInitScript(() => {
        if (!localStorage.getItem('pentim.settings.v1'))
          localStorage.setItem('pentim.settings.v1', JSON.stringify({
            provider: 'openai', model: 'fixture', baseUrl: location.origin + '/fixture/v1',
          }));
      });
      const a = await context.newPage();
      await a.goto(app.resolvedUrls.local[0]);
      const popup = a.waitForEvent('popup');
      await a.evaluate(() => window.open(location.href, 'review-B', 'popup,width=960,height=700'));
      const b = await popup;
      const base = ['条款一 10', '间隔甲', '条款二 20', '间隔乙', '条款三 30', '间隔丙', '条款四 40'];
      const file = (name, lines) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n')) });
      const files = (p, list) => p.locator('input[type=file]').first().setInputFiles(list);
      await files(a, [file('A.txt', base), file('修订.txt', base.map(line => line.replace('0', '9')))]);
      await files(b, [file('B.txt', ['另一份 1']), file('B2.txt', ['另一份 2'])]);
      const button = (p, name) => p.getByRole('button', { name, exact: true });
      const arrivals = [];
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const reply = { choices: [{ message: { content: '{"tag":"数据变更","impact":"核对金额"}' } }] };
      await a.route('**/fixture/v1/chat/completions', async route => {
        arrivals.push(route.request().postDataJSON().messages.at(-1).content);
        await gate;
        await route.fulfill({ json: reply }).catch(() => {}); // A clear can abort the held requests.
      });
      await b.route('**/fixture/v1/chat/completions', route => route.fulfill({ json: reply }));
      const storageKey = 'pentim.ai.explanations.v1';
      assert.equal(await a.evaluate(k => localStorage.getItem(k), storageKey), null);
      try {
        await button(a, '批量语义归类').click();
        await a.getByText(/共 4 处改动，0 处已命中缓存/).waitFor();
        await button(a, '确认并开始').click();
        await t.waitFor(() => arrivals.length === 2, { timeout: 8000 });
        const observed = a.evaluate(key => new Promise(resolve => {
          const listener = e => {
            if (e.key === key) {
              window.removeEventListener('storage', listener);
              resolve([e.oldValue, JSON.parse(e.newValue).generation]);
            }
          };
          window.addEventListener('storage', listener);
        }), storageKey);
        if (clear) {
          await button(b, '偏好设置').click();
          await button(b, '清空解读缓存').click();
        } else {
          await button(b, '解读这处').click();
        }
        const [old, generation] = await observed;
        assert.equal(old, null);
        assert.equal(Boolean(generation), clear);
        if (clear) await button(a, '批量语义归类').waitFor();
        release();
        if (clear) {
          // Wait for the held requests to leave the cache before checking for stale writes.
          await a.evaluate(async key => {
            const { held } = await navigator.locks.query();
            await Promise.all(held.filter(lock => lock.name.startsWith(key + ':'))
              .map(lock => navigator.locks.request(lock.name, () => {})));
          }, storageKey);
          await button(a, '批量语义归类').click();
          await a.getByText(/共 4 处改动，0 处已命中缓存/).waitFor();
          assert.equal(arrivals.length, 2);
          assert.deepEqual(await a.evaluate(k => JSON.parse(localStorage.getItem(k)).entries, storageKey), []);
        } else {
          await a.getByText('完成 · 4 / 4 处已归类', { exact: true }).waitFor();
          assert.equal(new Set(arrivals).size, 4);
          assert.equal(await a.evaluate(k => JSON.parse(localStorage.getItem(k)).entries.length, storageKey), 5);
        }
      } finally { release(); }
    });
  }
});
