import JSZip from 'jszip';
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
  assert.match(checkCompatibility([deck, text]), /同类/);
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

test('共同页眉、删中间页并重新编号，编辑后的预算只出现一次', () => {
  const page = (id, ...body) => slide(id, '季度提案', ...body);
  const a = [page(256, '封面'), page(257, '门店排期'), page(258, '印制预算', '首印 800 册'), page(259, '尾页')];
  const b = [page(256, '封面'), page(257, '印制预算', '首印 1200 册'), page(258, '尾页')];
  assert.deepEqual(compareSlides(a, b), [pair(0, 0, 'same'), pair(1, null, 'removed'), pair(2, 1, 'modified'), pair(3, 2, 'same')]);
  assert.deepEqual(compareSlides(b, a), [pair(0, 0, 'same'), pair(null, 1, 'added'), pair(1, 2, 'modified'), pair(2, 3, 'same')]);
  const changed = [b[0], page(257, '首版印制预算', '首印 1200 册'), b[2]];
  assert.deepEqual(compareSlides(a, changed).find(r => r.right === 1), pair(2, 1, 'modified'));
  const unrelated = [b[0], page(257, '线上读者交流会'), b[2]];
  assert.deepEqual(compareSlides(a, unrelated).find(r => r.right === 1), pair(null, 1, 'added'));
});

test('不同页复用了相同页码或相同标题，不能把明确不同的创建标识合并', () => {
  const a = [slide(256, '开场'), slide(257, '海岛勘测'), slide(258, '收尾')];
  const b = [a[0], slide(257, '经费核销'), a[2]];
  assert.deepEqual(compareSlides(a,b).filter(row => row.kind !== 'same').map(row => row.kind).sort(), ['added','removed']);
  const labeled = (id, text) => ({ ...slide(257, '会议纪要', text), creationId:id });
  assert.deepEqual(compareSlides([labeled('1','研发')],[labeled('2','行政')]).map(row => row.kind).sort(), ['added','removed']);
});

test('纯图片幻灯片删除后重新编号，按实际嵌入图片匹配', async () => {
  const bytes = await readFile(new URL('./fixtures/base.pptx', import.meta.url));
  async function slides(name, colors) {
    const zip = await JSZip.loadAsync(bytes);
    const presentation = zip.file('ppt/presentation.xml');
    let index = 0;
    zip.file(presentation.name, (await presentation.async('string')).replace(/<p:sldId [^>]*\/>/g, tag => index++ < colors.length ? tag : ''));
    const manifest = zip.file('[Content_Types].xml');
    zip.file(manifest.name, (await manifest.async('string')).replace('</Types>', '<Default Extension="gif" ContentType="image/gif"/></Types>'));
    for (const [i, color] of colors.entries()) {
      const image = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
      image[13] = color;
      const path = 'media/' + name + i + '.gif';
      zip.file('ppt/' + path, image);
      zip.file('ppt/slides/slide' + (i+1) + '.xml', '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:cSld><p:spTree><p:pic><p:blipFill><a:blip r:embed="rIdImage"/></p:blipFill></p:pic></p:spTree></p:cSld></p:sld>');
      const rel = zip.file('ppt/slides/_rels/slide' + (i+1) + '.xml.rels');
      zip.file(rel.name, (await rel.async('string')).replace('</Relationships>', '<Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../' + path + '"/></Relationships>'));
    }
    const version = await readBrowserFile(new File([await zip.generateAsync({type:'uint8array'})], name+'.pptx'));
    assert.ok(version.slides.every(s => s.imageKey && !s.lines.length));
    return version.slides;
  }
  const [a,b] = await Promise.all([slides('old',[40,100,240]), slides('new',[40,240])]);
  assert.deepEqual(compareSlides(a,b), [pair(0,0,'same'), pair(1,null,'removed'), pair(2,1,'same')]);
});
