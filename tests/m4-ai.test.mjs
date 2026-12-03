import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiCache, explanationKey, promptVersion } from '../src/lib/aiCache.ts';
import { computeOverview } from '../src/lib/comparison/overview.ts';
import { parseSemantic, formatSemantic } from '../src/lib/semantic.ts';
import { planBatch, runBatch } from '../src/lib/batchReview.ts';
import { disagreementInput, parseDisagreement } from '../src/lib/disagreement.ts';

test('分层解读读取 JSON、围栏与附言，未知标签和普通文本仍可阅读', () => {
  const note = { tag: '数据变更', impact: '预算上限提高。', check: '请核对批准金额。' };
  for (const raw of [
    JSON.stringify(note),
    '输出如下\n```json\n' + JSON.stringify(note) + '\n```',
    '答案 ' + JSON.stringify(note) + ' 结束',
  ])
    assert.deepEqual(parseSemantic(raw), note);
  assert.deepEqual(parseSemantic('只调整措辞。'), { impact: '只调整措辞。' });
  assert.deepEqual(parseSemantic('{"tag":"未知","impact":"有影响","check":null,}'), { impact: '有影响' });
  assert.match(formatSemantic(JSON.stringify(note)), /实质影响.*预算上限提高/s);
  assert.match(formatSemantic(JSON.stringify(note)), /值得确认.*批准金额/s);
  assert.doesNotMatch(formatSemantic(JSON.stringify(note)), /\{"tag"/);
  assert.notEqual(promptVersion, 'review-2');
});
test('确认前只有本地查表，已命中与重复摘录跳过，取消后不启动后续工作', async () => {
  const cache = createAiCache();
  const key = (a, b) => explanationKey('openai', 'local', promptVersion, a, b);
  await cache.resolve(await key('a', 'b'), async () => '已有');
  const changes = ['b', 'c', 'c', 'd', 'e', 'f', 'g'].map((rightText, i) => ({
    sig: String(i),
    leftText: 'a',
    rightText,
  }));
  const plan = await planBatch(changes, key, cache.snapshot().entries);
  assert.equal(plan.total, 7);
  assert.equal(plan.hits.length, 1);
  assert.equal(plan.jobs.length, 5);
  const abort = new AbortController(),
    sent = [];
  await runBatch(
    plan,
    async (job) => {
      sent.push(job.right);
      abort.abort();
      return { note: 'done', cached: false };
    },
    abort.signal,
    () => {},
  );
  assert.equal(sent.includes('b'), false);
  assert.ok(sent.length >= 1 && sent.length <= 2);
});
test('分歧输入只含变更摘录，引用仅能跳到本轮真实行，文首新增与第一行可区分', () => {
  const versions = [
    ['a', '明细一', '私有未变正文'],
    ['b', '新增前言', '明细一', '私有未变正文'],
    ['c', '明细二', '私有未变正文'],
  ].map(([id, ...lines]) => ({ id, name: id + '.md', lines }));
  const overview = computeOverview(versions, 'a'),
    input = disagreementInput(overview, versions);
  assert.ok(!input.prompt.includes('私有未变正文'));
  assert.ok(!input.prompt.includes('.md'));
  assert.ok(input.anchors.has('I0'));
  assert.ok(input.anchors.has('L1'));
  const data = parseDisagreement(
    ' ```json\n' +
      JSON.stringify({
        findings: [{ topic: '关键冲突', text: '数量口径不同', refs: ['L1', 'I0', 'L999', 'L1'] }],
      }) +
      '\n```',
    input.anchors,
  );
  assert.deepEqual(data[0], { topic: '关键冲突', text: '数量口径不同', refs: ['L1', 'I0'] });
  assert.deepEqual(parseDisagreement('请核对差异', input.anchors)[0].refs, []);
});

test('批量请求最多并行两条，成功和缓存命中顺序不影响结果', async () => {
  let active = 0,
    peak = 0,
    done = [];
  const changes = Array.from({ length: 7 }, (_, i) => ({
    sig: String(i),
    leftText: 'old',
    rightText: String(i),
  }));
  const plan = await planBatch(changes, async (_, b) => b, [['6', 'hit']]);
  await runBatch(
    plan,
    async (job) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 3));
      active--;
      return { note: job.right, cached: false };
    },
    new AbortController().signal,
    (job) => done.push(job.key),
  );
  assert.equal(peak, 2);
  assert.deepEqual(done.sort(), ['0', '1', '2', '3', '4', '5']);
});

