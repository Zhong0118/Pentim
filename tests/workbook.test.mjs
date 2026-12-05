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

test('XLS 和 XLSX 的数据进入同一个按表比较入口，CSV 进入表格比较', async () => {
  const sheets = [['预算', [['数值', 0, false], ['文本', '001']]], ['空表', []]];
  const a = await book(sheets, 'xls');
  const b = await book(sheets);
  assert.equal(checkCompatibility([a, b]), null);
  assert.deepEqual(a.sheets, b.sheets);
  assert.deepEqual(compare(a, b).map(s => [s.name, s.changes.length]), [['预算', 0], ['空表', 0]]);
  const csv = await readBrowserFile(new File(['a,b'], '样本.csv'));
  assert.equal(csv.family, 'table');
  assert.equal(checkCompatibility([b, csv]), null);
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
  assert.ok(sheet.rows.every(row => !row.moved));
});

test('序号随行重排时按业务编号配回金额，按地址模式仍按原行比较', async () => {
  const header = ['序号', '编号', '金额'];
  const a = await book([['报价', [header, [1,'K-01',100], [2,'K-02',200], [3,'K-03',300]]]]);
  const b = await book([['报价', [header, [1,'K-03',310], [2,'K-01',100], [3,'K-02',200]]]]);
  const [aligned] = compare(a, b);
  assert.deepEqual(aligned.changes.filter(c => c.after?.column === 2).map(addressPair), [['C4', 'C2']]);
  assert.equal(aligned.changes.some(c => c.after?.column === 1), false);
  assert.deepEqual(aligned.rows.filter(r => r.moved).map(r => [r.fromRow, r.toRow]), [[4, 2]]);
  const [absolute] = compareWorkbooks(a.sheets, b.sheets, true);
  assert.ok(absolute.changes.some(c => c.before?.address === 'B2' && c.after?.address === 'B2'));
});

test('有多列编号时使用两稿都能唯一识别项目的列', async () => {
  const header = ['序号', '部门编号', '物料编码', '件数'];
  const a = await book([['清单', [header, [1,'X','SKU-1',10],[2,'X','SKU-2',20]]]]);
  const b = await book([['清单', [header, [1,'X','SKU-2',25],[2,'X','SKU-1',10]]]]);
  const [sheet] = compare(a,b);
  assert.deepEqual(sheet.changes.filter(c => c.after?.column >= 2).map(addressPair), [['D3','D2']]);
});

test('重复订单按匹配表头中的批次认行，调序和原位改量均只报告实际改动', async () => {
  const header = ['订单编号', '批次', '件数', '封签'];
  const morning = ['RC-0172', '晨班', 24, '封签甲'];
  const noon = ['RC-0172', '午班', 32, '封签乙'];
  const a = await book([['收货', [header, morning, noon]]]);
  for (const swapped of [true, false]) {
    const revised = [noon[0], noon[1], 35, noon[3]];
    const b = await book([['收货', [header, ...(swapped ? [revised, morning] : [morning, revised])]
      .map(([id, batch, qty, seal]) => [seal, qty, id, batch])]]);
    const [sheet] = compare(a, b);
    assert.deepEqual(sheet.changes.map(c => [...addressPair(c), c.before.value, c.after.value]),
      [['C3', swapped ? 'B2' : 'B3', '32', '35']]);
    assert.equal(sheet.rows.filter(r => r.moved).length, swapped ? 1 : 0);
    const [absolute] = compareWorkbooks(a.sheets, b.sheets, true);
    assert.ok(absolute.rows.every(r => r.fromRow === r.toRow && !r.moved));
  }
});

test('同一订单没有可区分的批次资料时按顺序核对件数', async () => {
  const load = values => book([['收货', [['订单编号', '批次', '件数'], ...values.map(n => ['RC', '统收', n])]]]);
  const [sheet] = compare(await load([24, 32]), await load([32, 24]));
  assert.deepEqual(sheet.changes.map(addressPair), [['C2', 'C2'], ['C3', 'C3']]);
  assert.equal(sheet.shiftedRows, 0);
});

