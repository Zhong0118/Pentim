import assert from 'node:assert/strict';
import test from 'node:test';
import { openDesktop } from './desktop-fixture.mjs';

test('长稿总览的下一处和快捷键把选中行带回可见区域', async t => {
  const { page, button } = await openDesktop(t);
  await page.setViewportSize({width: 960, height: 700});
  const file = n => ({
    name: n + '.md', mimeType: 'text/markdown',
    buffer: Buffer.from(Array.from({ length: 120 }, (_, i) => i % 2 ? '同段 ' + i : '交付日期 ' + i + ' 版本 ' + n).join('\n')),
  });
  await page.locator('input[type=file]').first().setInputFiles([file(1),file(2),file(3)]);
  await button('下一处变化').click();
  for (let i = 0; i < 25; i++) await page.keyboard.press('Alt+ArrowDown');
  const active = page.locator('[data-row-key][aria-current=true]');
  const visible = await active.evaluate(el => {
    const rect = el.getBoundingClientRect(), box = el.parentElement.getBoundingClientRect();
    return rect.top >= box.top && rect.bottom <= box.bottom;
  });
  assert.ok(visible, '所选行应在总览视口内');
  const key = await active.getAttribute('data-row-key');
  await button('存疑').click();
  await button('下一处未判断').click();
  assert.notEqual(await active.getAttribute('data-row-key'), key);
  await button('下一处存疑').click();
  assert.equal(await active.getAttribute('data-row-key'), key);
});

test('双稿可以循环定位待审和存疑，切换筛选不会漏掉其他类型', async t => {
  const { page, button } = await openDesktop(t);
  await page.getByRole('button',{name:/Claude 改写/}).first().click();
  await page.getByText('A 15 → B 13', { exact: true }).waitFor();
  await button('存疑').click();
  await button('下一处未判断').click();
  await button('认可').click();
  await button('下一处未判断').click();
  const position = () => page.locator('.diff-stepper').innerText();
  assert.match(await position(), /3 \/ 8/);
  await button('删除 1').click();
  await button('下一处存疑').click();
  assert.match(await position(), /1 \/ 8/);
  assert.equal(await button('存疑').getAttribute('aria-pressed'), 'true');
  await button('下一处未判断').click();
  assert.match(await position(), /3 \/ 8/);
  await button('下一处存疑').click();
  await button('存疑').click();
  assert.ok(await button('下一处存疑').isDisabled());
});
