import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { readFile } from 'node:fs/promises';
import { readBrowserFile, createPastedVersion } from '../src/lib/fileIO.ts';
import { fileIdentity, checkCompatibility, matchingExtensions } from '../src/lib/format.ts';
import { asFile, fileCandidate, readImport } from '../src/lib/importSources.ts';

test('Word、PPT、PDF 保留正文与自身格式，拒绝 Markdown 或粘贴文本混入比较', async () => {
  for (const ext of ['docx', 'pptx', 'pdf']) {
    const name = 'base.' + ext;
    if (ext === 'docx') globalThis.document = parseHTML('<html></html>').document;
    let original;
    try { original = await readBrowserFile(new File([await readFile(new URL('./fixtures/' + name, import.meta.url))], name)); }
    finally { delete globalThis.document; }
    const lines = original.lines ?? (original.pages ?? original.slides).flatMap(p => p.lines);
    assert.ok(lines.length);
    const md = await readBrowserFile(new File([lines.join('\n')], '笔记.md'));
    const paste = createPastedVersion(lines.join('\n'), 'C');
    for (const group of [[original, md], [paste, original], [paste, md, original]])
      assert.match(checkCompatibility(group), /同类/);
    assert.equal(checkCompatibility([original, original]), null);
  }
});

test('选取、追加与替换先校验整组，冲突时连文件头都不读', async () => {
  let reads = 0;
  function unread(name) {
    const file = new File(['fixture'], name);
    file.slice = () => { reads++; throw Error('提前开始解析'); };
    return fileCandidate(file);
  }
  const stage = [asFile(fileIdentity('初稿.docx')), null];
  await assert.rejects(readImport([], 'next', [unread('方案.docx'), unread('规则.json')], () => {}), /方案.docx.*规则.json.*同类/);
  await assert.rejects(readImport(stage, 'b', [unread('草稿.md')], () => {}), /初稿.docx.*草稿.md/);
  await assert.rejects(readImport(stage, 'next', [unread('代码.ts')], () => {}, true), /同类/);
  await assert.rejects(readImport([], 'next', [unread('旧版.doc')], () => {}), /旧版.doc.*docx/);
  assert.equal(reads, 0);
});

test('选择器、别名、表格与图片使用同一套同类规则', () => {
  const pair = (a, b) => checkCompatibility([fileIdentity(a), fileIdentity(b)]);
  for (const [a, b] of [['a.md','b.markdown'], ['a.csv','b.xlsx'], ['a.jpg','b.png'], ['a.json','b.json'], ['a.yaml','b.yml']])
    assert.equal(pair(a,b), null);
  for (const [a,b] of [['a.pdf','b.pptx'], ['a.json','b.md'], ['a.ts','b.txt'], ['a.csv','b.txt']])
    assert.match(pair(a,b), /同类/);
  assert.deepEqual(matchingExtensions(fileIdentity('a.docx')), ['docx']);
  assert.ok(matchingExtensions(fileIdentity('a.tsv')).includes('xlsx'));
  assert.equal(checkCompatibility([fileIdentity('a.json'), createPastedVersion('{"a":1}', 'B')]), null);
});
