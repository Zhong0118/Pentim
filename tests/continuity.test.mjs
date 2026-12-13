import assert from 'node:assert/strict';
import test from 'node:test';
import { keyChanges } from '../src/lib/keyData.ts';
import { renderHtml, renderMarkdown, renderSummary } from '../src/lib/report.ts';
import { recentEntry, loadRecent } from '../src/lib/history.ts';
import { fingerprint, journalKey } from '../src/lib/journal.ts';

test('关键数据拆分同一行的币种、负数、小数、日期、百分比和单位，排除未改数字', () => {
  assert.deepEqual(keyChanges(
    '单号 103，金额 ￥-2,675.00，交付 2026年12月3日，税率 5.5％，净重 3kg',
    '单号 103，金额 ￥2,675.01，交付 2026年12月8日，税率 6%，净重 3g',
  ), [
    {kind:'金额',before:['¥-2,675.00'],after:['¥2,675.01']},
    {kind:'日期',before:['2026年12月3日'],after:['2026年12月8日']},
    {kind:'百分比',before:['5.5%'],after:['6%']},
    {kind:'单位',before:['3kg'],after:['3g']},
  ]);
  assert.deepEqual(keyChanges('交付：3 kg','调整为3kg'),[]);
  assert.deepEqual(keyChanges('10件，10件','10件'),[{kind:'单位',before:['10件'],after:[]}]);
  assert.deepEqual(keyChanges('','2026-12-20'),[{kind:'日期',before:[],after:['2026-12-20']}]);
  assert.equal(keyChanges('300','250','合同单价')[0].kind,'金额');
  assert.equal(keyChanges('金额 4200','金额 4500')[0].kind,'金额');
  assert.equal(keyChanges('3','6','税率')[0].kind,'百分比');
  assert.equal(keyChanges('总数 3','总数 4')[0].kind,'数字');
});

test('批注以纯文本安全导出，未判断时仍出现在摘要中', () => {
  const comment = '<script>test()</script>\n```';
  const report = { title:'报价',date:'今天',view:'并排',files:['A','B'],items:[{key:'a',location:'第 1 行',before:'1',after:'2',comment}] };
  assert.doesNotMatch(renderHtml(report), /<script>/);
  assert.match(renderHtml(report),/人工批注.*&lt;script&gt;/);
  assert.ok(renderMarkdown(report).includes('````\n' + comment + '\n````'));
  assert.ok(renderSummary(report).includes(comment));
});

test('历史重载保持快照编号，文件路径与比对内容不会写进审阅索引', () => {
  const files = [1,2].map(i => ({family:'text',name:'报价.txt',snapshot:'b284f487-d294-4242-8bb4-244b778d93c'+i}));
  const entry = recentEntry(files,'split',1);
  assert.deepEqual(loadRecent(JSON.stringify([entry])),[entry]);
  assert.notEqual(entry.id,recentEntry([files[0],files[0]],'split').id);
  assert.doesNotMatch(journalKey(entry.id),/报价/);
  assert.notEqual(fingerprint(['A','B','金额']),fingerprint(['B','A','金额']));
});
