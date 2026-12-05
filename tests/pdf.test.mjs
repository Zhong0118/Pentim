import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readBrowserFile } from '../src/lib/fileIO.ts';
import { checkCompatibility } from '../src/lib/format.ts';

async function fixture(name, filename = name, onProgress) {
  return readBrowserFile(new File([await readFile(new URL('./fixtures/' + name, import.meta.url))], filename), onProgress);
}
async function compare(a, b) {
  const { comparePages } = await import('../src/lib/comparison/pages.ts');
  return comparePages(a, b, 'pdf');
}
const page = (...lines) => ({ lines });
const pair = (left, right, kind, moved = false) => ({ left, right, kind, moved });

test('PDF 外观按物理页核对，单页失败保留后续结果，取消后停止回传', async () => {
  const { scanPdfVisuals } = await import('../src/lib/formats/pdfVisual.ts');
  const files = await Promise.all(['a','b'].map(async id => {
    const name = 'visual-' + id + '.pdf';
    return new File([await readFile(new URL('./fixtures/' + name, import.meta.url))],name);
  }));
  const pairs = [1, 99, 2].map(i => ({key:String(i), left:i, right:i}));
  const seen = new Map();
  await scanPdfVisuals(...files,pairs,new AbortController().signal,(key,result) => seen.set(key,result));
  assert.equal(seen.get('1').changedPixels,0);
  assert.equal(seen.get('99'),'failed');
  assert.equal(seen.get('2').diffPercent,10);
  const controller = new AbortController(), visited = [];
  await assert.rejects(scanPdfVisuals(...files,pairs,controller.signal,key => {
    visited.push(key); controller.abort();
  }),{name:'AbortError'});
  assert.deepEqual(visited,['1']);
});

test('正文小图中的中英文和短数字参与比较，两图之间的徽标和纯图标页跳过 OCR', async () => {
  const progress = [];
  const [a, b] = await Promise.all([
    fixture('small-scan-base.pdf', '原稿', message => progress.push(message)),
    fixture('small-scan-revised.pdf'),
  ]);
  for (const [version, amount] of [[a, '100'], [b, '120']]) {
    assert.deepEqual(version.pages[0].lines, [
      'Project Atlas', 'Payment details', '项目预算 ' + amount + ' 元', 'Due Friday', '42', 'Net 30', 'Internal copy',
    ]);
    assert.equal(version.pages[0].ocr, 'recognized');
    assert.deepEqual(version.pages[1], page('Project Atlas', 'Payment details', 'Internal copy'));
    assert.deepEqual(version.pages[2].lines, ['项目预算 ' + amount + ' 元', 'Due Friday', '42', 'Net 30']);
    assert.deepEqual(version.pages[3], page());
  }
  assert.deepEqual(progress, ['正在识别「原稿」第 1 / 4 页', null, '正在识别「原稿」第 3 / 4 页', null]);
  assert.deepEqual(await compare(a.pages, b.pages), [
    pair(0, 0, 'modified'), pair(1, 1, 'same'), pair(2, 2, 'modified'), pair(3, 3, 'unreadable'),
  ]);
  const { computePairDiff } = await import('../src/lib/diffEngine.ts');
  const diff = computePairDiff({ id: a.id, lines: a.pages[0].lines }, { id: b.id, lines: b.pages[0].lines });
  assert.deepEqual(diff.changes.map(c => [c.leftText, c.rightText]), [['项目预算 100 元', '项目预算 120 元']]);
});

