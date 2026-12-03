import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { parseHTML } from 'linkedom';
import { readBrowserFile } from '../src/lib/fileIO.ts';
import { compileRedline } from '../src/lib/comparison/redline.ts';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { defaultView, readSettings } from '../src/lib/preferences.ts';

test('Word 标题样式进入合稿、原段落与审阅编号一一对应', async () => {
  globalThis.document = parseHTML('<html><body></body></html>').document;
  const zip = await JSZip.loadAsync(await readFile(new URL('./fixtures/base.docx', import.meta.url)));
  const xml = await zip.file('word/document.xml').async('string');
  zip.file('word/document.xml', xml.replace(/<w:p>/, '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>'));
  const a = await readBrowserFile(new File([await zip.generateAsync({ type: 'uint8array' })], '标题.docx'));
  const b = { ...a, id: 'b', lines: [a.lines[0] + ' 修订', ...a.lines.slice(1), '新段落'] };
  const diff = computePairDiff(a, b);
  const result = compileRedline('word', a, b, diff);
  assert.equal(result.blocks[0].level, 2);
  assert.equal(result.blocks[0].change, 0);
  assert.equal(result.blocks.at(-1).segments[0].type, 'a');
  assert.deepEqual(
    result.blocks.map((x) =>
      x.segments
        .filter((s) => s.type !== 'd')
        .map((s) => s.text)
        .join(''),
    ),
    b.lines,
  );
  const del = compileRedline('k', { lines: ['删除'] }, { lines: [] });
  assert.deepEqual(del.blocks[0].segments, [{ type: 'd', text: '删除' }]);
});
test('PDF 缺失文字只提示核对、保留可读侧；物理缺页仍正确标记新增', () => {
  const result = compileRedline('pdf', { lines: ['页眉'], ocr: 'empty' }, { lines: ['正文'] }, undefined, true);
  assert.equal(result.missing, true);
  assert.deepEqual(result.blocks, []);
  assert.deepEqual(result.available, [['页眉'], ['正文']]);
  const added = compileRedline('pdf', undefined, { lines: ['正文'] }, undefined, true);
  assert.equal(added.missing, false);
  assert.equal(added.blocks[0].segments[0].type, 'a');
  assert.equal(compileRedline('pdf', { lines: [] }, { lines: [] }, undefined, true).missing, true);
});
test('合稿红线偏好只在 Word 与 PDF 生效', () => {
  const views = readSettings(JSON.stringify({ defaultViews: { document: 'redline' } })).defaultViews;
  assert.equal(defaultView('word', 2, views), 'redline');
  assert.equal(defaultView('pdf', 2, views), 'redline');
  assert.equal(defaultView('presentation', 2, views), 'original');
});

test('带结构标签的 PDF 保留标题与跨行段落，无标签时沿用页面正文', async () => {
  const { pdfStructure } = await import('../src/lib/formats/pdfStructure.ts');
  const { redlineParagraphs } = await import('../src/lib/comparison/redline.ts');
  const tree = {
    role: 'Document',
    children: [
      { role: 'H3', children: [{ type: 'content', id: 'a' }] },
      { role: 'P', children: [{ type: 'content', id: 'b' }] },
    ],
  };
  const items = [
    { type: 'beginMarkedContentProps', id: 'a' },
    { str: '标题', hasEOL: true },
    { type: 'endMarkedContent' },
    { type: 'beginMarkedContentProps', id: 'b' },
    { str: '第一行', hasEOL: true },
    { str: '第二行', hasEOL: true },
    { type: 'endMarkedContent' },
  ];
  const shape = pdfStructure(tree, items);
  const body = { ...shape, lines: ['标题', '第一行', '第二行'] };
  const paragraphs = redlineParagraphs(compileRedline('pdf', body, body, undefined, true).blocks);
  assert.deepEqual(
    paragraphs.map((p) => [p[0].level, p.length]),
    [
      [3, 1],
      [0, 2],
    ],
  );
  assert.deepEqual(pdfStructure(null, items), {});
});
