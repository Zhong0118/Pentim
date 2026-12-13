import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import { preview } from 'vite';
import { utils, write } from 'xlsx';

test('Excel 切稿和交换左右按共有稿物理地址定位，目标消失时逐级回退', async t => {
  const site = await preview({preview:{host:'127.0.0.1',port:0,open:false}});
  t.after(() => site.close());
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const versions = ['A','B','C','D'].map((name, i) => {
    const book = utils.book_new();
    const add = (tab, rows) => utils.book_append_sheet(book, utils.aoa_to_sheet(rows), tab);
    add('总表', [['ID', '备注'], ['K', name]]);
    const rows = [['甲', name], ['乙', i === 3 ? 'A' : name]];
    if (i === 1) rows.reverse();
    add('跟进', [['ID', '备注'], ...rows]);
    if (i === 1) add('临时', [['仅 B 稿']]);
    return {name:name+'.xlsx', mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer:write(book, {type:'buffer',bookType:'xlsx'})};
  });
  await page.goto(site.resolvedUrls.local[0]);
  await page.locator('input[type=file]').first().setInputFiles(versions);
  const tab = name => page.getByRole('tab', {name:new RegExp(name)});
  const btn = name => page.getByRole('button', {name, exact:true});
  async function selected(name, address) {
    assert.equal(await tab(name).getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('.sheet-grid button[aria-current=true]').getAttribute('aria-label'), address);
  }
  await tab('跟进').click();
  await btn('B3 → B2').click(); // A/B · 乙
  await btn('存疑').click();
  await btn('下一处未判断').click();
  await selected('跟进', 'B2 → B3');
  await btn('下一处存疑').click();
  await selected('跟进', 'B3 → B2');
  await btn('认可').click();
  assert.ok(await btn('下一处存疑').isDisabled());
  await btn('切换到版本 C').click();
  await selected('跟进', 'B3'); // A/C
  assert.deepEqual(await page.locator('aside dd').allTextContents(), ['文本 · A', '文本 · C']);
  assert.equal(await btn('认可').getAttribute('aria-pressed'), 'false');
  await btn('交换左右版本').click(); // C/A
  await btn('切换到版本 B').click();
  await selected('跟进', 'B3 → B2'); // C/B uses the C side inherited from A/C
  await btn('交换左右版本').click();
  await selected('跟进', 'B2 → B3');
  await btn('切换到版本 A').click();
  await btn('交换左右版本').click();
  await selected('跟进', 'B3 → B2');
  assert.equal(await btn('认可').getAttribute('aria-pressed'), 'true');
  await btn('切换到版本 D').click();
  await selected('跟进', 'B2'); // 乙 now unchanged; first change on the same sheet
  await btn('切换到版本 B').click();
  await tab('临时').click();
  await btn('切换到版本 C').click();
  await selected('总表', 'B2'); // sheet only existed in B
});

