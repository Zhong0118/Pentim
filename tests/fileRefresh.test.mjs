import assert from 'node:assert/strict';
import test from 'node:test';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { readTauriPath } from '../src/lib/fileIO.ts';
import { computeOverview, computePairDiff } from '../src/lib/diffEngine.ts';
import { compileReport } from '../src/lib/reviewReport.ts';

test('时间戳未变只检查元信息，原样保存也保留原来的文件和审阅状态', async t => {
  globalThis.window = {};
  t.after(() => { clearMocks(); delete globalThis.window; });
  const path = '/data/文章.md';
  let stamp = '1', content = '初稿', reads = 0;
  mockIPC((cmd, args) => {
    assert.equal(args.path, path);
    if (cmd === 'local_file_stamp') return stamp;
    assert.equal(cmd, 'read_local_file');
    assert.equal(args.expectedStamp, stamp);
    reads++;
    return [...new TextEncoder().encode(content)];
  });
  const first = await readTauriPath(path);
  const reread = () => readTauriPath(path, undefined, first);
  assert.equal(await reread(), first);
  assert.equal(reads, 1);
  stamp = '2';
  assert.equal(await reread(), first);
  assert.equal(await reread(), first);
  assert.equal(reads, 2);
  stamp = '3';
  content = '终稿';
  const revised = await reread();
  assert.equal(revised.id, first.id);
  assert.deepEqual(first.lines, ['初稿']);
  assert.deepEqual(revised.lines, ['终稿']);
  assert.notEqual(revised.revision, first.revision);
  stamp = '4';
  content = '\u0000损坏';
  await assert.rejects(readTauriPath(path, undefined, revised), /文章\.md/);
  content = '已修复';
  assert.deepEqual((await readTauriPath(path, undefined, revised)).lines, ['已修复']);
});

test('外部重写同一行时并排及多稿报告只继承原文、修订和位置都相同的判断', () => {
  const a = { id: 'A', name: 'A.md', formatLabel: 'Markdown', family: 'text', sizeBytes: 12, lines: ['费用100元', '间隔', '工期10天'] };
  const b = { ...a, id: 'B', revision: 'b1', name: 'B.md', lines: ['费用120元', '间隔', '工期12天'] };
  const c = { ...a, id: 'C', name: 'C.md' };
  const next = { ...b, revision: 'b2', lines: ['费用150元', '间隔', '工期12天'] };
  const report = (right, overview, marks = {}) => {
    const sources = [a, right, c];
    return compileReport({
      sources, leftVer: a, rightVer: right, activeFamily: 'text', currentMode: overview ? 'ov' : 'split',
      textMode: overview ? 'ov' : 'split', pairDiff: computePairDiff(a, right), overview: computeOverview(sources, 'A'),
    }, marks);
  };
  for (const overview of [false, true]) {
    const [cost, deadline] = report(b, overview).items;
    const marks = { [cost.key]: 'ok', [deadline.key]: 'doubt' };
    assert.deepEqual(report(next, overview, marks).items.map(i => i.mark), [undefined, 'doubt']);
  }
});
