import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import { readBrowserFile, readTauriPath } from '../src/lib/fileIO.ts';
import { checkCompatibility } from '../src/lib/format.ts';
import { computeOverview, computePairDiff } from '../src/lib/diffEngine.ts';

const { document } = parseHTML('<html><body></body></html>');
globalThis.document = document;
const baseFile = await readFile(new URL('./fixtures/base.docx', import.meta.url));
const revisedFile = await readFile(new URL('./fixtures/revised.docx', import.meta.url));
const expected = ['交付日期：周一', '', '第一行', '第二行\t  保留空格', '交付日期：周一'];

test('读取 DOCX 正文，保留空段、手动换行、制表符和空格', async () => {
  const version = await readBrowserFile(new File([baseFile], '方案.DOCX'));
  assert.equal(version.family, 'word');
  assert.deepEqual(version.lines, expected);
});

test('字符样式、页边距与脚注不计入正文改动', async () => {
  const bytes = await readFile(new URL('./fixtures/styled.docx', import.meta.url));
  const base = await readBrowserFile(new File([baseFile], '原稿.docx'));
  const styled = await readBrowserFile(new File([bytes], '排版稿.docx'));
  assert.deepEqual(styled.lines, expected);
  assert.deepEqual(computePairDiff(base, styled).changes, []);
});

for (const [transport, bytes] of [
  ['二进制', Uint8Array.from(baseFile).buffer],
  ['字节数组', Array.from(baseFile)],
]) {
  test(`桌面端通过${transport}读取相同正文并保留来源路径`, async () => {
    globalThis.window = {};
    const path = '/资料/方案.docx';
    mockIPC((cmd, args) => {
      if (cmd === 'local_file_stamp') return 'test-docx';
      assert.equal(cmd, 'read_local_file');
      assert.equal(args.path, path);
      return bytes;
    });
    try {
      const version = await readTauriPath(path);
      assert.deepEqual(version.lines, expected);
      assert.equal(version.path, path);
      assert.equal(version.name, '方案.docx');
      assert.match(version.source, /资料/);
    } finally {
      clearMocks();
      delete globalThis.window;
    }
  });
}

test('三份 Word 可共用总览，重复改动与不同基准各自保留审阅标识', async () => {
  const versions = await Promise.all([baseFile, revisedFile, revisedFile].map((bytes, i) =>
    readBrowserFile(new File([bytes], `方案${i}.docx`))));
  const [a, b, c] = versions;
  assert.equal(checkCompatibility(versions), null);
  const changes = computePairDiff(a, b).changes;
  assert.equal(changes.length, 2);
  assert.notEqual(changes[0].sig, changes[1].sig);
  const rows = computeOverview(versions, a.id).rows.filter(r => r.changed);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(r => r.groups[0].versionIds), [[b.id, c.id], [b.id, c.id]]);
  const reverseRows = computeOverview(versions, b.id).rows.filter(r => r.changed);
  assert.ok(reverseRows.every(r => !rows.some(original => original.key === r.key)));
  assert.match(checkCompatibility([a, { name: '方案.txt', family: 'text', formatLabel: '纯文本' }]), /同类/);
});

test('损坏的 DOCX 和旧版 DOC 给出可操作的错误', async () => {
  await assert.rejects(readBrowserFile(new File(['无效'], '损坏.docx')), /损坏\.docx/);
  await assert.rejects(readBrowserFile(new File([baseFile], '旧版.doc')), /另存为.*\.docx/);
});