test('插删行产生的位移保留在统计中，只有打乱相对顺序的配对行标记为移动', async () => {
  const original = ['A', 'B', 'C', 'D', 'E'];
  const load = ids => readBrowserFile(new File([['ID,名称', ...ids.map(id => id + ',项目' + id)].join('\n')], '项目.csv'));
  const a = await load(original);
  for (const [ids, shifted, moves] of [
    [['新增', ...original], 5, []],
    [original.slice(1), 4, []],
    [['C', 'A', 'B', 'D', 'E'], 3, [[4, 2]]],
    [['新增', 'C', 'A', 'B', 'E'], 3, [[4, 3]]],
  ]) {
    const [sheet] = compare(a, await load(ids));
    assert.equal(sheet.shiftedRows, shifted);
    assert.deepEqual(sheet.rows.filter(row => row.moved).map(row => [row.fromRow, row.toRow]), moves);
  }
});

test('网格筛选保留调序行，两侧公式可从行内标记还原，整行增删只保留行号符号', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { parseHTML } = await import('linkedom');
  const { createServer } = await import('vite');
  const load = rows => readBrowserFile(new File([['ID,值', ...rows].join('\n')], '表.csv'));
  const [sheet] = compare(
    await load(['A,=1+1', 'B,相同', 'C,调序', 'D,移除', 'E,相同']),
    await load(['X,新增', 'C,调序', 'A,=2*1', 'B,相同', 'E,相同']),
  );
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const { WorkbookGrid } = await server.ssrLoadModule('/src/components/WorkbookGrid.tsx');
    const html = renderToStaticMarkup(createElement(WorkbookGrid, {
      sheet, onlyChanges: true, index: 0, mark: () => undefined,
    }));
    const { document } = parseHTML(html);
    const rows = [...document.querySelectorAll('tbody tr')];
    assert.deepEqual(rows.map(row => row.querySelector('td').textContent), ['X', 'C', 'A', 'D']);
    const [added, moved, modified, removed] = rows;
    assert.deepEqual([...moved.querySelectorAll('th')].map(th => th.textContent), ['4', '3']);
    assert.match(moved.title, /原第 4 行 → 新第 3 行/);
    assert.equal(added.querySelector('th').textContent, '+');
    assert.equal(removed.querySelectorAll('th')[1].textContent, '−');
    for (const row of [added, removed]) assert.equal(row.querySelector('td ins, td del'), null);
    const formula = modified.querySelectorAll('td')[1];
    assert.ok(formula.querySelector('del.hl-del') && formula.querySelector('ins.hl-add'));
    for (const [omit, value] of [['ins', '=1+1'], ['del', '=2*1']]) {
      const copy = formula.cloneNode(true);
      for (const part of copy.querySelectorAll(omit)) part.remove();
      assert.equal(copy.textContent, value);
    }
  } finally {
    await server.close();
  }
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

test('CSV/TSV 保留前导零、引号内换行和原始行，纯文本可恢复分隔符与未改内容', async () => {
  const { sheetTextLines } = await import('../src/lib/comparison/workbook.ts');
  for (const [ext, delim] of [
    ['csv', ','],
    ['tsv', '\t'],
  ]) {
    const raw = [
      'ID' + delim + '正文',
      '001' + delim + '"你好,' + delim + '""审阅""',
      '下一行"',
      '002' + delim + '=A1',
      '',
    ];
    const v = await readBrowserFile(new File(['\uFEFF' + raw.join('\r\n')], '表.' + ext));
    assert.equal(v.family, 'table');
    assert.deepEqual(
      v.sheets[0].rows[1].cells.map((c) => c.value),
      ['001', '你好,' + delim + '"审阅"\n下一行'],
    );
    assert.deepEqual(
      v.sheets[0].rows[2].cells.map((c) => [c.type, c.value]),
      [
        ['text', '002'],
        ['text', '=A1'],
      ],
    );
    assert.deepEqual(sheetTextLines(v.sheets[0]), raw);
  }
});

