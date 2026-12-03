import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { computeOverview } from '../src/lib/comparison/overview.ts';
import { disagreementInput } from '../src/lib/disagreement.ts';
import { compileReport } from '../src/lib/reviewReport.ts';
import { progress, renderHtml, renderMarkdown, renderSummary } from '../src/lib/report.ts';
import { addCachedNotes } from '../src/lib/reportNotes.ts';
import { createAiCache, excerptKey, explanationKey, promptVersion } from '../src/lib/aiCache.ts';
import { saveReport } from '../src/lib/saveReport.ts';
import { compareWorkbooks } from '../src/lib/comparison/workbook.ts';
import { readWorkbook } from '../src/lib/formats/workbook.ts';

const payload = '<img src=x onerror="alert(1)"> & </style><script>boom</script>';
const a = {
    id: 'A',
    name: 'A ' + payload,
    lines: ['条款', '撤销'],
    family: 'text',
    formatLabel: '文本',
    sizeBytes: 12,
    source: '原文件',
    path: '/原稿',
  },
  b = { ...a, id: 'B', name: 'B.md', lines: ['新条款'] },
  c = { ...b, id: 'C', name: 'C.md', lines: ['条款'] };
const pair = computePairDiff(a, b);
const ctx = {
  sources: [a, b],
  leftVer: a,
  rightVer: b,
  textMode: 'split',
  currentMode: 'split',
  activeFamily: 'text',
  pairDiff: pair,
};
test('切换至含空行的基准稿后，并排、总览、AI 摘录和导出均保留空行删除', () => {
  const versions = [a, b, c].map((v, i) => ({ ...v, lines: i ? ['起', '', '止'] : ['起', '止'] }));
  const overview = computeOverview(versions, 'B');
  const pairRows = computePairDiff(versions[1], versions[0]).rows.filter(r => r.kind === 'd');
  const excerpt = JSON.parse(disagreementInput(overview, versions).prompt);
  const report = compileReport({ ...ctx, textMode: 'ov', currentMode: 'ov', sources: versions, overview }, {});
  assert.deepEqual({
    pair: pairRows.map(r => r.leftIdx),
    overview: overview.rows.filter(r => r.changed).map(r => [r.baseLineIdx, r.statuses.A, r.statuses.C]),
    excerpt: excerpt.rows,
    exported: report.items.map(i => [i.location, i.before, i.after]),
  }, {
    pair: [1], overview: [[1, 'd', 's']],
    excerpt: [{ ref: 'L2', original: '', changes: [{ version: 'A', action: '删除', text: '' }] }],
    exported: [['第 2 行 · ' + b.name + ' → ' + a.name, '', '']],
  });
});
test('HTML 报告在浏览器解析 pre 时保留原文与修订开头的换行', () => {
  const report = compileReport(ctx, {});
  Object.assign(report.items[0], { before: '\n原文', after: '\n\n修订' });
  // linkedom omits HTML's rule that consumes the first LF immediately after a pre start tag.
  const markup = renderHtml(report).replace(/(<pre\b[^>]*>)\n/g, '$1');
  const { document } = parseHTML(markup);
  assert.deepEqual([...document.querySelectorAll('section:first-of-type pre')].map(p => p.textContent),
    ['\n原文', '\n\n修订']);
});
test('Markdown 与独立 HTML 包含文件、定位、完整原新内容、判定与进度，所有不可信字段均作为文本', () => {
  const report = compileReport(ctx, { [pair.changes[0].sig]: 'doubt' });
  assert.ok(report.files[0].includes('/原稿'));
  assert.ok(progress(report.items).includes('存疑 1'));
  report.items[0].before = payload + '\n```';
  report.items[0].note = payload;
  report.items[0].location = payload;
  const markdown = renderMarkdown(report);
  assert.ok(markdown.includes('````\n' + payload));
  assert.ok(markdown.includes('AI 解读'));
  assert.ok(markdown.includes('新条款'));
  const { document } = parseHTML(renderHtml(report, '--text:</style><script>x</script>'));
  assert.equal(document.querySelectorAll('script,img,link,[onerror]').length, 0);
  assert.equal(document.querySelectorAll('style').length, 1);
  assert.equal(document.querySelector('section h2').textContent, payload);
  assert.equal(document.querySelector('pre').textContent, payload + '\n```');
  assert.ok(document.body.textContent.includes('人工结论 · 存疑'));
});
test('总览按版本列出删增真实内容，逐页报告复用页面结论且按页统计', () => {
  const overview = computeOverview([a, b, c], a.id);
  const report = compileReport({ ...ctx, textMode: 'ov', currentMode: 'ov', sources: [a, b, c], overview }, {});
  assert.equal(report.files.length, 3);
  assert.ok(report.items.some((i) => i.before === '撤销' && i.after === ''));
  assert.ok(report.items.every((i) => i.location.includes('→')));
  const page = {
    key: 'p',
    location: '第 2 页 → 第 3 页',
    status: '正文修改',
    before: { lines: ['day 1', 'x', 'day 2'] },
    after: { lines: ['day 3', 'x', 'day 4'] },
  };
  const paged = compileReport({ ...ctx, activeFamily: 'pdf', pageComparison: { changes: [page] } }, { p: 'ok' });
  assert.equal(paged.items.length, 2);
  assert.ok(paged.items.every((i) => i.location.includes('第 2 页') && i.mark === 'ok'));
  assert.match(progress(paged.items), /1 \/ 1/);
});
test('表格报告含工作表、单元格地址和原新值', async () => {
  const parse = async (text) => readWorkbook(new File([text], 'records.csv'));
  const sheets = compareWorkbooks(await parse('ID,预算\n1,100'), await parse('ID,预算\n1,200'));
  const report = compileReport(
    { ...ctx, activeFamily: 'table', currentMode: 'aligned', workbook: { sheets, reviewKey: () => 'cell' } },
    { cell: 'doubt' },
  );
  assert.match(report.items[0].location, /!B2/);
  assert.match(report.items[0].before, /100/);
  assert.match(report.items[0].after, /200/);
  assert.equal(report.items[0].mark, 'doubt');
});
test('导出仅查缓存快照；换模型后可取回已生成解读，缓存缺失不触发请求', async () => {
  const cache = createAiCache(),
    before = 'a',
    after = 'b';
  const key = await explanationKey('claude', 'old', promptVersion, before, after);
  let requests = 0;
  await cache.resolve(
    key,
    async () => {
      requests++;
      return '本地解读';
    },
    false,
    cache.generation(),
    await excerptKey(before, after),
  );
  const items = [
    { before, after },
    { before: '未生成', after: '无' },
  ];
  const initial = JSON.stringify(cache.snapshot());
  await addCachedNotes(items, cache.snapshot(), { claude: { model: 'new' } });
  assert.equal(items[0].note, '本地解读');
  assert.equal(items[1].note, undefined);
  assert.equal(requests, 1);
  assert.equal(JSON.stringify(cache.snapshot()), initial);
  const legacyItems = [{ before, after }];
  await addCachedNotes(legacyItems, { entries: [[key, '旧缓存']] }, { claude: { model: 'old' } });
  assert.equal(legacyItems[0].note, '旧缓存');
});
test('Tauri 保存报告只写用户选择的路径，取消保存不写盘', async () => {
  globalThis.window = {};
  globalThis.document = { documentElement: {} };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  const calls = [];
  let path = null;
  mockIPC((cmd, args) => {
    calls.push(cmd);
    if (cmd === 'plugin:dialog|save') {
      assert.equal(args.options.filters[0].extensions[0], 'md');
      return path;
    }
    if (cmd === 'plugin:fs|write_text_file') {
      assert.match(new TextDecoder().decode(args), /审阅报告/);
      return;
    }
    throw Error(cmd);
  });
  try {
    const report = compileReport(ctx, {});
    assert.equal(await saveReport(report, 'md'), false);
    path = '/用户选择/审阅.md';
    assert.equal(await saveReport(report, 'md'), true);
    assert.deepEqual(calls, ['plugin:dialog|save', 'plugin:dialog|save', 'plugin:fs|write_text_file']);
  } finally {
    clearMocks();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.getComputedStyle;
  }
});

