import assert from 'node:assert/strict';
import test from 'node:test';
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
