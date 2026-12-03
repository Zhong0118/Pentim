import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { computeOverview } from '../src/lib/comparison/overview.ts';
import { compileReport } from '../src/lib/reviewReport.ts';
import { progress, renderHtml, renderMarkdown } from '../src/lib/report.ts';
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
