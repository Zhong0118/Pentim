import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';

async function wordFile(revised) {
  const zip = await JSZip.loadAsync(await readFile(new URL('../fixtures/base.docx', import.meta.url)));
  const paragraphs = [];
  const run = (s, bold = false) => '<w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t>' + s + '</w:t></w:r>';
  const para = s => '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>' + s + '</w:p>';
  for (let i = 1; i <= 120; i++) {
    if (revised && i === 18) {
      for (let j = 1; j <= 36; j++) paragraphs.push(para(run('新增附录 ' + j)));
    }
    const text = '原段 ' + i + '　';
    if (i === 95) {
      const br = '<w:r><w:br/></w:r>';
      paragraphs.push(para(run('一期印制交给' + (revised ? '乙' : '甲') + '组') + br + run('保持原稿的说明') + br
        + run('二期发行交给' + (revised ? '丁' : '丙') + '组')));
      continue;
    }
    paragraphs.push(para(i === 73 ? run(text + '于周') + run(revised ? '四' : '五', true) + run('交付。')
      : i % 5 === 0 ? run(text + '安排在' + (revised ? '上午' : '下午') + '核对。')
      : run(text + '编辑与作者共同核对校样。')));
  }
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + paragraphs.join('') + '<w:sectPr><w:pgSz w:w="10200" w:h="13500"/><w:pgMar w:top="650" w:bottom="650" w:left="600" w:right="600"/></w:sectPr></w:body></w:document>');
  return { name: revised ? '修订.docx' : '初稿.docx', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await zip.generateAsync({ type:'nodebuffer' }) };
}

