import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readBrowserFile } from '../src/lib/fileIO.ts';
import { checkCompatibility } from '../src/lib/format.ts';
import { compareSlides } from '../src/lib/comparison/slides.ts';

async function load(name) {
  const bytes = await readFile(new URL('./fixtures/' + name, import.meta.url));
  return readBrowserFile(new File([bytes], name));
}

const slide = (id, ...lines) => ({ id, lines });
const pair = (left, right, kind, moved = false) => ({ left, right, kind, moved });

test('读取实际放映顺序、表格与空页，演讲者备注不进入正文', async () => {
  const deck = await load('revised.pptx');
  assert.equal(deck.family, 'presentation');
  assert.deepEqual(deck.slides.map(s => s.lines), [
    ['新增封面'], ['项目说明'], ['下次会议'], ['预算', '项目\t金额', '样品\t120 元'], [],
  ]);
  const text = await readBrowserFile(new File(['正文'], 'base.txt'));
  assert.match(checkCompatibility([deck, text]), /跨类型/);
});

test('新版插入封面、调序并修改预算时，只列出三个有变化的页面', async () => {
  const [base, revised] = await Promise.all([load('base.pptx'), load('revised.pptx')]);
  assert.deepEqual(compareSlides(base.slides, revised.slides), [
    pair(null, 0, 'added'), pair(0, 1, 'same'), pair(3, 2, 'same', true),
    pair(1, 3, 'modified'), pair(2, 4, 'same'),
  ]);
  const reverse = compareSlides(revised.slides, base.slides);
  assert.equal(reverse.filter(r => r.kind === 'removed').length, 1);
  assert.equal(reverse.filter(r => r.moved).length, 1);
});

test('重新导出导致数字 ID 顺移时，同标题的正文修订可跨页配对', () => {
  const a = [slide(256, '甲'), slide(257, '预算', '100'), slide(258, '尾页')];
  const b = [slide(256, '封面'), slide(257, '甲'), slide(258, '预算', '120'), slide(259, '尾页')];
  assert.deepEqual(compareSlides(a, b), [
    pair(null, 0, 'added'), pair(0, 1, 'same'), pair(1, 2, 'modified'), pair(2, 3, 'same'),
  ]);
});

test('保留相同正文的不同页，识别空页删除、调序同时编辑以及空格标点改动', () => {
  const a = [slide(1, '重复'), slide(2, '重复'), slide(3), slide(4, '标点'), slide(5, '尾页')];
  const b = [slide(4, ' 标点！'), slide(1, '重复'), slide(2, '重复'), slide(5, '尾页')];
  const rows = compareSlides(a, b);
  assert.deepEqual(rows.find(r => r.left === 3), pair(3, 0, 'modified', true));
  assert.deepEqual(rows.find(r => r.left === 2), pair(2, null, 'removed'));
  assert.equal(rows.filter(r => r.kind === 'same' && !r.moved).length, 3);
});

test('插页后重新编号，正文只改空格和标点时仍配回原页', () => {
  const a = [slide(1, '周报'), slide(2, '今天交付'), slide(3, '结束')];
  const b = [slide(1, '封面'), slide(2, '周报'), slide(3, '今天 交付。'), slide(4, '结束')];
  assert.deepEqual(compareSlides(a, b), [
    pair(null, 0, 'added'), pair(0, 1, 'same'), pair(1, 2, 'modified'), pair(2, 3, 'same'),
  ]);
});

test('创建标识区分移位并重写的页和回收相同数字 ID 的新页', () => {
  const a = [{ ...slide(1, '原版'), creationId: '77' }, { ...slide(2, '删除'), creationId: '78' }];
  const b = [{ ...slide(1, '新建'), creationId: '79' }, { ...slide(2, '重写'), creationId: '77' }];
  const rows = compareSlides(a, b);
  assert.deepEqual(rows.find(r => r.right === 1), pair(0, 1, 'modified'));
  assert.deepEqual(rows.find(r => r.right === 0), pair(null, 0, 'added'));
  const replacement = compareSlides([a[0]], [b[0]]);
  assert.deepEqual(replacement.map(r => r.kind).sort(), ['added', 'removed']);
});

test('旧版、损坏或伪装为 PPTX 的文件给出可操作的错误', async () => {
  await assert.rejects(readBrowserFile(new File(['binary'], '旧版.ppt')), /另存为.*\.pptx/);
  await assert.rejects(readBrowserFile(new File(['bad'], '损坏.pptx')), /损坏\.pptx.*\.pptx/);
  const doc = await readFile(new URL('./fixtures/base.docx', import.meta.url));
  await assert.rejects(readBrowserFile(new File([doc], '伪装.pptx')), /伪装\.pptx/);
});