test('混合页保留原生页眉页脚、按位置合并扫描正文，插页后只高亮预算改字', async () => {
  const [a, b] = await Promise.all([fixture('mixed-base.pdf'), fixture('mixed-revised.pdf')]);
  for (const [body, amount] of [[a.pages[0], '100'], [b.pages[1], '120']]) {
    assert.deepEqual(body.lines, [
      'Project Atlas', '交付清单', '项目预算 ' + amount + ' 元', 'Delivery date: Friday', 'Project Atlas', 'Internal copy',
    ]);
    assert.equal(body.ocr, 'recognized');
    assert.equal(body.bodyTitle, '交付清单');
  }
  assert.deepEqual(a.pages[1], page('Project Atlas', 'Native appendix'));
  assert.deepEqual(a.pages[2], { lines: ['Project Atlas', 'Internal copy'], ocr: 'empty' });
  assert.deepEqual(await compare(a.pages, b.pages), [
    pair(null, 0, 'added'), pair(0, 1, 'modified'), pair(1, 2, 'same'), pair(2, 3, 'unreadable'),
  ]);
  const { computePairDiff } = await import('../src/lib/diffEngine.ts');
  const diff = computePairDiff({ id: a.id, lines: a.pages[0].lines }, { id: b.id, lines: b.pages[1].lines });
  assert.deepEqual(diff.changes.map(c => [c.leftText, c.rightText]), [['项目预算 100 元', '项目预算 120 元']]);
});

test('混合页 OCR 失败时，仅凭页眉不能判定正文相同', async () => {
  const header = { lines: ['Project Atlas'], ocr: 'failed' };
  assert.deepEqual(await compare([header], [header]), [pair(0, 0, 'unreadable')]);
});

test('带偏移的扫描图只补入文字层遗漏的行，完整的隐藏文字层直接复用', async () => {
  const progress = [];
  const v = await fixture('mixed-layer.pdf', '图层.pdf', message => progress.push(message));
  assert.deepEqual(v.pages[0].lines, ['Project Atlas', 'Payment schedule', 'Amount 350', 'Second delivery']);
  assert.equal(v.pages[0].ocr, 'recognized');
  assert.deepEqual(v.pages[1], { lines: v.pages[0].lines });
  assert.deepEqual(progress, ['正在识别「图层.pdf」第 1 / 2 页', null]);
});

test('纯扫描 PDF 本机识别中英文，插入封面后仍能定位金额改动，空白页保留待核对', async () => {
  const [a, b] = await Promise.all([fixture('scan-base.pdf'), fixture('scan-revised.pdf')]);
  assert.deepEqual(a.pages.map(p => p.ocr), ['recognized', 'empty']);
  assert.deepEqual(b.pages.map(p => p.ocr), ['recognized', 'recognized', 'empty']);
  for (const [body, amount] of [[a.pages[0], '100'], [b.pages[1], '120']]) {
    assert.equal(body.lines[0], '交付清单');
    assert.ok(body.lines.includes('项目预算 ' + amount + ' 元'));
    assert.match(body.lines.join(' '), /Delivery date:\s*Friday/i);
  }
  assert.deepEqual(await compare(a.pages, b.pages), [
    pair(null, 0, 'added'), pair(0, 1, 'modified'), pair(1, 2, 'unreadable'),
  ]);
});

test('按 PDF 文件头识别，中文字体和同一行的多个文字片段组成正文，只在图片页启用 OCR', async () => {
  const progress = [];
  const v = await fixture('base.pdf', '原稿', text => progress.push(text));
  assert.equal(v.family, 'pdf');
  assert.deepEqual(v.pages.slice(0, 2).map(p => p.lines), [
    ['项目说明', '交付前确认预算和收件地址。'], ['预算', '单价 100 元'],
  ]);
  assert.deepEqual(v.pages.map(p => p.ocr), [undefined, undefined, 'recognized']);
  assert.deepEqual(progress, ['正在识别「原稿」第 3 / 3 页', null]);
  assert.match(v.pages[2].lines.join(' '), /FOR REVIEW/i);
  assert.equal(checkCompatibility([v, await fixture('revised.pdf')]), null);
  assert.match(checkCompatibility([v, await fixture('base.pptx')]), /同类/);
});

test('真实 PDF 插页、原生改字与扫描页改字分别标注，反向比较显示删页', async () => {
  const [a, b] = await Promise.all([fixture('base.pdf'), fixture('revised.pdf')]);
  assert.deepEqual(await compare(a.pages, b.pages), [
    pair(null, 0, 'added'), pair(0, 1, 'same'), pair(1, 2, 'modified'), pair(2, 3, 'modified'),
  ]);
  assert.equal((await compare(b.pages, a.pages)).filter(p => p.kind === 'removed').length, 1);
});