test('两种报告都保留三稿样例中的有序新增块，复制摘要一次判断列出两条明细', () => {
  const versions = [
    { ...a, name: 'A.md', lines: ['起', '止'] },
    { ...b, name: 'B.md', lines: ['起', '审核', '付款', '止'] },
    { ...c, name: 'C.md', lines: ['起', '付款', '审核', '审核', '止'] },
  ];
  const overview = computeOverview(versions, 'A');
  const insert = overview.rows.find((r) => r.type === 'insert');
  const report = compileReport(
    { ...ctx, textMode: 'ov', currentMode: 'ov', sources: versions, overview },
    { [insert.key]: 'doubt' },
  );
  const blocks = ['审核\n付款', '付款\n审核\n审核'];
  assert.deepEqual(
    report.items.map((i) => i.after),
    blocks,
  );
  assert.match(report.items[0].location, /B\.md（第 2–3 行）/);
  assert.match(report.items[1].location, /C\.md（第 2–4 行）/);
  const { document } = parseHTML(renderHtml(report));
  assert.deepEqual(
    [...document.querySelectorAll('pre.after')].map((p) => p.textContent),
    blocks,
  );
  for (const block of blocks) assert.ok(renderMarkdown(report).includes('\n```\n' + block + '\n```'));
  const summary = renderSummary(report);
  assert.match(summary, /存疑（1）/);
  for (const item of report.items) assert.ok(summary.includes(item.location + ' ·  → ' + item.after));
});

test('同一页两条修改只计一次认可，复制和导出使用相同判断数', () => {
  const page = {
    key: 'page1',
    location: '第 1 页',
    status: '正文修改',
    before: { lines: ['v1', '相同', 'v3'] },
    after: { lines: ['v2', '相同', 'v4'] },
  };
  const report = compileReport(
    { ...ctx, activeFamily: 'pdf', pageComparison: { changes: [page] } },
    { page1: 'ok' },
  );
  assert.equal(report.items.length, 2);
  assert.match(progress(report.items), /认可 1 · 存疑 0/);
  const summary = renderSummary(report);
  assert.match(summary, /认可（1）/);
  assert.match(summary, /存疑（0）/);
  for (const i of report.items) assert.ok(summary.includes(i.before + ' → ' + i.after));
});