test('智能二维表按表头和行键配对，保留上下文、纯移行、改字与整行增删；绝对行号视图不重排', async () => {
  const before = ['ID,Owner,Status', 'K1,甲组,保留', 'K2,乙组,待付款 100 元', 'K3,丙组,已审', 'K4,撤销,废弃'];
  const after = [
    'Status\tID\tOwner',
    '已审\tK3\t丙组',
    '待付款 120 元\tK2\t乙组',
    '保留\tK1\t甲组',
    '新增\tK5\t丁组',
  ];
  const a = await readBrowserFile(new File([before.join('\n')], 'a.csv'));
  const b = await readBrowserFile(new File([after.join('\n')], 'b.tsv'));
  const [smart] = compare(a, b);
  assert.deepEqual(
    smart.columns.map((c) => [c.label, c.before, c.after]),
    [
      ['Status', 2, 0],
      ['ID', 0, 1],
      ['Owner', 1, 2],
    ],
  );
  assert.equal(smart.rows[0].header, true);
  assert.deepEqual(
    smart.rows.slice(1).map((r) => [r.fromRow, r.toRow, r.status, r.moved]),
    [
      [4, 2, 'same', true],
      [3, 3, 'modified', false],
      [2, 4, 'same', true],
      [undefined, 5, 'added', false],
      [5, undefined, 'removed', false],
    ],
  );
  assert.deepEqual(smart.rows[2].cells.get(0).segments, [
    { type: 'e', text: '待付款 ' },
    { type: 'd', text: '100' },
    { type: 'a', text: '120' },
    { type: 'e', text: ' 元' },
  ]);
  const [absolute] = compareWorkbooks(a.sheets, b.sheets, true);
  assert.ok(absolute.rows.every((r) => r.fromRow === r.toRow && !r.moved));
  assert.ok(absolute.changes.length > smart.changes.length);
  const [identical] = compare(a, a);
  assert.ok(identical.rows.slice(1).every((r) => r.status === 'same' && !r.moved));
});

test('单个 CSV 可对照有自定义表名的 Excel；数字 1 对应 CSV 的 1，001 仍为不同的键', async () => {
  const a = await book([
    [
      '销售',
      [
        ['ID', '金额'],
        [1, 100],
        ['001', 200],
      ],
    ],
    ['存档', [['保留']]],
  ]);
  const b = await readBrowserFile(new File(['ID,金额\n001,200\n1,100'], 'b.csv'));
  for (const [left, right] of [
    [a, b],
    [b, a],
  ]) {
    const [s, other] = compare(left, right);
    assert.equal(s.name, '销售');
    assert.equal(s.changes.length, 0);
    assert.equal(s.shiftedRows, 2);
    assert.ok(['added', 'removed'].includes(other.status));
  }
});

test('稀疏表格只枚举有值的行列，重复键保留各自的原地址', async () => {
  const v = await book([
    [
      '预算',
      [
        ['ID', '值'],
        ['A', 1],
        ['A', 2],
      ],
    ],
  ]);
  const sheet = v.sheets[0];
  const sparse = {
    ...sheet,
    rows: [
      ...sheet.rows,
      { number: 1048576, cells: [{ address: 'XFD1048576', column: 16383, value: '尾部', type: 'text' }] },
    ],
  };
  const [s] = compareWorkbooks([sparse], [sparse]);
  assert.equal(s.rows.length, 4);
  assert.equal(s.columns.length, 3);
  assert.equal(s.changes.length, 0);
  assert.deepEqual(
    s.rows.map((r) => r.fromRow),
    s.rows.map((r) => r.toRow),
  );
});

test('空键合计或重复键只局部退回顺序配对，其余唯一键仍能移行', async () => {
  for (const tail of [',30', '合计,30\n合计,40']) {
    const v = async (rows) =>
      (await readBrowserFile(new File(['ID,Amount\n' + rows + '\n' + tail], '表.csv'))).sheets;
    const [s] = compareWorkbooks(await v('K1,10\nK2,20'), await v('K2,20\nK1,10'));
    assert.equal(s.shiftedRows, 2);
    assert.equal(s.changes.length, 0);
  }
});

test('带 BOM 的 UTF-16 TSV 以正确编码解析中文和行号', async () => {
  const b = Buffer.from('\uFEFF编号\t金额\r\n货物\t10', 'utf16le');
  for (const raw of [b, Buffer.from(b).swap16()]) {
    const [sheet] = (await readBrowserFile(new File([raw], '预算.tsv'))).sheets;
    assert.deepEqual(
      sheet.rows.map((r) => r.cells.map((c) => c.value)),
      [
        ['编号', '金额'],
        ['货物', '10'],
      ],
    );
  }
});

test('CSV 首格可为 XML 形状的普通文字', async () => {
  const [sheet] = (await readBrowserFile(new File(['<tag>,score\nx,1'], '表.csv'))).sheets;
  assert.equal(sheet.rows[0].cells[0].value, '<tag>');
  assert.equal(sheet.rows.length, 2);
});
