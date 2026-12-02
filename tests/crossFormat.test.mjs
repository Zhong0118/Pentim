import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { readFile } from 'node:fs/promises';
import { readBrowserFile, createPastedVersion } from '../src/lib/fileIO.ts';
import { comparisonVersions, checkCompatibility } from '../src/lib/format.ts';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';

test('Word、PPT、PDF 的真实导入与 Markdown 或剪贴板组成纯文本对照，保留各版本和页序', async () => {
  for (const ext of ['docx', 'pptx', 'pdf']) {
    const name = 'base.' + ext;
    if (ext === 'docx') globalThis.document = parseHTML('<html></html>').document;
    const original = await readBrowserFile(
      new File([await readFile(new URL('./fixtures/' + name, import.meta.url))], name),
    );
    delete globalThis.document;
    const lines = original.lines ?? (original.pages ?? original.slides).flatMap((p) => p.lines);
    const md = await readBrowserFile(new File([lines.join('\n')], 'b.md'));
    const paste = createPastedVersion(lines.join('\n'), 'C');
    for (const group of [
      [original, md],
      [paste, original],
      [paste, md, original],
    ]) {
      assert.equal(checkCompatibility(group), null);
      const projected = comparisonVersions(group);
      assert.deepEqual(
        projected.map((v) => v.id),
        group.map((v) => v.id),
      );
      assert.ok(projected.every((v) => v.family === 'text'));
      assert.deepEqual(
        projected.map((v) => v.lines),
        group.map(() => lines),
      );
      assert.equal(computePairDiff(projected[0], projected[1]).changes.length, 0);
    }
    assert.notEqual(original.family, 'text');
  }
});

test('原生同类保留各自视角，图片与表格、无正文可提取的扫描件不进入跨格式对照', () => {
  const doc = { family: 'word' },
    txt = { family: 'text' },
    table = { family: 'table', formatLabel: 'Excel' },
    img = { family: 'image', formatLabel: '图片' };
  const group = [doc, doc];
  assert.equal(comparisonVersions(group), group);
  assert.match(checkCompatibility([table, img]), /无法直接/);
  assert.match(
    checkCompatibility([{ family: 'pdf', name: '扫描.pdf', pages: [{ lines: [], ocr: 'failed' }] }, txt]),
    /扫描.pdf.*正文/,
  );
});

test('CSV 和剪贴板保留字面分隔符；部分扫描页识别失败时指明物理页', async () => {
  const raw = '编号,金额\n001,100';
  const csv = await readBrowserFile(new File([raw], '预算.csv')),
    clip = createPastedVersion(raw, 'B');
  assert.equal(checkCompatibility([csv, clip]), null);
  assert.deepEqual(
    comparisonVersions([csv, clip]).map((v) => v.lines),
    [clip.lines, clip.lines],
  );
  assert.match(
    checkCompatibility([
      { name: '部分.pdf', family: 'pdf', pages: [{ lines: ['封面'] }, { lines: ['页眉'], ocr: 'failed' }] },
      clip,
    ]),
    /第 2 页.*正文/,
  );
});
