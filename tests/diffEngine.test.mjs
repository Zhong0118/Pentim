import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOverview, overviewChangeIndex } from '../src/lib/comparison/overview.ts';
import { computePairDiff } from '../src/lib/diffEngine.ts';

for (const [kind, before, after] of [
  ['修改', ['交付日期：周一'], ['交付日期：周五']],
  ['新增', [], ['请确认']],
  ['删除', ['请确认'], []],
]) {
  test(`两处相同的${kind}可以独立审阅，同一会话重算时保留标记`, () => {
    const a = { id: 'a', lines: [...before, '第二阶段', ...before] };
    const b = { id: 'b', lines: [...after, '第二阶段', ...after] };
    const { changes } = computePairDiff(a, b);
    assert.equal(changes.length, 2);
    const marks = { [changes[0].sig]: 'ok', [changes[1].sig]: 'doubt' };
    assert.deepEqual(computePairDiff(a, b).changes.map(c => marks[c.sig]), ['ok', 'doubt']);
    assert.ok(computePairDiff(b, a).changes.every(c => !(c.sig in marks)));
  });
}

for (const [line, description] of [['', '空行'], ['  ', '2 个空格']]) {
  test(`插入${description}后，后续正文只移动行号`, () => {
    const a = { id: 'a', lines: ['甲', '乙'] };
    const b = { id: 'b', lines: ['甲', line, '乙'] };
    const { changes, rows } = computePairDiff(a, b);
    assert.deepEqual(changes.map(c => c.summary), [`新增 1 行：“${description}”`]);
    assert.deepEqual(rows.map(row => row.kind), ['s', 'a', 's']);
    assert.equal(rows[2].leftIdx, 1);
    assert.equal(rows[2].rightIdx, 2);
  });
}

for (const [before, after, summary] of [
  ['可以交付', '可以交付，', '补充“，”'],
  ['确认。', '确认？', '“。”改为“？”'],
  ['今天 提交', '今天提交', '删去“1 个空格”'],
  ['今天 提交', '今天  提交', '“1 个空格”改为“2 个空格”'],
  ['提交', '\t提交', '补充“1 个制表符”'],
]) {
  test(`侧栏摘要说明「${before}」到「${after}」的具体改动`, () => {
    const a = { id: 'a', lines: [before] };
    const b = { id: 'b', lines: [after] };
    assert.deepEqual(computePairDiff(a, b).changes.map(c => c.summary), [summary]);
  });
}

test('报告样例按完整新增块分组，保留行序和重复次数', () => {
  const versions = [
    { id: 'A', lines: ['起', '止'] },
    { id: 'B', lines: ['起', '审核', '付款', '止'] },
    { id: 'C', lines: ['起', '付款', '审核', '审核', '止'] },
  ];
  const [row] = computeOverview(versions, 'A').rows.filter((r) => r.type === 'insert');
  assert.deepEqual(
    row.groups.map((g) => [g.versionIds, g.text]),
    [
      [['B'], '审核\n付款'],
      [['C'], '付款\n审核\n审核'],
    ],
  );
});

test('同文的文首块与中间块分开定位，合组后仍保留每版源行', () => {
  const a = { id: 'A', lines: ['起', '止'] };
  const block = ['审核', '', '付款'];
  const b = { id: 'B', lines: [...block, '起', ...block, '止'] };
  const c = { id: 'C', lines: ['起', ...block, '止'] };
  const versions = [a, b, c];
  const check = (base, target, anchor, expectedLines) => {
    const row = computeOverview(versions, base.id).rows.find(
      (r) => r.type === 'insert' && r.baseLineIdx === anchor,
    );
    const diff = computePairDiff(base, target);
    const change = diff.changes[overviewChangeIndex(row, target.id, diff)];
    assert.equal(change.kind, 'a');
    assert.equal(change.rightText, block.join('\n'));
    assert.deepEqual(
      change.rows.map((idx) => diff.rows[idx].rightIdx + 1),
      expectedLines,
    );
    return row;
  };
  const head = check(a, b, -1, [1, 2, 3]);
  const mid = check(a, b, 0, [5, 6, 7]);
  assert.deepEqual(
    mid.groups.map((g) => g.versionIds),
    [['B', 'C']],
  );
  check(a, c, 0, [2, 3, 4]);
  assert.notEqual(head.key, mid.key);
  assert.notEqual(check(c, b, -1, [1, 2, 3]).key, head.key);
});

test('同序块只有重复次数不同时分别展示，空白行也是块内容', () => {
  const versions = [
    ['A', '起', '止'],
    ['B', '起', '审核', '止'],
    ['C', '起', '审核', '审核', '止'],
    ['D', '起', '审核', '', '止'],
    ['E', '起', '审核', '止'],
  ].map(([id, ...lines]) => ({ id, lines }));
  const row = computeOverview(versions, 'A').rows.find((r) => r.type === 'insert');
  assert.deepEqual(
    row.groups.map((g) => [g.versionIds, g.text]),
    [
      [['B', 'E'], '审核'],
      [['C'], '审核\n审核'],
      [['D'], '审核\n'],
    ],
  );
});

test('忽略大小写使前一处修改消失时，新增块跳转使用并排的实际改动序号', () => {
  const a = { id: 'A', lines: ['HEADER', '起', '止'] };
  const b = { id: 'B', lines: ['header', '起', '审核', '止'] };
  const row = computeOverview([a, b], a.id).rows.find((r) => r.type === 'insert');
  const exact = computePairDiff(a, b),
    filtered = computePairDiff(a, b, { ignoreCase: true });
  assert.equal(overviewChangeIndex(row, b.id, exact), 1);
  assert.equal(overviewChangeIndex(row, b.id, filtered), 0);
  assert.equal(filtered.changes[0].rightText, '审核');
});