test('PDF 未打开的视觉改动进入筛选与导出，透明及不同大小的图片卷帘使用同一画布', async t => {
  const site = await preview({preview:{host:'127.0.0.1',port:0,open:false}});
  t.after(() => new Promise(resolve => site.httpServer.close(resolve)));
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:800},colorScheme:'light'});
  const button = name => page.getByRole('button',{name,exact:true});
  const input = page.locator('input[type=file]').first();

  await t.test('直接导出三页报告，排除相同页，保留末页色块位移和审阅结论', async () => {
    await page.goto(site.resolvedUrls.local[0]);
    await input.setInputFiles(['a','b'].map(id => fileURLToPath(new URL('../fixtures/visual-'+id+'.pdf',import.meta.url))));
    async function report(format) {
      await button('导出审阅报告').click();
      const download = page.waitForEvent('download');
      await page.getByRole('menuitem',{name:format}).click();
      return readFile(await (await download).path(),'utf8');
    }
    const md = await report('Markdown（.md）');
    assert.match(md,/已判断 0 \/ 2/);
    assert.match(md,/第 3 页 → 第 3 页 · 视觉差异 10%/);
    assert.doesNotMatch(md,/第 2 页/);
    const line = page.getByRole('button',{name:'原文第 2 行改动'});
    const ink = await line.locator('.pdf-mark').evaluate(mark => {
      const rect = mark.getBoundingClientRect(), paper = mark.closest('.pdf-page').getBoundingClientRect();
      return {left:(rect.left-paper.left)*400/paper.width, width:rect.width*400/paper.width};
    });
    // Helvetica 16 pt puts the three digits at x=163.94 pt on this 400 pt page.
    assert.ok(Math.abs(ink.left-163.94)<2 && Math.abs(ink.width-26.69)<2,JSON.stringify(ink));
    await button('显示或隐藏审阅边栏').click();
    await line.click();
    await page.locator('.page-anchors button[aria-current=true]').waitFor();
    await page.getByRole('switch',{name:'只看有改动页'}).click();
    await page.locator('.review-sidebar button').filter({hasText:'视觉差异 10%'}).click();
    assert.match(await page.locator('.section-picker').innerText(),/第 3 页 → 第 3 页/);
    await button('存疑').click();
    await button('下一处未判断').click();
    assert.match(await page.locator('.section-picker').innerText(), /第 1 页 → 第 1 页/);
    await button('下一处存疑').click();
    assert.match(await page.locator('.section-picker').innerText(), /第 3 页 → 第 3 页/);
    await button('认可').click();
    const html = await report('独立 HTML（.html）');
    assert.match(html,/已判断 1 \/ 2 · 认可 1/);
    assert.match(html,/第 3 页 → 第 3 页 · 视觉差异 10%<\/h2><p>人工结论 · 认可/);
  });

  await t.test('忽略正文大小写时仍能发现同一页上的色块移动', async () => {
    await page.goto(site.resolvedUrls.local[0]);
    const files = await Promise.all(['a','b'].map(async id => {
      const pdf = await readFile(new URL('../fixtures/visual-'+id+'.pdf',import.meta.url),'latin1');
      return {name:id+'.pdf', mimeType:'application/pdf',
        buffer:Buffer.from(id === 'b' ? pdf.replace('Print proof','Print Proof') : pdf,'latin1')};
    }));
    await input.setInputFiles(files);
    await button('纯文本').click();
    await button('比对选项').click();
    await page.getByRole('switch',{name:'忽略大小写'}).click();
    await page.keyboard.press('Escape');
    await page.locator('.review-sidebar button').filter({hasText:/第 3 页 → 第 3 页.*视觉差异/s}).waitFor({timeout:5000});
  });

  await t.test('截图验证透明孔与较小原稿以外的区域都显示原稿底色', async () => {
    await page.goto(site.resolvedUrls.local[0]);
    const data = await page.evaluate(() => [100,200].map((width,i) => {
      const c = document.createElement('canvas');
      c.width = width; c.height = 100;
      const g = c.getContext('2d');
      g.fillStyle = 'red'; g.fillRect(0,0,100,100);
      if (i) { g.fillStyle = 'blue'; g.fillRect(100,0,100,100); }
      else g.clearRect(10,10,40,40);
      return c.toDataURL().split(',')[1];
    }));
    await input.setInputFiles(data.map((encoded,i) => ({name:i?'B.png':'A.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')})));
    const stage = page.locator('.media-checker .cursor-ew-resize');
    await stage.waitFor();
    const rect = await stage.boundingBox();
    await page.mouse.click(rect.x + 0.84 * rect.width, rect.y + rect.height / 2);
    const screenshot = (await stage.screenshot()).toString('base64');
    const colors = await page.evaluate(async encoded => {
      const img = new Image(); img.src = 'data:image/png;base64,'+encoded; await img.decode();
      const c = document.createElement('canvas'); c.width=img.naturalWidth; c.height=img.naturalHeight;
      const ctx = c.getContext('2d'); ctx.drawImage(img,0,0);
      return [.15,.38,.65,.94].map(x => [...ctx.getImageData(Math.floor(x*c.width),Math.floor(.28*c.height),1,1).data]);
    },screenshot);
    assert.deepEqual(colors,[[255,255,255,255],[255,0,0,255],[255,255,255,255],[0,0,255,255]]);
    assert.match(await page.locator('aside').innerText(),/58%/);
  });
});