test('大段行首新增按版本截取，缓存与临时版本 ID 无关，引用使用本次总览行', async () => {
  const versions = [
    ['base', '原文'],
    ['new', ...Array.from({ length: 1000 }, (_, i) => '新段落' + i), '原文'],
    ['other', '原文'],
  ].map(([id, ...lines]) => ({ id, lines }));
  const input = (vs) => disagreementInput(computeOverview(vs, vs[0].id), vs);
  const first = input(versions),
    second = input(versions.map((v) => ({ ...v, id: v.id + '2' })));
  assert.ok(first.prompt.length < 2000);
  assert.equal(first.prompt, second.prompt);
  assert.notEqual(first.anchors.get('I0').key, second.anchors.get('I0').key);
  const cache = createAiCache(),
    key = await explanationKey('claude', 'model', 'summary', '', first.prompt);
  let requests = 0;
  await cache.resolve(key, async () => String(++requests));
  assert.equal((await cache.resolve(key, async () => String(++requests))).cached, true);
  await cache.resolve(key, async () => String(++requests), true);
  assert.equal(requests, 2);
});

test('报告对结构化缓存生成可读层级，并转义模型文本', async () => {
  const { addCachedNotes } = await import('../src/lib/reportNotes.ts');
  const { excerptKey } = await import('../src/lib/aiCache.ts');
  const { renderMarkdown, renderHtml } = await import('../src/lib/report.ts');
  const item = { key: 'row', before: '原值', after: '修订值', location: '第 1 行' };
  const note = JSON.stringify({ tag: '数据变更', impact: '数量增加', check: '核对 <来源>' });
  await addCachedNotes(
    [item],
    {
      generation: '',
      entries: [['abc', note]],
      excerpts: { abc: await excerptKey(item.before, item.after) },
    },
    [],
  );
  const report = { title: '校稿', date: '', view: '', items: [item], files: [] };
  assert.match(renderMarkdown(report), /数据变更\n实质影响 · 数量增加\n值得确认 · 核对/);
  assert.match(renderHtml(report), /核对 &lt;来源&gt;/);
  assert.doesNotMatch(renderHtml(report), /\{"tag"|<来源>/);
});

test('多稿报告仅附上本地已生成的分歧汇总与有效行号', async () => {
  const { formatDisagreement } = await import('../src/lib/disagreement.ts');
  const { renderMarkdown, renderHtml } = await import('../src/lib/report.ts');
  const anchors = new Map([['L2', { key: 'current-B', label: '第 2 行' }]]);
  const note = JSON.stringify({ findings: [{ topic: '交付', text: '复核 <门槛>', refs: ['L2', 'I25'] }] });
  const report = {
    title: '总览',
    date: '',
    view: 'ov',
    files: [],
    items: [],
    disagreement: formatDisagreement(note, anchors),
  };
  for (const result of [renderMarkdown(report), renderHtml(report)]) {
    assert.match(result, /版本分歧汇总/);
    assert.match(result, /交付/);
    assert.match(result, /第 2 行/);
    assert.doesNotMatch(result, /I25/);
  }
  assert.match(renderHtml(report), /复核 &lt;门槛&gt;/);
});

test('汇总保留 B、C 的不同新增序列，引用按当前基准定位到总览行', () => {
  const versions = [
    { id: 'A', lines: ['起', '止'] },
    { id: 'B', lines: ['起', '审核', '付款', '止'] },
    { id: 'C', lines: ['起', '付款', '审核', '审核', '止'] },
  ];
  const overview = computeOverview(versions, 'A');
  const input = disagreementInput(overview, versions);
  const [row] = JSON.parse(input.prompt).rows;
  assert.deepEqual(
    row.changes.map((c) => [c.version, c.text]),
    [
      ['B', '审核\n付款'],
      ['C', '付款\n审核\n审核'],
    ],
  );
  assert.deepEqual(
    row.changes.map((c) => c.sourceLines),
    [
      [2, 3],
      [2, 4],
    ],
  );
  const [finding] = parseDisagreement('核对 I1', input.anchors);
  assert.equal(input.anchors.get(finding.refs[0]).key, overview.rows.find((r) => r.type === 'insert').key);
  const rebased = computeOverview(versions, 'B');
  const again = disagreementInput(rebased, versions);
  for (const r of rebased.rows.filter((r) => r.changed)) {
    const ref = (r.type === 'insert' ? 'I' : 'L') + (r.baseLineIdx + 1);
    assert.equal(again.anchors.get(ref).key, r.key);
  }
});
