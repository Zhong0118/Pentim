import assert from 'node:assert/strict';
import { writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { openDesktop } from './desktop-fixture.mjs';
import { measureContrast } from './contrast.mjs';

async function checkView(page, name) {
  const dir = process.env.PENTIM_SCREENSHOTS;
  if (dir) await page.screenshot({ path: join(dir, name + '.png') });
  assert.deepEqual((await page.evaluate(measureContrast)).failures, []);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
}

test('重开合同恢复判断、批注和位置，内容变更时旧结论失效', async t => {
  const { page, dir, dialogs, button } = await openDesktop(t);
  const a = join(dir,'合同 A.txt'), b = join(dir,'合同 B.txt');
  await writeFile(a,'合同金额 8,000 元\n交付日期 2026-12-15\n折扣 5%\n净重 3 kg');
  await writeFile(b,'合同金额 8,800 元\n交付日期 2026-12-18\n折扣 8%\n净重 3 g');
  dialogs.push([a,b]);
  await button('打开文件').click();
  await button('认可').click();
  await button('关键数据').click();
  await page.locator('.key-item').nth(3).waitFor();
  await checkView(page,'data-all');
  const filter = page.getByLabel('筛选关键数据');
  for (const kind of ['金额','百分比','单位','日期']) {
    await filter.selectOption(kind);
    assert.equal(await page.locator('.key-item').count(), 1);
    assert.match(await page.locator('.key-change').innerText(),new RegExp(kind));
  }
  await page.locator('.key-item button').first().click();
  await button('存疑').click();
  await button('添加批注').click();
  await page.getByLabel('审阅批注').fill('请财务核对日期');
  await page.reload();
  await page.locator('.recent-entry button').first().click();
  await page.getByText('已判断 2 / 4').waitFor();
  assert.equal(await page.getByLabel('审阅批注').inputValue(),'请财务核对日期');
  assert.equal(await button('存疑').getAttribute('aria-pressed'),'true');
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/8,800|2026-12-18/);
  await page.setViewportSize({width:860,height:580});
  await checkView(page,'journal');
  await writeFile(b,'合同金额 8,800 元\n交付日期 2026-12-19\n折扣 8%\n净重 3 g');
  await page.reload();
  await page.locator('.recent-entry button').first().click();
  await page.getByText('已判断 1 / 4').waitFor();
  await button('下一处未判断').click();
  assert.equal(await page.getByLabel('审阅批注').count(),0);
  await button('返回').click();
  await button('清空历史').click();
  await button('确认删除').click();
  await page.locator('.recent-entry').waitFor({state:'detached'});
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/请财务核对日期/);
});

test('版本时间线跨启动保留跟踪起点，原件移走后可任选快照并清空', async t => {
  const { page, dir, dialogs, button, focus } = await openDesktop(t);
  const path = join(dir,'年度预算.md');
  await writeFile(path,'预算 8000 元');
  dialogs.push([path]);
  await button('打开文件').click();
  await button('跟踪这份文件的修改').click();
  await page.getByText('已判断 0 / 0').waitFor();
  const list = page.locator('.timeline-item');
  async function open(count) {
    await button('版本时间线').click();
    await list.nth(count-1).waitFor();
    assert.equal(await list.count(),count);
  }
  await writeFile(path,'预算 9000 元');
  await focus();
  await page.getByText('已判断 0 / 1').waitFor();
  await button('存疑').click();
  await open(2);
  await page.reload();
  await page.locator('.recent-entry button').first().click();
  await page.getByText('已判断 1 / 1').waitFor();
  await writeFile(path,'预算 9500 元');
  await focus();
  await page.waitForFunction(() => document.querySelector('.comparison-results')?.textContent.includes('9500'));
  await page.emulateMedia({colorScheme:'dark'});
  await page.setViewportSize({width:960,height:700});
  await open(3);
  await rm(path);
  const choose = i => list.nth(i).locator('button').first().click();
  await choose(2);
  await choose(1);
  await checkView(page,'timeline');
  await button('比较所选版本').click();
  await page.waitForFunction(() => document.querySelector('.comparison-results')?.textContent.includes('9000'));
  assert.match(await page.locator('.comparison-results').textContent(),/8000/);
  await page.reload();
  await page.locator('.recent-entry button').first().click();
  await page.getByText('已判断 0 / 1').waitFor();
  await open(3);
  await button('清空此文件').click();
  await button('取消').click();
  assert.equal(await list.count(),3);
  await button('清空此文件').click();
  await button('确认删除').click();
  await page.getByText(/选择一份本地文件，点击/).waitFor();
  assert.equal(await list.count(),0);
});

test('表格按列名识别金额，切回审阅保留单元格选择',async t=>{
  const {page,button,dialogs,dir}=await openDesktop(t);
  const inputs = [join(dir,'原价.csv'),join(dir,'报价.csv')];
  await Promise.all(inputs.map((path,i)=>writeFile(path,'物料,单价,税率\n纸张,'+(i?270:250)+','+(i?'12%':'10%'))));
  dialogs.push(inputs);
  await button('打开文件').click();
  await button('关键数据').click();
  await page.getByLabel('筛选关键数据').selectOption('金额');
  assert.match(await page.locator('.key-item').innerText(),/250/);
  await page.getByLabel('筛选关键数据').selectOption('百分比');
  await page.locator('.key-item button').first().click();
  await button('认可').click();
  await button('全部改动').click();
  await page.getByText('本表已判断 1 / 2').waitFor();
  await page.reload();
  await page.locator('.recent-entry button').first().click();
  await page.getByText('本表已判断 1 / 2').waitFor();
  assert.equal(await page.locator('.sheet-grid button[aria-current=true]').getAttribute('aria-label'),'C2');
});