test('长 Word 原件双向滚动对齐，点击改字才定位右栏', async t => {
  const app = await preview({ preview: { host:'127.0.0.1', port:0, open:false } });
  t.after(() => new Promise(resolve => app.httpServer.close(resolve)));
  const files = await Promise.all([wordFile(false), wordFile(true)]);
  for (const engine of [webkit, chromium]) await t.test(engine.name(), async t => {
    const browser = await engine.launch(engine === chromium ? { channel:process.env.PENTIM_BROWSER_CHANNEL || undefined } : {});
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport:{ width:1280, height:800 }, reducedMotion:'reduce' });
    await page.goto(app.resolvedUrls.local[0]);
    await page.locator('input[type=file]').first().setInputFiles(files);
    const frames = page.locator('.word-frame');
    const selected = page.locator('.review-sidebar button[aria-current=true]');
    for (const [side, char] of ['五', '四'].entries()) {
      const marked = frames.nth(side).contentFrame().locator('p span[style*="bold"] mark');
      assert.equal(await marked.innerText(), char);
      assert.equal(await marked.count(), 1);
    }
    const state = () => page.locator('.original-side').evaluateAll(panes => panes.map(pane => {
      const frame = pane.querySelector('iframe');
      const edge = pane.getBoundingClientRect().top - frame.getBoundingClientRect().top;
      const first = Array.from(frame.contentDocument.querySelectorAll('article p')).find(p => p.getBoundingClientRect().bottom > edge);
      return { y:pane.scrollTop, text:first?.textContent };
    }));
    async function wheel(side, delta) {
      const rect = await page.locator('.original-side').nth(side).boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.wheel(0, delta);
    }
    async function paired(orig, side) {
      await page.waitForFunction(({orig,side}) => {
        const pane = document.querySelectorAll('.original-side')[side];
        return Math.abs(pane.scrollTop - orig) > 80;
      }, {orig,side});
      await page.waitForFunction(() => {
        const names = [...document.querySelectorAll('.original-side')].map(pane => {
          const frame = pane.querySelector('iframe'), edge = pane.getBoundingClientRect().top - frame.getBoundingClientRect().top;
          return [...frame.contentDocument.querySelectorAll('article p')].find(p => p.getBoundingClientRect().bottom > edge)?.textContent;
        });
        const number = text => text?.match(/^原段 (\d+)/)?.[1];
        return number(names[0]) && number(names[0]) === number(names[1]);
      });
    }
    const initialChange = await selected.innerText();
    await wheel(0,-12000);
    await page.waitForFunction(() => [...document.querySelectorAll('.original-side')].every(pane => pane.scrollTop === 0));
    await wheel(0, 980);
    await paired(0, 0);
    const before = await state();
    assert.ok(before[1].y - before[0].y > 300);
    await wheel(1, 350);
    await paired(before[1].y, 1);
    await page.getByRole('switch', {name:'左右同步滚动'}).click();
    const locked = await state();
    await wheel(0,-420);
    await page.waitForFunction(y => document.querySelector('.original-side').scrollTop < y - 100, locked[0].y);
    assert.equal((await state())[1].y, locked[1].y);
    assert.equal(await selected.innerText(), initialChange);

    const left = frames.nth(0).contentFrame(), right = frames.nth(1).contentFrame();
    const card = char => page.locator('.review-sidebar button').filter({has:page.locator('.review-snippets')}).filter({hasText:char});
    const list = selected.locator('xpath=../..');
    async function visibleCard(char) {
      await page.waitForFunction(char => {
        const btn = document.querySelector('.review-sidebar button[aria-current=true]');
        if (!btn?.textContent.includes(char)) return false;
        const bounds = btn.getBoundingClientRect(), area = btn.parentElement.parentElement.getBoundingClientRect();
        return bounds.top >= area.top - 1 && bounds.bottom <= area.bottom + 1;
      }, char, {timeout:4000}).catch(async error => {
        const observed = await selected.evaluate(btn => ({
          text: btn.innerText, top: btn.offsetTop, scroll: btn.parentElement.parentElement.scrollTop,
          bounds: [btn, btn.parentElement.parentElement].map(el => [el.getBoundingClientRect().top, el.getBoundingClientRect().bottom])
        }));
        assert.fail(error.message + ' · expected ' + char + ' · ' + JSON.stringify(observed));
      });
    }
    async function clickText(locator) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    // Click the printed glyph itself, including when several changes share a Word paragraph.
    await clickText(left.locator('mark').filter({hasText:'丙'}));
    await visibleCard('丁');
    assert.ok(await list.evaluate(el => el.scrollTop > 0));
    await left.getByText('保持原稿的说明', {exact:true}).click();
    await visibleCard('丁');
    // A second click on the same change reveals it again after the list was scrolled away.
    await list.evaluate(el => { el.scrollTop = 0; });
    await clickText(right.locator('mark').filter({hasText:'丁'}));
    await visibleCard('丁');
    await page.getByRole('button', {name:/^新增 \d+$/}).click();
    await page.getByRole('button', {name:'显示或隐藏审阅边栏'}).click();
    await clickText(left.locator('mark').filter({hasText:'甲'}));
    await visibleCard('乙');
    const laterInBlock = right.getByText('新增附录 35', {exact:true});
    await laterInBlock.scrollIntoViewIfNeeded();
    const reading = (await state())[1].y;
    await clickText(laterInBlock);
    await visibleCard('新增附录 1');
    assert.equal((await state())[1].y, reading);
    await card('四').click();
    await page.waitForFunction(() => {
      const pane = document.querySelector('.original-side'), frame = pane.querySelector('iframe');
      const paragraph = [...frame.contentDocument.querySelectorAll('p')].find(p => p.textContent.includes('于周五交付'));
      const y = frame.getBoundingClientRect().top + paragraph.getBoundingClientRect().top;
      return y >= pane.getBoundingClientRect().top && y < pane.getBoundingClientRect().bottom;
    });
    await page.getByRole('button', {name:'返回',exact:true}).click();
    await page.getByRole('button', {name:'继续比较'}).click();
    await frames.nth(1).contentFrame().locator('mark').first().waitFor();
  });
});

test('PPT 只在一侧出现的页面，在原件、纯文本与页面视觉里都只列一次', async t => {
  const app = await preview({ preview:{ host:'127.0.0.1', port:0, open:false } });
  t.after(() => new Promise(resolve => app.httpServer.close(resolve)));
  const browser = await chromium.launch({ channel:process.env.PENTIM_BROWSER_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(app.resolvedUrls.local[0]);
  const files = ['base.pptx','revised.pptx'].map(name => fileURLToPath(new URL('../fixtures/'+name, import.meta.url)));
  await page.locator('input[type=file]').first().setInputFiles(files);
  const label = page.getByText('新增页 · 仅在右侧版本的第 1 页出现', {exact:true});
  await label.waitFor();
  for (const view of ['原件对照','纯文本','页面视觉']) {
    await page.getByRole('button', {name:view, exact:true}).click();
    await label.waitFor();
    if (view === '纯文本') {
      await page.locator('[data-pane="b"]').getByText('新增封面').waitFor();
      assert.equal(await page.locator('[data-pane]').count(), 1);
    } else {
      await page.getByRole('img', {name:'原幻灯片第 1 页'}).waitFor();
      assert.equal(await page.locator('.original-side').count(), 1);
    }
  }
});