test('无标题的修订页按正文线索和相邻页配对，整页重写可并排审阅', async () => {
  const a = [page('预计六月十日交付报告'), page('附件')];
  const b = [page('新封面'), page('预计六月十五日交付报告'), page('附件')];
  assert.deepEqual(await compare(a, b), [pair(null, 0, 'added'), pair(0, 1, 'modified'), pair(1, 2, 'same')]);
  assert.deepEqual(await compare([page('旧稿')], [page('完全重写')]), [pair(0, 0, 'modified')]);
});

test('重复页眉和章节标题下按正文跨段配对，保留移章、增删页和页脚修改', async () => {
  const chapter = (body, n) => page('巡展执行手册', '到站交接', body, '第 ' + n + ' 页');
  const a = ['西埠书库卸车', '左右声道分轨录音并校对字幕', '休息廊放置杯架', '借用木台核对台账', '手工拓印工作台', '开馆前轮班演练'];
  const b = ['西埠书库卸车', '雨棚检修使用后门', '休息廊放置杯架', '手工拓印工作台', '开馆前轮班演练', '左右声道分轨录音并复核字幕'];
  const originals = a.map((s, i) => chapter(s, i + 1)), revisions = b.map((s, i) => chapter(s, i + 1));
  const expected = [
    pair(0, 0, 'same'), pair(null, 1, 'added'), pair(2, 2, 'same'), pair(3, null, 'removed'),
    pair(4, 3, 'modified'), pair(5, 4, 'modified'), pair(1, 5, 'modified', true),
  ];
  assert.deepEqual(await compare(originals, revisions), expected);
  const reverse = await compare(revisions, originals);
  assert.ok(reverse.some(p => p.left === 5 && p.right === 1 && p.moved));
});

test('仅一侧有文字层时不将整页误报为正文增删，两侧缺少文字时也不能判定正文相同', async () => {
  for (const [left, right] of [[page(), page('有字')], [page('有字'), page()], [page(), page()]]) {
    assert.deepEqual(await compare([left], [right]), [pair(0, 0, 'unreadable')]);
  }
});

test('受密码保护和损坏的 PDF 给出文件名和处理提示', async () => {
  await assert.rejects(fixture('locked.pdf'), /locked\.pdf.*密码/);
  await assert.rejects(readBrowserFile(new File(['invalid'], '损坏.pdf')), /损坏\.pdf.*重新导出/);
});

test('相邻字段的单字符扫描值参与比较，带字徽标的更换跳过', async () => {
  const [a, b] = await Promise.all([fixture('glyph-base.pdf'), fixture('glyph-revised.pdf')]);
  assert.deepEqual(a.pages[0].lines, ['Quantity:', '7']);
  assert.deepEqual(b.pages[0].lines, ['Quantity:', '9']);
  assert.deepEqual(a.pages[1].lines, ['Inventory', 'Status:', '6']);
  assert.deepEqual(b.pages[1].lines, ['Inventory', 'Status:', '8']);
  for (const version of [a, b]) {
    const box = version.pdfLayout[0][1];
    assert.ok(box.left > 0.30 && box.right < 0.40 && box.top < box.bottom);
  }
});

test('手动 OCR 只重跑指定物理页，返回同一页的正文与可定位边界框', async () => {
  const { readPdfPages } = await import('../src/lib/formats/pdf.ts');
  const name = 'mixed-revised.pdf';
  const file = new File([await readFile(new URL('./fixtures/' + name, import.meta.url))], name);
  const progress = [],
    layouts = [];
  const pages = await readPdfPages(
    file,
    (msg) => progress.push(msg),
    (boxes) => layouts.push(boxes),
    1,
  );
  assert.equal(pages.length, 1);
  assert.equal(pages[0].ocr, 'recognized');
  assert.equal(pages[0].bodyTitle, '交付清单');
  assert.ok(pages[0].lines.includes('项目预算 120 元'));
  assert.equal(layouts.length, 1);
  assert.equal(layouts[0].length, pages[0].lines.length);
  assert.ok(layouts[0].every((b) => b.right > b.left && b.bottom > b.top));
  assert.deepEqual(progress, ['正在识别「mixed-revised.pdf」第 2 / 4 页', null]);
});
