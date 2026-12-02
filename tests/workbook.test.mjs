import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { utils, write } from 'xlsx';
import { readBrowserFile } from '../src/lib/fileIO.ts';
import { compareWorkbooks } from '../src/lib/comparison/workbook.ts';
import { checkCompatibility } from '../src/lib/format.ts';

async function book(sheets, ext = 'xlsx') {
  const wb = utils.book_new();
  for (const [name, data] of sheets) utils.book_append_sheet(wb, utils.aoa_to_sheet(data), name);
  const bytes = write(wb, { type: 'buffer', bookType: ext === 'xls' ? 'biff8' : 'xlsx' });
  return readBrowserFile(new File([bytes], '版本.' + ext));
}
const compare = (a, b) => compareWorkbooks(a.sheets, b.sheets);
const addressPair = c => [c.before?.address, c.after?.address];

test('XLS 和 XLSX 的数据进入同一个按表比较入口，CSV 仍走文本', async () => {
  const sheets = [['预算', [['数值', 0, false], ['文本', '001']]], ['空表', []]];
  const a = await book(sheets, 'xls');
  const b = await book(sheets);
  assert.equal(checkCompatibility([a, b]), null);
  assert.deepEqual(a.sheets, b.sheets);
  assert.deepEqual(compare(a, b).map(s => [s.name, s.changes.length]), [['预算', 0], ['空表', 0]]);
  const csv = await readBrowserFile(new File(['a,b'], '样本.csv'));
  assert.equal(csv.family, 'text');
  assert.match(checkCompatibility([b, csv]), /跨类型/);
});

test('插行后仍配回项目，逐格显示值、公式变更和原/新地址', async () => {
  const load = async name => readBrowserFile(new File([
    await readFile(new URL('./fixtures/' + name, import.meta.url)),
  ], name));
  const [a, b] = await Promise.all([load('base.xlsx'), load('revised.xlsx')]);
  const sheets = compare(a, b);
  const prices = sheets.find(s => s.name === '报价');
  assert.deepEqual(prices.changes.map(addressPair), [
    [undefined, 'A2'], [undefined, 'B2'], ['B2', 'B3'], ['C2', 'C3'],
  ]);
  assert.equal(prices.changes[2].before.value, '100');
  assert.equal(prices.changes[2].after.value, '120');
  assert.equal(prices.changes[3].before.value, '=1+1');
  assert.equal(prices.changes[3].after.value, '=2*1');
  assert.equal(prices.shiftedRows, 2);
  assert.deepEqual(prices.shifts, [{ from: 2, to: 3, length: 2 }]);
  assert.equal(sheets.find(s => s.name === '说明').changes.length, 0);
  assert.equal(sheets.find(s => s.name === '交付').status, 'added');
  assert.equal(sheets.find(s => s.name === '归档').status, 'removed');
  const reverse = compare(b, a).find(s => s.name === '报价');
  assert.ok(reverse.changes.some(c => c.before?.address === 'B3' && c.after?.address === 'B2'));
});

test('按类型比较常量，区分删除、空文本、布尔与数值，忽略公式缓存和字体', async () => {
  const formula = (value, format) => ({ t: 'n', f: '1+1', v: value, z: format });
  const a = await book([['数据', [[1, false, '保留', formula(2, '0'), 'x']]]]);
  const b = await book([['数据', [['1', 0, null, formula(9, '0.00'), '']]]]);
  const [sheet] = compare(a, b);
  assert.deepEqual(sheet.changes.map(addressPair), [
    ['A1', 'A1'], ['B1', 'B1'], ['C1', undefined], ['E1', 'E1'],
  ]);
  assert.notEqual(sheet.changes[0].before.type, sheet.changes[0].after.type);
});

test('非 Excel 文件和伪装为工作簿的文字给出文件名和修复提示', async () => {
  for (const [name, bytes] of [['错误.xlsx', 'a,b'], ['损坏.xls', 'broken'],
    ['文档.xlsx', await readFile(new URL('./fixtures/base.docx', import.meta.url))]]) {
    await assert.rejects(readBrowserFile(new File([bytes], name)), e => e.message.includes(name) && /Excel|工作簿/.test(e.message));
  }
});

test('在行地址完全相同的工作表里交换两个数值，保留两处原位修改', async () => {
  const a = await book([['价格', [[100], [200]]]]);
  const b = await book([['价格', [[200], [100]]]]);
  const [sheet] = compare(a, b);
  assert.deepEqual(sheet.changes.map(addressPair), [['A1', 'A1'], ['A2', 'A2']]);
  assert.equal(sheet.shiftedRows, 0);
});

test('一次插入多行时仍能对齐后续原行', async () => {
  const original = Array.from({ length: 30 }, (_, i) => ['物料 ' + i, i]);
  const inserted = Array.from({ length: 600 }, (_, i) => ['新增 ' + i]);
  const a = await book([['清单', original]]);
  const b = await book([['清单', [...inserted, ...original]]]);
  const [sheet] = compare(a, b);
  assert.equal(sheet.changes.length, inserted.length);
  assert.equal(sheet.shiftedRows, original.length);
});

test('忽略数字外观和日期显示格式，保留日期、错误值及没有缓存的公式', async () => {
  const values = format => [[{ t: 'n', v: 45292, z: format }, { t: 'e', v: 7 }, { t: 'n', f: 'SUM(A1)' }]];
  const a = await book([['日期', values('yyyy-mm-dd')]]);
  const b = await book([['日期', values('m/d/yyyy')]]);
  assert.deepEqual(a.sheets[0].rows[0].cells.map(c => [c.type, c.value]), [
    ['date', '2024-01-01T00:00:00.000Z'], ['error', '#DIV/0!'], ['formula', '=SUM(A1)'],
  ]);
  assert.equal(compare(a, b)[0].changes.length, 0);
});
