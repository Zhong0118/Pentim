import test from 'node:test';
import assert from 'node:assert/strict';
import { recentEntry, loadRecent, remember, reopenRecent, relativeTime } from '../src/lib/history.ts';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { compareWorkbooks } from '../src/lib/comparison/workbook.ts';
import { gridFields } from '../src/lib/gridSearch.ts';
import { searchFields, stepMatch } from '../src/lib/search.ts';
import { readWorkbook } from '../src/lib/formats/workbook.ts';

const history = (n, time = n, view = 'split') =>
  recentEntry(
    ['a', 'b'].map((v) => ({
      name: v + '.txt',
      path: '/本地/' + n + '/' + v + '.txt',
      family: 'text',
      lines: ['不写入磁盘的正文'],
    })),
    view,
    time,
  );
test('最近记录重启后按时间去重、上限 20 组、不存正文；能删除单条及清空', () => {
  let entries = [];
  for (let i = 0; i < 23; i++) entries = remember(entries, history(i));
  entries = remember(entries, history(4, 100, 'uni'));
  const restored = loadRecent(JSON.stringify([entries[1], ...entries]));
  assert.equal(restored.length, 20);
  assert.equal(restored[0].view, 'uni');
  assert.equal(restored[0].opened, 100);
  assert.equal(restored.at(-1).opened, 3);
  assert.equal(JSON.stringify(restored).includes('不写入磁盘'), false);
  assert.equal(loadRecent(JSON.stringify(restored.filter((e) => e.id !== restored[0].id))).length, 19);
  assert.deepEqual(loadRecent('[]'), []);
  assert.deepEqual(loadRecent('{bad'), []);
  assert.deepEqual(loadRecent('[{},null]'), []);
  assert.equal(relativeTime(0, 120000), '2 分钟前');
});
test('路径失效或类型改变时拒绝整组重开，浏览器不尝试访问磁盘', async () => {
  const entry = history(1);
  let calls = 0;
  await assert.rejects(
    reopenRecent(entry, false, () => {
      calls++;
    }),
    /重新选择/,
  );
  assert.equal(calls, 0);
  await assert.rejects(
    reopenRecent(entry, true, async () => {
      throw Error('/本地/1/b.txt');
    }),
    /已移动.*b.txt/,
  );
  await assert.rejects(
    reopenRecent(entry, true, async () => [{ kind: 'file' }, { kind: 'folder' }]),
    /类型已改变/,
  );
  const folders = recentEntry(
    entry.versions.map((v) => ({ ...v, family: 'folder' })),
    'folder',
  );
  assert.deepEqual(
    await reopenRecent(folders, true, async (paths) => paths.map((path) => ({ kind: 'folder', path }))),
    folders.versions.map((v) => ({ kind: 'folder', path: v.path })),
  );
});
test('忽略空白、空行与大小写独立生效并保留真实行号及原文', () => {
  const a = { id: 'a', lines: ['Hello A', 'ONLY', '旧条款', 'end'] },
    b = { id: 'b', lines: ['HelloA', 'only', '\t', '新条款', 'end'] };
  for (const opts of [{ ignoreSpace: true }, { ignoreCase: true }])
    assert.ok(computePairDiff(a, b, opts).changes.length > 1);
  const diff = computePairDiff(a, b, { ignoreCase: true, ignoreSpace: true });
  assert.deepEqual(
    diff.changes.map((c) => [c.lineLabel, c.leftText, c.rightText]),
    [['第 4 行', '旧条款', '新条款']],
  );
  assert.ok(diff.rows.some((r) => r.kind === 's' && r.leftIdx === null && r.rightIdx === 2));
  assert.ok(computePairDiff(a, b).changes.length > 1);
  const row = computePairDiff(
    { id: 'a', lines: ['ABC  old'] },
    { id: 'b', lines: ['abc NEW'] },
    { ignoreCase: true, ignoreSpace: true },
  ).rows[0];
  assert.equal(row.segsA.map((s) => s.text).join(''), 'ABC  old');
  assert.equal(row.segsB.map((s) => s.text).join(''), 'abc NEW');
});
test('工作表以规范化键对齐，保留单元格原值；搜索可命中窗口外行列', async () => {
  const parse = async (s) => readWorkbook(new File([s], 'x.csv'));
  const a = await parse('ID,Value\nAb,North East\nC,Old');
  const b = await parse('id,value\naB,northeast\nc,New');
  const sheets = compareWorkbooks(a, b, false, { ignoreSpace: true, ignoreCase: true });
  assert.equal(sheets[0].changes.length, 1);
  assert.equal(sheets[0].changes[0].before.value, 'Old');
  assert.equal(searchFields(gridFields(sheets, true), 'north').length, 0);
  const csv = Array.from({ length: 120 }, (_, r) =>
    Array.from({ length: 26 }, (_, c) => (r === 118 && c === 25 ? '[target]' : r + '-' + c)).join(','),
  ).join('\n');
  const source = await parse(csv);
  const [hit] = searchFields(gridFields(compareWorkbooks(source, source), false), '[TARGET]');
  assert.ok(hit.row >= 80);
  assert.equal(hit.col, 25);
});
test('关键词按字面值高亮，UTF-16 范围覆盖中文和表情，双向跳转能环绕', () => {
  const fields = [
    { id: 'a', text: '😀 [Ab] [aB]' },
    { id: 'b', text: '[AB]' },
  ];
  assert.deepEqual(
    searchFields(fields, '[ab]').map((s) => [s.id, s.start, s.end]),
    [
      ['a', 3, 7],
      ['a', 8, 12],
      ['b', 0, 4],
    ],
  );
  assert.deepEqual(searchFields(fields, ''), []);
  assert.equal(stepMatch(2, 3, 1), 0);
  assert.equal(stepMatch(0, 3, -1), 2);
  assert.equal(stepMatch(-1, 0, 1), -1);
});

test('空行从文末移到文首不会遮住真正的相同行，保留每侧原始顺序', () => {
  const a = ['X', ''],
    b = ['', 'x'];
  const diff = computePairDiff(
    { id: 'a', lines: a },
    { id: 'b', lines: b },
    { ignoreSpace: true, ignoreCase: true },
  );
  assert.deepEqual(diff.changes, []);
  assert.deepEqual(
    diff.rows.flatMap((row) => (row.leftIdx === null ? [] : [row.leftIdx])),
    [0, 1],
  );
  assert.deepEqual(
    diff.rows.flatMap((row) => (row.rightIdx === null ? [] : [row.rightIdx])),
    [0, 1],
  );
});

test('同一组路径交换顺序只保留最近一次，恢复选定的版本与基准', () => {
  const original = history(1),
    next = recentEntry([...original.versions].reverse(), 'uni', 2, { left: 1, right: 0, base: 1 });
  const entries = loadRecent(JSON.stringify(remember([original], next)));
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].versions, next.versions);
  assert.deepEqual(entries[0].selection, { left: 1, right: 0, base: 1 });
});
